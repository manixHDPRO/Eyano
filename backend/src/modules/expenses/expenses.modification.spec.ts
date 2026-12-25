import { CashSessionStatus, CurrencyCode, ExpenseStatus, Prisma } from "@prisma/client";
import { ApiException } from "../../common/exceptions/api.exception";
import type { AuthUser } from "../../common/types/auth-user";
import { EXPENSE_AUDIT, EXPENSE_ERROR } from "./expenses.constants";
import { ExpensesService, expenseModificationBlock } from "./expenses.service";

const d = (value: number) => new Prisma.Decimal(value);
const STORE = "0193d6a0-0000-7000-8000-000000000001";
const EXPENSE = "0193d6a0-0000-7000-8000-0000000000e1";
const SESSION = "0193d6a0-0000-7000-8000-0000000000a1";
const meta = { ip: "127.0.0.1", userAgent: "jest" };

const admin: AuthUser = {
  id: "u-admin",
  email: "admin@eyano.test",
  firstName: "Super",
  lastName: "Admin",
  phone: null,
  status: "ACTIVE",
  role: { id: "r", code: "SUPER_ADMIN", name: "Super administrateur" },
  permissions: ["expenses.manage"],
  twoFactor: { enabled: false, required: false },
  stores: [] as AuthUser["stores"],
};

const cashier: AuthUser = { ...admin, id: "u-cashier", role: { id: "r2", code: "CASHIER", name: "Caissière" } };

function hoursAgo(hours: number): Date {
  return new Date(Date.now() - hours * 3_600_000);
}

/** Une dépense enregistrée il y a quelques minutes, donc toujours « aujourd'hui ». */
function justNow(): Date {
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return new Date(Math.max(start.getTime(), now.getTime() - 60_000));
}

type Options = {
  status?: ExpenseStatus;
  createdAt?: Date;
  cashSessionId?: string | null;
  sessionStatus?: CashSessionStatus;
  amount?: number;
  currency?: CurrencyCode;
  receiptPath?: string | null;
  /** Encaissements espèces USD de la session. */
  cashUsd?: number;
  /** Dépenses USD confirmées de la session, dépense modifiée comprise. */
  expensesUsd?: number;
};

function buildService(options: Options = {}) {
  const row = {
    id: EXPENSE,
    reference: "DEP000007",
    status: options.status ?? ExpenseStatus.CONFIRMED,
    category: "TRANSPORT",
    amount: d(options.amount ?? 10),
    currency: options.currency ?? CurrencyCode.USD,
    description: null,
    storeId: STORE,
    warehouseId: null,
    cashRegisterId: options.cashSessionId === null ? null : "reg-1",
    cashSessionId: options.cashSessionId === undefined ? SESSION : options.cashSessionId,
    receiptPath: options.receiptPath ?? null,
    createdAt: options.createdAt ?? justNow(),
    cashRegister: { id: "reg-1", code: "C01", name: "Caisse principale", storeId: STORE },
    createdBy: { firstName: "Super", lastName: "Admin" },
  };
  const session = {
    id: SESSION,
    status: options.sessionStatus ?? CashSessionStatus.OPEN,
    openingFloatUsd: d(20),
    openingFloatCdf: d(0),
  };
  const usd = (value: number, currency: CurrencyCode) => ({ _sum: { amount: currency === CurrencyCode.USD ? d(value) : d(0) } });
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    expense: {
      findUnique: jest.fn().mockResolvedValue(row),
      update: jest.fn().mockResolvedValue(row),
      delete: jest.fn().mockResolvedValue(row),
      aggregate: jest.fn(({ where }: { where: { currency: CurrencyCode } }) =>
        Promise.resolve(usd(options.expensesUsd ?? 10, where.currency)),
      ),
    },
    cashSession: { findUnique: jest.fn().mockResolvedValue(session) },
    payment: {
      aggregate: jest.fn(({ where }: { where: { currency: CurrencyCode } }) =>
        Promise.resolve(usd(options.cashUsd ?? 50, where.currency)),
      ),
    },
    notification: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  const prisma = { $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)) };
  const access = { loadContext: jest.fn().mockResolvedValue({}), canAccessStore: jest.fn().mockReturnValue(true) };
  const audit = { write: jest.fn().mockResolvedValue(undefined) };
  const receipts = { remove: jest.fn().mockResolvedValue(undefined) };
  const notifications = { notifyDrawerPending: jest.fn().mockResolvedValue(undefined) };
  const service = new ExpensesService(
    prisma as never,
    access as never,
    {} as never,
    audit as never,
    receipts as never,
    notifications as never,
  );
  jest.spyOn(service, "findOne").mockResolvedValue({ id: EXPENSE, reference: "DEP000007" } as never);
  return { service, tx, audit, receipts, notifications };
}

