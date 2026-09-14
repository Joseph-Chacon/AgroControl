import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { LaborController } from './labor.controller';

@Module({ controllers: [LaborController], providers: [PrismaService] })
export class LaborModule {}
