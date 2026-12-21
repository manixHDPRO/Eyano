import { HttpStatus, Injectable } from "@nestjs/common";
import {
  CashRemittanceStatus,
  CashSessionStatus,
  CurrencyCode,
  DocumentSequenceCode,
  MovementDirection,
  Prisma,
  ReferentialStatus,
  RemittanceExpenseTiming,
  VaultMovementType,
} from "@prisma/client";
import { moneyString } from "../../common/money";
import { ApiException } from "../../common/exceptions/api.exception";
import type { RequestMeta } from "../../common/http/request-meta";
import { DocumentSequenceService } from "../../common/sequences/document-sequence.service";
import type { AuthUser } from "../../common/types/auth-user";
import { PrismaService } from "../../prisma/prisma.service";
import { AUDIT_ACTION, AUDIT_ENTITY } from "../audit-logs/audit-logs.constants";
import { AuditLogsService } from "../audit-logs/audit-logs.service";
import {
  REMITTANCE_EXPENSE_CATEGORIES,
  VAULT_CENTRAL_CODE,
  VAULT_ERROR,
} from "./cash-vault.constants";
import type { BiweeklyReportQueryDto } from "./dto/biweekly-report.query.dto";
import type { CreateRemittanceDto } from "./dto/create-remittance.dto";
import type { CreateRemittanceExpenseDto } from "./dto/create-remittance-expense.dto";
import type { CreateVaultMovementDto } from "./dto/create-vault-movement.dto";
import type { EligibleSessionsQueryDto } from "./dto/eligible-sessions.query.dto";
import type { ListRemittancesQueryDto } from "./dto/list-remittances.query.dto";
import type { ListVaultMovementsQueryDto } from "./dto/list-vault-movements.query.dto";
import { applyVaultBalanceChange, directionForType } from "./vault-ledger.util";

