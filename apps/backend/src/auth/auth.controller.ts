import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { type AuthUser, CurrentUser } from './auth-user.js';
import { AuthService } from './auth.service.js';
import { Roles } from './roles.decorator.js';
import {
  type LoginDto,
  type OtpRequestDto,
  type OtpVerifyDto,
  type RefreshDto,
  type RegisterDto,
  forgotPasswordSchema,
  type ForgotPasswordDto,
  loginSchema,
  resetPasswordSchema,
  type ResetPasswordDto,
  totpCodeSchema,
  type TotpCodeDto,
  otpRequestSchema,
  otpVerifySchema,
  refreshSchema,
  registerSchema,
} from './auth.schemas.js';
import { Public } from './public.decorator.js';

@ApiTags('auth')
@Controller()
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('auth/register')
  @ApiOperation({ summary: 'Sign up. Citizens and businesses are active at once; driver, employee, buyer and admin accounts wait for an admin to approve them' })
  register(@Body(new ZodValidationPipe(registerSchema)) dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Public()
  @HttpCode(200)
  @Post('auth/login')
  @ApiOperation({ summary: 'Log in with phone or email and password' })
  login(@Body(new ZodValidationPipe(loginSchema)) dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Roles('admin')
  @ApiBearerAuth()
  @HttpCode(200)
  @Post('auth/2fa/setup')
  @ApiOperation({ summary: 'Admin: start two-factor setup, returns the secret for an authenticator app' })
  totpSetup(@CurrentUser() user: AuthUser) {
    return this.auth.totpSetup(user.id);
  }

  @Roles('admin')
  @ApiBearerAuth()
  @HttpCode(200)
  @Post('auth/2fa/enable')
  @ApiOperation({ summary: 'Admin: turn two-factor on with a code from the app' })
  totpEnable(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(totpCodeSchema)) dto: TotpCodeDto) {
    return this.auth.totpEnable(user.id, dto.code);
  }

  @Roles('admin')
  @ApiBearerAuth()
  @HttpCode(200)
  @Post('auth/2fa/disable')
  @ApiOperation({ summary: 'Admin: turn two-factor off with a current code' })
  totpDisable(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(totpCodeSchema)) dto: TotpCodeDto) {
    return this.auth.totpDisable(user.id, dto.code);
  }

  @Public()
  @HttpCode(200)
  @Post('auth/password/forgot')
  @ApiOperation({ summary: 'Send a 6-digit password reset code to the account email or phone. Same answer whether or not the account exists' })
  forgotPassword(@Body(new ZodValidationPipe(forgotPasswordSchema)) dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto);
  }

  @Public()
  @HttpCode(200)
  @Post('auth/password/reset')
  @ApiOperation({ summary: 'Set a new password with the code. Signs the account out on every device' })
  resetPassword(@Body(new ZodValidationPipe(resetPasswordSchema)) dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto);
  }

  @Public()
  @HttpCode(200)
  @Post('auth/otp/request')
  @ApiOperation({ summary: 'Send a 6-digit sign-in code by SMS' })
  requestOtp(@Body(new ZodValidationPipe(otpRequestSchema)) dto: OtpRequestDto) {
    return this.auth.requestOtp(dto.phone);
  }

  @Public()
  @HttpCode(200)
  @Post('auth/otp/verify')
  @ApiOperation({ summary: 'Sign in with the SMS code; a new phone number creates a citizen account' })
  verifyOtp(@Body(new ZodValidationPipe(otpVerifySchema)) dto: OtpVerifyDto) {
    return this.auth.signInByPhone(dto);
  }

  @Public()
  @HttpCode(200)
  @Post('auth/refresh')
  @ApiOperation({ summary: 'Exchange a refresh token for a new token pair (the old refresh token stops working)' })
  refresh(@Body(new ZodValidationPipe(refreshSchema)) dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  @Public()
  @HttpCode(204)
  @Post('auth/logout')
  @ApiOperation({ summary: 'Revoke a refresh token' })
  async logout(@Body(new ZodValidationPipe(refreshSchema)) dto: RefreshDto): Promise<void> {
    await this.auth.logout(dto.refreshToken);
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'The logged-in user with profile and level' })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }
}
