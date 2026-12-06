import { MovementDirection, Prisma, VaultMovementType } from "@prisma/client";
import { HttpStatus } from "@nestjs/common";
import { moneyString } from "../../common/money";
import { ApiException } from "../../common/exceptions/api.exception";
import { VAULT_ERROR } from "./cash-vault.constants";

export type VaultTx = Prisma.TransactionClient;

export function directionForType(type: VaultMovementType): MovementDirection {
  switch (type) {
    case VaultMovementType.REMITTANCE_DEPOSIT:
    case VaultMovementType.ADJUSTMENT_IN:
      return MovementDirection.IN;
    case VaultMovementType.AGENT_EXPENSE:
    case VaultMovementType.FLOAT_OUT:
    case VaultMovementType.PURCHASE_PAYMENT:
    case VaultMovementType.BANK_DEPOSIT:
    case VaultMovementType.PAYMENT:
    case VaultMovementType.ADJUSTMENT_OUT:
      return MovementDirection.OUT;
    default: {
      const _exhaustive: never = type;
      return _exhaustive;
    }
  }
}

export async function applyVaultBalanceChange(
  tx: VaultTx,
  vaultId: string,
  direction: MovementDirection,
  amountUsd: number,
  amountCdf: number,
): Promise<{ balanceUsd: number; balanceCdf: number }> {
  const vault = await tx.cashVault.findUnique({ where: { id: vaultId } });
  if (!vault) {
    throw new ApiException(VAULT_ERROR.NOT_FOUND, "Coffre-fort introuvable.", HttpStatus.NOT_FOUND,
    );
  }

  const currentUsd = Number(vault.balanceUsd);
  const currentCdf = Number(vault.balanceCdf);
  const nextUsd =
    direction === MovementDirection.IN ? round2(currentUsd + amountUsd) : round2(currentUsd - amountUsd);
  const nextCdf =
    direction === MovementDirection.OUT ? round0(currentCdf - amountCdf) : round0(currentCdf + amountCdf);

  if (direction === MovementDirection.OUT && (nextUsd < -0.001 || nextCdf < -0.001)) {
    throw new ApiException(VAULT_ERROR.INSUFFICIENT_BALANCE, "Solde du coffre insuffisant pour cette opération.", HttpStatus.CONFLICT,
    );
  }

  const updated = await tx.cashVault.update({
    where: { id: vaultId },
    data: {
      balanceUsd: moneyString(Math.max(0, nextUsd)),
      balanceCdf: moneyString(Math.max(0, nextCdf), 0),
    },
  });

  return {
    balanceUsd: Number(updated.balanceUsd),
    balanceCdf: Number(updated.balanceCdf),
  };
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function round0(value: number): number {
  return Math.round(value);
}
