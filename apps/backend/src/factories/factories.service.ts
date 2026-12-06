import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { Prisma } from '../generated/prisma/client.js';
import { type Pagination, toPage } from '../common/pagination.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateFactoryDto,
  CreateFactoryUserDto,
  UpdateFactoryDto,
} from './factories.schemas.js';

const BCRYPT_COST = 10;

@Injectable()
export class FactoriesService {
  constructor(private readonly prisma: PrismaService) {}

  create(dto: CreateFactoryDto) {
    return this.prisma.factory.create({ data: dto });
  }

  async list({ limit, cursor }: Pagination) {
    const rows = await this.prisma.factory.findMany({
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return toPage(rows, limit);
  }

  async get(id: number) {
    const factory = await this.prisma.factory.findUnique({
      where: { id },
      include: {
        users: {
          select: {
            id: true,
            name: true,
            phone: true,
            email: true,
            isActive: true,
          },
        },
      },
    });
    if (!factory) throw new NotFoundException('Factory not found.');
    return factory;
  }

  /** What the factory bought from EcoPlus and what it owes, from delivered orders and their invoices. */
  async summary(id: number) {
    await this.get(id);
    const [orders, invoices] = await Promise.all([
      this.prisma.factoryOrder.findMany({
        where: { factoryId: id, status: { not: 'cancelled' } },
        select: {
          status: true,
          items: { select: { quantityKg: true, unitPrice: true } },
        },
      }),
      this.prisma.invoice.findMany({
        where: { order: { factoryId: id } },
        select: { total: true, status: true, dueAt: true },
      }),
    ]);
    const delivered = orders.filter((o) => o.status === 'delivered');
    const kg = delivered.reduce(
      (a, o) => a + o.items.reduce((b, i) => b + Number(i.quantityKg), 0),
      0,
    );
    const amount = delivered.reduce(
      (a, o) =>
        a +
        o.items.reduce(
          (b, i) => b + Number(i.quantityKg) * Number(i.unitPrice),
          0,
        ),
      0,
    );
    const paid = invoices
      .filter((i) => i.status === 'paid')
      .reduce((a, i) => a + Number(i.total), 0);
    const unpaid = invoices
      .filter((i) => i.status !== 'paid')
      .reduce((a, i) => a + Number(i.total), 0);
    return {
      orders: orders.length,
      openOrders: orders.length - delivered.length,
      deliveredKg: Math.round(kg * 1000) / 1000,
      boughtAmount: Math.round(amount * 100) / 100,
      paidAmount: Math.round(paid * 100) / 100,
      unpaidAmount: Math.round(unpaid * 100) / 100,
    };
  }

  async update(id: number, dto: UpdateFactoryDto) {
    await this.get(id);
    return this.prisma.factory.update({ where: { id }, data: dto });
  }

  /** A login for someone who orders for this factory. Created by an admin; there is no public sign-up. */
  async createUser(factoryId: number, dto: CreateFactoryUserDto) {
    await this.get(factoryId);
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_COST);
    try {
      return await this.prisma.user.create({
        data: {
          name: dto.name,
          phone: dto.phone,
          email: dto.email,
          passwordHash,
          role: 'factory',
          factoryId,
        },
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          role: true,
          factoryId: true,
        },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException(
          'This phone number or email is already used.',
        );
      }
      throw e;
    }
  }
}
