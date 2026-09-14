import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsDateString, IsInt, IsOptional, IsUUID, Min, ValidateNested } from 'class-validator';

class PurchaseItemDto {
  @IsUUID() productId!: string;
  @Type(() => Number) @IsInt() @Min(1) packageUnits!: number;
  @Type(() => Number) @Min(0.01) unitPrice!: number;
}
export class CreatePurchaseDto {
  @IsUUID() supplierId!: string;
  @IsOptional() @IsDateString() receivedAt?: string;
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PurchaseItemDto)
  items!: PurchaseItemDto[];
}
