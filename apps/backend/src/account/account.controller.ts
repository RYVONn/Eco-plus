import { Body, Controller, Delete, HttpCode, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { z } from 'zod';
import { AccountService } from './account.service.js';

const consentSchema = z.object({ consent: z.boolean() });

@ApiTags('account')
@ApiBearerAuth()
@Controller()
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Roles('citizen', 'business')
  @Put('me/training-consent')
  @ApiOperation({ summary: 'Allow or stop allowing my scan photos and corrections to be used to train the AI. Off by default' })
  setTrainingConsent(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(consentSchema)) body: z.infer<typeof consentSchema>) {
    return this.account.setTrainingConsent(user.id, body.consent);
  }

  @Roles('citizen', 'business')
  @HttpCode(204)
  @Delete('me')
  @ApiOperation({
    summary: 'Delete my account (citizen or business). Personal data is erased and login stops working; refused with 409 while a pickup is in progress or cash is owed',
  })
  async remove(@CurrentUser() user: AuthUser): Promise<void> {
    await this.account.deleteOwn(user.id);
  }
}
