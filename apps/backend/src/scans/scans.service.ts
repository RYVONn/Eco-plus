import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthUser } from '../auth/auth-user.js';
import { type Pagination, toPage } from '../common/pagination.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { effectiveFillLevel } from './scan-fill.js';
import type { CreateScanDto } from './scans.schemas.js';

const STAFF = ['admin', 'employee'];

@Injectable()
export class ScansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** `fillLevel` is the value the pickup decision uses: the AI's when it is sure enough, else the user's. */
  create(userId: number, dto: CreateScanDto) {
    const threshold = this.config.get('AI_CONFIDENCE_THRESHOLD', { infer: true });
    const corrected = dto.correctedContentType !== undefined && dto.correctedContentType !== dto.contentType;
    return this.prisma.bagScan.create({
      data: {
        userId,
        imageUrl: dto.imageUrl,
        extraImageUrls: dto.extraImageUrls,
        extraContentTypes: dto.extraContentTypes.length ? dto.extraContentTypes : dto.extraImageUrls.map(() => dto.contentType),
        contentType: dto.contentType,
        fillLevel: effectiveFillLevel({ source: dto.source, aiFillLevel: dto.aiFillLevel, confidence: dto.confidence, manualFillLevel: dto.fillLevel }, threshold),
        aiFillLevel: dto.aiFillLevel,
        contamination: dto.contamination,
        confidence: dto.confidence,
        modelVersion: dto.modelVersion,
        userCorrected: corrected,
        correctedContentType: corrected ? dto.correctedContentType : null,
        notes: dto.notes || undefined,
        lat: dto.lat,
        lng: dto.lng,
        source: dto.source,
      },
    });
  }

  async list(userId: number, { limit, cursor }: Pagination) {
    const rows = await this.prisma.bagScan.findMany({
      where: { userId },
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return toPage(rows, limit);
  }

  /** Owners see their own scans; admin and employee may read any. */
  async get(user: AuthUser, id: number) {
    const scan = await this.prisma.bagScan.findUnique({ where: { id } });
    if (!scan) throw new NotFoundException('Scan not found.');
    if (scan.userId !== user.id && !STAFF.includes(user.role)) {
      throw new ForbiddenException('This scan belongs to someone else.');
    }
    return scan;
  }
}
