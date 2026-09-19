import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FinanceController } from './finance.controller';
import { PdfReportService } from './pdf-report.service';
@Module({ controllers: [FinanceController], providers: [PrismaService, PdfReportService] })
export class FinanceModule {}
