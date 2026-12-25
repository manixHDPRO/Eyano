import { IsUUID } from "class-validator";

export class PosSessionExpensesQueryDto {
  @IsUUID()
  cashSessionId!: string;
}
