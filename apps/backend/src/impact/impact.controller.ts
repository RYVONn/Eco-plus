import { Controller, Get, Header, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { type ImpactQueryDto, impactQuerySchema } from './impact.schemas.js';
import { ImpactService } from './impact.service.js';

@ApiTags('impact')
@ApiBearerAuth()
@Controller('me/impact')
export class ImpactController {
  constructor(private readonly impact: ImpactService) {}

  @Roles('citizen', 'business')
  @Get()
  @ApiOperation({ summary: 'My recycled kg per material and an estimated CO2 saving for a date range. CO2 is left empty for a material whose factor has no cited source' })
  mine(@CurrentUser() user: AuthUser, @Query(new ZodValidationPipe(impactQuerySchema)) q: ImpactQueryDto) {
    return this.impact.forUser(user.id, user.role, q);
  }

  @Roles('business')
  @Get('pdf')
  @Header('Content-Type', 'application/pdf')
  @Header('Content-Disposition', 'attachment; filename="ecoplus-impact-statement.pdf"')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: 'Impact statement as a PDF for a business: period, materials, totals, method and sources' })
  async statement(@CurrentUser() user: AuthUser, @Query(new ZodValidationPipe(impactQuerySchema)) q: ImpactQueryDto) {
    return new StreamableFile(await this.impact.statement(user.id, q));
  }
}
