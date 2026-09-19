import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsDateString, IsOptional, IsString, IsUUID, Matches, Min, MinLength } from 'class-validator';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { serializableTransaction } from '../prisma/serializable-transaction';
import { pagination } from '../common/pagination';

class WorkerDto {
  @IsString() @MinLength(2) firstName!: string;
  @IsString() @MinLength(2) lastName!: string;
  @IsOptional() @IsString() phone?: string;
  @Type(() => Number) @Min(0.01) hourlyRate!: number;
}
class WorkEntryDto {
  @IsUUID() workerId!: string;
  @IsUUID() cropId!: string;
  @IsDateString() workDate!: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) startTime!: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) endTime!: string;
  @IsOptional() @Type(() => Number) @Min(0.01) hourlyRate?: number;
  @IsOptional() @IsString() activity?: string;
  @IsOptional() @IsString() notes?: string;
}
class PaymentDto {
  @IsUUID() workerId!: string;
  @IsDateString() periodStart!: string;
  @IsDateString() periodEnd!: string;
  @IsOptional() @IsDateString() paidAt?: string;
  @Type(() => Number) @Min(0.01) amount!: number;
  @IsOptional() @IsString() notes?: string;
}
class VoidDto { @IsString() @MinLength(3) reason!: string; }

@Controller('labor')
export class LaborController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('workers')
  workers(@Query('includeInactive') includeInactive?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.prisma.worker.findMany({
      where: includeInactive === 'true' ? {} : { isActive: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }], ...pagination(page, limit),
    });
  }

  @Post('workers')
  worker(@Body() dto: WorkerDto) {
    return this.prisma.worker.create({ data: { ...this.workerData(dto) } });
  }

  @Patch('workers/:id')
  updateWorker(@Param('id') id: string, @Body() dto: WorkerDto) {
    return this.prisma.worker.update({ where: { id }, data: this.workerData(dto) });
  }

  @Patch('workers/:id/deactivate')
  deactivateWorker(@Param('id') id: string) {
    return this.prisma.worker.update({ where: { id }, data: { isActive: false } });
  }

  @Get('entries')
  entries(@Query('workerId') workerId?: string, @Query('startDate') startDate?: string, @Query('endDate') endDate?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.prisma.workEntry.findMany({
      where: { isVoided: false, ...(workerId ? { workerId } : {}), ...(this.range(startDate, endDate) ? { workDate: this.range(startDate, endDate) } : {}) },
      include: { worker: true, crop: { include: { lot: { include: { farm: true } } } } },
      orderBy: [{ workDate: 'desc' }, { startTime: 'desc' }], ...pagination(page, limit),
    });
  }

  @Post('entries')
  async entry(@Body() dto: WorkEntryDto) {
    const workDate = this.day(dto.workDate);
    const minutes = this.minutes(dto.endTime) - this.minutes(dto.startTime);
    if (minutes <= 0) throw new BadRequestException('La hora de salida debe ser posterior a la hora de entrada.');
    return serializableTransaction(this.prisma, async (tx) => {
      const [worker, crop] = await Promise.all([
        tx.worker.findUnique({ where: { id: dto.workerId } }),
        tx.crop.findUnique({ where: { id: dto.cropId }, include: { lot: { include: { farm: true } } } }),
      ]);
      if (!worker?.isActive) throw new BadRequestException('El trabajador no existe o está inactivo.');
      if (!crop || !crop.isActive || !crop.lot.isActive || !crop.lot.farm.isActive) throw new BadRequestException('El cultivo no está disponible para registrar horas.');
      if (workDate < this.day(crop.plantedAt.toISOString())) throw new BadRequestException('La fecha no puede ser anterior a la siembra del cultivo.');
      const existing = await tx.workEntry.findMany({ where: { workerId: dto.workerId, workDate, isVoided: false }, select: { startTime: true, endTime: true } });
      if (existing.some((row) => this.minutes(dto.startTime) < this.minutes(row.endTime) && this.minutes(dto.endTime) > this.minutes(row.startTime)))
        throw new BadRequestException('El trabajador ya tiene un registro que se traslapa con ese horario.');
      return tx.workEntry.create({
        data: { workerId: dto.workerId, cropId: dto.cropId, workDate, startTime: dto.startTime, endTime: dto.endTime, hours: new Prisma.Decimal(minutes).div(60), hourlyRate: new Prisma.Decimal(dto.hourlyRate ?? worker.hourlyRate), amount: new Prisma.Decimal(minutes).div(60).mul(dto.hourlyRate ?? worker.hourlyRate).toDecimalPlaces(0), activity: dto.activity?.trim() || null, notes: dto.notes?.trim() || null },
        include: { worker: true, crop: { include: { lot: { include: { farm: true } } } } },
      });
    });
  }

  @Patch('entries/:id/void')
  async voidEntry(@Param('id') id: string, @Body() dto: VoidDto) {
    const updated = await this.prisma.workEntry.updateMany({
      where: { id, isVoided: false },
      data: { isVoided: true, voidedAt: new Date(), voidReason: dto.reason.trim() },
    });
    if (updated.count === 0) throw new BadRequestException('El registro no existe o ya fue anulado.');
    return this.prisma.workEntry.findUniqueOrThrow({ where: { id } });
  }

  @Get('summary')
  async summary(@Query('workerId') workerId: string, @Query('startDate') startDate: string, @Query('endDate') endDate: string) {
    if (!workerId || !startDate || !endDate) throw new BadRequestException('Debe indicar trabajador y período.');
    const range = this.range(startDate, endDate)!;
    const [entries, payments] = await Promise.all([
      this.prisma.workEntry.findMany({ where: { workerId, isVoided: false, workDate: range }, include: { crop: { include: { lot: { include: { farm: true } } } } }, orderBy: { workDate: 'asc' } }),
      this.prisma.workerPayment.findMany({ where: { workerId, periodStart: { gte: this.day(startDate) }, periodEnd: { lte: this.day(endDate) } }, orderBy: { paidAt: 'desc' } }),
    ]);
    const hours = entries.reduce((sum, row) => sum.plus(row.hours), new Prisma.Decimal(0));
    const earned = entries.reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0));
    const paid = payments.reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0));
    return { entries, payments, hours, earned, paid, balance: earned.minus(paid) };
  }

  @Get('payments')
  payments(@Query('workerId') workerId?: string, @Query('startDate') startDate?: string, @Query('endDate') endDate?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.prisma.workerPayment.findMany({
      where: { ...(workerId ? { workerId } : {}), ...(this.range(startDate, endDate) ? { paidAt: this.range(startDate, endDate) } : {}) },
      include: { worker: true },
      orderBy: { paidAt: 'desc' }, ...pagination(page, limit),
    });
  }

  @Post('payments')
  async payment(@Body() dto: PaymentDto) {
    const periodStart = this.day(dto.periodStart); const periodEnd = this.day(dto.periodEnd);
    if (periodEnd < periodStart) throw new BadRequestException('El fin del período no puede ser anterior al inicio.');
    const range = this.range(dto.periodStart, dto.periodEnd)!;
    return serializableTransaction(this.prisma, async (tx) => {
      const worker = await tx.worker.findUnique({ where: { id: dto.workerId } });
      if (!worker) throw new BadRequestException('Trabajador no encontrado.');
      const [entries, payments] = await Promise.all([
        tx.workEntry.findMany({ where: { workerId: dto.workerId, isVoided: false, workDate: range }, select: { amount: true } }),
        tx.workerPayment.findMany({ where: { workerId: dto.workerId, periodStart, periodEnd }, select: { amount: true } }),
      ]);
      const earned = entries.reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0));
      const paid = payments.reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0));
      if (paid.plus(dto.amount).greaterThan(earned)) throw new BadRequestException('El pago supera el saldo pendiente de este período.');
      return tx.workerPayment.create({ data: { workerId: dto.workerId, periodStart, periodEnd, paidAt: dto.paidAt ? this.day(dto.paidAt) : new Date(), amount: new Prisma.Decimal(dto.amount), notes: dto.notes?.trim() || null } });
    });
  }

  private workerData(dto: WorkerDto) { return { firstName: dto.firstName.trim(), lastName: dto.lastName.trim(), phone: dto.phone?.trim() || null, hourlyRate: new Prisma.Decimal(dto.hourlyRate) }; }
  private minutes(time: string) { const [h, m] = time.split(':').map(Number); return h * 60 + m; }
  private day(value: string) { return new Date(`${value.slice(0, 10)}T00:00:00.000Z`); }
  private range(start?: string, end?: string): Prisma.DateTimeFilter | undefined { if (!start && !end) return undefined; const result: Prisma.DateTimeFilter = {}; if (start) result.gte = this.day(start); if (end) { const after = this.day(end); after.setUTCDate(after.getUTCDate() + 1); result.lt = after; } return result; }
}
