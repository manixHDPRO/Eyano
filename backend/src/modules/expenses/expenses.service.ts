import { HttpStatus, Injectable } from "@nestjs/common";
import {
  CashSessionStatus,
  CurrencyCode,
  DocumentSequenceCode,
  ExchangeRateType,
  ExpenseStatus,
  Prisma,
  ReferentialStatus,
  ScopeType,
} from "@prisma/client";
import { AccessService } from "../../common/access/access.service";
import {
  accessContextFromActor,
  resolveStoreIdsForList,
  toStoreIdWhere,
} from "../../common/access/store-scope.util";
import { computeCashSessionLedger } from "../../common/cash-session/cash-session-ledger.util";
import { convertCdfToUsd, moneyString } from "../../common/money";
import { DocumentSequenceService } from "../../common/sequences/document-sequence.service";
import { ApiException } from "../../common/exceptions/api.exception";
import type { RequestMeta } from "../../common/http/request-meta";
import type { AuthUser } from "../../common/types/auth-user";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditLogsService } from "../audit-logs/audit-logs.service";
import type { CreateExpenseDto } from "./dto/create-expense.dto";
import type { CreatePosExpenseDto } from "./dto/create-pos-expense.dto";
import type { ListExpensesQueryDto } from "./dto/list-expenses.query.dto";
import type { UpdateExpenseDto } from "./dto/update-expense.dto";
import { ExpenseNotificationsService } from "./expense-notifications.service";
import { ExpenseReceiptsService, expenseReceiptDownloadPath } from "./expense-receipts.service";
import {
  EXPENSE_AUDIT,
  EXPENSE_AUDIT_ENTITY,
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_ERROR,
  POS_CASHIER_EXPENSE_CATEGORIES,
  type ExpenseCategoryCode,
  type PosCashierExpenseCategory,
} from "./expenses.constants";

const placeSelect = { id: true, code: true, name: true, city: true } as const;
const personSelect = { firstName: true, lastName: true } as const;

export type ExpenseLocationOption =
  | { scopeType: typeof ScopeType.WAREHOUSE; warehouse: { id: string; code: string; name: string } }
  | {
      scopeType: typeof ScopeType.STORE;
      store: { id: string; code: string; name: string; city: string | null };
      openSession: { id: string; cashRegisterId: string; cashRegisterCode: string } | null;
    };

export type ExpenseListItem = {
  id: string;
  reference: string;
  status: ExpenseStatus;
  category: ExpenseCategoryCode;
  amount: number;
  currency: CurrencyCode;
  amountUsdEquivalent: number;
  spentAt: string;
  description: string | null;
  receiptUrl: string | null;
  fromCashDrawer: boolean;
  scopeType: ScopeType;
  store: { id: string; code: string; name: string; city: string | null } | null;
  warehouse: { id: string; code: string; name: string } | null;
  cashRegister: { id: string; code: string; name: string } | null;
  createdByName: string;
  cashierConfirmedAt: string | null;
  cashierConfirmedByName: string | null;
  cashSessionId: string | null;
  createdAt: string;
  /** Vrai le jour de l'enregistrement tant que la session de caisse liée reste ouverte. */
  editable: boolean;
};

export type ExpenseDetail = ExpenseListItem & {
  updatedAt: string;
};

/** Raison pour laquelle une dépense ne peut plus être modifiée ni supprimée. */
export type ExpenseModificationBlock = "STATUS" | "WINDOW" | "SESSION";

/**
 * Une dépense se corrige ou se supprime uniquement le jour de son enregistrement
 * (jour calendaire du serveur), et jamais une fois la session de caisse liée clôturée.
 */
export function expenseModificationBlock(
  input: { status: ExpenseStatus; createdAt: Date; cashSessionStatus: CashSessionStatus | null },
  now: Date = new Date(),
): ExpenseModificationBlock | null {
  if (input.status === ExpenseStatus.CANCELLED) {
    return "STATUS";
  }
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);
  if (input.createdAt < dayStart || input.createdAt >= dayEnd) {
    return "WINDOW";
  }
  if (input.cashSessionStatus !== null && input.cashSessionStatus !== CashSessionStatus.OPEN) {
    return "SESSION";
  }
  return null;
}

export type ExpensesSummary = {
  todayCount: number;
  todayAmountUsd: number;
  monthAmountUsd: number;
  drawerTodayUsd: number;
  pendingCashierToday: number;
  decaissementRate: number | null;
};

export type PosSessionExpenses = {
  cashierExpensesEnabled: boolean;
  sessionOpen: boolean;
  /** Espèces : dépenses déjà imputées et solde théorique restant dans le tiroir. */
  drawer: { expensesUsd: number; expensesCdf: number; availableUsd: number; availableCdf: number };
  categories: Array<{ code: PosCashierExpenseCategory; label: string }>;
  items: ExpenseListItem[];
};

export type DashboardTodayExpenses = {
  summary: {
    count: number;
    amountUsd: number;
    drawerUsd: number;
    pendingCashier: number;
  };
  items: ExpenseListItem[];
};

const registerSelect = { id: true, code: true, name: true, storeId: true } as const;

