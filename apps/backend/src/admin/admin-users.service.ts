import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import type { AuthUser } from '../auth/auth-user.js';
import { toPage } from '../common/pagination.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { levelForPoints } from '../points/points.js';
import type { AdjustPointsDto, CreateStaffDto, ListUsersDto, UpdateLevelDto, UpdateUserDto } from './admin-users.schemas.js';
import { levelsProblem } from './levels-rules.js';

const USER_FIELDS = { id: true, name: true, phone: true, email: true, role: true, isActive: true, createdAt: true } as const;

@Injectable()
export class AdminUsersService {
  constructor(private readonly prisma: PrismaService) {}

  async listUsers({ limit, cursor, q, role, isActive }: ListUsersDto) {
    const rows = await this.prisma.user.findMany({
      where: {
        ...(role ? { role } : {}),
        ...(isActive !== undefined ? { isActive } : {}),
        ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }, { email: { contains: q, mode: 'insensitive' } }] } : {}),
      },
      select: { ...USER_FIELDS, citizenProfile: { select: { totalPoints: true, level: { select: { name: true } } } }, businessProfile: { select: { businessName: true } } },
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const page = toPage(rows, limit);
    return {
      ...page,
      items: page.items.map(({ citizenProfile, businessProfile, ...u }) => ({
        ...u,
        points: citizenProfile?.totalPoints ?? null,
        level: citizenProfile?.level.name ?? null,
        businessName: businessProfile?.businessName ?? null,
      })),
    };
  }

  /** An employee or admin login, made by an admin. Drivers and factory buyers have their own endpoints. The audit entry is part of the same step. */
  async createStaff(admin: AuthUser, dto: CreateStaffDto) {
    const passwordHash = await bcrypt.hash(dto.password, 10);
    return this.prisma
      .$transaction(async (tx) => {
        let warehouseId = dto.warehouseId;
        if (dto.role === 'employee' && warehouseId === undefined) {
          const first = await tx.warehouse.findFirst({ orderBy: { id: 'asc' }, select: { id: true } });
          if (!first) throw new UnprocessableEntityException({ code: 'no_warehouse', message: 'Create a warehouse before adding an employee.' });
          warehouseId = first.id;
        }
        const user = await tx.user.create({
          data: {
            name: dto.name,
            phone: dto.phone,
            email: dto.email,
            passwordHash,
            role: dto.role,
            ...(dto.role === 'employee' ? { employee: { create: { warehouseId: warehouseId as number, position: dto.position ?? 'Warehouse employee' } } } : {}),
          },
          select: USER_FIELDS,
        });
        await tx.auditLog.create({ data: { actorId: admin.id, action: 'user_created', targetUserId: user.id, details: { role: user.role } } });
        return user;
      })
      .catch((e: unknown) => {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('This phone number or email is already used.');
        throw e;
      });
  }

  /** Disabling or changing a role is one all-or-nothing step with its audit entry. A disabled user loses every refresh token. */
  async updateUser(admin: AuthUser, id: number, dto: UpdateUserDto) {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id }, select: { ...USER_FIELDS, employee: { select: { userId: true } } } });
      if (!user) throw new NotFoundException('User not found.');
      if (id === admin.id) throw new ConflictException('You cannot change your own account here.');

      if (dto.role !== undefined && dto.role !== user.role) {
        if (user.role !== 'employee' && user.role !== 'admin') {
          throw new UnprocessableEntityException({ code: 'role_not_changeable', message: 'Only employee and admin accounts can change role.' });
        }
        if (dto.role === 'employee' && !user.employee) {
          throw new UnprocessableEntityException({ code: 'no_employee_profile', message: 'This admin has no warehouse employee profile.' });
        }
      }
      const nextActive = dto.isActive ?? user.isActive;
      const nextRole = dto.role ?? user.role;
      if (user.role === 'admin' && (!nextActive || nextRole !== 'admin')) {
        const otherAdmins = await tx.user.count({ where: { role: 'admin', isActive: true, id: { not: id } } });
        if (otherAdmins === 0) throw new ConflictException('There must be at least one active admin.');
      }

      const updated = await tx.user.update({ where: { id }, data: { ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}), ...(dto.role ? { role: dto.role } : {}) }, select: USER_FIELDS });
      if (!nextActive) await tx.refreshToken.deleteMany({ where: { userId: id } });
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: 'user_updated',
          targetUserId: id,
          details: { old: { isActive: user.isActive, role: user.role }, new: { isActive: updated.isActive, role: updated.role } },
        },
      });
      return updated;
    });
  }

  /** Adds or takes points with a written reason. One ledger row (a correction), the cached total and the level move together, audited. */
  async adjustPoints(admin: AuthUser, id: number, dto: AdjustPointsDto) {
    return this.prisma.$transaction(async (tx) => {
      const profile = await tx.citizenProfile.findUnique({ where: { userId: id } });
      if (!profile) throw new NotFoundException('This account has no points.');
      if (profile.totalPoints + dto.points < 0) throw new UnprocessableEntityException({ code: 'below_zero', message: 'The balance cannot go below zero.' });
      await tx.pointsLedger.create({ data: { userId: id, points: dto.points, reason: 'correction', note: dto.reason } });
      const total = profile.totalPoints + dto.points;
      const levels = await tx.level.findMany();
      const target = levelForPoints(total, levels);
      await tx.citizenProfile.update({ where: { userId: id }, data: { totalPoints: total, levelId: target.id } });
      await tx.auditLog.create({ data: { actorId: admin.id, action: 'points_adjusted', targetUserId: id, details: { points: dto.points, reason: dto.reason, balance: total } } });
      return { points: total, level: target.name };
    });
  }

  levels() {
    return this.prisma.level.findMany({ orderBy: { minPoints: 'asc' } });
  }

  /** Levels only affect points from now on. Nothing in the ledger is rewritten. */
  async updateLevel(admin: AuthUser, id: number, dto: UpdateLevelDto) {
    return this.prisma.$transaction(async (tx) => {
      const all = await tx.level.findMany();
      const level = all.find((l) => l.id === id);
      if (!level) throw new NotFoundException('Level not found.');
      const next = { name: dto.name ?? level.name, minPoints: dto.minPoints ?? level.minPoints, multiplier: dto.multiplier ?? level.multiplier.toNumber() };
      const problem = levelsProblem(all.map((l) => (l.id === id ? { id, minPoints: next.minPoints, multiplier: next.multiplier } : { id: l.id, minPoints: l.minPoints, multiplier: l.multiplier.toNumber() })));
      if (problem) throw new UnprocessableEntityException({ code: 'invalid_levels', message: problem });
      if (all.some((l) => l.id !== id && l.name === next.name)) throw new ConflictException('Another level already has this name.');
      const updated = await tx.level.update({ where: { id }, data: next });
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: 'level_updated',
          details: {
            levelId: id,
            old: { name: level.name, minPoints: level.minPoints, multiplier: level.multiplier.toString() },
            new: { name: updated.name, minPoints: updated.minPoints, multiplier: updated.multiplier.toString() },
          },
        },
      });
      return updated;
    });
  }
}
