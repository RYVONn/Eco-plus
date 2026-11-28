export interface FillInput {
  source: 'ai' | 'manual';
  aiFillLevel?: number;
  confidence?: number;
  manualFillLevel?: number;
}

/**
 * The fill level the pickup decision uses. The AI's number counts only when the model is at least `threshold` sure;
 * anything less falls back to what the user said, or to nothing so the app asks them.
 */
export function effectiveFillLevel({ source, aiFillLevel, confidence, manualFillLevel }: FillInput, threshold: number): number | null {
  if (source === 'ai' && aiFillLevel !== undefined && confidence !== undefined && confidence >= threshold) return aiFillLevel;
  return manualFillLevel ?? null;
}
