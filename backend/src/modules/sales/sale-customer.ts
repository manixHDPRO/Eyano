import { HttpStatus } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { ApiException } from "../../common/exceptions/api.exception";
import { SALES_ERROR } from "./sales.constants";

export type SaleCustomerInput = { customerName?: string | null; customerPhone?: string | null };

export type ResolvedSaleCustomer = {
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
};

/** Ne garde que les chiffres et un « + » initial : « +243 81 234-5678 » devient « +243812345678 ». */
export function normalizeCustomerPhone(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) {
    return null;
  }
  return trimmed.startsWith("+") ? `+${digits}` : digits;
}

export function normalizeCustomerName(raw: string | null | undefined): string | null {
  const name = raw?.replace(/\s+/g, " ").trim();
  return name ? name : null;
}

/**
 * Client d'une vente. Avec un numéro, la fiche client est retrouvée (ou créée) et son nom
 * mis à jour s'il a été saisi ; sans numéro, seul le nom est conservé sur la vente.
 */
export async function resolveSaleCustomer(
  tx: Prisma.TransactionClient,
  input: SaleCustomerInput,
): Promise<ResolvedSaleCustomer> {
  const name = normalizeCustomerName(input.customerName);
  const phone = normalizeCustomerPhone(input.customerPhone);

  if (!phone) {
    return { customerId: null, customerName: name, customerPhone: null };
  }
  if (phone.replace("+", "").length < 6 || phone.replace("+", "").length > 15) {
    throw new ApiException(
      SALES_ERROR.CUSTOMER_PHONE_INVALID,
      "Numéro du client invalide (6 à 15 chiffres).",
      HttpStatus.BAD_REQUEST,
    );
  }

  const existing = await tx.customer.findUnique({ where: { phone } });
  if (existing) {
    const customer =
      name && name !== existing.name
        ? await tx.customer.update({ where: { id: existing.id }, data: { name } })
        : existing;
    return { customerId: customer.id, customerName: customer.name, customerPhone: phone };
  }

  if (!name) {
    throw new ApiException(
      SALES_ERROR.CUSTOMER_NAME_REQUIRED,
      "Nouveau client : saisissez aussi son nom.",
      HttpStatus.BAD_REQUEST,
    );
  }
  const created = await tx.customer.create({ data: { name, phone } });
  return { customerId: created.id, customerName: created.name, customerPhone: phone };
}
