import { z } from 'zod';
import { latSchema, lngSchema } from '../common/geo.js';
import { UploadsService } from '../uploads/uploads.service.js';

const contentType = z.string().trim().toLowerCase().min(2).max(40);
const fraction = z.number().min(0).max(1);

export const createScanSchema = z
  .object({
    imageUrl: z
      .string()
      .refine((v) => UploadsService.isUploadUrl(v), 'Use the URL returned by POST /uploads/image')
      .optional(),
    extraImageUrls: z
      .array(z.string().refine((v) => UploadsService.isUploadUrl(v), 'Use the URL returned by POST /uploads/image'))
      .max(4)
      .default([]),
    // The material of each extra photo, in the same order. Left out, every extra photo takes contentType.
    extraContentTypes: z.array(contentType).max(4).default([]),
    // With source "manual" the user picks the material; with "ai" it is what the model said.
    contentType,
    fillLevel: fraction.optional(),
    source: z.enum(['ai', 'manual']).default('manual'),
    modelVersion: z.string().trim().min(1).max(40).optional(),
    aiFillLevel: fraction.optional(),
    contamination: fraction.optional(),
    confidence: fraction.optional(),
    // The material the user chose after the model got it wrong.
    correctedContentType: contentType.optional(),
    notes: z.string().trim().max(300).optional(),
    lat: latSchema.optional(),
    lng: lngSchema.optional(),
  })
  .refine((v) => v.imageUrl !== undefined || v.extraImageUrls.length === 0, {
    message: 'Send the main imageUrl before extra photos',
    path: ['extraImageUrls'],
  })
  .refine((v) => v.extraContentTypes.length === 0 || v.extraContentTypes.length === v.extraImageUrls.length, {
    message: 'Send one material per extra photo',
    path: ['extraContentTypes'],
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
    message: 'Send both lat and lng, or neither',
    path: ['lat'],
  })
  .refine((v) => v.source === 'ai' || [v.modelVersion, v.aiFillLevel, v.contamination, v.confidence, v.correctedContentType].every((x) => x === undefined), {
    message: 'modelVersion, aiFillLevel, contamination, confidence and correctedContentType need source "ai"',
    path: ['source'],
  })
  .refine((v) => v.source === 'manual' || v.modelVersion !== undefined, {
    message: 'Say which model version produced the result',
    path: ['modelVersion'],
  });

export type CreateScanDto = z.infer<typeof createScanSchema>;
