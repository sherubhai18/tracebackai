import { z } from 'zod';
import type { ReportStatus } from '../types/domain.js';
import { optionalQueryString, parsePagination } from '../utils/pagination.js';

export const LocationCoordsSchema = z
  .object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180)
  })
  .optional();

export const PrivateCluesSchema = z
  .object({
    distinctive_marks: z.string().trim().max(600).optional(),
    stickers: z.array(z.string().trim().min(1).max(120)).max(10).optional(),
    accessories: z.string().trim().max(400).optional(),
    private_description: z.string().trim().max(800).optional(),
    proof_reference: z.string().trim().max(300).optional()
  })
  .optional();

export const CreateLostReportSchema = z.object({
  item_name: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(80),
  brand: z.string().trim().max(80).nullable().optional(),
  colour: z.string().trim().max(60).nullable().optional(),
  description: z.string().trim().min(5).max(2000),
  visible_characteristics: z.string().trim().max(500).nullable().optional(),
  last_seen_location: z.string().trim().min(2).max(240),
  last_seen_at: z.string().datetime({ offset: true }),
  image_path: z.string().trim().min(5).max(300),
  location: LocationCoordsSchema,
  private_clues: PrivateCluesSchema
});

export const UpdateLostReportSchema = z
  .object({
    item_name: z.string().trim().min(2).max(160).optional(),
    category: z.string().trim().min(2).max(80).optional(),
    brand: z.string().trim().max(80).nullable().optional(),
    colour: z.string().trim().max(60).nullable().optional(),
    description: z.string().trim().min(5).max(2000).optional(),
    visible_characteristics: z.string().trim().max(500).nullable().optional(),
    last_seen_location: z.string().trim().min(2).max(240).optional(),
    last_seen_at: z.string().datetime({ offset: true }).optional(),
    private_clues: PrivateCluesSchema
  })
  .strict();

export const CreateFoundReportSchema = z.object({
  item_name: z.string().trim().min(2).max(160).nullable().optional(),
  category: z.string().trim().min(2).max(80),
  brand: z.string().trim().max(80).nullable().optional(),
  colour: z.string().trim().max(60).nullable().optional(),
  description: z.string().trim().min(5).max(2000),
  visible_characteristics: z.string().trim().max(500).nullable().optional(),
  found_location: z.string().trim().min(2).max(240),
  found_at: z.string().datetime({ offset: true }),
  image_path: z.string().trim().min(5).max(300),
  location: LocationCoordsSchema,
  custody_notes: z.string().trim().max(500).nullable().optional()
});

export const UpdateFoundReportSchema = z
  .object({
    item_name: z.string().trim().min(2).max(160).nullable().optional(),
    category: z.string().trim().min(2).max(80).optional(),
    brand: z.string().trim().max(80).nullable().optional(),
    colour: z.string().trim().max(60).nullable().optional(),
    description: z.string().trim().min(5).max(2000).optional(),
    visible_characteristics: z.string().trim().max(500).nullable().optional(),
    found_location: z.string().trim().min(2).max(240).optional(),
    found_at: z.string().datetime({ offset: true }).optional(),
    custody_notes: z.string().trim().max(500).nullable().optional()
  })
  .strict();

export function parseReportListQuery(query: Record<string, unknown>) {
  const { page, limit } = parsePagination(query);
  const sortOrder = query.sort_order === 'asc' ? ('asc' as const) : ('desc' as const);
  const sortBy = typeof query.sort_by === 'string' ? query.sort_by : 'created_at';
  const status = optionalQueryString(query.status) as ReportStatus | undefined;
  const category = optionalQueryString(query.category);
  const search = optionalQueryString(query.q);
  return { page, limit, sortBy, sortOrder, status, category, search };
}
