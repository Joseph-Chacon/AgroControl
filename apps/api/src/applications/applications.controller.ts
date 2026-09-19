import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';
import { CreateApplicationDto } from './dto/create-application.dto';
import { ApplicationsService } from './applications.service';
import { CurrentUser } from '../auth/current-user.decorator';

class VoidApplicationDto {
  @IsString() @MinLength(3) reason!: string;
}

@ApiTags('Aplicaciones')
@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}
  @Get()
  @ApiOperation({ summary: 'Listar aplicaciones y sus costos' })
  findAll(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.applications.findAll(page, limit);
  }
  @Post()
  @ApiOperation({ summary: 'Registrar aplicación, descontar inventario y calcular costo' })
  create(@Body() dto: CreateApplicationDto) {
    return this.applications.create(dto);
  }
  @Patch(':id/void')
  void(@Param('id') id: string, @Body() dto: VoidApplicationDto, @CurrentUser('sub') actorId: string) {
    return this.applications.void(id, dto.reason, actorId);
  }
}
