import { HttpStatus } from "@nestjs/common";
import { SaleStatus } from "@prisma/client";
import { hashPassword } from "../../common/crypto/argon2";
import type { AuthUser } from "../../common/types/auth-user";
import { SALES_ERROR } from "./sales.constants";
import { SalesService } from "./sales.service";

const cashier: AuthUser = {
  id: "user-a",
  email: "caisse@eyano.test",
  firstName: "Grâce",
  lastName: "Mbuyi",
  phone: null,
  status: "ACTIVE",
  role: { id: "role-cashier", code: "CASHIER", name: "Caissier" },
  permissions: ["sales.void", "sales.create"],
  stores: [{ id: "store-a", code: "GOM", name: "Gombe", isPrimary: true }],
  twoFactor: { enabled: false, required: false },
};

const meta = { ip: "127.0.0.1", userAgent: "jest" };

async function buildService(sale: { storeId: string; status: SaleStatus } | null) {
  const passwordHash = await hashPassword("Bon-mot-2026");
  const prisma = {
    sale: { findUnique: jest.fn().mockResolvedValue(sale) },
    user: { findUnique: jest.fn().mockResolvedValue({ passwordHash }) },
    $transaction: jest.fn().mockRejectedValue(new Error("TRANSACTION_REACHED")),
  };
  const service = new SalesService(prisma as never, {} as never, {} as never, {} as never, {} as never);
  return { service, prisma };
}

async function codeOf(promise: Promise<unknown>): Promise<{ code?: string; status?: number; message?: string }> {
  try {
    await promise;
    return {};
  } catch (error) {
    const err = error as { getStatus?: () => number; getResponse?: () => { code?: string }; message?: string };
    return { code: err.getResponse?.().code, status: err.getStatus?.(), message: err.message };
  }
}

describe("SalesService.void : confirmation par mot de passe", () => {
  it("exige le mot de passe", async () => {
    const { service, prisma } = await buildService({ storeId: "store-a", status: SaleStatus.COMPLETED });
    const result = await codeOf(service.void(cashier, "sale-1", {}, meta));
    expect(result).toMatchObject({ code: SALES_ERROR.VOID_PASSWORD_REQUIRED, status: HttpStatus.BAD_REQUEST });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("refuse un mot de passe incorrect sans rien modifier", async () => {
    const { service, prisma } = await buildService({ storeId: "store-a", status: SaleStatus.COMPLETED });
    const result = await codeOf(service.void(cashier, "sale-1", { password: "mauvais" }, meta));
    expect(result).toMatchObject({ code: SALES_ERROR.VOID_PASSWORD_INVALID, status: HttpStatus.BAD_REQUEST });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("vérifie l'accès boutique avant le mot de passe (403, sans indice sur le mot de passe)", async () => {
    const { service, prisma } = await buildService({ storeId: "store-b", status: SaleStatus.COMPLETED });
    const result = await codeOf(service.void(cashier, "sale-1", { password: "mauvais" }, meta));
    expect(result).toMatchObject({ code: SALES_ERROR.FORBIDDEN_STORE, status: HttpStatus.FORBIDDEN });
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it("refuse une vente déjà annulée avant de demander le mot de passe", async () => {
    const { service } = await buildService({ storeId: "store-a", status: SaleStatus.VOIDED });
    const result = await codeOf(service.void(cashier, "sale-1", {}, meta));
    expect(result).toMatchObject({ code: SALES_ERROR.SALE_ALREADY_VOIDED, status: HttpStatus.CONFLICT });
  });

  it("avec le bon mot de passe, passe à l'annulation", async () => {
    const { service, prisma } = await buildService({ storeId: "store-a", status: SaleStatus.COMPLETED });
    const result = await codeOf(service.void(cashier, "sale-1", { password: "Bon-mot-2026" }, meta));
    expect(result.message).toBe("TRANSACTION_REACHED");
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});
