-- Coffre-fort central, recouvrements et mouvements

CREATE TYPE "cash_remittance_status" AS ENUM ('DRAFT', 'IN_TRANSIT', 'DEPOSITED', 'CANCELLED');
CREATE TYPE "remittance_expense_timing" AS ENUM ('BEFORE_DEPOSIT', 'AFTER_DEPOSIT');
CREATE TYPE "vault_movement_type" AS ENUM (
  'REMITTANCE_DEPOSIT',
  'AGENT_EXPENSE',
  'FLOAT_OUT',
  'PURCHASE_PAYMENT',
  'BANK_DEPOSIT',
  'PAYMENT',
  'ADJUSTMENT_IN',
  'ADJUSTMENT_OUT'
);

CREATE TABLE "cash_vaults" (
  "id" UUID NOT NULL DEFAULT eyano_uuid_v7(),
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "status" "referential_status" NOT NULL DEFAULT 'ACTIVE',
  "balance_usd" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "balance_cdf" DECIMAL(18,0) NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cash_vaults_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "cash_vaults_code_key" ON "cash_vaults"("code");

CREATE TABLE "cash_remittances" (
  "id" UUID NOT NULL DEFAULT eyano_uuid_v7(),
  "number" TEXT NOT NULL,
  "agent_id" UUID NOT NULL,
  "status" "cash_remittance_status" NOT NULL DEFAULT 'DRAFT',
  "collected_at" TIMESTAMPTZ,
  "deposited_at" TIMESTAMPTZ,
  "deposited_by" UUID,
  "collected_usd" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "collected_cdf" DECIMAL(18,0) NOT NULL DEFAULT 0,
  "expenses_before_usd" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "expenses_before_cdf" DECIMAL(18,0) NOT NULL DEFAULT 0,
  "deposited_usd" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "deposited_cdf" DECIMAL(18,0) NOT NULL DEFAULT 0,
  "note" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cash_remittances_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "cash_remittances_number_key" ON "cash_remittances"("number");
CREATE INDEX "cash_remittances_status_created_at_idx" ON "cash_remittances"("status", "created_at");
CREATE INDEX "cash_remittances_agent_id_created_at_idx" ON "cash_remittances"("agent_id", "created_at");

CREATE TABLE "cash_remittance_lines" (
  "id" UUID NOT NULL DEFAULT eyano_uuid_v7(),
  "remittance_id" UUID NOT NULL,
  "store_id" UUID NOT NULL,
  "cash_register_id" UUID NOT NULL,
  "cash_session_id" UUID NOT NULL,
  "counted_usd" DECIMAL(18,2) NOT NULL,
  "counted_cdf" DECIMAL(18,0) NOT NULL,
  "amount_usd" DECIMAL(18,2) NOT NULL,
  "amount_cdf" DECIMAL(18,0) NOT NULL,
  "variance_note" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cash_remittance_lines_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "cash_remittance_lines_cash_session_id_key" ON "cash_remittance_lines"("cash_session_id");
CREATE INDEX "cash_remittance_lines_remittance_id_idx" ON "cash_remittance_lines"("remittance_id");
CREATE INDEX "cash_remittance_lines_store_id_idx" ON "cash_remittance_lines"("store_id");

CREATE TABLE "remittance_expenses" (
  "id" UUID NOT NULL DEFAULT eyano_uuid_v7(),
  "remittance_id" UUID NOT NULL,
  "timing" "remittance_expense_timing" NOT NULL,
  "category" TEXT NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "currency" "currency_code" NOT NULL,
  "spent_at" TIMESTAMPTZ NOT NULL,
  "description" TEXT,
  "receipt_path" TEXT,
  "created_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "remittance_expenses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "remittance_expenses_remittance_id_timing_idx" ON "remittance_expenses"("remittance_id", "timing");

CREATE TABLE "vault_movements" (
  "id" UUID NOT NULL DEFAULT eyano_uuid_v7(),
  "vault_id" UUID NOT NULL,
  "type" "vault_movement_type" NOT NULL,
  "direction" "movement_direction" NOT NULL,
  "amount_usd" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "amount_cdf" DECIMAL(18,0) NOT NULL DEFAULT 0,
  "occurred_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_by" UUID NOT NULL,
  "note" TEXT,
  "reference" TEXT,
  "remittance_id" UUID,
  "remittance_expense_id" UUID,
  "store_id" UUID,
  "supplier_id" UUID,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vault_movements_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "vault_movements_remittance_expense_id_key" ON "vault_movements"("remittance_expense_id");
CREATE INDEX "vault_movements_vault_id_occurred_at_idx" ON "vault_movements"("vault_id", "occurred_at");
CREATE INDEX "vault_movements_type_occurred_at_idx" ON "vault_movements"("type", "occurred_at");
CREATE INDEX "vault_movements_remittance_id_idx" ON "vault_movements"("remittance_id");
CREATE INDEX "vault_movements_store_id_idx" ON "vault_movements"("store_id");

ALTER TABLE "cash_sessions" ADD COLUMN "float_movement_id" UUID;
CREATE UNIQUE INDEX "cash_sessions_float_movement_id_key" ON "cash_sessions"("float_movement_id");

ALTER TABLE "cash_remittances"
  ADD CONSTRAINT "cash_remittances_agent_id_fkey"
  FOREIGN KEY ("agent_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "cash_remittances"
  ADD CONSTRAINT "cash_remittances_deposited_by_fkey"
  FOREIGN KEY ("deposited_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "cash_remittance_lines"
  ADD CONSTRAINT "cash_remittance_lines_remittance_id_fkey"
  FOREIGN KEY ("remittance_id") REFERENCES "cash_remittances"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "cash_remittance_lines"
  ADD CONSTRAINT "cash_remittance_lines_store_id_fkey"
  FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "cash_remittance_lines"
  ADD CONSTRAINT "cash_remittance_lines_cash_register_id_fkey"
  FOREIGN KEY ("cash_register_id") REFERENCES "cash_registers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "cash_remittance_lines"
  ADD CONSTRAINT "cash_remittance_lines_cash_session_id_fkey"
  FOREIGN KEY ("cash_session_id") REFERENCES "cash_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "remittance_expenses"
  ADD CONSTRAINT "remittance_expenses_remittance_id_fkey"
  FOREIGN KEY ("remittance_id") REFERENCES "cash_remittances"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "remittance_expenses"
  ADD CONSTRAINT "remittance_expenses_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "vault_movements"
  ADD CONSTRAINT "vault_movements_vault_id_fkey"
  FOREIGN KEY ("vault_id") REFERENCES "cash_vaults"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "vault_movements"
  ADD CONSTRAINT "vault_movements_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "vault_movements"
  ADD CONSTRAINT "vault_movements_remittance_id_fkey"
  FOREIGN KEY ("remittance_id") REFERENCES "cash_remittances"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "vault_movements"
  ADD CONSTRAINT "vault_movements_remittance_expense_id_fkey"
  FOREIGN KEY ("remittance_expense_id") REFERENCES "remittance_expenses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "vault_movements"
  ADD CONSTRAINT "vault_movements_store_id_fkey"
  FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "vault_movements"
  ADD CONSTRAINT "vault_movements_supplier_id_fkey"
  FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "cash_sessions"
  ADD CONSTRAINT "cash_sessions_float_movement_id_fkey"
  FOREIGN KEY ("float_movement_id") REFERENCES "vault_movements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "cash_vaults" ("code", "name", "status", "balance_usd", "balance_cdf")
VALUES ('CENTRAL', 'Coffre-fort central', 'ACTIVE', 0, 0)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "document_sequences" ("code", "prefix", "next_number", "padding")
VALUES ('REMITTANCE'::"document_sequence_code", 'RV', 1, 6)
ON CONFLICT ("code") DO NOTHING;
