import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { type Pagination, paginationSchema } from '../common/pagination.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  type CreateFactoryContractDto,
  createFactoryContractSchema,
} from './factory-contracts.schemas.js';
import { FactoryContractsService } from './factory-contracts.service.js';

const listQuerySchema = paginationSchema.extend({
  factoryId: z.coerce.number().int().positive().optional(),
});
type ListQuery = Pagination & { factoryId?: number };

@ApiTags('factory-contracts')
@ApiBearerAuth()
@Controller('factory-contracts')
export class FactoryContractsController {
  constructor(private readonly contracts: FactoryContractsService) {}

  @Roles('factory', 'admin')
  @Get()
  @ApiOperation({
    summary: 'Contracts of my factory (admin: all, optional factoryId)',
  })
  list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(listQuerySchema)) q: ListQuery,
  ) {
    return this.contracts.list(user, q, q.factoryId);
  }

  @Roles('admin')
  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a contract for a factory (admin only)' })
  create(
    @Body(new ZodValidationPipe(createFactoryContractSchema))
    dto: CreateFactoryContractDto,
  ) {
    return this.contracts.create(dto);
  }

  @Roles('admin')
  @HttpCode(200)
  @Post(':id/end')
  @ApiOperation({ summary: 'End a contract today (admin)' })
  end(@Param('id', ParseIntPipe) id: number) {
    return this.contracts.end(id);
  }
}
