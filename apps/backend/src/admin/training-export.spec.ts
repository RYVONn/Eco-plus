import { trainingToCsv } from './training-export.js';

describe('trainingToCsv', () => {
  it('writes a header and one line per scan', () => {
    const csv = trainingToCsv([
      {
        scanId: 7,
        scannedAt: new Date('2026-11-24T10:00:00Z'),
        imageUrl: '/uploads/a.png',
        modelVersion: 'v1',
        source: 'ai',
        aiContentType: 'plastic',
        aiFillLevel: 0.5,
        confidence: 0.9,
        contamination: null,
        userCorrected: true,
        finalContentType: 'glass',
        weighedMaterial: 'Glass',
        weighedKg: '4.250',
        labelContentType: 'glass',
        labelFillLevel: 0.8,
        labelContamination: 0.1,
        datasetSplit: 'test',
      },
    ]);
    const [header, line, end] = csv.split('\n');
    expect(header.split(',')).toHaveLength(17);
    expect(line).toBe('7,2026-11-24T10:00:00.000Z,/uploads/a.png,v1,ai,plastic,0.5,0.9,,true,glass,Glass,4.250,glass,0.8,0.1,test');
    expect(end).toBe('');
  });

  it('keeps the header alone when there is nothing to export', () => {
    expect(trainingToCsv([]).trim().split('\n')).toHaveLength(1);
  });

  it('protects against spreadsheet formulas in text fields', () => {
    const csv = trainingToCsv([
      {
        scanId: 1,
        scannedAt: new Date('2026-11-24T10:00:00Z'),
        imageUrl: '/uploads/a.png',
        modelVersion: '=cmd',
        source: 'manual',
        aiContentType: null,
        aiFillLevel: null,
        confidence: null,
        contamination: null,
        userCorrected: false,
        finalContentType: 'paper',
        weighedMaterial: null,
        weighedKg: null,
        labelContentType: null,
        labelFillLevel: null,
        labelContamination: null,
        datasetSplit: null,
      },
    ]);
    expect(csv.split('\n')[1]).toContain("'=cmd");
  });
});
