import { BaseUnit } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsNumber, IsOptional, IsString, Min, MinLength } from 'class-validator';

export class UpdateProductDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsEnum(BaseUnit)
  baseUnit!: BaseUnit;

  @Type(() => Number)
  @IsNumber()
  @Min(0.0001)
  packageQuantity!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minStock?: number;
}
