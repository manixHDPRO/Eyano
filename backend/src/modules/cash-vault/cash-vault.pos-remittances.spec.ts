import { CashRemittanceStatus, Prisma } from "@prisma/client";
import { CashVaultService } from "./cash-vault.service";

const d = (value: number) => new Prisma.Decimal(value);
// Dates locales : le « jour » est le jour civil du serveur.
const TODAY_NOON = new Date(2026, 11, 19, 12, 0, 0);
const TODAY_EVENING = new Date(2026, 11, 19, 19, 30, 0);
const YESTERDAY = new Date(2026, 11, 18, 17, 0, 0);
const person = (firstName: string, lastName: string) => ({ firstName, lastName });

function line(id: string, storeId: string, code: string, amountUsd: number, amountCdf: number) {
  return {
    id,
    store: { id: storeId, code, name: `Boutique ${code}`, city: "Kinshasa" },
    cashRegister: { id: `r-${id}`, code: "C01", name: "Caisse principale" },
    cashSession: {
      id: `cs-${id}`,
      openedAt: new Date("2026-12-19T08:00:00Z"),
      closedAt: new Date("2026-12-19T18:00:00Z"),
      countedUsd: d(amountUsd),
      countedCdf: d(amountCdf),
      openingFloatUsd: d(0),
      openingFloatCdf: d(0),
      expectedUsd: d(amountUsd),
      expectedCdf: d(amountCdf),
      varianceUsd: d(0),
      varianceCdf: d(0),
      openedBy: person("Maria", "Senga"),
      closedBy: person("Maria", "Senga"),
    },
    countedUsd: d(amountUsd),
    countedCdf: d(amountCdf),
    amountUsd: d(amountUsd),
    amountCdf: d(amountCdf),
    varianceNote: null,
  };
}

function remittanceRow(status: CashRemittanceStatus, createdAt: Date = TODAY_EVENING) {
  return {
    id: "rv-1",
    number: "RV000009",
    status,
    note: null,
    collectedAt: createdAt,
    depositedAt: null,
    collectedUsd: d(1100),
    collectedCdf: d(500000),
    expensesBeforeUsd: d(20),
    expensesBeforeCdf: d(0),
    depositedUsd: d(0),
    depositedCdf: d(0),
    createdAt,
    agent: { id: "u-agent", firstName: "Patrick", lastName: "Ilunga", email: "agent@eyano.test" },
    depositedBy: null,
    lines: [line("l1", "s1", "BTQ-CHN", 300, 100000), line("l2", "s2", "BTQ-20", 800, 400000)],
    expenses: [
      {
        id: "e1",
        timing: "BEFORE_DEPOSIT",
        category: "TRANSPORT",
        amount: d(20),
        currency: "USD",
        spentAt: new Date("2026-12-19T19:10:00Z"),
        description: "Taxi",
        createdBy: person("Patrick", "Ilunga"),
        movement: null,
      },
    ],
  };
}

function buildService(row: ReturnType<typeof remittanceRow> | null) {
  const prisma = {
    cashRemittance: {
      findUnique: jest.fn().mockResolvedValue(row),
      findMany: jest.fn().mockResolvedValue([
        {
          id: "rv-1",
          number: "RV000009",
          status: CashRemittanceStatus.IN_TRANSIT,
          collectedAt: new Date("2026-12-19T19:30:00Z"),
          createdAt: new Date("2026-12-19T19:00:00Z"),
          agent: person("Patrick", "Ilunga"),
          lines: [
            { amountUsd: d(200.5), amountCdf: d(60000) },
            { amountUsd: d(99.5), amountCdf: d(40000) },
          ],
        },
      ]),
    },
  };
  const service = new CashVaultService(prisma as never, {} as never, {} as never);
  return { service, prisma };
}

describe("CashVaultService : PV de recouvrement côté caisse POS", () => {
  it("liste les bordereaux de la boutique avec ses seuls montants", async () => {
    const { service, prisma } = buildService(null);
    const result = await service.listStoreRemittances("s1", TODAY_NOON);

    const args = prisma.cashRemittance.findMany.mock.calls[0][0];
    const start = new Date(2026, 11, 19, 0, 0, 0, 0);
    const end = new Date(2026, 11, 19, 23, 59, 59, 999);
    expect(args.where).toEqual({
      status: { not: CashRemittanceStatus.CANCELLED },
      lines: { some: { storeId: "s1" } },
      OR: [{ createdAt: { gte: start, lte: end } }, { collectedAt: { gte: start, lte: end } }],
    });
    expect(args.include.lines.where).toEqual({ storeId: "s1" });
    expect(result.items[0]).toMatchObject({ number: "RV000009", agentName: "Patrick Ilunga", sessionsCount: 2, amountUsd: 300, amountCdf: 100000 });
  });

  it("réduit le bordereau aux caisses de la boutique, sans les dépenses de l'agent", async () => {
    const { service } = buildService(remittanceRow(CashRemittanceStatus.IN_TRANSIT));
    const detail = await service.getStoreRemittance("rv-1", "s1", TODAY_NOON);

    expect(detail.lines).toHaveLength(1);
    expect(detail.lines[0].store.code).toBe("BTQ-CHN");
    expect(detail.lines[0].cashSession.cashierName).toBe("Maria Senga");
    expect(detail.collectedUsd).toBe(300);
    expect(detail.collectedCdf).toBe(100000);
    expect(detail.expenses).toEqual([]);
    expect(detail.expensesBeforeUsd).toBe(0);
    expect(detail.agent.email).toBe("");
  });

  it("refuse un bordereau qui ne contient aucune caisse de la boutique", async () => {
    const { service } = buildService(remittanceRow(CashRemittanceStatus.IN_TRANSIT));
    await expect(service.getStoreRemittance("rv-1", "s3", TODAY_NOON)).rejects.toMatchObject({ status: 404 });
  });

  it("refuse le PV d’un recouvrement d’un autre jour", async () => {
    const { service } = buildService(remittanceRow(CashRemittanceStatus.DEPOSITED, YESTERDAY));
    await expect(service.getStoreRemittance("rv-1", "s1", TODAY_NOON)).rejects.toMatchObject({ status: 404 });
  });

  it("refuse un bordereau annulé", async () => {
    const { service } = buildService(remittanceRow(CashRemittanceStatus.CANCELLED));
    await expect(service.getStoreRemittance("rv-1", "s1", TODAY_NOON)).rejects.toMatchObject({ status: 404 });
  });
});
