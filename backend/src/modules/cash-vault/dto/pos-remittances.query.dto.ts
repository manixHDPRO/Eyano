import { IsUUID } from "class-validator";

/** Caisse POS : bordereaux de recouvrement d'une boutique (périmètre vérifié par @StoreScoped). */
export class PosRemittancesQueryDto {
  @IsUUID()
  storeId!: string;
}