async function expectApiError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toBeInstanceOf(ApiException);
  await promise.catch((error: ApiException) => expect(error.code).toBe(code));
}

const edit = { category: "MAINTENANCE" as const, amount: 12, currency: CurrencyCode.USD, description: "Réparation porte" };

describe("expenseModificationBlock", () => {
  const now = new Date(2026, 11, 24, 15, 0, 0);

  it("autorise une dépense du jour, hors tiroir ou sur une session ouverte", () => {
    const createdAt = new Date(2026, 11, 24, 8, 30);
    expect(expenseModificationBlock({ status: ExpenseStatus.CONFIRMED, createdAt, cashSessionStatus: null }, now)).toBeNull();
    expect(
      expenseModificationBlock({ status: ExpenseStatus.CONFIRMED, createdAt, cashSessionStatus: CashSessionStatus.OPEN }, now),
    ).toBeNull();
  });

  it("refuse dès le lendemain, même juste après minuit", () => {
    const lateYesterday = new Date(2026, 11, 23, 23, 59);
    const justAfterMidnight = new Date(2026, 11, 24, 0, 1);
    expect(
      expenseModificationBlock({ status: ExpenseStatus.CONFIRMED, createdAt: lateYesterday, cashSessionStatus: null }, justAfterMidnight),
    ).toBe("WINDOW");
  });

  it("refuse une dépense dont la session de caisse est clôturée", () => {
    const createdAt = new Date(2026, 11, 24, 9, 0);
    expect(
      expenseModificationBlock({ status: ExpenseStatus.CONFIRMED, createdAt, cashSessionStatus: CashSessionStatus.CLOSED }, now),
    ).toBe("SESSION");
  });

  it("refuse une dépense annulée", () => {
    const createdAt = new Date(2026, 11, 24, 9, 0);
    expect(expenseModificationBlock({ status: ExpenseStatus.CANCELLED, createdAt, cashSessionStatus: null }, now)).toBe("STATUS");
  });
});

