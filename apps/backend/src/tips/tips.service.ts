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
            : ([dto.audience] as const);
        const users = await tx.user.findMany({
          where: { role: { in: [...roles] }, isActive: true },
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
  forRole(role: 'citizen' | 'business') {
    return this.prisma.tip.findMany({
      where: { isActive: true, audience: { in: ['all', role] } },
      orderBy: { id: 'desc' },
      take: 20,
    });
  }
}
