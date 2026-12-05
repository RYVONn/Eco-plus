import { createHash, randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { phoneVariants } from '../common/phone.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ForgotPasswordDto, LoginDto, OtpVerifyDto, RegisterDto, ResetPasswordDto } from './auth.schemas.js';
import { OtpService } from './otp.service.js';
import { decryptSecret, encryptSecret, newTotpSecret, otpauthUrl, verifyTotp } from './totp.js';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
}

const BCRYPT_COST = 10;
// Compared against when the account does not exist, so response time does not reveal which accounts exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_COST);

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
    private readonly otp: OtpService,
  ) {}

  async register(dto: RegisterDto) {
    const clash = await this.prisma.user.findFirst({
      where: { OR: [...(dto.email ? [{ email: dto.email }] : []), ...(dto.phone ? [{ phone: dto.phone }] : [])] },
      select: { id: true },
    });
    if (clash) throw new ConflictException('An account with this phone or email already exists.');

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_COST);

    const pending = !['citizen', 'business'].includes(dto.role);
    const user = await this.prisma.$transaction(async (tx) => {
      const factory = dto.role === 'factory' ? await tx.factory.create({ data: { name: dto.companyName!, commercialRegNo: dto.commercialRegNo } }) : null;
      const warehouse = dto.role === 'employee' ? await tx.warehouse.findFirst({ orderBy: { id: 'asc' } }) : null;
      if (dto.role === 'employee' && !warehouse) {
        throw new HttpException({ code: 'no_warehouse', message: 'Create a warehouse first.' }, HttpStatus.UNPROCESSABLE_ENTITY);
      }
      const created = await tx.user.create({
        data: {
          name: dto.name,
          phone: dto.phone,
          email: dto.email,
          passwordHash,
          role: dto.role,
          isActive: !pending,
          ...(factory ? { factoryId: factory.id } : {}),
        },
      });

      if (dto.role === 'citizen') {
        const firstLevel = await tx.level.findFirst({ orderBy: { minPoints: 'asc' } });
        if (!firstLevel) {
          throw new HttpException(
            { code: 'setup_incomplete', message: 'Levels are not configured yet. Run the seed.' },
            HttpStatus.SERVICE_UNAVAILABLE,
          );
        }
        await tx.citizenProfile.create({ data: { userId: created.id, levelId: firstLevel.id } });
      } else if (dto.role === 'business') {
        await tx.businessProfile.create({
          data: { userId: created.id, businessName: dto.businessName!, businessType: dto.businessType!, commercialRegNo: dto.commercialRegNo },
        });
      } else if (dto.role === 'driver') {
        await tx.driver.create({ data: { userId: created.id, licenseNo: dto.licenseNo! } });
      } else if (dto.role === 'employee') {
        await tx.employee.create({ data: { userId: created.id, warehouseId: warehouse!.id, position: 'Warehouse employee' } });
      }
      if (pending) await tx.auditLog.create({ data: { actorId: created.id, action: 'signup_pending', targetUserId: created.id, details: { role: dto.role } } });
      return created;
    });

    if (pending) return { user: this.publicUser(user), pendingApproval: true };
    return { user: this.publicUser(user), ...(await this.issueTokens(user.id, user.role)) };
  }

  async login(dto: LoginDto) {
    const identifier = dto.identifier.includes('@') ? dto.identifier.toLowerCase() : dto.identifier;
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ email: identifier }, { phone: { in: phoneVariants(identifier) } }] },
    });

    const ok = await bcrypt.compare(dto.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok || !user.isActive) {
      throw new UnauthorizedException('Wrong phone, email or password.');
    }

    if (user.totpEnabledAt) {
      if (!dto.totpCode) throw new UnauthorizedException({ code: 'totp_required', message: 'Enter the 6-digit code from your authenticator app.' });
      await this.checkTotp(user, dto.totpCode);
    }

    return { user: this.publicUser(user), ...(await this.issueTokens(user.id, user.role)) };
  }

  private totpKey(): string {
    const key = this.config.get('TOTP_ENCRYPTION_KEY', { infer: true });
    if (!key) throw new HttpException({ code: 'setup_incomplete', message: 'Two-factor sign-in is not configured on this server.' }, HttpStatus.SERVICE_UNAVAILABLE);
    return key;
  }

  /** Verifies a code against the stored secret and remembers the step so the same code cannot be used twice. */
  private async checkTotp(user: { id: number; totpSecret: string | null; totpLastStep: number | null }, code: string): Promise<void> {
    if (!user.totpSecret) throw new UnauthorizedException('Wrong code.');
    const step = verifyTotp(decryptSecret(user.totpSecret, this.totpKey()), code, Date.now(), user.totpLastStep);
    if (step === null) throw new UnauthorizedException({ code: 'totp_invalid', message: 'Wrong or already used code.' });
    const claimed = await this.prisma.user.updateMany({
      where: { id: user.id, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] },
      data: { totpLastStep: step },
    });
    if (claimed.count === 0) throw new UnauthorizedException({ code: 'totp_invalid', message: 'Wrong or already used code.' });
  }

  /** Step 1 of enrolling: makes a secret and returns it for the authenticator app. Two-factor is not on until confirmed. */
  async totpSetup(userId: number) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.totpEnabledAt) throw new ConflictException('Two-factor sign-in is already on.');
    const secret = newTotpSecret();
    await this.prisma.user.update({ where: { id: userId }, data: { totpSecret: encryptSecret(secret, this.totpKey()), totpLastStep: null } });
    return { secret, otpauthUrl: otpauthUrl(secret, user.email ?? user.phone ?? `user-${user.id}`) };
  }

  /** Step 2: a valid code from the app turns two-factor on. */
  async totpEnable(userId: number, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.totpEnabledAt) throw new ConflictException('Two-factor sign-in is already on.');
    if (!user.totpSecret) throw new ConflictException('Start the setup first.');
    await this.checkTotp(user, code);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { totpEnabledAt: new Date() } }),
      this.prisma.auditLog.create({ data: { actorId: userId, action: 'totp_enabled', targetUserId: userId } }),
    ]);
    return { enabled: true };
  }

  /** Turning it off needs a current code, so a stolen session alone cannot remove the second factor. */
  async totpDisable(userId: number, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.totpEnabledAt) throw new ConflictException('Two-factor sign-in is not on.');
    await this.checkTotp(user, code);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null } }),
      this.prisma.auditLog.create({ data: { actorId: userId, action: 'totp_disabled', targetUserId: userId } }),
    ]);
    return { enabled: false };
  }

  private normalizeIdentifier(identifier: string) {
    return identifier.includes('@') ? identifier.toLowerCase() : identifier;
  }

  /**
   * Sends a reset code to the email or phone of an account. The answer is the same whether or not the
   * account exists, so this cannot be used to find out who is registered.
   */
  async forgotPassword(dto: ForgotPasswordDto) {
    const identifier = this.normalizeIdentifier(dto.identifier);
    const answer = { expiresInSeconds: 300, resendAfterSeconds: 30 };
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ email: identifier }, { phone: { in: phoneVariants(identifier) } }] },
      select: { id: true, isActive: true, email: true, phone: true },
    });
    if (!user?.isActive) return answer;
    const byEmail = identifier.includes('@');
    const to = byEmail ? user.email : user.phone;
    if (!to) return answer;
    try {
      // The code belongs to the account, not to how its owner typed the phone, and goes to the stored address.
      return await this.otp.request(`reset:${user.id}`, {
        to,
        channel: byEmail ? 'email' : 'sms',
        subject: 'EcoPlus password reset code',
        text: (code) => `EcoPlus password reset code: ${code}. It works for 5 minutes. If you did not ask for it, ignore this message.`,
      });
    } catch (e) {
      if (e instanceof HttpException && e.getStatus() === HttpStatus.TOO_MANY_REQUESTS) return answer;
      throw e;
    }
  }

  /** Sets a new password with the code from the message and signs the account out everywhere. */
  async resetPassword(dto: ResetPasswordDto) {
    const identifier = this.normalizeIdentifier(dto.identifier);
    const user = await this.prisma.user.findFirst({ where: { OR: [{ email: identifier }, { phone: { in: phoneVariants(identifier) } }] }, select: { id: true, isActive: true } });
    if (!user?.isActive) throw new BadRequestException('The code is wrong or expired.');
    await this.otp.verify(`reset:${user.id}`, dto.code);
    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_COST);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
      this.prisma.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
      this.prisma.auditLog.create({ data: { actorId: user.id, action: 'password_reset', targetUserId: user.id } }),
    ]);
    return { ok: true };
  }

  requestOtp(phone: string) {
    return this.otp.request(phone);
  }

  /** Signs in with a phone code. A phone with no account becomes a new citizen account. */
  async signInByPhone(dto: OtpVerifyDto) {
    await this.otp.verify(dto.phone, dto.code);

    const existing = await this.prisma.user.findFirst({ where: { phone: { in: phoneVariants(dto.phone) } } });
    if (existing) {
      if (!existing.isActive) throw new UnauthorizedException('This account is disabled.');
      if (existing.role === 'admin') throw new UnauthorizedException('Admins sign in with email and password.');
      return { user: this.publicUser(existing), isNew: false, ...(await this.issueTokens(existing.id, existing.role)) };
    }

    // No password exists for phone-only accounts; the stored hash is of a random value nobody knows.
    const passwordHash = await bcrypt.hash(randomBytes(24).toString('base64url'), BCRYPT_COST);
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: { name: dto.name ?? 'EcoPlus user', phone: dto.phone, passwordHash, role: 'citizen' },
      });
      const firstLevel = await tx.level.findFirst({ orderBy: { minPoints: 'asc' } });
      if (!firstLevel) {
        throw new HttpException(
          { code: 'setup_incomplete', message: 'Levels are not configured yet. Run the seed.' },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      await tx.citizenProfile.create({ data: { userId: created.id, levelId: firstLevel.id } });
      return created;
    });
    return { user: this.publicUser(user), isNew: true, ...(await this.issueTokens(user.id, user.role)) };
  }

  /** Rotates the refresh token. Presenting an already-used token revokes every session of that user. */
  async refresh(refreshToken: string): Promise<TokenPair> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: { select: { id: true, role: true, isActive: true } } },
    });
    if (!stored) throw new UnauthorizedException('Invalid refresh token.');

    if (stored.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh token was already used. Please log in again.');
    }
    if (stored.expiresAt < new Date() || !stored.user.isActive) {
      throw new UnauthorizedException('Refresh token expired. Please log in again.');
    }

    await this.prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
    return this.issueTokens(stored.user.id, stored.user.role);
  }

  async logout(refreshToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async me(userId: number) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { citizenProfile: { include: { level: true } }, businessProfile: true },
    });
    return {
      ...this.publicUser(user),
      citizenProfile: user.citizenProfile,
      businessProfile: user.businessProfile,
    };
  }

  private async issueTokens(userId: number, role: string): Promise<TokenPair> {
    const accessToken = await this.jwt.signAsync({ sub: userId, role });

    const refreshToken = randomBytes(48).toString('base64url');
    const days = this.config.get('REFRESH_TTL_DAYS', { infer: true });
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
      },
    });
    return { accessToken, refreshToken, tokenType: 'Bearer' };
  }

  private publicUser(u: { id: number; name: string; phone: string | null; email: string | null; role: string }) {
    return { id: u.id, name: u.name, phone: u.phone, email: u.email, role: u.role };
  }
}