const expenseInclude = {
  store: { select: placeSelect },
  warehouse: { select: { id: true, code: true, name: true } },
  cashRegister: { select: registerSelect },
  createdBy: { select: personSelect },
  cashierConfirmedBy: { select: personSelect },
  cashSession: { select: { status: true } },
} satisfies Prisma.ExpenseInclude;

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly sequences: DocumentSequenceService,
    private readonly audit: AuditLogsService,
    private readonly receipts: ExpenseReceiptsService,
    private readonly notifications: ExpenseNotificationsService,
  ) {}

  categories(): { items: Array<{ code: ExpenseCategoryCode; label: string }> } {
    return {
      items: EXPENSE_CATEGORIES.map((code) => ({ code, label: EXPENSE_CATEGORY_LABELS[code] })),
    };
  }

  async locations(actor: AuthUser): Promise<{ items: ExpenseLocationOption[] }> {
    const context = await this.access.loadContext(actor.id);
    const items: ExpenseLocationOption[] = [];

    const openSessions = await this.prisma.cashSession.findMany({
      where: { status: CashSessionStatus.OPEN },
      include: {
        cashRegister: { select: { id: true, code: true, storeId: true } },
      },
    });
    const openSessionByStore = new Map(
      openSessions.map((session) => [
        session.cashRegister.storeId,
        {
          id: session.id,
          cashRegisterId: session.cashRegisterId,
          cashRegisterCode: session.cashRegister.code,
        },
      ]),
    );

    if (context.isGlobalScope || actor.role.code === "WAREHOUSE_MANAGER") {
      const warehouses = await this.prisma.warehouse.findMany({
        where: { status: ReferentialStatus.ACTIVE },
        orderBy: [{ code: "asc" }],
        select: { id: true, code: true, name: true },
      });
      for (const warehouse of warehouses) {
        items.push({ scopeType: ScopeType.WAREHOUSE, warehouse });
      }
    }

    const storeIds = context.isGlobalScope
      ? (
          await this.prisma.store.findMany({
            where: { status: ReferentialStatus.ACTIVE },
            select: { id: true },
          })
        ).map((row) => row.id)
      : actor.stores.map((store) => store.id);

    if (storeIds.length) {
      const stores = await this.prisma.store.findMany({
        where: { id: { in: storeIds }, status: ReferentialStatus.ACTIVE },
        orderBy: [{ code: "asc" }],
        select: placeSelect,
      });
      for (const store of stores) {
        items.push({
          scopeType: ScopeType.STORE,
          store,
          openSession: openSessionByStore.get(store.id) ?? null,
        });
      }
    }

    return { items };
  }

  async todayForDashboard(actor: AuthUser): Promise<DashboardTodayExpenses> {
    const decRate = await this.loadDecaissementRate();
    const since = startOfToday();
    const baseWhere = await this.buildScopeFilter(actor, {});
    const todayWhere: Prisma.ExpenseWhereInput = {
      ...baseWhere,
      spentAt: { gte: since },
      status: { not: ExpenseStatus.CANCELLED },
    };
    const drawerTodayWhere: Prisma.ExpenseWhereInput = {
      ...todayWhere,
      status: ExpenseStatus.CONFIRMED,
      cashSessionId: { not: null },
    };
    const pendingTodayWhere: Prisma.ExpenseWhereInput = {
      ...todayWhere,
      status: ExpenseStatus.PENDING_CASHIER_CONFIRMATION,
    };

    const [todayRows, drawerRows, pendingToday, listRows] = await Promise.all([
      this.prisma.expense.findMany({ where: todayWhere, select: { amount: true, currency: true } }),
      this.prisma.expense.findMany({ where: drawerTodayWhere, select: { amount: true, currency: true } }),
      this.prisma.expense.count({ where: pendingTodayWhere }),
      this.prisma.expense.findMany({
        where: todayWhere,
        orderBy: [{ spentAt: "desc" }],
        take: 24,
        include: expenseInclude,
      }),
    ]);

    return {
      summary: {
        count: todayRows.length,
        amountUsd: Number(sumUsdEquivalent(todayRows, decRate).toFixed(2)),
        drawerUsd: Number(sumUsdEquivalent(drawerRows, decRate).toFixed(2)),
        pendingCashier: pendingToday,
      },
      items: listRows.map((row) => toListItem(row, decRate)),
    };
  }

  async summary(actor: AuthUser, storeId?: string): Promise<ExpensesSummary> {
    const decRate = await this.loadDecaissementRate();
    const since = startOfToday();
    const monthStart = startOfMonth();

    const baseWhere = await this.buildScopeFilter(actor, { storeId });
    const todayWhere: Prisma.ExpenseWhereInput = {
      ...baseWhere,
      spentAt: { gte: since },
    };
    const monthWhere: Prisma.ExpenseWhereInput = {
      ...baseWhere,
      spentAt: { gte: monthStart },
    };
    const drawerTodayWhere: Prisma.ExpenseWhereInput = {
      ...todayWhere,
      status: ExpenseStatus.CONFIRMED,
      cashSessionId: { not: null },
    };
    const pendingTodayWhere: Prisma.ExpenseWhereInput = {
      ...todayWhere,
      status: ExpenseStatus.PENDING_CASHIER_CONFIRMATION,
    };

    const [todayRows, monthRows, drawerRows, pendingToday] = await Promise.all([
      this.prisma.expense.findMany({ where: todayWhere, select: { amount: true, currency: true } }),
      this.prisma.expense.findMany({ where: monthWhere, select: { amount: true, currency: true } }),
      this.prisma.expense.findMany({ where: drawerTodayWhere, select: { amount: true, currency: true } }),
      this.prisma.expense.count({ where: pendingTodayWhere }),
    ]);

    return {
      todayCount: todayRows.length,
      todayAmountUsd: sumUsdEquivalent(todayRows, decRate),
      monthAmountUsd: sumUsdEquivalent(monthRows, decRate),
      drawerTodayUsd: sumUsdEquivalent(drawerRows, decRate),
      pendingCashierToday: pendingToday,
      decaissementRate: decRate,
    };
  }

  async listPendingCashierConfirmation(
    actor: AuthUser,
    storeId: string,
    cashRegisterId?: string,
  ): Promise<{ items: ExpenseListItem[] }> {
    this.assertStoreScope(actor, storeId);
    const where: Prisma.ExpenseWhereInput = {
      storeId,
      status: ExpenseStatus.PENDING_CASHIER_CONFIRMATION,
    };
    if (cashRegisterId) {
      where.cashRegisterId = cashRegisterId;
    }

    const decRate = await this.loadDecaissementRate();
    const rows = await this.prisma.expense.findMany({
      where,
      orderBy: [{ createdAt: "asc" }],
      take: 50,
      include: expenseInclude,
    });
    return { items: rows.map((row) => toListItem(row, decRate)) };
  }

  async confirmCashier(actor: AuthUser, id: string, meta: RequestMeta): Promise<ExpenseDetail> {
    const context = await this.access.loadContext(actor.id);
    if (!this.access.hasPermission(context, "cash.session")) {
      throw forbiddenConfirm();
    }

    const expense = await this.prisma.expense.findUnique({
      where: { id },
      include: { cashRegister: { select: registerSelect } },
    });
    if (!expense) {
      throw notFound();
    }
    if (expense.status !== ExpenseStatus.PENDING_CASHIER_CONFIRMATION) {
      throw invalidStatus("Seule une dépense en attente peut être confirmée par la caisse.");
    }
    if (!expense.storeId || !expense.cashRegisterId) {
      throw invalidStatus("Dépense invalide pour confirmation caisse.");
    }
    this.assertStoreScope(actor, expense.storeId);

    const openSession = await this.prisma.cashSession.findFirst({
      where: {
        cashRegisterId: expense.cashRegisterId,
        status: CashSessionStatus.OPEN,
      },
      select: { id: true },
    });
    if (!openSession) {
      throw sessionNotOpen();
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.expense.update({
        where: { id },
        data: {
          status: ExpenseStatus.CONFIRMED,
          cashSessionId: openSession.id,
          cashierConfirmedAt: new Date(),
          cashierConfirmedById: actor.id,
        },
      });
      await tx.notification.updateMany({
        where: {
          entityType: "Expense",
          entityId: id,
          storeId: expense.storeId,
          readAt: null,
        },
        data: { readAt: new Date(), readById: actor.id },
      });
      await this.audit.write(
        {
          actorId: actor.id,
          action: EXPENSE_AUDIT.CASHIER_CONFIRMED,
          entityType: EXPENSE_AUDIT_ENTITY,
          entityId: id,
          storeId: expense.storeId,
          newValue: { cashSessionId: openSession.id, reference: expense.reference },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });

    return this.findOne(actor, id);
  }

  async list(actor: AuthUser, query: ListExpensesQueryDto) {
    const decRate = await this.loadDecaissementRate();
    const where = await this.buildWhere(actor, query);
    const skip = (query.page - 1) * query.pageSize;

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.expense.findMany({
        where,
        skip,
        take: query.pageSize,
        orderBy: [{ spentAt: "desc" }],
        include: expenseInclude,
      }),
      this.prisma.expense.count({ where }),
    ]);

    return {
      items: rows.map((row) => toListItem(row, decRate)),
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  }

  async findOne(actor: AuthUser, id: string): Promise<ExpenseDetail> {
    const decRate = await this.loadDecaissementRate();
    const row = await this.prisma.expense.findUnique({
      where: { id },
      include: expenseInclude,
    });
    if (!row) {
      throw notFound();
    }
    await this.assertCanAccess(actor, row.storeId, row.warehouseId);
    return {
      ...toListItem(row, decRate),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async create(actor: AuthUser, dto: CreateExpenseDto, meta: RequestMeta): Promise<ExpenseDetail> {
    if (actor.role.code === "CASHIER") {
      throw createForbidden();
    }
    if (!EXPENSE_CATEGORIES.includes(dto.category)) {
      throw categoryInvalid();
    }
    if (!Number.isFinite(dto.amount) || dto.amount <= 0) {
      throw amountInvalid();
    }

    const storeId = dto.scopeType === ScopeType.STORE ? dto.storeId! : null;
    const warehouseId = dto.scopeType === ScopeType.WAREHOUSE ? dto.warehouseId! : null;
    if (!storeId && !warehouseId) {
      throw locationRequired();
    }

    await this.assertCanAccess(actor, storeId, warehouseId);
    await this.assertLocationActive(storeId, warehouseId);

    const drawer = Boolean(dto.fromCashDrawer);
    let status: ExpenseStatus = ExpenseStatus.CONFIRMED;
    let cashSessionId: string | null = null;
    let cashRegisterId: string | null = null;
    let registerLabel: string | null = null;

    if (drawer) {
      if (!storeId) {
        throw drawerRequiresStore();
      }
      if (!dto.cashRegisterId) {
        throw registerRequired();
      }
      const register = await this.prisma.cashRegister.findFirst({
        where: { id: dto.cashRegisterId, storeId, status: ReferentialStatus.ACTIVE },
        select: registerSelect,
      });
      if (!register) {
        throw registerStoreMismatch();
      }
      cashRegisterId = register.id;
      registerLabel = `${register.code} · ${register.name}`;
      status = ExpenseStatus.PENDING_CASHIER_CONFIRMATION;
    }

    const spentAt = dto.spentAt ? new Date(dto.spentAt) : new Date();
    if (Number.isNaN(spentAt.getTime())) {
      throw amountInvalid();
    }

    const amountFormatted = moneyString(dto.amount, dto.currency === CurrencyCode.CDF ? 0 : 2);
    const createdByName = `${actor.firstName} ${actor.lastName}`.trim();

    const createdId = await this.prisma.$transaction(async (tx) => {
      const reference = await this.sequences.nextReference(DocumentSequenceCode.EXPENSE, tx);
      const expense = await tx.expense.create({
        data: {
          reference,
          status,
          category: dto.category,
          amount: amountFormatted,
          currency: dto.currency,
          storeId,
          warehouseId,
          cashRegisterId,
          cashSessionId,
          spentAt,
          createdById: actor.id,
          description: trimNullable(dto.description),
        },
      });

      await this.audit.write(
        {
          actorId: actor.id,
          action: EXPENSE_AUDIT.CREATED,
          entityType: EXPENSE_AUDIT_ENTITY,
          entityId: expense.id,
          storeId,
          newValue: {
            reference,
            amount: amountFormatted,
            currency: dto.currency,
            category: dto.category,
            fromCashDrawer: drawer,
            status,
          },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );

      if (status === ExpenseStatus.PENDING_CASHIER_CONFIRMATION && storeId && registerLabel) {
        const amountLabel =
          dto.currency === CurrencyCode.CDF ? `${amountFormatted} CDF` : `${amountFormatted} USD`;
        await this.notifications.notifyDrawerPending(tx, {
          expenseId: expense.id,
          reference,
          storeId,
          registerLabel,
          amountLabel,
          createdByName,
        });
      }

      return expense.id;
    });

    return this.findOne(actor, createdId);
  }

  /** Dépenses imputées au tiroir d'une session (saisies en caisse ou confirmées par la caissière). */
  async listForPosSession(actor: AuthUser, cashSessionId: string): Promise<PosSessionExpenses> {
    const session = await this.prisma.cashSession.findUnique({
      where: { id: cashSessionId },
      select: {
        id: true,
        status: true,
        openingFloatUsd: true,
        openingFloatCdf: true,
        cashRegister: { select: { storeId: true, store: { select: { cashierExpensesEnabled: true } } } },
      },
    });
    if (!session) {
      throw sessionNotOpen();
    }
    this.assertStoreScope(actor, session.cashRegister.storeId);

    const [decRate, rows, ledger] = await Promise.all([
      this.loadDecaissementRate(),
      this.prisma.expense.findMany({
        where: { cashSessionId, status: ExpenseStatus.CONFIRMED },
        orderBy: [{ spentAt: "desc" }],
        take: 100,
        include: expenseInclude,
      }),
      computeCashSessionLedger(
        this.prisma,
        session.id,
        Number(session.openingFloatUsd),
        Number(session.openingFloatCdf),
      ),
    ]);

    return {
      cashierExpensesEnabled: session.cashRegister.store.cashierExpensesEnabled,
      sessionOpen: session.status === CashSessionStatus.OPEN,
      drawer: {
        expensesUsd: ledger.expensesUsd,
        expensesCdf: ledger.expensesCdf,
        availableUsd: ledger.theoreticalBalanceUsd,
        availableCdf: ledger.theoreticalBalanceCdf,
      },
      categories: POS_CASHIER_EXPENSE_CATEGORIES.map((code) => ({ code, label: EXPENSE_CATEGORY_LABELS[code] })),
      items: rows.map((row) => toListItem(row, decRate)),
    };
  }

  /**
   * Dépense courante saisie par la caissière (transport des agents, sachets, poubelle…).
   * Réservée aux boutiques qui l'autorisent ; ailleurs, l'administration saisit la dépense
   * et la caissière la confirme. Payée par le tiroir : confirmée d'office sur la session.
   */
  async createFromPos(actor: AuthUser, dto: CreatePosExpenseDto, meta: RequestMeta): Promise<ExpenseDetail> {
    if (!POS_CASHIER_EXPENSE_CATEGORIES.includes(dto.category)) {
      throw categoryInvalid();
    }
    if (!Number.isFinite(dto.amount) || dto.amount <= 0) {
      throw amountInvalid();
    }
    const description = trimNullable(dto.description);
    if (dto.category === "OTHER" && (!description || description.length < 3)) {
      throw new ApiException(
        EXPENSE_ERROR.DESCRIPTION_REQUIRED,
        "Pour « Autres dépenses », précisez le motif.",
        HttpStatus.BAD_REQUEST,
      );
    }

    const amountFormatted = moneyString(dto.amount, dto.currency === CurrencyCode.CDF ? 0 : 2);

    const createdId = await this.prisma.$transaction(async (tx) => {
      // Verrou sur la session : deux saisies simultanées ne peuvent pas vider le tiroir deux fois.
      await tx.$queryRaw`SELECT id FROM cash_sessions WHERE id = ${dto.cashSessionId}::uuid FOR UPDATE`;
      const session = await tx.cashSession.findUnique({
        where: { id: dto.cashSessionId },
        include: {
          cashRegister: {
            select: {
              id: true,
              storeId: true,
              status: true,
              store: { select: { status: true, cashierExpensesEnabled: true } },
            },
          },
        },
      });
      if (
        !session ||
        session.status !== CashSessionStatus.OPEN ||
        session.cashRegister.status !== ReferentialStatus.ACTIVE
      ) {
        throw sessionNotOpen();
      }
      const storeId = session.cashRegister.storeId;
      this.assertStoreScope(actor, storeId);
      if (session.cashRegister.store.status !== ReferentialStatus.ACTIVE) {
        throw storeInactive();
      }
      if (!session.cashRegister.store.cashierExpensesEnabled) {
        throw new ApiException(
          EXPENSE_ERROR.CASHIER_EXPENSES_DISABLED,
          "Dans cette boutique, les dépenses sont saisies par l’administration.",
          HttpStatus.FORBIDDEN,
        );
      }

      const ledger = await computeCashSessionLedger(
        tx as unknown as Parameters<typeof computeCashSessionLedger>[0],
        session.id,
        Number(session.openingFloatUsd),
        Number(session.openingFloatCdf),
      );
      const available = dto.currency === CurrencyCode.CDF ? ledger.theoreticalBalanceCdf : ledger.theoreticalBalanceUsd;
      if (Number(amountFormatted) > available + 1e-9) {
        throw drawerInsufficient(dto.currency);
      }

      const now = new Date();
      const reference = await this.sequences.nextReference(DocumentSequenceCode.EXPENSE, tx);
      const expense = await tx.expense.create({
        data: {
          reference,
          status: ExpenseStatus.CONFIRMED,
          category: dto.category,
          amount: amountFormatted,
          currency: dto.currency,
          storeId,
          cashRegisterId: session.cashRegister.id,
          cashSessionId: session.id,
          spentAt: now,
          createdById: actor.id,
          cashierConfirmedAt: now,
          cashierConfirmedById: actor.id,
          description,
        },
      });

      await this.audit.write(
        {
          actorId: actor.id,
          action: EXPENSE_AUDIT.CREATED,
          entityType: EXPENSE_AUDIT_ENTITY,
          entityId: expense.id,
          storeId,
          newValue: {
            reference,
            amount: amountFormatted,
            currency: dto.currency,
            category: dto.category,
            fromCashDrawer: true,
            source: "POS",
            cashSessionId: session.id,
            status: ExpenseStatus.CONFIRMED,
          },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return expense.id;
    });

    return this.findOne(actor, createdId);
  }

  /** Correction le jour même : catégorie, montant, devise et description. */
  async update(actor: AuthUser, id: string, dto: UpdateExpenseDto, meta: RequestMeta): Promise<ExpenseDetail> {
    this.assertCanModify(actor);
    if (!EXPENSE_CATEGORIES.includes(dto.category)) {
      throw categoryInvalid();
    }
    if (!Number.isFinite(dto.amount) || dto.amount <= 0) {
      throw amountInvalid();
    }
    const amountFormatted = moneyString(dto.amount, dto.currency === CurrencyCode.CDF ? 0 : 2);
    const description = trimNullable(dto.description);

    await this.prisma.$transaction(async (tx) => {
      const { row, session } = await this.loadForModification(tx, actor, id);

      // Dépense déjà sortie du tiroir : le nouveau montant doit rester couvert par les espèces de la session.
      if (row.status === ExpenseStatus.CONFIRMED && session) {
        const ledger = await computeCashSessionLedger(
          tx as unknown as Parameters<typeof computeCashSessionLedger>[0],
          session.id,
          Number(session.openingFloatUsd),
          Number(session.openingFloatCdf),
        );
        const balance = dto.currency === CurrencyCode.CDF ? ledger.theoreticalBalanceCdf : ledger.theoreticalBalanceUsd;
        const available = balance + (row.currency === dto.currency ? Number(row.amount) : 0);
        if (Number(amountFormatted) > available + 1e-9) {
          throw drawerInsufficient(dto.currency);
        }
      }

      await tx.expense.update({
        where: { id },
        data: { category: dto.category, amount: amountFormatted, currency: dto.currency, description },
      });

      // Alerte caisse encore en attente : elle doit annoncer le bon montant.
      if (row.status === ExpenseStatus.PENDING_CASHIER_CONFIRMATION && row.storeId && row.cashRegister) {
        await tx.notification.deleteMany({ where: { entityType: "Expense", entityId: id, readAt: null } });
        await this.notifications.notifyDrawerPending(tx, {
          expenseId: id,
          reference: row.reference,
          storeId: row.storeId,
          registerLabel: `${row.cashRegister.code} · ${row.cashRegister.name}`,
          amountLabel: `${amountFormatted} ${dto.currency}`,
          createdByName: `${row.createdBy.firstName} ${row.createdBy.lastName}`.trim(),
        });
      }

      await this.audit.write(
        {
          actorId: actor.id,
          action: EXPENSE_AUDIT.UPDATED,
          entityType: EXPENSE_AUDIT_ENTITY,
          entityId: id,
          storeId: row.storeId,
          oldValue: modificationSnapshot(row),
          newValue: {
            reference: row.reference,
            category: dto.category,
            amount: amountFormatted,
            currency: dto.currency,
            description,
          },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });

    return this.findOne(actor, id);
  }

  /** Suppression le jour même. La trace complète reste dans le journal d'audit. */
  async remove(actor: AuthUser, id: string, meta: RequestMeta): Promise<{ id: string; reference: string }> {
    this.assertCanModify(actor);

    const removed = await this.prisma.$transaction(async (tx) => {
      const { row } = await this.loadForModification(tx, actor, id);
      await tx.notification.deleteMany({ where: { entityType: "Expense", entityId: id } });
      await tx.expense.delete({ where: { id } });
      await this.audit.write(
        {
          actorId: actor.id,
          action: EXPENSE_AUDIT.DELETED,
          entityType: EXPENSE_AUDIT_ENTITY,
          entityId: id,
          storeId: row.storeId,
          oldValue: {
            ...modificationSnapshot(row),
            status: row.status,
            cashSessionId: row.cashSessionId,
            hadReceipt: Boolean(row.receiptPath),
          },
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
        tx,
      );
      return { reference: row.reference, receiptPath: row.receiptPath };
    });

    await this.receipts.remove(removed.receiptPath);
    return { id, reference: removed.reference };
  }

  async loadReceiptFile(
    actor: AuthUser,
    id: string,
  ): Promise<{ buffer: Buffer; mime: string; filename: string }> {
    const row = await this.prisma.expense.findUnique({
      where: { id },
      select: {
        id: true,
        reference: true,
        receiptPath: true,
        storeId: true,
        warehouseId: true,
      },
    });
    if (!row) {
      throw notFound();
    }
    await this.assertCanAccess(actor, row.storeId, row.warehouseId);
    if (!row.receiptPath) {
      throw notFound();
    }
    const { buffer, mime } = await this.receipts.read(row.receiptPath);
    const dot = row.receiptPath.lastIndexOf(".");
    const extension = dot >= 0 ? row.receiptPath.slice(dot) : "";
    return {
      buffer,
      mime,
      filename: `${row.reference}${extension}`,
    };
  }

  async attachReceipt(actor: AuthUser, id: string, file: Express.Multer.File, meta: RequestMeta): Promise<ExpenseDetail> {
    const row = await this.prisma.expense.findUnique({ where: { id } });
    if (!row) {
      throw notFound();
    }
    await this.assertCanAccess(actor, row.storeId, row.warehouseId);

    const relative = await this.receipts.store(id, file, row.receiptPath);
    await this.prisma.expense.update({
      where: { id },
      data: { receiptPath: relative },
    });

    await this.audit.write({
      actorId: actor.id,
      action: EXPENSE_AUDIT.RECEIPT_UPDATED,
      entityType: EXPENSE_AUDIT_ENTITY,
      entityId: id,
      storeId: row.storeId,
      newValue: { receiptPath: relative },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return this.findOne(actor, id);
  }

  private assertCanModify(actor: AuthUser): void {
    if (actor.role.code === "CASHIER") {
      throw new ApiException(
        EXPENSE_ERROR.EDIT_FORBIDDEN,
        "La modification des dépenses est réservée à l’administration ou à la comptabilité.",
        HttpStatus.FORBIDDEN,
      );
    }
  }

  /** Verrouille la dépense (et sa session de caisse), puis vérifie qu'elle est encore modifiable. */
  private async loadForModification(tx: Prisma.TransactionClient, actor: AuthUser, id: string) {
    await tx.$queryRaw`SELECT id FROM expenses WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.expense.findUnique({
      where: { id },
      include: {
        cashRegister: { select: registerSelect },
        createdBy: { select: personSelect },
      },
    });
    if (!row) {
      throw notFound();
    }
    await this.assertCanAccess(actor, row.storeId, row.warehouseId);

    let session: { id: string; status: CashSessionStatus; openingFloatUsd: Prisma.Decimal; openingFloatCdf: Prisma.Decimal } | null =
      null;
    if (row.cashSessionId) {
      await tx.$queryRaw`SELECT id FROM cash_sessions WHERE id = ${row.cashSessionId}::uuid FOR UPDATE`;
      session = await tx.cashSession.findUnique({
        where: { id: row.cashSessionId },
        select: { id: true, status: true, openingFloatUsd: true, openingFloatCdf: true },
      });
    }

    const block = expenseModificationBlock({
      status: row.status,
      createdAt: row.createdAt,
      cashSessionStatus: session?.status ?? null,
    });
    if (block === "STATUS") {
      throw invalidStatus("Cette dépense est annulée : elle ne peut plus être modifiée.");
    }
    if (block === "WINDOW") {
      throw new ApiException(
        EXPENSE_ERROR.EDIT_WINDOW_CLOSED,
        "Une dépense ne peut être modifiée ou supprimée que le jour de son enregistrement.",
        HttpStatus.CONFLICT,
      );
    }
    if (block === "SESSION") {
      throw new ApiException(
        EXPENSE_ERROR.EDIT_SESSION_CLOSED,
        "La session de caisse de cette dépense est clôturée : elle ne peut plus être modifiée.",
        HttpStatus.CONFLICT,
      );
    }
    return { row, session: session?.status === CashSessionStatus.OPEN ? session : null };
  }

  private assertStoreScope(actor: AuthUser, storeId: string): void {
    const context = accessContextFromActor(actor);
    resolveStoreIdsForList(context, storeId);
  }

  private async buildWhere(actor: AuthUser, query: ListExpensesQueryDto): Promise<Prisma.ExpenseWhereInput> {
    const scope = await this.buildScopeFilter(actor, {
      storeId: query.storeId,
      warehouseId: query.warehouseId,
      scopeType: query.scopeType,
    });

    const where: Prisma.ExpenseWhereInput = { ...scope };

    if (query.currency) {
      where.currency = query.currency;
    }
    if (query.category) {
      where.category = query.category;
    }
    if (query.status) {
      where.status = query.status;
    }
    if (query.fromCashDrawer === true) {
      where.OR = [
        { cashSessionId: { not: null } },
        { status: ExpenseStatus.PENDING_CASHIER_CONFIRMATION, cashRegisterId: { not: null } },
      ];
    } else if (query.fromCashDrawer === false) {
      where.AND = [{ cashSessionId: null }, { status: { not: ExpenseStatus.PENDING_CASHIER_CONFIRMATION } }];
    }

    const spentFrom = query.spentFrom ? new Date(query.spentFrom) : null;
    const spentTo = query.spentTo ? new Date(query.spentTo) : null;
    if (spentFrom || spentTo) {
      where.spentAt = {};
      if (spentFrom && !Number.isNaN(spentFrom.getTime())) {
        where.spentAt.gte = spentFrom;
      }
      if (spentTo && !Number.isNaN(spentTo.getTime())) {
        where.spentAt.lte = spentTo;
      }
    }

    const search = query.search?.trim();
    if (search) {
      where.OR = [
        { reference: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
        { category: { contains: search, mode: "insensitive" } },
        { store: { name: { contains: search, mode: "insensitive" } } },
        { warehouse: { name: { contains: search, mode: "insensitive" } } },
      ];
    }

    return where;
  }

  private async buildScopeFilter(
    actor: AuthUser,
    filter: { storeId?: string; warehouseId?: string; scopeType?: ScopeType },
  ): Promise<Prisma.ExpenseWhereInput> {
    const context = accessContextFromActor(actor);

    if (filter.storeId) {
      const resolution = resolveStoreIdsForList(context, filter.storeId);
      return toStoreIdWhere(resolution);
    }

    if (filter.warehouseId) {
      if (!context.isGlobalScope && actor.role.code !== "WAREHOUSE_MANAGER") {
        return { id: { in: [] } };
      }
      return { warehouseId: filter.warehouseId };
    }

    if (filter.scopeType === ScopeType.STORE) {
      if (context.isGlobalScope) {
        return { storeId: { not: null } };
      }
      return this.storeScopeWhereForActor(actor, context);
    }

    if (filter.scopeType === ScopeType.WAREHOUSE) {
      if (context.isGlobalScope || actor.role.code === "WAREHOUSE_MANAGER") {
        return { warehouseId: { not: null } };
      }
      return { id: { in: [] } };
    }

    if (context.isGlobalScope) {
      return {};
    }

    const clauses: Prisma.ExpenseWhereInput[] = [];
    const storeWhere = this.tryStoreScopeWhere(context);
    if (storeWhere) {
      clauses.push(storeWhere);
    }
    if (actor.role.code === "WAREHOUSE_MANAGER") {
      clauses.push({ warehouseId: { not: null } });
    }
    if (!clauses.length) {
      return { id: { in: [] } };
    }
    return clauses.length === 1 ? clauses[0]! : { OR: clauses };
  }

  private storeScopeWhereForActor(
    actor: AuthUser,
    context = accessContextFromActor(actor),
  ): Prisma.ExpenseWhereInput {
    const scoped = this.tryStoreScopeWhere(context);
    if (scoped) {
      return scoped;
    }
    return { id: { in: [] } };
  }

  private tryStoreScopeWhere(context: ReturnType<typeof accessContextFromActor>): Prisma.ExpenseWhereInput | null {
    const resolution = resolveStoreIdsForList(context);
    const clause = toStoreIdWhere(resolution);
    if (!clause.storeId) {
      return null;
    }
    if (typeof clause.storeId === "string") {
      return { storeId: clause.storeId };
    }
    if (clause.storeId.in.length === 0) {
      return null;
    }
    return { storeId: { in: clause.storeId.in } };
  }

  private async assertCanAccess(actor: AuthUser, storeId: string | null, warehouseId: string | null): Promise<void> {
    const context = await this.access.loadContext(actor.id);
    if (storeId) {
      if (!this.access.canAccessStore(context, storeId)) {
        throw forbiddenLocation();
      }
      return;
    }
    if (warehouseId) {
      if (context.isGlobalScope || actor.role.code === "WAREHOUSE_MANAGER") {
        return;
      }
      throw forbiddenLocation();
    }
    throw locationRequired();
  }

  private async assertLocationActive(storeId: string | null, warehouseId: string | null): Promise<void> {
    if (storeId) {
      const store = await this.prisma.store.findUnique({ where: { id: storeId } });
      if (!store || store.status !== ReferentialStatus.ACTIVE) {
        throw storeInactive();
      }
      return;
    }
    if (warehouseId) {
      const warehouse = await this.prisma.warehouse.findUnique({ where: { id: warehouseId } });
      if (!warehouse || warehouse.status !== ReferentialStatus.ACTIVE) {
        throw warehouseInactive();
      }
    }
  }

  private async loadDecaissementRate(): Promise<number | null> {
    const row = await this.prisma.exchangeRate.findFirst({
      where: { rateType: ExchangeRateType.DECAISSEMENT, validTo: null },
      select: { rate: true },
    });
    return row ? Number(row.rate) : null;
  }
}

function toListItem(
  row: Prisma.ExpenseGetPayload<{ include: typeof expenseInclude }>,
  decaissementRate: number | null,
): ExpenseListItem {
  const amount = Number(row.amount);
  const amountUsdEquivalent = toUsdEquivalent(amount, row.currency, decaissementRate);
  const drawerIntent =
    Boolean(row.cashSessionId) ||
    row.status === ExpenseStatus.PENDING_CASHIER_CONFIRMATION;
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    category: row.category as ExpenseCategoryCode,
    amount,
    currency: row.currency,
    amountUsdEquivalent,
    spentAt: row.spentAt.toISOString(),
    description: row.description,
    receiptUrl: row.receiptPath ? expenseReceiptDownloadPath(row.id) : null,
    fromCashDrawer: drawerIntent,
    scopeType: row.storeId ? ScopeType.STORE : ScopeType.WAREHOUSE,
    store: row.store,
    warehouse: row.warehouse,
    cashRegister: row.cashRegister
      ? { id: row.cashRegister.id, code: row.cashRegister.code, name: row.cashRegister.name }
      : null,
    createdByName: `${row.createdBy.firstName} ${row.createdBy.lastName}`.trim(),
    cashierConfirmedAt: row.cashierConfirmedAt?.toISOString() ?? null,
    cashierConfirmedByName: row.cashierConfirmedBy
      ? `${row.cashierConfirmedBy.firstName} ${row.cashierConfirmedBy.lastName}`.trim()
      : null,
    cashSessionId: row.cashSessionId,
    createdAt: row.createdAt.toISOString(),
    editable:
      expenseModificationBlock({
        status: row.status,
        createdAt: row.createdAt,
        cashSessionStatus: row.cashSession?.status ?? null,
      }) === null,
  };
}

function toUsdEquivalent(amount: number, currency: CurrencyCode, decaissementRate: number | null): number {
  if (currency === CurrencyCode.USD) {
    return amount;
  }
  if (!decaissementRate || decaissementRate <= 0) {
    return 0;
  }
  return Number(convertCdfToUsd(amount, decaissementRate));
}

function sumUsdEquivalent(rows: Array<{ amount: Prisma.Decimal; currency: CurrencyCode }>, decRate: number | null): number {
  return rows.reduce((acc, row) => acc + toUsdEquivalent(Number(row.amount), row.currency, decRate), 0);
}

function startOfToday(): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function startOfMonth(): Date {
  const date = new Date();
  date.setDate(1);
  date.setHours(0, 0, 0, 0);
  return date;
}

function modificationSnapshot(row: {
  reference: string;
  category: string;
  amount: Prisma.Decimal;
  currency: CurrencyCode;
  description: string | null;
}) {
  return {
    reference: row.reference,
    category: row.category,
    amount: row.amount.toString(),
    currency: row.currency,
    description: row.description,
  };
}

function drawerInsufficient(currency: CurrencyCode): ApiException {
  return new ApiException(
    EXPENSE_ERROR.DRAWER_INSUFFICIENT,
    `Le tiroir ne contient pas assez d’espèces en ${currency} pour cette dépense.`,
    HttpStatus.CONFLICT,
  );
}

function trimNullable(value?: string): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function notFound(): ApiException {
  return new ApiException(EXPENSE_ERROR.NOT_FOUND, "Dépense introuvable.", HttpStatus.NOT_FOUND);
}

function forbiddenLocation(): ApiException {
  return new ApiException(EXPENSE_ERROR.FORBIDDEN_LOCATION, "Site hors de votre périmètre.", HttpStatus.FORBIDDEN);
}

function locationRequired(): ApiException {
  return new ApiException(EXPENSE_ERROR.LOCATION_REQUIRED, "Boutique ou entrepôt requis.", HttpStatus.BAD_REQUEST);
}

function storeInactive(): ApiException {
  return new ApiException(EXPENSE_ERROR.STORE_INACTIVE, "Boutique inactive ou introuvable.", HttpStatus.BAD_REQUEST);
}

function warehouseInactive(): ApiException {
  return new ApiException(
    EXPENSE_ERROR.WAREHOUSE_INACTIVE,
    "Entrepôt inactive ou introuvable.",
    HttpStatus.BAD_REQUEST,
  );
}

function amountInvalid(): ApiException {
  return new ApiException(EXPENSE_ERROR.AMOUNT_INVALID, "Montant invalide.", HttpStatus.BAD_REQUEST);
}

function categoryInvalid(): ApiException {
  return new ApiException(EXPENSE_ERROR.CATEGORY_INVALID, "Catégorie invalide.", HttpStatus.BAD_REQUEST);
}

function sessionNotOpen(): ApiException {
  return new ApiException(
    EXPENSE_ERROR.SESSION_NOT_OPEN,
    "Aucune session ouverte sur ce site pour prélever le tiroir.",
    HttpStatus.CONFLICT,
  );
}

function sessionStoreMismatch(): ApiException {
  return new ApiException(
    EXPENSE_ERROR.SESSION_STORE_MISMATCH,
    "La session ne correspond pas à la boutique.",
    HttpStatus.BAD_REQUEST,
  );
}

function drawerRequiresStore(): ApiException {
  return new ApiException(
    EXPENSE_ERROR.DRAWER_REQUIRES_STORE,
    "Seule une dépense boutique peut être prélevée sur le tiroir.",
    HttpStatus.BAD_REQUEST,
  );
}

function registerRequired(): ApiException {
  return new ApiException(
    EXPENSE_ERROR.REGISTER_REQUIRED,
    "Sélectionnez la caisse concernée par cette sortie d’espèces.",
    HttpStatus.BAD_REQUEST,
  );
}

function registerStoreMismatch(): ApiException {
  return new ApiException(
    EXPENSE_ERROR.REGISTER_STORE_MISMATCH,
    "Cette caisse n’appartient pas à la boutique sélectionnée.",
    HttpStatus.BAD_REQUEST,
  );
}

function invalidStatus(message: string): ApiException {
  return new ApiException(EXPENSE_ERROR.INVALID_STATUS, message, HttpStatus.CONFLICT);
}

function forbiddenConfirm(): ApiException {
  return new ApiException(
    EXPENSE_ERROR.FORBIDDEN_CONFIRM,
    "Droits insuffisants pour confirmer une sortie de caisse.",
    HttpStatus.FORBIDDEN,
  );
}

function createForbidden(): ApiException {
  return new ApiException(
    EXPENSE_ERROR.CREATE_FORBIDDEN,
    "La saisie des dépenses est réservée à l’administration ou à la comptabilité.",
    HttpStatus.FORBIDDEN,
  );
}