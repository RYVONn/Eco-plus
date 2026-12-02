import { DATASET_TARGETS, LABEL_CLASSES, datasetStats, splitFor } from './dataset.js';

describe('splitFor', () => {
  it('always gives the same split for the same scan', () => {
    for (const id of [1, 2, 99, 12345]) expect(splitFor(id)).toBe(splitFor(id));
  });

  it('is close to 80 / 10 / 10 over many scans', () => {
    const n = { train: 0, val: 0, test: 0 };
    for (let id = 1; id <= 5000; id++) n[splitFor(id)]++;
    expect(n.test / 5000).toBeGreaterThan(0.08);
    expect(n.test / 5000).toBeLessThan(0.12);
    expect(n.val / 5000).toBeGreaterThan(0.08);
    expect(n.val / 5000).toBeLessThan(0.12);
    expect(n.train / 5000).toBeGreaterThan(0.76);
  });
});

describe('datasetStats', () => {
  it('counts labels per class and split and reports what is missing', () => {
    const s = datasetStats([
      { label: 'plastic', split: 'train', source: 'ai', aiContentType: 'plastic' },
      { label: 'plastic', split: 'test', source: 'ai', aiContentType: 'paper' },
      { label: 'glass', split: 'val', source: 'manual', aiContentType: null },
      { label: null, split: null, source: 'ai', aiContentType: 'paper' },
    ]);
    expect(s).toMatchObject({ photos: 4, labeled: 3, unlabeled: 1 });
    const plastic = s.perClass.find((c) => c.label === 'plastic')!;
    expect(plastic).toMatchObject({ total: 2, train: 1, test: 1, missing: DATASET_TARGETS.perClass - 2, testMissing: DATASET_TARGETS.testPerClass - 1 });
    expect(s.perClass).toHaveLength(LABEL_CLASSES.length);
  });

  it('measures how often the AI matched the human label, only over AI scans', () => {
    const s = datasetStats([
      { label: 'plastic', split: 'train', source: 'ai', aiContentType: 'plastic' },
      { label: 'plastic', split: 'train', source: 'ai', aiContentType: 'paper' },
      { label: 'glass', split: 'train', source: 'manual', aiContentType: null },
    ]);
    expect(s.aiAgreement).toEqual({ samples: 2, matches: 1, rate: 0.5 });
  });

  it('has no rate before anything is labelled', () => {
    expect(datasetStats([]).aiAgreement.rate).toBeNull();
  });
});
