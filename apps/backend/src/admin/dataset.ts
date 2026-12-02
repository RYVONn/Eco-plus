import { createHash } from 'node:crypto';

/** The classes the model predicts. Written down in docs/ai/dataset-guide.md. */
export const LABEL_CLASSES = ['plastic', 'paper', 'cardboard', 'glass', 'metal', 'mixed', 'other'] as const;
export type LabelClass = (typeof LABEL_CLASSES)[number];
export type DatasetSplit = 'train' | 'val' | 'test';

/** Placeholders until the pilot shows how many photos we can really collect. */
export const DATASET_TARGETS = { perClass: 150, testPerClass: 20 } as const;

const TEST_PERCENT = 10;
const VAL_PERCENT = 10;

/** Fixed by the scan id alone, so the same photo always lands in the same split and the test set never moves. */
export function splitFor(scanId: number): DatasetSplit {
  const n = createHash('sha256').update(`ecoplus-split:${scanId}`).digest().readUInt32BE(0) % 100;
  if (n < TEST_PERCENT) return 'test';
  if (n < TEST_PERCENT + VAL_PERCENT) return 'val';
  return 'train';
}

export interface DatasetRow {
  label: string | null;
  split: DatasetSplit | null;
  source: 'ai' | 'manual';
  aiContentType: string | null;
}

export function datasetStats(rows: DatasetRow[]) {
  const labeled = rows.filter((r) => r.label !== null);
  const perClass = LABEL_CLASSES.map((cls) => {
    const of = labeled.filter((r) => r.label === cls);
    const count = (s: DatasetSplit) => of.filter((r) => r.split === s).length;
    const test = count('test');
    return {
      label: cls,
      total: of.length,
      train: count('train'),
      val: count('val'),
      test,
      missing: Math.max(0, DATASET_TARGETS.perClass - of.length),
      testMissing: Math.max(0, DATASET_TARGETS.testPerClass - test),
    };
  });
  const aiLabeled = labeled.filter((r) => r.source === 'ai' && r.aiContentType !== null);
  const agree = aiLabeled.filter((r) => r.aiContentType === r.label).length;
  return {
    photos: rows.length,
    labeled: labeled.length,
    unlabeled: rows.length - labeled.length,
    targets: { ...DATASET_TARGETS, note: 'Placeholders until the pilot shows how many photos we can collect.' },
    perClass,
    aiAgreement: { samples: aiLabeled.length, matches: agree, rate: aiLabeled.length ? Math.round((agree / aiLabeled.length) * 1000) / 1000 : null },
  };
}
