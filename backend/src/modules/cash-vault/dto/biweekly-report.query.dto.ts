import { IsDateString, IsOptional } from "class-validator";

export class BiweeklyReportQueryDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}
