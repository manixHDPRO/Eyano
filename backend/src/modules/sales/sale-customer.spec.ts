import { ApiException } from "../../common/exceptions/api.exception";
import { normalizeCustomerPhone, resolveSaleCustomer } from "./sale-customer";
import { SALES_ERROR } from "./sales.constants";

function buildTx(existing: { id: string; name: string; phone: string } | null) {
  return {
    customer: {
      findUnique: jest.fn().mockResolvedValue(existing),
      update: jest.fn(({ data }: { data: { name: string } }) => Promise.resolve({ ...existing, name: data.name })),
      create: jest.fn(({ data }: { data: { name: string; phone: string } }) => Promise.resolve({ id: "c-new", ...data })),
    },
  };
}

describe("Client d'une vente", () => {
  it("normalise le numéro : chiffres seuls, « + » initial conservé", () => {
    expect(normalizeCustomerPhone(" +243 81 234-5678 ")).toBe("+243812345678");
    expect(normalizeCustomerPhone("081.234.56.78")).toBe("0812345678");
    expect(normalizeCustomerPhone("   ")).toBeNull();
  });

  it("sans numéro : garde seulement le nom sur la vente", async () => {
    const tx = buildTx(null);
    const result = await resolveSaleCustomer(tx as never, { customerName: "  Mama   Nsimba " });
    expect(result).toEqual({ customerId: null, customerName: "Mama Nsimba", customerPhone: null });
    expect(tx.customer.findUnique).not.toHaveBeenCalled();
  });

  it("numéro connu : retrouve le client et met à jour son nom", async () => {
    const tx = buildTx({ id: "c-1", name: "Mama N.", phone: "0812345678" });
    const result = await resolveSaleCustomer(tx as never, { customerName: "Mama Nsimba", customerPhone: "081 234 5678" });
    expect(tx.customer.update).toHaveBeenCalledWith({ where: { id: "c-1" }, data: { name: "Mama Nsimba" } });
    expect(result).toEqual({ customerId: "c-1", customerName: "Mama Nsimba", customerPhone: "0812345678" });
  });

  it("numéro connu sans nom saisi : reprend le nom enregistré", async () => {
    const tx = buildTx({ id: "c-1", name: "Mama Nsimba", phone: "0812345678" });
    const result = await resolveSaleCustomer(tx as never, { customerPhone: "0812345678" });
    expect(tx.customer.update).not.toHaveBeenCalled();
    expect(result.customerName).toBe("Mama Nsimba");
  });

  it("nouveau numéro : crée la fiche, et exige le nom", async () => {
    const tx = buildTx(null);
    const created = await resolveSaleCustomer(tx as never, { customerName: "Jean K.", customerPhone: "0990001122" });
    expect(created).toEqual({ customerId: "c-new", customerName: "Jean K.", customerPhone: "0990001122" });

    const missing = resolveSaleCustomer(buildTx(null) as never, { customerPhone: "0990001122" });
    await expect(missing).rejects.toBeInstanceOf(ApiException);
    await missing.catch((error: ApiException) => expect(error.code).toBe(SALES_ERROR.CUSTOMER_NAME_REQUIRED));
  });

  it("refuse un numéro trop court", async () => {
    const promise = resolveSaleCustomer(buildTx(null) as never, { customerName: "A", customerPhone: "123" });
    await promise.catch((error: ApiException) => expect(error.code).toBe(SALES_ERROR.CUSTOMER_PHONE_INVALID));
    await expect(promise).rejects.toBeInstanceOf(ApiException);
  });
});
