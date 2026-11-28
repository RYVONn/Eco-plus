import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { type CreateSlipDto, createSlipSchema } from './weigh-slips.schemas.js';
import { WeighSlipsService } from './weigh-slips.service.js';

@ApiTags('supplier-shipments')
@ApiBearerAuth()
@Roles('admin', 'employee', 'driver')
@Controller('supplier-shipments/:id/slips')
export class WeighSlipsController {
  constructor(private readonly slips: WeighSlipsService) {}

  @Post()
  @HttpCode(201)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'side', 'weightKg', 'signedByName', 'signedByRole'],
      properties: {
        file: { type: 'string', format: 'binary' },
        side: { type: 'string', enum: ['pickup', 'factory'] },
        weightKg: { type: 'string' },
        grossKg: { type: 'string' },
        tareKg: { type: 'string' },
        signedByName: { type: 'string' },
        signedByRole: { type: 'string' },
        slipNumber: { type: 'string' },
      },
    },
  })
  @ApiOperation({ summary: 'Upload a signed weigh slip (JPEG, PNG or PDF). One per side; it cannot be changed afterwards' })
  create(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(createSlipSchema)) dto: CreateSlipDto,
    @UploadedFile() file: { buffer: Buffer } | undefined,
  ) {
    return this.slips.create(user, id, dto, file);
  }

  @Get()
  @ApiOperation({ summary: 'Slips of a supplier shipment' })
  list(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.slips.list(user, id);
  }

  @Get(':slipId/file')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: 'Download the slip file (only people who may see the shipment)' })
  async file(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Param('slipId', ParseIntPipe) slipId: number) {
    const { stream, contentType } = await this.slips.file(user, id, slipId);
    return new StreamableFile(stream, { type: contentType });
  }
}
