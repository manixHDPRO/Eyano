-- Double authentification (application d'authentification, TOTP)
ALTER TABLE "users"
  ADD COLUMN "two_factor_secret" TEXT,
  ADD COLUMN "two_factor_pending_secret" TEXT,
  ADD COLUMN "two_factor_enabled_at" TIMESTAMPTZ,
  ADD COLUMN "two_factor_last_step" INTEGER,
  ADD COLUMN "two_factor_recovery_codes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Obligatoire pour tous les rôles (les rôles d'administration y sont toujours soumis)
INSERT INTO "app_settings" ("key", "group", "value", "value_type", "is_critical", "description", "updated_at")
VALUES (
  'security.two_factor_required_for_all',
  'security',
  'false'::jsonb,
  'BOOLEAN',
  false,
  'Double authentification obligatoire pour tous les utilisateurs',
  NOW()
)
ON CONFLICT ("key") DO NOTHING;
