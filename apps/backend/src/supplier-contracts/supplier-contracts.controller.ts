import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  type CreateContractDto,
  type ListContractsDto,
  type UpdateContractDto,
  createContractSchema,
  listContractsSchema,
  updateContractSchema,
} from './supplier-contracts.schemas.js';
import { SupplierContractsService } from './supplier-contracts.service.js';

@ApiTags('supplier-contracts')
@ApiBearerAuth()
@Roles('admin')
@Controller('supplier-contracts')
export class SupplierContractsController {
  constructor(private readonly contracts: SupplierContractsService) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Add a supplier contract. One active contract per supplier and material' })
  create(@CurrentUser() admin: AuthUser, @Body(new ZodValidationPipe(createContractSchema)) dto: CreateContractDto) {
    return this.contracts.create(admin, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List contracts, newest first' })
  list(@Query(new ZodValidationPipe(listContractsSchema)) q: ListContractsDto) {
    return this.contracts.list(q);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One contract' })
  get(@Param('id', ParseIntPipe) id: number) {
    return this.contracts.get(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change contract terms or end it (isActive=false)' })
  update(@CurrentUser() admin: AuthUser, @Param('id', ParseIntPipe) id: number, @Body(new ZodValidationPipe(updateContractSchema)) dto: UpdateContractDto) {
    return this.contracts.update(admin, id, dto);
  }
}
