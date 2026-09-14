import { BadRequestException, Body, Controller, Get, Headers, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { HarvestGrade, Prisma } from '@prisma/client';
import { resolve } from 'node:path';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';

const escapeHtml = (value: string | null | undefined) =>
  (value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
class ExpenseDto {
  @IsUUID() cropId!: string;
  @IsOptional() @IsDateString() occurredAt?: string;
  @IsString() description!: string;
  @Type(() => Number) @Min(0.01) amount!: number;
}
class SaleDto {
  @IsUUID() cropId!: string;
  @IsOptional() @IsUUID() customerId?: string;
  @IsOptional() @IsDateString() soldAt?: string;
  @Type(() => Number) @Min(0.01) total!: number;
}
class HarvestItemDto {
  @IsEnum(HarvestGrade) grade!: HarvestGrade;
  @Type(() => Number) @IsInt() @Min(1) boxes!: number;
  @IsOptional() @Type(() => Number) @Min(0) unitPrice?: number;
}
class HarvestDto {
  @IsUUID() cropId!: string;
  @IsOptional() @IsDateString() harvestedAt?: string;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => HarvestItemDto) items!: HarvestItemDto[];
}
class HarvestPriceDto {
  @IsEnum(HarvestGrade) grade!: HarvestGrade;
  @Type(() => Number) @Min(0) unitPrice!: number;
}
class UpdateHarvestPricesDto {
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => HarvestPriceDto) items!: HarvestPriceDto[];
}
class CustomerDto {
  @IsString() name!: string;
}
class TransportTripDto {
  @IsUUID() cropId!: string;
  @IsOptional() @IsDateString() tripDate?: string;
  @Type(() => Number) @Min(0.01) amount!: number;
  @IsOptional() @IsString() notes?: string;
}
class VoidDto {
  @IsString() @MinLength(3) reason!: string;
}
@ApiTags('Finanzas y reportes')
@Controller('finance')
export class FinanceController {
  constructor(private readonly prisma: PrismaService) {}
  @Post('customers') customer(@Body() dto: CustomerDto) {
    return this.prisma.customer.create({ data: { name: dto.name.trim() } });
  }
  @Get('customers') customers() {
    return this.prisma.customer.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } });
  }
  @Patch('customers/:id') updateCustomer(@Param('id') id: string, @Body() dto: CustomerDto) {
    return this.prisma.customer.update({ where: { id }, data: { name: dto.name.trim() } });
  }
  @Patch('customers/:id/deactivate') deactivateCustomer(@Param('id') id: string) {
    return this.prisma.customer.update({ where: { id }, data: { isActive: false } });
  }
  @Post('harvests') async harvest(@Body() dto: HarvestDto) {
    const harvestedAt = dto.harvestedAt ? new Date(dto.harvestedAt) : new Date();
    await this.validCrop(dto.cropId, harvestedAt);
    const boxes = dto.items.reduce((sum, item) => sum + item.boxes, 0);
    return this.prisma.harvest.create({
      data: {
        cropId: dto.cropId,
        harvestedAt,
        quantity: new Prisma.Decimal(boxes),
        unit: 'CAJAS',
        items: {
          create: dto.items.map((item) => ({
            grade: item.grade,
            boxes: item.boxes,
            unitPrice: item.unitPrice === undefined ? null : new Prisma.Decimal(item.unitPrice),
            total: item.unitPrice === undefined ? null : new Prisma.Decimal(item.boxes).mul(item.unitPrice),
          })),
        },
      },
      include: { items: true, crop: { include: { lot: { include: { farm: true } } } } },
    });
  }
  @Get('harvests') harvests(@Query('cropId') cropId?: string) {
    return this.prisma.harvest.findMany({
      where: { isVoided: false, ...(cropId ? { cropId } : {}) },
      include: { items: true, crop: { include: { lot: { include: { farm: true } } } } },
      orderBy: { harvestedAt: 'desc' },
    });
  }
  @Patch('harvests/:id/prices') async updateHarvestPrices(@Param('id') id: string, @Body() dto: UpdateHarvestPricesDto) {
    const harvest = await this.prisma.harvest.findUniqueOrThrow({ where: { id }, include: { items: true } });
    const operations = dto.items.flatMap((update) => {
      const item = harvest.items.find((value) => value.grade === update.grade);
      return item
        ? [
            this.prisma.harvestItem.update({
              where: { id: item.id },
              data: { unitPrice: new Prisma.Decimal(update.unitPrice), total: new Prisma.Decimal(item.boxes).mul(update.unitPrice) },
            }),
          ]
        : [];
    });
    await this.prisma.$transaction(operations);
    return this.prisma.harvest.findUnique({
      where: { id },
      include: { items: true, crop: { include: { lot: { include: { farm: true } } } } },
    });
  }
  @Patch('harvests/:id/void') voidHarvest(@Param('id') id: string, @Body() dto: VoidDto, @Headers('x-agrocontrol-actor') actorId?: string) {
    return this.voidRecord('HARVEST', id, dto.reason, actorId, () =>
      this.prisma.harvest.update({ where: { id }, data: { isVoided: true, voidedAt: new Date(), voidReason: dto.reason.trim() } }),
    );
  }
  @Post('transport-trips') async trip(@Body() dto: TransportTripDto) {
    const tripDate = dto.tripDate ? new Date(dto.tripDate) : new Date();
    await this.validCrop(dto.cropId, tripDate);
    return this.prisma.transportTrip.create({
      data: { cropId: dto.cropId, tripDate, amount: new Prisma.Decimal(dto.amount), notes: dto.notes?.trim() },
    });
  }
  @Get('transport-trips') trips(@Query('cropId') cropId?: string) {
    return this.prisma.transportTrip.findMany({
      where: { isVoided: false, ...(cropId ? { cropId } : {}) },
      include: { crop: { include: { lot: true } } },
      orderBy: { tripDate: 'desc' },
    });
  }
  @Patch('transport-trips/:id/void') voidTrip(
    @Param('id') id: string,
    @Body() dto: VoidDto,
    @Headers('x-agrocontrol-actor') actorId?: string,
  ) {
    return this.voidRecord('TRANSPORT_TRIP', id, dto.reason, actorId, () =>
      this.prisma.transportTrip.update({ where: { id }, data: { isVoided: true, voidedAt: new Date(), voidReason: dto.reason.trim() } }),
    );
  }
  @Post('expenses') async expense(@Body() dto: ExpenseDto) {
    const occurredAt = dto.occurredAt ? new Date(dto.occurredAt) : new Date();
    await this.validCrop(dto.cropId, occurredAt);
    return this.prisma.expense.create({
      data: { cropId: dto.cropId, occurredAt, description: dto.description.trim(), amount: new Prisma.Decimal(dto.amount) },
    });
  }
  @Get('expenses') expenses(@Query('cropId') cropId?: string) {
    return this.prisma.expense.findMany({
      where: { isVoided: false, ...(cropId ? { cropId } : {}) },
      include: { crop: { include: { lot: { include: { farm: true } } } } },
      orderBy: { occurredAt: 'desc' },
    });
  }
  @Patch('expenses/:id/void') voidExpense(@Param('id') id: string, @Body() dto: VoidDto, @Headers('x-agrocontrol-actor') actorId?: string) {
    return this.voidRecord('EXPENSE', id, dto.reason, actorId, () =>
      this.prisma.expense.update({ where: { id }, data: { isVoided: true, voidedAt: new Date(), voidReason: dto.reason.trim() } }),
    );
  }
  @Post('sales') async sale(@Body() dto: SaleDto) {
    const soldAt = dto.soldAt ? new Date(dto.soldAt) : new Date();
    await this.validCrop(dto.cropId, soldAt);
    const code = `VTA-${((await this.prisma.sale.count()) + 1).toString().padStart(6, '0')}`;
    return this.prisma.sale.create({
      data: { code, cropId: dto.cropId, customerId: dto.customerId, soldAt, total: new Prisma.Decimal(dto.total) },
    });
  }
  @Get('sales') sales(@Query('cropId') cropId?: string) {
    return this.prisma.sale.findMany({
      where: { isVoided: false, ...(cropId ? { cropId } : {}) },
      include: { crop: { include: { lot: { include: { farm: true } } } }, customer: true },
      orderBy: { soldAt: 'desc' },
    });
  }
  @Patch('sales/:id/void') voidSale(@Param('id') id: string, @Body() dto: VoidDto, @Headers('x-agrocontrol-actor') actorId?: string) {
    return this.voidRecord('SALE', id, dto.reason, actorId, () =>
      this.prisma.sale.update({ where: { id }, data: { isVoided: true, voidedAt: new Date(), voidReason: dto.reason.trim() } }),
    );
  }
  @Get('profitability') profitability(
    @Query('cropId') cropId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.cropProfitability(cropId, startDate, endDate);
  }
  @Get('crop-profitability') cropProfitability(
    @Query('cropId') cropId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    const range = this.dateRange(startDate, endDate);
    return this.buildCropReport(cropId, range);
  }
  @Get('crop-detailed-costs') cropDetailedCosts(
    @Query('cropId') cropId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.buildDetailedCostReport(cropId, this.dateRange(startDate, endDate));
  }
  @Get('crop-detailed-costs.pdf')
  async cropDetailedCostsPdf(
    @Query('cropId') cropId: string,
    @Res() response: Response,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ): Promise<void> {
    const report = await this.buildDetailedCostReport(cropId, this.dateRange(startDate, endDate));
    process.env.PLAYWRIGHT_BROWSERS_PATH = resolve(__dirname, '../../.playwright-browsers');
    const { chromium } = await import('playwright');
    const browser = await chromium.launch({ headless: true, channel: 'chromium' });
    try {
      const page = await browser.newPage();
      await page.setContent(this.detailedCostPdfHtml(report), { waitUntil: 'load' });
      const pdf = await page.pdf({
        format: 'A4',
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: '<div></div>',
        footerTemplate:
          '<div style="width:100%;font-size:8px;color:#55705c;text-align:center">AgroControl · Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>',
        margin: { top: '14mm', right: '12mm', bottom: '16mm', left: '12mm' },
      });
      response.setHeader('Content-Type', 'application/pdf');
      response.setHeader('Content-Disposition', 'attachment; filename="reporte-detallado-costos.pdf"');
      response.setHeader('Content-Length', pdf.length.toString());
      response.end(pdf);
    } finally {
      await browser.close();
    }
  }
  @Get('lot-profitability') async lotProfitability(@Query('lotId') lotId: string) {
    const [lot, applications, expenses, transport, harvestItems, sales, labor] = await Promise.all([
      this.prisma.lot.findUnique({ where: { id: lotId }, include: { farm: true, crops: true } }),
      this.prisma.application.aggregate({ where: { lotId, isVoided: false }, _sum: { totalCost: true } }),
      this.prisma.expense.aggregate({ where: { isVoided: false, crop: { lotId } }, _sum: { amount: true } }),
      this.prisma.transportTrip.aggregate({ where: { isVoided: false, crop: { lotId } }, _sum: { amount: true } }),
      this.prisma.harvestItem.aggregate({ where: { harvest: { isVoided: false, crop: { lotId } } }, _sum: { boxes: true, total: true } }),
      this.prisma.sale.aggregate({ where: { isVoided: false, crop: { lotId } }, _sum: { total: true } }),
      this.prisma.workEntry.findMany({ where: { isVoided: false, crop: { lotId } }, select: { amount: true } }),
    ]);
    const applicationCost = applications._sum.totalCost ?? new Prisma.Decimal(0);
    const expenseCost = expenses._sum.amount ?? new Prisma.Decimal(0);
    const transportCost = transport._sum.amount ?? new Prisma.Decimal(0);
    const laborCost = this.laborCost(labor);
    const totalCost = applicationCost.plus(expenseCost).plus(transportCost).plus(laborCost);
    const harvestValue = harvestItems._sum.total ?? new Prisma.Decimal(0);
    const salesRevenue = sales._sum.total ?? new Prisma.Decimal(0);
    const realizedRevenue = salesRevenue.isZero() ? harvestValue : salesRevenue;
    return {
      lot,
      productionBoxes: harvestItems._sum.boxes ?? 0,
      harvestValue,
      salesRevenue,
      realizedRevenue,
      applicationCost,
      expenseCost,
      transportCost,
      laborCost,
      totalCost,
      estimatedProfit: harvestValue.minus(totalCost),
      realizedProfit: realizedRevenue.minus(totalCost),
      estimatedProfitabilityPercent: harvestValue.isZero() ? 0 : harvestValue.minus(totalCost).div(harvestValue).mul(100),
      realizedProfitabilityPercent: realizedRevenue.isZero() ? 0 : realizedRevenue.minus(totalCost).div(realizedRevenue).mul(100),
    };
  }

  private async buildCropReport(cropId: string, range?: Prisma.DateTimeFilter) {
    if (!cropId) throw new Error('Debe seleccionar un cultivo.');
    const [crop, applications, expenses, transport, harvestItems, sales, labor] = await Promise.all([
      this.prisma.crop.findUniqueOrThrow({ where: { id: cropId }, include: { lot: { include: { farm: true } } } }),
      this.prisma.application.aggregate({
        where: { cropId, isVoided: false, ...(range ? { appliedAt: range } : {}) },
        _sum: { totalCost: true },
      }),
      this.prisma.expense.aggregate({
        where: { cropId, isVoided: false, ...(range ? { occurredAt: range } : {}) },
        _sum: { amount: true },
      }),
      this.prisma.transportTrip.aggregate({
        where: { cropId, isVoided: false, ...(range ? { tripDate: range } : {}) },
        _sum: { amount: true },
      }),
      this.prisma.harvestItem.aggregate({
        where: { harvest: { cropId, isVoided: false, ...(range ? { harvestedAt: range } : {}) } },
        _sum: { boxes: true, total: true },
      }),
      this.prisma.sale.aggregate({ where: { cropId, isVoided: false, ...(range ? { soldAt: range } : {}) }, _sum: { total: true } }),
      this.prisma.workEntry.findMany({ where: { cropId, isVoided: false, ...(range ? { workDate: range } : {}) }, select: { amount: true } }),
    ]);
    const applicationCost = applications._sum.totalCost ?? new Prisma.Decimal(0);
    const expenseCost = expenses._sum.amount ?? new Prisma.Decimal(0);
    const transportCost = transport._sum.amount ?? new Prisma.Decimal(0);
    const laborCost = this.laborCost(labor);
    const totalCost = applicationCost.plus(expenseCost).plus(transportCost).plus(laborCost);
    const harvestValue = harvestItems._sum.total ?? new Prisma.Decimal(0);
    const salesRevenue = sales._sum.total ?? new Prisma.Decimal(0);
    // El precio por caja confirmado se considera ingreso realizado mientras no exista una venta registrada.
    const realizedRevenue = salesRevenue.isZero() ? harvestValue : salesRevenue;
    return {
      crop,
      lot: crop.lot,
      productionBoxes: harvestItems._sum.boxes ?? 0,
      harvestValue,
      salesRevenue,
      realizedRevenue,
      incomeSource: salesRevenue.isZero() ? 'COSECHA_VALORADA' : 'VENTAS_REGISTRADAS',
      applicationCost,
      expenseCost,
      transportCost,
      laborCost,
      totalCost,
      estimatedProfit: harvestValue.minus(totalCost),
      realizedProfit: realizedRevenue.minus(totalCost),
      estimatedProfitabilityPercent: harvestValue.isZero() ? 0 : harvestValue.minus(totalCost).div(harvestValue).mul(100),
      realizedProfitabilityPercent: realizedRevenue.isZero() ? 0 : realizedRevenue.minus(totalCost).div(realizedRevenue).mul(100),
    };
  }

  private async buildDetailedCostReport(cropId: string, range?: Prisma.DateTimeFilter) {
    if (!cropId) throw new BadRequestException('Debe seleccionar un cultivo.');
    const [crop, applications, expenses, labor] = await Promise.all([
      this.prisma.crop.findUniqueOrThrow({ where: { id: cropId }, include: { lot: { include: { farm: true } } } }),
      this.prisma.application.findMany({
        where: { cropId, isVoided: false, ...(range ? { appliedAt: range } : {}) },
        include: { items: { include: { product: true } } },
        orderBy: { appliedAt: 'asc' },
      }),
      this.prisma.expense.findMany({
        where: { cropId, isVoided: false, ...(range ? { occurredAt: range } : {}) },
        orderBy: { occurredAt: 'asc' },
      }),
      this.prisma.workEntry.findMany({
        where: { cropId, isVoided: false, ...(range ? { workDate: range } : {}) },
        include: { worker: true },
        orderBy: [{ workDate: 'asc' }, { startTime: 'asc' }],
      }),
    ]);
    const applicationTotal = applications.reduce((sum, application) => sum.plus(application.totalCost), new Prisma.Decimal(0));
    const expenseTotal = expenses.reduce((sum, expense) => sum.plus(expense.amount), new Prisma.Decimal(0));
    const laborTotal = this.laborCost(labor);
    return {
      crop,
      period: { startDate: range?.gte ?? null, endDate: range?.lt ?? null },
      applications,
      expenses,
      labor,
      applicationTotal,
      expenseTotal,
      laborTotal,
      totalCost: applicationTotal.plus(expenseTotal).plus(laborTotal),
    };
  }

  private detailedCostPdfHtml(report: Awaited<ReturnType<FinanceController['buildDetailedCostReport']>>) {
    const money = (value: { toString(): string }) => {
      const numeric = Number(value.toString());
      const [integer, decimals] = Math.abs(numeric).toFixed(2).split('.');
      return `${numeric < 0 ? '-' : ''}${integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${decimals}`;
    };
    const date = (value: Date) => value.toISOString().slice(0, 10);
    const applications = report.applications.length
      ? report.applications
          .map(
            (application) => `<section class="application">
              <div class="application-title"><div><strong>${escapeHtml(application.code)}</strong><span>${date(application.appliedAt)}</span></div><strong>₡${money(application.totalCost)}</strong></div>
              ${application.notes ? `<p class="notes">Detalle: ${escapeHtml(application.notes)}</p>` : ''}
              <table><colgroup><col class="product-column"><col class="quantity-column"><col class="unit-price-column"><col class="line-total-column"></colgroup><thead><tr><th>Producto aplicado</th><th>Cantidad</th><th>Precio unitario</th><th>Total línea</th></tr></thead><tbody>
              ${application.items
                .map(
                  (item) => `<tr><td>${escapeHtml(item.product.name)}</td><td>${item.quantity.toString()} ${item.product.baseUnit}</td><td>₡${money(item.averageCost)}</td><td>₡${money(item.totalCost)}</td></tr>`,
                )
                .join('')}
              </tbody><tfoot><tr><th colspan="3">Total de aplicación</th><th>₡${money(application.totalCost)}</th></tr></tfoot></table>
            </section>`,
          )
          .join('')
      : '<p class="empty">No hay aplicaciones registradas en este período.</p>';
    const expenses = report.expenses.length
      ? `<table><thead><tr><th>Fecha</th><th>Detalle</th><th>Monto</th></tr></thead><tbody>${report.expenses
          .map(
            (expense) => `<tr><td>${date(expense.occurredAt)}</td><td>${escapeHtml(expense.description)}</td><td>₡${money(expense.amount)}</td></tr>`,
          )
          .join('')}</tbody><tfoot><tr><th colspan="2">Total gastos</th><th>₡${money(report.expenseTotal)}</th></tr></tfoot></table>`
      : '<p class="empty">No hay gastos registrados en este período.</p>';
    const labor = report.labor.length
      ? `<table><thead><tr><th>Fecha</th><th>Trabajador</th><th>Actividad</th><th>Horas</th><th>Monto</th></tr></thead><tbody>${report.labor
          .map(
            (entry) => `<tr><td>${date(entry.workDate)}</td><td>${escapeHtml(`${entry.worker.firstName} ${entry.worker.lastName}`)}</td><td>${escapeHtml(entry.activity) || '—'}</td><td>${entry.hours.toString()}</td><td>₡${money(entry.amount)}</td></tr>`,
          )
          .join('')}</tbody><tfoot><tr><th colspan="4">Total mano de obra</th><th>₡${money(report.laborTotal)}</th></tr></tfoot></table>`
      : '<p class="empty">No hay jornadas registradas en este período.</p>';
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>
      * { box-sizing: border-box; } body { color: #183625; font-family: Arial, sans-serif; font-size: 10px; } h1 { margin: 3px 0; font-size: 20px; } h2 { margin: 24px 0 8px; color: #39704a; font-size: 13px; } .eyebrow { margin: 0; color: #39704a; font-size: 9px; font-weight: 700; letter-spacing: .8px; } .meta { margin: 5px 0 18px; color: #55705c; } .application { margin: 10px 0; padding: 10px; border: 1px solid #dce8de; border-radius: 5px; break-inside: avoid; } .application-title, .total { display: flex; justify-content: space-between; gap: 12px; } .application-title span { margin-left: 8px; color: #55705c; } .notes, .empty { color: #55705c; } table { width: 100%; border-collapse: collapse; } .application table { table-layout: fixed; } .product-column { width: 46%; } .quantity-column { width: 18%; } .unit-price-column { width: 18%; } .line-total-column { width: 18%; } th, td { padding: 6px; border-bottom: 1px solid #dce8de; text-align: left; } th { color: #39704a; font-size: 9px; } th:nth-last-child(-n+2), td:nth-last-child(-n+2) { text-align: right; } tfoot th { border-top: 1px solid #98bba1; } .section-total { margin: 10px 0; padding-top: 8px; border-top: 1px solid #98bba1; } .grand-total { margin-top: 18px; padding: 12px; background: #eaf6ed; font-size: 13px; } @media print { thead { display: table-header-group; } }
    </style></head><body>
      <p class="eyebrow">AGROCONTROL · REPORTE DETALLADO DE COSTOS</p><h1>${escapeHtml(report.crop.lot.farm.name)} · ${escapeHtml(report.crop.lot.name)} · ${escapeHtml(report.crop.name)}</h1>
      <p class="meta">Período: ${report.period.startDate ? date(report.period.startDate as Date) : 'Inicio del ciclo'} — ${report.period.endDate ? date(new Date((report.period.endDate as Date).getTime() - 1)) : 'Actualidad'} · Generado: ${date(new Date())}</p>
      <h2>Aplicaciones</h2>${applications}<p class="section-total total"><span>Total aplicaciones</span><strong>₡${money(report.applicationTotal)}</strong></p>
      <h2>Gastos directos</h2>${expenses}<h2>Mano de obra</h2>${labor}<p class="grand-total total"><span>Total de costos del período</span><strong>₡${money(report.totalCost)}</strong></p>
    </body></html>`;
  }

  private dateRange(startDate?: string, endDate?: string): Prisma.DateTimeFilter | undefined {
    if (!startDate && !endDate) return undefined;
    const range: Prisma.DateTimeFilter = {};
    if (startDate) range.gte = new Date(`${startDate}T00:00:00.000Z`);
    if (endDate) {
      const end = new Date(`${endDate}T00:00:00.000Z`);
      end.setUTCDate(end.getUTCDate() + 1);
      range.lt = end;
    }
    return range;
  }

  private laborCost(entries: { amount: Prisma.Decimal }[]) {
    return entries.reduce((sum, entry) => sum.plus(entry.amount), new Prisma.Decimal(0));
  }

  private async validCrop(cropId: string, occurredAt: Date) {
    const crop = await this.prisma.crop.findUnique({ where: { id: cropId }, include: { lot: { include: { farm: true } } } });
    if (!crop) throw new BadRequestException('Cultivo no encontrado.');
    const start = new Date(crop.plantedAt);
    start.setHours(0, 0, 0, 0);
    if (occurredAt < start) throw new BadRequestException('La fecha del registro no puede ser anterior a la siembra del cultivo.');
    if (crop.isActive) {
      if (!crop.lot.isActive || !crop.lot.farm.isActive)
        throw new BadRequestException('El cultivo pertenece a una finca o lote inactivo; active la estructura antes de registrar.');
      return crop;
    }
    if (!crop.removedAt) throw new BadRequestException('El ciclo está cerrado sin fecha de retiro y no admite registros.');
    const end = new Date(crop.removedAt);
    end.setHours(23, 59, 59, 999);
    if (occurredAt > end)
      throw new BadRequestException(
        'El ciclo está cerrado. Solo se permiten registros históricos entre la siembra y el retiro de las matas.',
      );
    return crop;
  }

  private async voidRecord(
    entityType: string,
    entityId: string,
    reason: string,
    actorId: string | undefined,
    update: () => Promise<unknown>,
  ) {
    const active = await this.activeRecord(entityType, entityId);
    if (!active) throw new BadRequestException(`${this.documentLabel(entityType)} no existe o ya fue anulada.`);
    const record = await update();
    await this.prisma.auditLog.create({ data: { entityType, entityId, action: 'VOIDED', reason: reason.trim(), actorId } });
    return record;
  }

  private documentLabel(entityType: string) {
    return (
      ({ HARVEST: 'La cosecha', TRANSPORT_TRIP: 'El viaje', EXPENSE: 'El gasto', SALE: 'La venta' } as Record<string, string>)[
        entityType
      ] ?? 'El documento'
    );
  }
  private activeRecord(entityType: string, id: string) {
    if (entityType === 'HARVEST') return this.prisma.harvest.findFirst({ where: { id, isVoided: false }, select: { id: true } });
    if (entityType === 'TRANSPORT_TRIP')
      return this.prisma.transportTrip.findFirst({ where: { id, isVoided: false }, select: { id: true } });
    if (entityType === 'EXPENSE') return this.prisma.expense.findFirst({ where: { id, isVoided: false }, select: { id: true } });
    return this.prisma.sale.findFirst({ where: { id, isVoided: false }, select: { id: true } });
  }
}
