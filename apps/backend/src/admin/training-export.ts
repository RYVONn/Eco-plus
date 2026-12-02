import { csvField } from './profit.js';

export interface TrainingRow {
  scanId: number;
  scannedAt: Date;
  imageUrl: string;
  modelVersion: string | null;
  source: 'ai' | 'manual';
  aiContentType: string | null;
  aiFillLevel: number | null;
  confidence: number | null;
  contamination: number | null;
  userCorrected: boolean;
  finalContentType: string;
  weighedMaterial: string | null;
  weighedKg: string | null;
  labelContentType: string | null;
  labelFillLevel: number | null;
  labelContamination: number | null;
  datasetSplit: string | null;
}

const COLUMNS = [
  'scan_id',
  'scanned_at',
  'photo_url',
  'model_version',
  'source',
  'ai_content_type',
  'ai_fill_level',
  'confidence',
  'contamination',
  'user_corrected',
  'final_content_type',
  'weighed_material',
  'weighed_kg',
  'label_content_type',
  'label_fill_level',
  'label_contamination',
  'dataset_split',
] as const;

/** One line per scan: the photo, what the AI said, and what turned out to be true (the user's correction and the scale). */
export function trainingToCsv(rows: TrainingRow[]): string {
  const lines = rows.map((r) =>
    [
      r.scanId,
      r.scannedAt.toISOString(),
      r.imageUrl,
      r.modelVersion,
      r.source,
      r.aiContentType,
      r.aiFillLevel,
      r.confidence,
      r.contamination,
      r.userCorrected,
      r.finalContentType,
      r.weighedMaterial,
      r.weighedKg,
      r.labelContentType,
      r.labelFillLevel,
      r.labelContamination,
      r.datasetSplit,
    ]
      .map(csvField)
      .join(','),
  );
  return [COLUMNS.join(','), ...lines].join('\n') + '\n';
}
