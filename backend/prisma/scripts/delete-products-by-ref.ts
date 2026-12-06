import "dotenv/config";
import { HttpStatus } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const REFERENCES = (process.argv[2] ?? "")
  .split(/[;,]/)
  .map((s) => s.trim())
  .filter(Boolean);

type DeleteOutcome =
  | { reference: string; status: "deleted"; id: string; name: string }
  | { reference: string; status: "not_found" }
  | { reference: string; status: "skipped"; reason: string };

async function deleteOne(reference: string): Promise<DeleteOutcome> {
  const current = await prisma.product.findUnique({
    where: { reference },
    include: {
      _count: {
        select: {
          saleItems: true,
          goodsReceiptItems: true,
          transferItems: true,
          inventoryItems: true,
          internalStockIssues: true,
        },
      },
    },
  });
  if (!current) {
    return { reference, status: "not_found" };
  }

  const force = process.env.EYANO_FORCE_DELETE === "1";
  if (!force) {
    const liveStock = await prisma.stockLevel.count({
      where: {
        productId: current.id,
        OR: [{ quantityOnHand: { gt: 0 } }, { quantityReserved: { gt: 0 } }],
      },
    });
    if (liveStock > 0) {
      return { reference, status: "skipped", reason: "stock restant ou réservé" };
    }
  }
  if (current._count.saleItems > 0) {
    return { reference, status: "skipped", reason: "présent dans des ventes" };
  }
  if (
    current._count.goodsReceiptItems > 0 ||
    current._count.transferItems > 0 ||
    current._count.inventoryItems > 0 ||
    current._count.internalStockIssues > 0
  ) {
    return { reference, status: "skipped", reason: "référencé par un document stock" };
  }

  await prisma.$transaction(async (tx) => {
    await tx.barcodePrintLog.deleteMany({ where: { barcode: { productId: current.id } } });
    await tx.barcode.deleteMany({ where: { productId: current.id } });
    await tx.productStore.deleteMany({ where: { productId: current.id } });
    await tx.productPrice.deleteMany({ where: { productId: current.id } });
    await tx.productDiscount.deleteMany({ where: { productId: current.id } });
    await tx.stockMovement.deleteMany({ where: { productId: current.id } });
    await tx.stockLevel.deleteMany({ where: { productId: current.id } });
    await tx.product.delete({ where: { id: current.id } });
  });

  return { reference, status: "deleted", id: current.id, name: current.name };
}

async function main(): Promise<void> {
  if (REFERENCES.length === 0) {
    console.error("Usage: npx tsx prisma/scripts/delete-products-by-ref.ts REF1;REF2;...");
    process.exit(1);
  }

  const outcomes: DeleteOutcome[] = [];
  for (const reference of REFERENCES) {
    outcomes.push(await deleteOne(reference));
  }

  console.log(JSON.stringify(outcomes, null, 2));
  const failed = outcomes.filter((o) => o.status !== "deleted");
  process.exitCode = failed.length > 0 ? HttpStatus.CONFLICT : 0;
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());