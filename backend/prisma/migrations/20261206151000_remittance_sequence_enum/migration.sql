-- Ajout de la valeur enum (doit être commitée avant utilisation)
ALTER TYPE "document_sequence_code" ADD VALUE IF NOT EXISTS 'REMITTANCE';
