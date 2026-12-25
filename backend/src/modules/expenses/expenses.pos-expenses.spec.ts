import { CashSessionStatus, CurrencyCode, ExpenseStatus, Prisma, ReferentialStatus } from "@prisma/client";
import { ApiException } from "../../common/exceptions/api.exception";
import type { AuthUser } from "../../common/types/auth-user";
import { EXPENSE_ERROR } from "./expenses.constants";
import { ExpensesService } from "./expenses.service";

const d = (value: number) => new Prisma.Decimal(value);
const STORE = "0193d6a0-0000-7000-8000-000000000001";
const OTHER_STORE = "0193d6a0-0000-7000-8000-000000000002";
const SESSION = "0193d6a0-0000-7000-8000-0000000000a1";
const meta = { ip: "127.0.0.1", userAgent: "jest" };

const cashier: AuthUser = {
  id: "u-cashier",
  email: "caisse@eyano.test",
  firstName: "Maria",
  lastName: "Senga",
  phone: null,
  status: "ACTIVE",
  role: { id: "r", code: "CASHIER", name: "Caissière" },
  permissions: ["cash.session", "sales.create"],
  twoFactor: { enabled: false, required: false },
  stores: [{ id: STORE, code: "BTQ-CHN", name: "Chine Hair", isPrimary: true }] as AuthUser["stores"],
};

type Options = { enabled?: boolean; status?: CashSessionStatus; storeId?: string; cashUsd?: number; expensesUsd?: number };

function buildService(options: Options = {}) {
  const session = {
    id: SESSION,
    status: options.status ?? CashSessionStatus.OPEN,
    openingFloatUsd: d(20),
    openingFloatCdf: d(0),
    cashRegister: {
      id: "reg-1",
      storeId: options.storeId ?? STORE,
      status: ReferentialStatus.ACTIVE,
      store: { status: ReferentialStatus.ACTIVE, cashierExpensesEnabled: options.enabled ?? true },
    },
  };
  const sumFor = (currency: CurrencyCode, usd: number) => ({ _sum: { amount: currency === CurrencyCode.USD ? d(usd) : d(0) } });
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ id: SESSION }]),
    cashSession: { findUnique: jest.fn().mockResolvedValue(session) },
    payment: {
      aggregate: jest.fn(({ where }: { where: { currency: CurrencyCode } }) =>
        Promise.resolve(sumFor(where.currency, options.cashUsd ?? 50)),
      ),
    },
    expense: {
      aggregate: jest.fn(({ where }: { where: { currency: CurrencyCode } }) =>
        Promise.resolve(sumFor(where.currency, options.expensesUsd ?? 0)),
      ),
      create: jest.fn().mockResolvedValue({ id: "exp-1" }),
    },
  };
  const prisma = { $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)) };
  const sequences = { nextReference: jest.fn().mockResolvedValue("DEP000042") };
  const audit = { write: jest.fn().mockResolvedValue(undefined) };
  const service = new ExpensesService(prisma as never, {} as never, sequences as never, audit as never, {} as never, {} as never);
  jest.spyOn(service, "findOne").mockResolvedValue({ id: "exp-1", reference: "DEP000042" } as never);
  return { service, tx, audit };
}

async function expectApiError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toBeInstanceOf(ApiException);
  await promise.catch((error: ApiException) => expect(error.code).toBe(code));
}

describe("ExpensesService : dépenses saisies par la caissière", () => {
  const base = { cashSessionId: SESSION, category: "PACKAGING_BAGS" as const, amount: 5, currency: CurrencyCode.USD };

  it("enregistre la dépense, confirmée d'office sur le tiroir de la session", async () => {
    const { service, tx, audit } = buildService();
    await service.createFromPos(cashier, base, meta);

    const data = tx.expense.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      reference: "DEP000042",
      status: ExpenseStatus.CONFIRMED,
      category: "PACKAGING_BAGS",
      amount: "5.00",
      storeId: STORE,
      cashRegisterId: "reg-1",
      cashSessionId: SESSION,
      createdById: "u-cashier",
      cashierConfirmedById: "u-cashier",
    });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(audit.write.mock.calls[0][0].newValue).toMatchObject({ source: "POS", fromCashDrawer: true });
  });

  it("refuse si la boutique n'autorise pas la saisie par la caissière", async () => {
    const { service, tx } = buildService({ enabled: false });
    await expectApiError(service.createFromPos(cashier, base, meta), EXPENSE_ERROR.CASHIER_EXPENSES_DISABLED);
    expect(tx.expense.create).not.toHaveBeenCalled();
  });

  it("refuse une dépense plus élevée que les espèces du tiroir", async () => {
    // Fond 20 $ + encaissé 50 $ − déjà dépensé 60 $ = 10 $ disponibles.
    const { service, tx } = buildService({ expensesUsd: 60 });
    await expectApiError(service.createFromPos(cashier, { ...base, amount: 15 }, meta), EXPENSE_ERROR.DRAWER_INSUFFICIENT);
    expect(tx.expense.create).not.toHaveBeenCalled();
  });

  it("exige un motif pour « Autres dépenses »", async () => {
    const { service, tx } = buildService();
    await expectApiError(
      service.createFromPos(cashier, { ...base, category: "OTHER", description: " " }, meta),
      EXPENSE_ERROR.DESCRIPTION_REQUIRED,
    );
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it("refuse une session fermée ou d'une autre boutique", async () => {
    const closed = buildService({ status: CashSessionStatus.CLOSED });
    await expectApiError(closed.service.createFromPos(cashier, base, meta), EXPENSE_ERROR.SESSION_NOT_OPEN);

    const foreign = buildService({ storeId: OTHER_STORE });
    await expect(foreign.service.createFromPos(cashier, base, meta)).rejects.toBeInstanceOf(ApiException);
    expect(foreign.tx.expense.create).not.toHaveBeenCalled();
  });
});
