import { describe, expect, it } from 'vitest';
import { computeCandidateMatch } from '../modules/matching/matchingEngine.js';
import type { FoundReportRecord, LostReportRecord } from '../types/domain.js';

const baseLost: LostReportRecord = {
  id: '00000000-0000-4000-8000-000000000001',
  user_id: '00000000-0000-4000-8000-000000000101',
  item_name: 'Silver HP Laptop',
  category: 'laptop',
  brand: 'HP',
  colour: 'Silver',
  description: 'Silver HP Pavilion laptop left on library second floor study table.',
  visible_characteristics: 'Blue sticker on top right lid',
  last_seen_location: 'College Library Block A',
  last_seen_lat: 17.445,
  last_seen_lng: 78.3489,
  last_seen_at: '2026-12-10T08:00:00Z',
  image_path: 'u1/lost/1/a.jpg',
  status: 'active',
  analysis_status: 'completed',
  created_at: '2026-12-10T08:30:00Z',
  updated_at: '2026-12-10T08:30:00Z'
};

describe('Deterministic Matching Engine', () => {
  it('ranks a matching Silver HP laptop above an unrelated Sony black headphone report', () => {
    const matchingFound: FoundReportRecord = {
      id: '00000000-0000-4000-8000-000000000002',
      user_id: '00000000-0000-4000-8000-000000000102',
      item_name: 'HP Laptop',
      category: 'laptop',
      brand: 'HP',
      colour: 'Silver',
      description: 'Found silver HP laptop near college library entrance with blue sticker.',
      visible_characteristics: 'Blue sticker on lid corner',
      found_location: 'College Library Entrance',
      found_lat: 17.4453,
      found_lng: 78.3491,
      found_at: '2026-12-10T09:30:00Z',
      image_path: 'u2/found/2/b.jpg',
      custody_notes: 'Security desk',
      status: 'active',
      analysis_status: 'completed',
      created_at: '2026-12-10T09:35:00Z',
      updated_at: '2026-12-10T09:35:00Z'
    };

    const unrelatedFound: FoundReportRecord = {
      ...matchingFound,
      id: '00000000-0000-4000-8000-000000000003',
      item_name: 'Sony Headphones',
      category: 'headphones',
      brand: 'Sony',
      colour: 'Black',
      description: 'Matte black over-ear wireless headphones found in gym.',
      visible_characteristics: 'Minor scuff on earcup',
      found_location: 'Sports Complex',
      found_lat: 17.46,
      found_lng: 78.37
    };

    const matchRes = computeCandidateMatch({
      lostReport: baseLost,
      foundReport: matchingFound,
      lostAnalysis: { category: 'laptop', brand: 'HP', colour: 'Silver', visible_features: ['blue sticker'] },
      foundAnalysis: { category: 'laptop', brand: 'HP', colour: 'Silver', visible_features: ['blue sticker'] }
    });

    const mismatchRes = computeCandidateMatch({
      lostReport: baseLost,
      foundReport: unrelatedFound,
      lostAnalysis: null,
      foundAnalysis: null
    });

    expect(matchRes.score).toBeGreaterThan(75);
    expect(matchRes.score).toBeLessThan(100);
    expect(mismatchRes.score).toBeLessThan(40);
    expect(matchRes.score).toBeGreaterThan(mismatchRes.score);
    expect(mismatchRes.conflicting_attributes.length).toBeGreaterThan(0);
  });

  it('honestly marks visual_similarity unavailable and normalizes weights over available signals', () => {
    const foundNoCoords: FoundReportRecord = {
      id: '00000000-0000-4000-8000-000000000004',
      user_id: '00000000-0000-4000-8000-000000000102',
      item_name: 'Laptop',
      category: 'laptop',
      brand: 'HP',
      colour: 'Silver',
      description: 'Silver HP laptop found in college library.',
      visible_characteristics: null,
      found_location: 'College Library',
      found_lat: null,
      found_lng: null,
      found_at: '2026-12-10T10:00:00Z',
      image_path: 'u2/found/4/c.jpg',
      custody_notes: null,
      status: 'active',
      analysis_status: 'pending',
      created_at: '2026-12-10T10:05:00Z',
      updated_at: '2026-12-10T10:05:00Z'
    };

    const res = computeCandidateMatch({
      lostReport: baseLost,
      foundReport: foundNoCoords,
      lostAnalysis: null,
      foundAnalysis: null
    });

    expect(res.score_breakdown.visual_similarity.available).toBe(false);
    expect(res.score_breakdown.visual_similarity.score).toBeNull();
    expect(res.score_breakdown.location_proximity.method).toBe('location_text_overlap');

    const effectiveWeightSum = [
      res.score_breakdown.description_similarity.normalized_weight ?? 0,
      res.score_breakdown.item_characteristics.normalized_weight ?? 0,
      res.score_breakdown.location_proximity.normalized_weight ?? 0,
      res.score_breakdown.time_proximity.normalized_weight ?? 0
    ].reduce((a, b) => a + b, 0);

    expect(effectiveWeightSum).toBeCloseTo(1.0, 2);
  });

  it('flags temporal conflicts when found timestamp is far earlier than lost timestamp', () => {
    const foundEarlier: FoundReportRecord = {
      id: '00000000-0000-4000-8000-000000000005',
      user_id: '00000000-0000-4000-8000-000000000102',
      item_name: 'HP Laptop',
      category: 'laptop',
      brand: 'HP',
      colour: 'Silver',
      description: 'Silver HP laptop.',
      visible_characteristics: null,
      found_location: 'Library',
      found_lat: null,
      found_lng: null,
      found_at: '2026-12-01T08:00:00Z',
      image_path: 'u2/found/5/d.jpg',
      custody_notes: null,
      status: 'active',
      analysis_status: 'completed',
      created_at: '2026-12-01T08:05:00Z',
      updated_at: '2026-12-01T08:05:00Z'
    };

    const res = computeCandidateMatch({
      lostReport: baseLost,
      foundReport: foundEarlier,
      lostAnalysis: null,
      foundAnalysis: null
    });

    expect(
      res.conflicting_attributes.some((c) => c.toLowerCase().includes('earlier than lost'))
    ).toBe(true);
  });
});
