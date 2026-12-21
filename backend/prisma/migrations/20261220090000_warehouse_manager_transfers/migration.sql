-- Le gestionnaire d'entrepôt crée les transferts de l'entrepôt vers les boutiques.
-- La validation reste réservée aux rôles qui ont transfers.validate.
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r."code" = 'WAREHOUSE_MANAGER'
  AND p."code" = 'transfers.create'
ON CONFLICT DO NOTHING;
