import { Controller, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator.js';

@ApiTags('admin')
@ApiBearerAuth()
@Controller()
export class AdminOpsController {
  @Roles('admin')
  @Post('admin/ops/test-error')
  @ApiOperation({ summary: 'Throws one unexpected error on purpose, to check that it reaches Sentry. Always answers 500' })
  testError(): never {
    throw new Error('Sentry test error: raised on purpose by an admin (POST /admin/ops/test-error)');
  }
}
