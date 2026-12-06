import { isBlockedExpenseUploadUrlPath } from "./block-expense-receipt-static.middleware";

describe("isBlockedExpenseUploadUrlPath", () => {
  it("bloque le répertoire et les fichiers sous /uploads/expenses", () => {
    expect(isBlockedExpenseUploadUrlPath("/uploads/expenses")).toBe(true);
    expect(isBlockedExpenseUploadUrlPath("/uploads/expenses/")).toBe(true);
    expect(
      isBlockedExpenseUploadUrlPath(
        "/uploads/expenses/00000000-0000-4000-8000-000000000099.png",
      ),
    ).toBe(true);
  });

  it("accepte les autres uploads publics", () => {
    expect(isBlockedExpenseUploadUrlPath("/uploads/products/abc.png")).toBe(false);
    expect(isBlockedExpenseUploadUrlPath("/uploads/barcodes/x.webp")).toBe(false);
    expect(isBlockedExpenseUploadUrlPath("/uploads/expenses-extra/foo.png")).toBe(false);
  });

  it("gère la casse et les slashes multiples", () => {
    expect(isBlockedExpenseUploadUrlPath("/uploads//EXPENSES/file.PDF")).toBe(true);
    expect(isBlockedExpenseUploadUrlPath("/uploads/Expenses/x")).toBe(true);
  });

  it("bloque les tentatives de traversée avant normalisation", () => {
    expect(isBlockedExpenseUploadUrlPath("/uploads/expenses/../expenses/secret.png")).toBe(true);
  });

  it("laisse passer un chemin normalisé hors expenses", () => {
    expect(isBlockedExpenseUploadUrlPath("/uploads/products/../products/ok.png")).toBe(false);
  });

  it("bloque le double et triple encodage", () => {
    const id = "00000000-0000-4000-8000-000000000099.png";
    expect(isBlockedExpenseUploadUrlPath(`/uploads/%2565xpenses/${id}`)).toBe(true);
    expect(isBlockedExpenseUploadUrlPath(`/uploads/%252Fexpenses/${id}`)).toBe(true);
    expect(isBlockedExpenseUploadUrlPath(`/uploads/expenses%252F${id}`)).toBe(true);
    expect(isBlockedExpenseUploadUrlPath(`/uploads/%252e%252e/expenses/${id}`)).toBe(true);
  });

  it("ne bloque pas les uploads produits encodés normalement", () => {
    expect(isBlockedExpenseUploadUrlPath("/uploads/products/%70hoto.png")).toBe(false);
  });

  it("séquences % malformées sur chemins expenses", () => {
    expect(isBlockedExpenseUploadUrlPath("/uploads/%2565xpenses/%zz.png")).toBe(true);
    expect(isBlockedExpenseUploadUrlPath("/uploads/expenses/bad%")).toBe(true);
  });
});