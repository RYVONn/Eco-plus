import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { dateOnly } from '../common/dates.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AiReportQueryDto } from './admin-ai.schemas.js';
import { computeAccuracy } from './ai-accuracy.js';
import { type TrainingRow, trainingToCsv } from './training-export.js';

const dayRange = ({ from, to }: AiReportQueryDto) => ({
  ...(from ? { gte: dateOnly(from) } : {}),
  ...(to ? { lt: new Date(dateOnly(to).getTime() + 86_400_000) } : {}),
});

@Injectable()
export class AdminAiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Accepted weighings whose bag was sized by the AI, grouped by material and week. */
  async accuracy(query: AiReportQueryDto) {
    const capacityKg = this.config.get('AI_BAG_CAPACITY_KG', { infer: true });
    const rows = await this.prisma.weighingRecord.findMany({
      where: {
        accepted: true,
        materialTypeId: { not: null },
        weighedAt: dayRange(query),
        shipment: { request: { scan: { source: 'ai', aiFillLevel: { not: null } } } },
      },
      select: {
        weighedAt: true,
        actualWeightKg: true,
        materialType: { select: { name: true } },
        shipment: { select: { request: { select: { scan: { select: { aiFillLevel: true } } } } } },
      },
      orderBy: { id: 'asc' },
    });
    const byMaterial = computeAccuracy(
      rows.map((r) => ({
        material: r.materialType!.name,
        weighedAt: r.weighedAt,
        aiFillLevel: r.shipment.request.scan.aiFillLevel!,
        actualKg: r.actualWeightKg.toNumber(),
      })),
      capacityKg,
      this.config.get('APP_TIMEZONE', { infer: true }),
    );
    return {
      range: { from: query.from ?? null, to: query.to ?? null },
      bagCapacityKg: capacityKg,
      note: 'Estimated kg = AI fill level x bagCapacityKg (AI_BAG_CAPACITY_KG, a placeholder until a full bag is weighed). A positive error means the AI guessed too high.',
      samples: byMaterial.reduce((n, m) => n + m.samples, 0),
      byMaterial,
    };
  }

  /** Only scans that have a photo and belong to a user who agreed to training use. Each export is written to the audit log. */
  async trainingCsv(actorId: number, query: AiReportQueryDto): Promise<string> {
    const scans = await this.prisma.bagScan.findMany({
      where: { imageUrl: { not: null }, user: { trainingConsent: true }, scannedAt: dayRange(query) },
      select: {
        id: true,
        scannedAt: true,
        imageUrl: true,
        modelVersion: true,
        source: true,
        contentType: true,
        correctedContentType: true,
        aiFillLevel: true,
        confidence: true,
        contamination: true,
        userCorrected: true,
        labelContentType: true,
        labelFillLevel: true,
        labelContamination: true,
        datasetSplit: true,
        request: { select: { shipment: { select: { weighing: { select: { accepted: true, actualWeightKg: true, materialType: { select: { name: true } } } } } } } },
      },
      orderBy: { id: 'asc' },
    });
    const rows: TrainingRow[] = scans.map((s) => {
      const weighing = s.request?.shipment?.weighing;
      const weighed = weighing?.accepted ? weighing : null;
      return {
        scanId: s.id,
        scannedAt: s.scannedAt,
        imageUrl: s.imageUrl!,
        modelVersion: s.modelVersion,
        source: s.source,
        aiContentType: s.source === 'ai' ? s.contentType : null,
        aiFillLevel: s.aiFillLevel,
        confidence: s.confidence,
        contamination: s.contamination,
        userCorrected: s.userCorrected,
        finalContentType: s.correctedContentType ?? s.contentType,
        weighedMaterial: weighed?.materialType?.name ?? null,
        weighedKg: weighed ? weighed.actualWeightKg.toFixed(3) : null,
        labelContentType: s.labelContentType,
        labelFillLevel: s.labelFillLevel,
        labelContamination: s.labelContamination,
        datasetSplit: s.datasetSplit,
      };
    });
    await this.prisma.auditLog.create({
      data: { actorId, action: 'training_data_exported', details: { from: query.from ?? null, to: query.to ?? null, rows: rows.length } },
    });
    return trainingToCsv(rows);
  }
}
