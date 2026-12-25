/** Client saisi à la caisse avant l'encaissement (facultatif). */
export type PosCustomerDraft = { name: string; phone: string };

export const EMPTY_POS_CUSTOMER: PosCustomerDraft = { name: "", phone: "" };

export function hasPosCustomer(value: PosCustomerDraft): boolean {
  return value.name.trim() !== "" || value.phone.trim() !== "";
}