const remittanceInclude = {
  agent: { select: { id: true, firstName: true, lastName: true, email: true } },
  depositedBy: { select: { id: true, firstName: true, lastName: true } },
  lines: {
    include: {
      store: { select: { id: true, code: true, name: true, city: true } },
      cashRegister: { select: { id: true, code: true, name: true } },
      cashSession: {
        select: {
          id: true,
          openedAt: true,
          closedAt: true,
          countedUsd: true,
          countedCdf: true,
          openingFloatUsd: true,
          openingFloatCdf: true,
          expectedUsd: true,
          expectedCdf: true,
          varianceUsd: true,
          varianceCdf: true,
          openedBy: { select: { firstName: true, lastName: true } },
          closedBy: { select: { firstName: true, lastName: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" as const },
  },
  expenses: {
    include: {
      createdBy: { select: { id: true, firstName: true, lastName: true } },
      movement: { select: { id: true } },
    },
    orderBy: { spentAt: "asc" as const },
  },
} satisfies Prisma.CashRemittanceInclude;

@Injectable()
export class CashVaultService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequences: DocumentSequenceService,
    private readonly audit: AuditLogsService,
  ) {}

  async getVault() {
    const vault = await this.ensureVault();
    return this.serializeVault(vault);
  }

  async listMovements(query: ListVaultMovementsQueryDto) {
    const vault = await this.ensureVault();
    const where: Prisma.VaultMovementWhereInput = { vaultId: vault.id };
    if (query.type) where.type = query.type;
    if (query.storeId) where.storeId = query.storeId;
    if (query.from || query.to) {
      where.occurredAt = {};
      if (query.from) where.occurredAt.gte = new Date(query.from);
      if (query.to) where.occurredAt.lte = new Date(query.to);
    }

    const skip = (query.page - 1) * query.pageSize;
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.vaultMovement.findMany({
        where,
        skip,
        take: query.pageSize,
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
        include: {
          createdBy: { select: { id: true, firstName: true, lastName: true } },
          store: { select: { id: true, code: true, name: true } },
          supplier: { select: { id: true, name: true } },
          remittance: { select: { id: true, number: true } },
          consumedBySession: { select: { id: true } },
        },
      }),
      this.prisma.vaultMovement.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.serializeMovement(row)),
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  }

  async createMovement(actor: AuthUser, dto: CreateVaultMovementDto, meta: RequestMeta) {
    if (dto.amountUsd <= 0 && dto.amountCdf <= 0) {
      throw new ApiException(VAULT_ERROR.AMOUNT_INVALID, "Au moins un montant USD ou CDF doit être strictement positif.", HttpStatus.BAD_REQUEST,
      );
    }

    const type = dto.type as VaultMovementType;
    if (type === VaultMovementType.ADJUSTMENT_IN || type === VaultMovementType.ADJUSTMENT_OUT) {
      // permission checked at controller via vault.adjust
    }

    if (type === VaultMovementType.FLOAT_OUT && !dto.storeId) {
      throw new ApiException(VAULT_ERROR.STORE_REQUIRED, "Une boutique est obligatoire pour une remise de fond.", HttpStatus.BAD_REQUEST,
      );
    }

    const vault = await this.ensureVault();
    const direction = directionForType(type);

    const created = await this.prisma.$transaction(async (tx) => {
      if (dto.storeId) {
        const store = await tx.store.findUnique({ where: { id: dto.storeId } });
        if (!store || store.status !== ReferentialStatus.ACTIVE) {
          throw new ApiException(VAULT_ERROR.STORE_INACTIVE, "Boutique introuvable ou inactive.", HttpStatus.BAD_REQUEST,
          );
        }
      }
      if (dto.supplierId) {
        const supplier = await tx.supplier.findUnique({ where: { id: dto.supplierId } });
        if (!supplier) {
          throw new ApiException(VAULT_ERROR.SUPPLIER_NOT_FOUND, "Fournisseur introuvable.", HttpStatus.BAD_REQUEST,
          );
        }
      }

      await applyVaultBalanceChange(tx, vault.id, direction, dto.amountUsd, dto.amountCdf);

      const movement = await tx.vaultMovement.create({
        data: {
          vaultId: vault.id,
          type,
          direction,
          amountUsd: moneyString(dto.amountUsd),
          amountCdf: moneyString(dto.amountCdf, 0),
          occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : new Date(),
          createdById: actor.id,
          note: dto.note?.trim() || null,
          reference: dto.reference?.trim() || null,
          storeId: dto.storeId ?? null,
          supplierId: dto.supplierId ?? null,
        },
        include: {
          createdBy: { select: { id: true, firstName: true, lastName: true } },
          store: { select: { id: true, code: true, name: true } },
          supplier: { select: { id: true, name: true } },
          remittance: { select: { id: true, number: true } },
          consumedBySession: { select: { id: true } },
        },
      });

      await this.audit.write(
        {
          actorId: actor.id,
          action: AUDIT_ACTION.VAULT_MOVEMENT_CREATED,
          entityType: AUDIT_ENTITY.VAULT_MOVEMENT,
          entityId: movement.id,
          storeId: dto.storeId ?? null,
          oldValue: null,
          newValue: {
            type,
            amountUsd: moneyString(dto.amountUsd),
            amountCdf: moneyString(dto.amountCdf, 0),
          },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return movement;
    });

    return this.serializeMovement(created);
  }

  async listAvailableFloats(storeId?: string) {
    const where: Prisma.VaultMovementWhereInput = {
      type: VaultMovementType.FLOAT_OUT,
      consumedBySession: null,
    };
    if (storeId) where.storeId = storeId;

    const rows = await this.prisma.vaultMovement.findMany({
      where,
      orderBy: { occurredAt: "desc" },
      include: {
        store: { select: { id: true, code: true, name: true } },
        createdBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    return {
      items: rows.map((row) => ({
        id: row.id,
        amountUsd: Number(row.amountUsd),
        amountCdf: Number(row.amountCdf),
        occurredAt: row.occurredAt.toISOString(),
        note: row.note,
        store: row.store,
        createdByName: `${row.createdBy.firstName} ${row.createdBy.lastName}`.trim(),
      })),
    };
  }

  async listEligibleSessions(query: EligibleSessionsQueryDto) {
    const where: Prisma.CashSessionWhereInput = {
      status: CashSessionStatus.CLOSED,
      cashRemittanceLines: { none: {} },
      countedUsd: { not: null },
      countedCdf: { not: null },
    };
    if (query.storeId) {
      where.cashRegister = { storeId: query.storeId };
    }

    const rows = await this.prisma.cashSession.findMany({
      where,
      orderBy: { closedAt: "desc" },
      take: 200,
      include: {
        cashRegister: {
          include: { store: { select: { id: true, code: true, name: true } } },
        },
      },
    });

    return {
      items: rows.map((row) => ({
        id: row.id,
        closedAt: row.closedAt?.toISOString() ?? null,
        countedUsd: Number(row.countedUsd ?? 0),
        countedCdf: Number(row.countedCdf ?? 0),
        openingFloatUsd: Number(row.openingFloatUsd),
        openingFloatCdf: Number(row.openingFloatCdf),
        store: row.cashRegister.store,
        cashRegister: {
          id: row.cashRegister.id,
          code: row.cashRegister.code,
          name: row.cashRegister.name,
        },
      })),
    };
  }

  /**
   * Caisse POS : recouvrements du jour (créés ou collectés aujourd'hui, jour civil du serveur) qui contiennent
   * au moins une caisse de la boutique, avec les seuls montants de cette boutique
   * (la caissière ne voit ni le reste de la tournée ni les jours précédents).
   */
  async listStoreRemittances(storeId: string, now: Date = new Date()) {
    const { start, end } = serverDayBounds(now);
    const rows = await this.prisma.cashRemittance.findMany({
      where: {
        status: { not: CashRemittanceStatus.CANCELLED },
        lines: { some: { storeId } },
        OR: [{ createdAt: { gte: start, lte: end } }, { collectedAt: { gte: start, lte: end } }],
      },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        agent: { select: { firstName: true, lastName: true } },
        lines: { where: { storeId }, select: { amountUsd: true, amountCdf: true } },
      },
    });
    return {
      items: rows.map((row) => ({
        id: row.id,
        number: row.number,
        status: row.status,
        collectedAt: row.collectedAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
        agentName: personName(row.agent),
        sessionsCount: row.lines.length,
        amountUsd: round2(row.lines.reduce((sum, line) => sum + Number(line.amountUsd), 0)),
        amountCdf: round0(row.lines.reduce((sum, line) => sum + Number(line.amountCdf), 0)),
      })),
    };
  }

  /** Caisse POS : bordereau du jour réduit aux caisses de la boutique, pour imprimer son PV de recouvrement. */
  async getStoreRemittance(id: string, storeId: string, now: Date = new Date()) {
    const detail = await this.getRemittance(id);
    const lines = detail.lines.filter((line) => line.store.id === storeId);
    const { start, end } = serverDayBounds(now);
    const inDay = (iso: string | null) => iso !== null && new Date(iso) >= start && new Date(iso) <= end;
    const isToday = inDay(detail.createdAt) || inDay(detail.collectedAt);
    if (detail.status === CashRemittanceStatus.CANCELLED || lines.length === 0 || !isToday) {
      throw new ApiException(VAULT_ERROR.REMITTANCE_NOT_FOUND, "Bordereau de recouvrement introuvable pour cette boutique.", HttpStatus.NOT_FOUND,
      );
    }
    const collectedUsd = round2(lines.reduce((sum, line) => sum + line.amountUsd, 0));
    const collectedCdf = round0(lines.reduce((sum, line) => sum + line.amountCdf, 0));
    return {
      ...detail,
      agent: { ...detail.agent, email: "" },
      collectedUsd,
      collectedCdf,
      expensesBeforeUsd: 0,
      expensesBeforeCdf: 0,
      depositedUsd: 0,
      depositedCdf: 0,
      depositedBy: null,
      lines,
      expenses: [],
    };
  }

  async listRemittances(query: ListRemittancesQueryDto) {
    const where: Prisma.CashRemittanceWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.agentId) where.agentId = query.agentId;
    if (query.from || query.to) {
      where.createdAt = {};
      if (query.from) where.createdAt.gte = new Date(query.from);
      if (query.to) where.createdAt.lte = new Date(query.to);
    }

    const skip = (query.page - 1) * query.pageSize;
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.cashRemittance.findMany({
        where,
        skip,
        take: query.pageSize,
        orderBy: { createdAt: "desc" },
        include: {
          agent: { select: { id: true, firstName: true, lastName: true } },
          _count: { select: { lines: true, expenses: true } },
        },
      }),
      this.prisma.cashRemittance.count({ where }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        number: row.number,
        status: row.status,
        collectedAt: row.collectedAt?.toISOString() ?? null,
        depositedAt: row.depositedAt?.toISOString() ?? null,
        collectedUsd: Number(row.collectedUsd),
        collectedCdf: Number(row.collectedCdf),
        expensesBeforeUsd: Number(row.expensesBeforeUsd),
        expensesBeforeCdf: Number(row.expensesBeforeCdf),
        depositedUsd: Number(row.depositedUsd),
        depositedCdf: Number(row.depositedCdf),
        agentName: `${row.agent.firstName} ${row.agent.lastName}`.trim(),
        linesCount: row._count.lines,
        expensesCount: row._count.expenses,
        createdAt: row.createdAt.toISOString(),
      })),
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  }

  async getRemittance(id: string) {
    const row = await this.prisma.cashRemittance.findUnique({
      where: { id },
      include: remittanceInclude,
    });
    if (!row) {
      throw new ApiException(VAULT_ERROR.REMITTANCE_NOT_FOUND, "Bordereau de recouvrement introuvable.", HttpStatus.NOT_FOUND,
      );
    }
    return this.serializeRemittance(row);
  }

  async createRemittance(actor: AuthUser, dto: CreateRemittanceDto, meta: RequestMeta) {
    const agentId = dto.agentId ?? actor.id;

    const created = await this.prisma.$transaction(async (tx) => {
      const number = await this.sequences.nextReference(DocumentSequenceCode.REMITTANCE, tx);
      const lineData = await this.buildRemittanceLines(tx, dto.lines);

      const collectedUsd = round2(lineData.reduce((sum, line) => sum + line.amountUsd, 0));
      const collectedCdf = round0(lineData.reduce((sum, line) => sum + line.amountCdf, 0));

      const remittance = await tx.cashRemittance.create({
        data: {
          number,
          agentId,
          status: CashRemittanceStatus.DRAFT,
          note: dto.note?.trim() || null,
          collectedUsd: moneyString(collectedUsd),
          collectedCdf: moneyString(collectedCdf, 0),
          lines: {
            create: lineData.map((line) => ({
              storeId: line.storeId,
              cashRegisterId: line.cashRegisterId,
              cashSessionId: line.cashSessionId,
              countedUsd: moneyString(line.countedUsd),
              countedCdf: moneyString(line.countedCdf, 0),
              amountUsd: moneyString(line.amountUsd),
              amountCdf: moneyString(line.amountCdf, 0),
              varianceNote: line.varianceNote,
            })),
          },
        },
        include: remittanceInclude,
      });

      await this.audit.write(
        {
          actorId: actor.id,
          action: AUDIT_ACTION.REMITTANCE_CREATED,
          entityType: AUDIT_ENTITY.CASH_REMITTANCE,
          entityId: remittance.id,
          storeId: null,
          oldValue: null,
          newValue: { number, lines: lineData.length, collectedUsd, collectedCdf },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return remittance;
    });

    return this.serializeRemittance(created);
  }

  async dispatchRemittance(actor: AuthUser, id: string, meta: RequestMeta) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.cashRemittance.findUnique({
        where: { id },
        include: { _count: { select: { lines: true } } },
      });
      if (!row) {
        throw new ApiException(VAULT_ERROR.REMITTANCE_NOT_FOUND, "Bordereau de recouvrement introuvable.", HttpStatus.NOT_FOUND,
        );
      }
      if (row.status !== CashRemittanceStatus.DRAFT) {
        throw new ApiException(VAULT_ERROR.REMITTANCE_STATUS, "Seul un bordereau brouillon peut passer en transit.", HttpStatus.CONFLICT,
        );
      }
      if (row._count.lines === 0) {
        throw new ApiException(VAULT_ERROR.REMITTANCE_EMPTY, "Le bordereau ne contient aucune caisse.", HttpStatus.BAD_REQUEST,
        );
      }

      const remittance = await tx.cashRemittance.update({
        where: { id },
        data: {
          status: CashRemittanceStatus.IN_TRANSIT,
          collectedAt: row.collectedAt ?? new Date(),
        },
        include: remittanceInclude,
      });

      await this.audit.write(
        {
          actorId: actor.id,
          action: AUDIT_ACTION.REMITTANCE_DISPATCHED,
          entityType: AUDIT_ENTITY.CASH_REMITTANCE,
          entityId: id,
          storeId: null,
          oldValue: { status: CashRemittanceStatus.DRAFT },
          newValue: { status: CashRemittanceStatus.IN_TRANSIT },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return remittance;
    });

    return this.serializeRemittance(updated);
  }

  async depositRemittance(actor: AuthUser, id: string, meta: RequestMeta) {
    const vault = await this.ensureVault();

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.cashRemittance.findUnique({
        where: { id },
        include: {
          lines: true,
          expenses: true,
        },
      });
      if (!row) {
        throw new ApiException(VAULT_ERROR.REMITTANCE_NOT_FOUND, "Bordereau de recouvrement introuvable.", HttpStatus.NOT_FOUND,
        );
      }
      if (
        row.status !== CashRemittanceStatus.DRAFT &&
        row.status !== CashRemittanceStatus.IN_TRANSIT
      ) {
        throw new ApiException(VAULT_ERROR.REMITTANCE_STATUS, "Ce bordereau ne peut plus être déposé.", HttpStatus.CONFLICT,
        );
      }
      if (row.lines.length === 0) {
        throw new ApiException(VAULT_ERROR.REMITTANCE_EMPTY, "Le bordereau ne contient aucune caisse.", HttpStatus.BAD_REQUEST,
        );
      }

      const totals = this.computeRemittanceTotals(row.lines, row.expenses);
      if (totals.depositedUsd < 0 || totals.depositedCdf < 0) {
        throw new ApiException(VAULT_ERROR.DEPOSIT_NEGATIVE, "Les dépenses avant dépôt dépassent le brut collecté.", HttpStatus.CONFLICT,
        );
      }

      if (totals.depositedUsd > 0 || totals.depositedCdf > 0) {
        await applyVaultBalanceChange(
          tx,
          vault.id,
          MovementDirection.IN,
          totals.depositedUsd,
          totals.depositedCdf,
        );
        await tx.vaultMovement.create({
          data: {
            vaultId: vault.id,
            type: VaultMovementType.REMITTANCE_DEPOSIT,
            direction: MovementDirection.IN,
            amountUsd: moneyString(totals.depositedUsd),
            amountCdf: moneyString(totals.depositedCdf, 0),
            createdById: actor.id,
            remittanceId: id,
            note: `Dépôt bordereau ${row.number}`,
          },
        });
      }

      const remittance = await tx.cashRemittance.update({
        where: { id },
        data: {
          status: CashRemittanceStatus.DEPOSITED,
          depositedAt: new Date(),
          depositedById: actor.id,
          collectedAt: row.collectedAt ?? new Date(),
          collectedUsd: moneyString(totals.collectedUsd),
          collectedCdf: moneyString(totals.collectedCdf, 0),
          expensesBeforeUsd: moneyString(totals.expensesBeforeUsd),
          expensesBeforeCdf: moneyString(totals.expensesBeforeCdf, 0),
          depositedUsd: moneyString(totals.depositedUsd),
          depositedCdf: moneyString(totals.depositedCdf, 0),
        },
        include: remittanceInclude,
      });

      await this.audit.write(
        {
          actorId: actor.id,
          action: AUDIT_ACTION.REMITTANCE_DEPOSITED,
          entityType: AUDIT_ENTITY.CASH_REMITTANCE,
          entityId: id,
          storeId: null,
          oldValue: { status: row.status },
          newValue: {
            status: CashRemittanceStatus.DEPOSITED,
            depositedUsd: moneyString(totals.depositedUsd),
            depositedCdf: moneyString(totals.depositedCdf, 0),
          },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return remittance;
    });

    return this.serializeRemittance(updated);
  }

  async cancelRemittance(actor: AuthUser, id: string, meta: RequestMeta) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.cashRemittance.findUnique({ where: { id } });
      if (!row) {
        throw new ApiException(VAULT_ERROR.REMITTANCE_NOT_FOUND, "Bordereau de recouvrement introuvable.", HttpStatus.NOT_FOUND,
        );
      }
      if (
        row.status !== CashRemittanceStatus.DRAFT &&
        row.status !== CashRemittanceStatus.IN_TRANSIT
      ) {
        throw new ApiException(VAULT_ERROR.REMITTANCE_STATUS, "Seul un bordereau non déposé peut être annulé.", HttpStatus.CONFLICT,
        );
      }

      const remittance = await tx.cashRemittance.update({
        where: { id },
        data: { status: CashRemittanceStatus.CANCELLED },
        include: remittanceInclude,
      });

      await this.audit.write(
        {
          actorId: actor.id,
          action: AUDIT_ACTION.REMITTANCE_CANCELLED,
          entityType: AUDIT_ENTITY.CASH_REMITTANCE,
          entityId: id,
          storeId: null,
          oldValue: { status: row.status },
          newValue: { status: CashRemittanceStatus.CANCELLED },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return remittance;
    });

    return this.serializeRemittance(updated);
  }

  async addRemittanceExpense(
    actor: AuthUser,
    remittanceId: string,
    dto: CreateRemittanceExpenseDto,
    meta: RequestMeta,
  ) {
    if (!REMITTANCE_EXPENSE_CATEGORIES.includes(dto.category)) {
      throw new ApiException(VAULT_ERROR.EXPENSE_CATEGORY, "Catégorie de dépense agent invalide.", HttpStatus.BAD_REQUEST,
      );
    }

    const vault = await this.ensureVault();

    const result = await this.prisma.$transaction(async (tx) => {
      const remittance = await tx.cashRemittance.findUnique({
        where: { id: remittanceId },
        include: { lines: true, expenses: true },
      });
      if (!remittance) {
        throw new ApiException(VAULT_ERROR.REMITTANCE_NOT_FOUND, "Bordereau de recouvrement introuvable.", HttpStatus.NOT_FOUND,
        );
      }

      if (dto.timing === RemittanceExpenseTiming.BEFORE_DEPOSIT) {
        if (remittance.status === CashRemittanceStatus.DEPOSITED) {
          throw new ApiException(VAULT_ERROR.EXPENSE_TIMING, "Impossible d'ajouter une dépense avant dépôt après le dépôt.", HttpStatus.CONFLICT,
          );
        }
        if (remittance.status === CashRemittanceStatus.CANCELLED) {
          throw new ApiException(VAULT_ERROR.REMITTANCE_STATUS, "Bordereau annulé.", HttpStatus.CONFLICT,
          );
        }
      } else {
        if (remittance.status !== CashRemittanceStatus.DEPOSITED) {
          throw new ApiException(VAULT_ERROR.EXPENSE_TIMING, "Une dépense après dépôt exige un bordereau déjà déposé.", HttpStatus.CONFLICT,
          );
        }
      }

      const expense = await tx.remittanceExpense.create({
        data: {
          remittanceId,
          timing: dto.timing,
          category: dto.category,
          amount: moneyString(dto.amount, dto.currency === CurrencyCode.CDF ? 0 : 2),
          currency: dto.currency,
          spentAt: dto.spentAt ? new Date(dto.spentAt) : new Date(),
          description: dto.description?.trim() || null,
          createdById: actor.id,
        },
      });

      if (dto.timing === RemittanceExpenseTiming.BEFORE_DEPOSIT) {
        const allExpenses = [...remittance.expenses, expense];
        const totals = this.computeRemittanceTotals(remittance.lines, allExpenses);
        if (totals.depositedUsd < 0 || totals.depositedCdf < 0) {
          throw new ApiException(VAULT_ERROR.DEPOSIT_NEGATIVE, "Cette dépense rendrait le dépôt net négatif.", HttpStatus.CONFLICT,
          );
        }
        await tx.cashRemittance.update({
          where: { id: remittanceId },
          data: {
            expensesBeforeUsd: moneyString(totals.expensesBeforeUsd),
            expensesBeforeCdf: moneyString(totals.expensesBeforeCdf, 0),
          },
        });
      } else {
        const amountUsd = dto.currency === CurrencyCode.USD ? dto.amount : 0;
        const amountCdf = dto.currency === CurrencyCode.CDF ? dto.amount : 0;
        await applyVaultBalanceChange(tx, vault.id, MovementDirection.OUT, amountUsd, amountCdf);
        await tx.vaultMovement.create({
          data: {
            vaultId: vault.id,
            type: VaultMovementType.AGENT_EXPENSE,
            direction: MovementDirection.OUT,
            amountUsd: moneyString(amountUsd),
            amountCdf: moneyString(amountCdf, 0),
            createdById: actor.id,
            remittanceId,
            remittanceExpenseId: expense.id,
            note: `Dépense agent ${dto.category} · ${remittance.number}`,
          },
        });
      }

      await this.audit.write(
        {
          actorId: actor.id,
          action: AUDIT_ACTION.REMITTANCE_EXPENSE_CREATED,
          entityType: AUDIT_ENTITY.REMITTANCE_EXPENSE,
          entityId: expense.id,
          storeId: null,
          oldValue: null,
          newValue: {
            remittanceId,
            timing: dto.timing,
            category: dto.category,
            amount: moneyString(dto.amount, dto.currency === CurrencyCode.CDF ? 0 : 2),
            currency: dto.currency,
          },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return expense;
    });

    return {
      id: result.id,
      remittanceId: result.remittanceId,
      timing: result.timing,
      category: result.category,
      amount: Number(result.amount),
      currency: result.currency,
      spentAt: result.spentAt.toISOString(),
      description: result.description,
    };
  }

  remittanceExpenseCategories() {
    return {
      items: REMITTANCE_EXPENSE_CATEGORIES.map((code) => ({
        code,
        label: remittanceExpenseCategoryLabel(code),
      })),
    };
  }

  async biweeklyReport(query: BiweeklyReportQueryDto) {
    const { from, to } = resolveBiweeklyRange(query.from, query.to);
    const vault = await this.ensureVault();

    const remittances = await this.prisma.cashRemittance.findMany({
      where: {
        status: CashRemittanceStatus.DEPOSITED,
        depositedAt: { gte: from, lte: to },
      },
      include: remittanceInclude,
      orderBy: { depositedAt: "asc" },
    });

    const movements = await this.prisma.vaultMovement.findMany({
      where: {
        vaultId: vault.id,
        occurredAt: { gte: from, lte: to },
      },
      orderBy: { occurredAt: "asc" },
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        store: { select: { id: true, code: true, name: true } },
        remittance: { select: { id: true, number: true } },
      },
    });

    const priorMovements = await this.prisma.vaultMovement.findMany({
      where: { vaultId: vault.id, occurredAt: { lt: from } },
      select: { direction: true, amountUsd: true, amountCdf: true },
    });

    let openingUsd = 0;
    let openingCdf = 0;
    for (const m of priorMovements) {
      const usd = Number(m.amountUsd);
      const cdf = Number(m.amountCdf);
      if (m.direction === MovementDirection.IN) {
        openingUsd += usd;
        openingCdf += cdf;
      } else {
        openingUsd -= usd;
        openingCdf -= cdf;
      }
    }
    openingUsd = round2(openingUsd);
    openingCdf = round0(openingCdf);

    const closingUsd = Number(vault.balanceUsd);
    const closingCdf = Number(vault.balanceCdf);

    const remittanceSummaries = remittances.map((row) => {
      const afterExpenses = row.expenses.filter(
        (e) => e.timing === RemittanceExpenseTiming.AFTER_DEPOSIT,
      );
      const afterUsd = round2(
        afterExpenses
          .filter((e) => e.currency === CurrencyCode.USD)
          .reduce((s, e) => s + Number(e.amount), 0),
      );
      const afterCdf = round0(
        afterExpenses
          .filter((e) => e.currency === CurrencyCode.CDF)
          .reduce((s, e) => s + Number(e.amount), 0),
      );

      return {
        id: row.id,
        number: row.number,
        depositedAt: row.depositedAt?.toISOString() ?? null,
        agentName: `${row.agent.firstName} ${row.agent.lastName}`.trim(),
        collectedUsd: Number(row.collectedUsd),
        collectedCdf: Number(row.collectedCdf),
        expensesBeforeUsd: Number(row.expensesBeforeUsd),
        expensesBeforeCdf: Number(row.expensesBeforeCdf),
        depositedUsd: Number(row.depositedUsd),
        depositedCdf: Number(row.depositedCdf),
        expensesAfterUsd: afterUsd,
        expensesAfterCdf: afterCdf,
        lines: row.lines.map((line) => ({
          store: line.store,
          cashRegister: line.cashRegister,
          amountUsd: Number(line.amountUsd),
          amountCdf: Number(line.amountCdf),
          countedUsd: Number(line.countedUsd),
          countedCdf: Number(line.countedCdf),
          varianceNote: line.varianceNote,
        })),
        expenses: row.expenses.map((expense) => ({
          id: expense.id,
          timing: expense.timing,
          category: expense.category,
          amount: Number(expense.amount),
          currency: expense.currency,
          spentAt: expense.spentAt.toISOString(),
          description: expense.description,
        })),
      };
    });

    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      vault: {
        openingBalanceUsd: openingUsd,
        openingBalanceCdf: openingCdf,
        closingBalanceUsd: closingUsd,
        closingBalanceCdf: closingCdf,
      },
      totals: {
        collectedUsd: round2(remittanceSummaries.reduce((s, r) => s + r.collectedUsd, 0)),
        collectedCdf: round0(remittanceSummaries.reduce((s, r) => s + r.collectedCdf, 0)),
        expensesBeforeUsd: round2(remittanceSummaries.reduce((s, r) => s + r.expensesBeforeUsd, 0)),
        expensesBeforeCdf: round0(remittanceSummaries.reduce((s, r) => s + r.expensesBeforeCdf, 0)),
        depositedUsd: round2(remittanceSummaries.reduce((s, r) => s + r.depositedUsd, 0)),
        depositedCdf: round0(remittanceSummaries.reduce((s, r) => s + r.depositedCdf, 0)),
        expensesAfterUsd: round2(remittanceSummaries.reduce((s, r) => s + r.expensesAfterUsd, 0)),
        expensesAfterCdf: round0(remittanceSummaries.reduce((s, r) => s + r.expensesAfterCdf, 0)),
      },
      remittances: remittanceSummaries,
      movements: movements.map((m) => ({
        id: m.id,
        type: m.type,
        direction: m.direction,
        amountUsd: Number(m.amountUsd),
        amountCdf: Number(m.amountCdf),
        occurredAt: m.occurredAt.toISOString(),
        note: m.note,
        reference: m.reference,
        store: m.store,
        remittance: m.remittance,
        createdByName: `${m.createdBy.firstName} ${m.createdBy.lastName}`.trim(),
      })),
    };
  }

  private async ensureVault() {
    const existing = await this.prisma.cashVault.findUnique({
      where: { code: VAULT_CENTRAL_CODE },
    });
    if (existing) return existing;
    return this.prisma.cashVault.create({
      data: {
        code: VAULT_CENTRAL_CODE,
        name: "Coffre-fort central",
        status: ReferentialStatus.ACTIVE,
        balanceUsd: 0,
        balanceCdf: 0,
      },
    });
  }

  private async buildRemittanceLines(
    tx: Prisma.TransactionClient,
    lines: CreateRemittanceDto["lines"],
  ) {
    const result: Array<{
      storeId: string;
      cashRegisterId: string;
      cashSessionId: string;
      countedUsd: number;
      countedCdf: number;
      amountUsd: number;
      amountCdf: number;
      varianceNote: string | null;
    }> = [];

    for (const line of lines) {
      const session = await tx.cashSession.findUnique({
        where: { id: line.cashSessionId },
        include: { cashRegister: true, cashRemittanceLines: { select: { id: true } } },
      });
      if (!session || session.status !== CashSessionStatus.CLOSED) {
        throw new ApiException(VAULT_ERROR.SESSION_NOT_ELIGIBLE, "Session de caisse non éligible au recouvrement.", HttpStatus.BAD_REQUEST,
        );
      }
      if (session.cashRemittanceLines.length > 0) {
        throw new ApiException(VAULT_ERROR.SESSION_ALREADY_REMITTED, "Cette session a déjà été remisée.", HttpStatus.CONFLICT,
        );
      }
      if (session.countedUsd == null || session.countedCdf == null) {
        throw new ApiException(VAULT_ERROR.SESSION_NOT_ELIGIBLE, "La session n'a pas de montants comptés.", HttpStatus.BAD_REQUEST,
        );
      }

      result.push({
        storeId: session.cashRegister.storeId,
        cashRegisterId: session.cashRegisterId,
        cashSessionId: session.id,
        countedUsd: Number(session.countedUsd),
        countedCdf: Number(session.countedCdf),
        amountUsd: line.amountUsd,
        amountCdf: line.amountCdf,
        varianceNote: line.varianceNote?.trim() || null,
      });
    }

    return result;
  }

  private computeRemittanceTotals(
    lines: Array<{ amountUsd: Prisma.Decimal | number; amountCdf: Prisma.Decimal | number }>,
    expenses: Array<{
      timing: RemittanceExpenseTiming;
      amount: Prisma.Decimal | number;
      currency: CurrencyCode;
    }>,
  ) {
    const collectedUsd = round2(lines.reduce((s, l) => s + Number(l.amountUsd), 0));
    const collectedCdf = round0(lines.reduce((s, l) => s + Number(l.amountCdf), 0));
    const before = expenses.filter((e) => e.timing === RemittanceExpenseTiming.BEFORE_DEPOSIT);
    const expensesBeforeUsd = round2(
      before.filter((e) => e.currency === CurrencyCode.USD).reduce((s, e) => s + Number(e.amount), 0),
    );
    const expensesBeforeCdf = round0(
      before.filter((e) => e.currency === CurrencyCode.CDF).reduce((s, e) => s + Number(e.amount), 0),
    );
    return {
      collectedUsd,
      collectedCdf,
      expensesBeforeUsd,
      expensesBeforeCdf,
      depositedUsd: round2(collectedUsd - expensesBeforeUsd),
      depositedCdf: round0(collectedCdf - expensesBeforeCdf),
    };
  }

  private serializeVault(vault: {
    id: string;
    code: string;
    name: string;
    status: ReferentialStatus;
    balanceUsd: Prisma.Decimal;
    balanceCdf: Prisma.Decimal;
    updatedAt: Date;
  }) {
    return {
      id: vault.id,
      code: vault.code,
      name: vault.name,
      status: vault.status,
      balanceUsd: Number(vault.balanceUsd),
      balanceCdf: Number(vault.balanceCdf),
      updatedAt: vault.updatedAt.toISOString(),
    };
  }

  private serializeMovement(row: {
    id: string;
    type: VaultMovementType;
    direction: MovementDirection;
    amountUsd: Prisma.Decimal;
    amountCdf: Prisma.Decimal;
    occurredAt: Date;
    note: string | null;
    reference: string | null;
    createdBy: { id: string; firstName: string; lastName: string };
    store: { id: string; code: string; name: string } | null;
    supplier?: { id: string; name: string } | null;
    remittance: { id: string; number: string } | null;
    consumedBySession?: { id: string } | null;
  }) {
    return {
      id: row.id,
      type: row.type,
      direction: row.direction,
      amountUsd: Number(row.amountUsd),
      amountCdf: Number(row.amountCdf),
      occurredAt: row.occurredAt.toISOString(),
      note: row.note,
      reference: row.reference,
      createdBy: row.createdBy,
      createdByName: `${row.createdBy.firstName} ${row.createdBy.lastName}`.trim(),
      store: row.store,
      supplier: row.supplier ?? null,
      remittance: row.remittance,
      consumedBySessionId: row.consumedBySession?.id ?? null,
    };
  }

  private serializeRemittance(
    row: Prisma.CashRemittanceGetPayload<{ include: typeof remittanceInclude }>,
  ) {
    return {
      id: row.id,
      number: row.number,
      status: row.status,
      note: row.note,
      collectedAt: row.collectedAt?.toISOString() ?? null,
      depositedAt: row.depositedAt?.toISOString() ?? null,
      collectedUsd: Number(row.collectedUsd),
      collectedCdf: Number(row.collectedCdf),
      expensesBeforeUsd: Number(row.expensesBeforeUsd),
      expensesBeforeCdf: Number(row.expensesBeforeCdf),
      depositedUsd: Number(row.depositedUsd),
      depositedCdf: Number(row.depositedCdf),
      createdAt: row.createdAt.toISOString(),
      agent: row.agent,
      agentName: `${row.agent.firstName} ${row.agent.lastName}`.trim(),
      depositedBy: row.depositedBy,
      lines: row.lines.map((line) => ({
        id: line.id,
        store: line.store,
        cashRegister: line.cashRegister,
        cashSession: {
          id: line.cashSession.id,
          openedAt: line.cashSession.openedAt.toISOString(),
          closedAt: line.cashSession.closedAt?.toISOString() ?? null,
          openingFloatUsd: Number(line.cashSession.openingFloatUsd),
          openingFloatCdf: Number(line.cashSession.openingFloatCdf),
          expectedUsd: nullableNumber(line.cashSession.expectedUsd),
          expectedCdf: nullableNumber(line.cashSession.expectedCdf),
          varianceUsd: nullableNumber(line.cashSession.varianceUsd),
          varianceCdf: nullableNumber(line.cashSession.varianceCdf),
          openedByName: personName(line.cashSession.openedBy),
          // La caissière qui a clôturé la session remet les fonds ; à défaut, celle qui l'a ouverte.
          cashierName: personName(line.cashSession.closedBy ?? line.cashSession.openedBy),
        },
        countedUsd: Number(line.countedUsd),
        countedCdf: Number(line.countedCdf),
        amountUsd: Number(line.amountUsd),
        amountCdf: Number(line.amountCdf),
        varianceNote: line.varianceNote,
      })),
      expenses: row.expenses.map((expense) => ({
        id: expense.id,
        timing: expense.timing,
        category: expense.category,
        amount: Number(expense.amount),
        currency: expense.currency,
        spentAt: expense.spentAt.toISOString(),
        description: expense.description,
        createdByName: `${expense.createdBy.firstName} ${expense.createdBy.lastName}`.trim(),
        movementId: expense.movement?.id ?? null,
      })),
    };
  }
}

function resolveBiweeklyRange(from?: string, to?: string): { from: Date; to: Date } {
  if (from && to) {
    const start = new Date(from);
    const end = new Date(to);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
      throw new ApiException(VAULT_ERROR.DATE_RANGE_INVALID, "Période invalide.", HttpStatus.BAD_REQUEST,
      );
    }
    return { from: start, to: end };
  }
  const end = to ? new Date(to) : new Date();
  const start = from ? new Date(from) : new Date(end.getTime() - 14 * 24 * 60 * 60 * 1000);
  return { from: start, to: end };
}

function remittanceExpenseCategoryLabel(code: string): string {
  switch (code) {
    case "TRANSPORT":
      return "Transport";
    case "FUEL":
      return "Carburant";
    case "SECURITY":
      return "Sécurité";
    case "MEALS":
      return "Repas";
    case "COMMISSION":
      return "Commission";
    case "OTHER":
      return "Autre";
    default:
      return code;
  }
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function round0(value: number): number {
  return Math.round(value);
}

function nullableNumber(value: Prisma.Decimal | null): number | null {
  return value === null ? null : Number(value);
}

function personName(person: { firstName: string; lastName: string } | null): string {
  return person ? `${person.firstName} ${person.lastName}`.trim() : "";
}

/** Jour civil du serveur (même règle que le rapport du jour de la caisse). */
function serverDayBounds(reference: Date): { start: Date; end: Date } {
  const start = new Date(reference);
  start.setHours(0, 0, 0, 0);
  const end = new Date(reference);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}