describe("ExpensesService : modification le jour même", () => {
  it("corrige une dépense hors tiroir et garde l'ancienne valeur dans l'audit", async () => {
    const { service, tx, audit } = buildService({ cashSessionId: null });
    await service.update(admin, EXPENSE, edit, meta);

    expect(tx.expense.update).toHaveBeenCalledWith({
      where: { id: EXPENSE },
      data: { category: "MAINTENANCE", amount: "12.00", currency: CurrencyCode.USD, description: "Réparation porte" },
    });
    const entry = audit.write.mock.calls[0][0];
    expect(entry.action).toBe(EXPENSE_AUDIT.UPDATED);
    expect(entry.oldValue).toMatchObject({ reference: "DEP000007", category: "TRANSPORT", amount: "10" });
    expect(entry.newValue).toMatchObject({ category: "MAINTENANCE", amount: "12.00" });
    expect(tx.cashSession.findUnique).not.toHaveBeenCalled();
  });

  it("refuse une dépense enregistrée la veille", async () => {
    const { service, tx } = buildService({ createdAt: hoursAgo(30) });
    await expectApiError(service.update(admin, EXPENSE, edit, meta), EXPENSE_ERROR.EDIT_WINDOW_CLOSED);
    expect(tx.expense.update).not.toHaveBeenCalled();
  });

  it("refuse une dépense dont la session de caisse est clôturée", async () => {
    const { service, tx } = buildService({ sessionStatus: CashSessionStatus.CLOSED });
    await expectApiError(service.update(admin, EXPENSE, edit, meta), EXPENSE_ERROR.EDIT_SESSION_CLOSED);
    expect(tx.expense.update).not.toHaveBeenCalled();
  });

  it("réserve la modification à l'administration", async () => {
    const { service, tx } = buildService();
    await expectApiError(service.update(cashier, EXPENSE, edit, meta), EXPENSE_ERROR.EDIT_FORBIDDEN);
    expect(tx.expense.findUnique).not.toHaveBeenCalled();
  });

  it("vérifie les espèces du tiroir en tenant compte de l'ancien montant", async () => {
    // Fond 20 + espèces 50 - dépenses 10 (celle-ci) = 60 ; disponible pour cette dépense = 70.
    const ok = buildService();
    await ok.service.update(admin, EXPENSE, { ...edit, amount: 70 }, meta);
    expect(ok.tx.expense.update).toHaveBeenCalled();

    const tooMuch = buildService();
    await expectApiError(tooMuch.service.update(admin, EXPENSE, { ...edit, amount: 70.01 }, meta), EXPENSE_ERROR.DRAWER_INSUFFICIENT);
    expect(tooMuch.tx.expense.update).not.toHaveBeenCalled();
  });

  it("met à jour l'alerte de la caissière pour une dépense en attente", async () => {
    const { service, tx, notifications } = buildService({ status: ExpenseStatus.PENDING_CASHIER_CONFIRMATION, cashSessionId: null });
    await service.update(admin, EXPENSE, { ...edit, amount: 15000, currency: CurrencyCode.CDF }, meta);

    expect(tx.notification.deleteMany).toHaveBeenCalledWith({ where: { entityType: "Expense", entityId: EXPENSE, readAt: null } });
    expect(notifications.notifyDrawerPending.mock.calls[0][1]).toMatchObject({
      expenseId: EXPENSE,
      amountLabel: "15000 CDF",
      registerLabel: "C01 · Caisse principale",
    });
  });
});

describe("ExpensesService : suppression le jour même", () => {
  it("supprime la dépense, ses alertes et son justificatif, avec trace d'audit", async () => {
    const { service, tx, audit, receipts } = buildService({ receiptPath: "expenses/x.pdf" });
    const result = await service.remove(admin, EXPENSE, meta);

    expect(result).toEqual({ id: EXPENSE, reference: "DEP000007" });
    expect(tx.notification.deleteMany).toHaveBeenCalledWith({ where: { entityType: "Expense", entityId: EXPENSE } });
    expect(tx.expense.delete).toHaveBeenCalledWith({ where: { id: EXPENSE } });
    const entry = audit.write.mock.calls[0][0];
    expect(entry.action).toBe(EXPENSE_AUDIT.DELETED);
    expect(entry.oldValue).toMatchObject({ reference: "DEP000007", amount: "10", cashSessionId: SESSION, hadReceipt: true });
    expect(receipts.remove).toHaveBeenCalledWith("expenses/x.pdf");
  });

  it("refuse de supprimer une dépense de la veille", async () => {
    const { service, tx, receipts } = buildService({ createdAt: hoursAgo(30) });
    await expectApiError(service.remove(admin, EXPENSE, meta), EXPENSE_ERROR.EDIT_WINDOW_CLOSED);
    expect(tx.expense.delete).not.toHaveBeenCalled();
    expect(receipts.remove).not.toHaveBeenCalled();
  });
});
