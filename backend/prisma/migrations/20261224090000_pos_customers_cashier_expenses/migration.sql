-- Caisse POS : clients sur les ventes et dépenses saisies par la caissière.

-- Réglage par boutique : la caissière peut saisir les dépenses courantes du tiroir.
ALTER TABLE "stores" ADD COLUMN "cashier_expenses_enabled" BOOLEAN NOT NULL DEFAULT false;

-- Boutique Chine Hair : seule boutique autorisée au départ (réglable ensuite dans Admin › Boutiques).
UPDATE "stores" SET "cashier_expenses_enabled" = true WHERE "code" = 'BTQ-CHN';

-- Clients identifiés par leur numéro de téléphone normalisé.
CREATE TABLE "customers" (
    "id" UUID NOT NULL DEFAULT eyano_uuid_v7(),
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "customers_phone_key" ON "customers"("phone");

-- Ventes : client facultatif, avec instantané du nom et du numéro imprimés sur le ticket.
ALTER TABLE "sales" ADD COLUMN "customer_id" UUID,
ADD COLUMN "customer_name" TEXT,
ADD COLUMN "customer_phone" TEXT;

CREATE INDEX "sales_customer_id_idx" ON "sales"("customer_id");

ALTER TABLE "sales" ADD CONSTRAINT "sales_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
