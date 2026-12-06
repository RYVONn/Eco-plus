import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateTipDto } from './tips.schemas.js';

@Injectable()
export class TipsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Saves the tip and, when asked, drops it into the notifications of everyone in the audience in the same transaction. */
  async create(admin: AuthUser, dto: CreateTipDto) {
    return this.prisma.$transaction(async (tx) => {
      const tip = await tx.tip.create({
        data: { title: dto.title, body: dto.body, audience: dto.audience },
      });
      let notified = 0;
      if (dto.notify) {
        const roles =
          dto.audience === 'all'
            ? (['citizen', 'business'] as const)
            : dto.audience === 'cafe'
              ? (['business'] as const)
              : ([dto.audience] as const);
        const users = await tx.user.findMany({
          where: {
            role: { in: [...roles] },
            isActive: true,
            ...(dto.audience === 'cafe'
              ? {
                  businessProfile: {
                    businessType: {
                      equals: 'cafe',
                      mode: 'insensitive' as const,
                    },
                  },
                }
              : {}),
          },
          select: { id: true },
        });
        const res = await tx.notification.createMany({
          data: users.map((u) => ({
            userId: u.id,
            title: dto.title,
            body: dto.body,
          })),
        });
        notified = res.count;
      }
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: 'tip_published',
          details: { tipId: tip.id, audience: dto.audience, notified },
        },
      });
      return { ...tip, notified };
    });
  }

  async businessTypeOf(userId: number) {
    const p = await this.prisma.businessProfile.findUnique({
      where: { userId },
      select: { businessType: true },
    });
    return p?.businessType ?? null;
  }

  listAll() {
    return this.prisma.tip.findMany({ orderBy: { id: 'desc' }, take: 100 });
  }

  async setActive(id: number, isActive: boolean) {
    const res = await this.prisma.tip.updateMany({
      where: { id },
      data: { isActive },
    });
    if (res.count === 0) throw new NotFoundException('Tip not found.');
    return { id, isActive };
  }

  /** Active tips for one role, newest first. */
  /** Cafes also see the tips written only for cafes. */
  forRole(role: 'citizen' | 'business', businessType?: string | null) {
    const audience: ('all' | 'citizen' | 'business' | 'cafe')[] = ['all', role];
    if (role === 'business' && businessType?.trim().toLowerCase() === 'cafe')
      audience.push('cafe');
    return this.prisma.tip.findMany({
      where: { isActive: true, audience: { in: audience } },
      orderBy: { id: 'desc' },
      take: 20,
    });
  }
}
