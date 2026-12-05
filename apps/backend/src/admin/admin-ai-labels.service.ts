import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { LabelDto, QueueQueryDto } from './admin-ai-labels.schemas.js';
import { type DatasetRow, datasetStats, splitFor } from './dataset.js';

const labelable = { imageUrl: { not: null }, user: { trainingConsent: true } } as const;

@Injectable()
export class AdminAiLabelsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Photos from users who agreed to training use. Oldest first so the queue is stable. */
  async queue(q: QueueQueryDto) {
    const scans = await this.prisma.bagScan.findMany({
      where: { ...labelable, labeledAt: q.status === 'labeled' ? { not: null } : null },
      select: {
        id: true,
        imageUrl: true,
        extraImageUrls: true,
        extraContentTypes: true,
        scannedAt: true,
        source: true,
        contentType: true,
        correctedContentType: true,
        aiFillLevel: true,
        contamination: true,
        confidence: true,
        labelContentType: true,
        labelFillLevel: true,
        labelContamination: true,
        labeledAt: true,
        datasetSplit: true,
      },
      orderBy: { id: 'asc' },
      take: q.limit,
    });
    return scans.map((s) => {
      const base = { id: s.id, photoUrl: s.imageUrl!, extraPhotoUrls: s.extraImageUrls, extraPhotoTypes: s.extraContentTypes, scannedAt: s.scannedAt };
      const label = s.labeledAt
        ? { label: { contentType: s.labelContentType, fillLevel: s.labelFillLevel, contamination: s.labelContamination, labeledAt: s.labeledAt, split: s.datasetSplit } }
        : {};
      const guess = q.blind
        ? {}
        : { guess: { source: s.source, contentType: s.correctedContentType ?? s.contentType, aiFillLevel: s.aiFillLevel, contamination: s.contamination, confidence: s.confidence } };
      return { ...base, ...guess, ...label };
    });
  }

  /** The split is chosen on the first label and never changes, so relabelling cannot move a photo between train and test. */
  async setLabel(actorId: number, scanId: number, dto: LabelDto) {
    const scan = await this.prisma.bagScan.findFirst({ where: { id: scanId, ...labelable }, select: { id: true, datasetSplit: true } });
    if (!scan) throw new NotFoundException('Photo not found, or its owner has not agreed to training use.');
    const split = scan.datasetSplit ?? splitFor(scan.id);
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.bagScan.update({
        where: { id: scan.id },
        data: {
          labelContentType: dto.contentType,
          labelFillLevel: dto.fillLevel,
          labelContamination: dto.contamination,
          labeledById: actorId,
          labeledAt: new Date(),
          datasetSplit: split,
        },
        select: { id: true, labelContentType: true, labelFillLevel: true, labelContamination: true, labeledAt: true, datasetSplit: true },
      });
      await tx.auditLog.create({ data: { actorId, action: 'scan_labeled', details: { scanId: scan.id, ...dto, split, relabel: scan.datasetSplit !== null } } });
      return row;
    });
    return { scanId: updated.id, contentType: updated.labelContentType, fillLevel: updated.labelFillLevel, contamination: updated.labelContamination, labeledAt: updated.labeledAt, split: updated.datasetSplit };
  }

  /** How big the dataset is, how balanced, and how often the AI agreed with the human label. */
  async stats() {
    const scans = await this.prisma.bagScan.findMany({
      where: labelable,
      select: { labelContentType: true, datasetSplit: true, source: true, contentType: true },
    });
    const rows: DatasetRow[] = scans.map((s) => ({
      label: s.labelContentType,
      split: s.datasetSplit,
      source: s.source,
      // With source "ai", contentType is what the model said (the user's correction is kept apart).
      aiContentType: s.source === 'ai' ? s.contentType : null,
    }));
    return datasetStats(rows);
  }
}
