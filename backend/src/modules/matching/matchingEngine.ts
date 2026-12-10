import type {
  ExtractedAttributes,
  FoundReportRecord,
  LostReportRecord,
  ScoreBreakdown,
  SignalScore
} from '../../types/domain.js';

export const ALGORITHM_VERSION = 'v1.1-deterministic-hybrid';

export interface MatchComputationResult {
  score: number;
  score_breakdown: ScoreBreakdown;
  matching_attributes: string[];
  conflicting_attributes: string[];
  explanation: string;
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'near',
  'from',
  'that',
  'this',
  'was',
  'were',
  'have',
  'has',
  'into',
  'onto',
  'over',
  'under',
  'item',
  'found',
  'lost',
  'left'
]);

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function tokenize(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  return new Set(words);
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  if (union === 0) return 0;
  // Blend Jaccard with overlap coefficient so concise descriptions against richer ones don't get overly penalized
  const jaccard = intersection / union;
  const overlapCoeff = intersection / Math.min(a.size, b.size);
  return (0.45 * jaccard + 0.55 * overlapCoeff) * 100;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function normalizeCategory(cat: string | null | undefined): string {
  const c = normalizeText(cat);
  if (['laptop', 'phone', 'tablet', 'headphones', 'earbuds', 'electronics', 'camera', 'smartwatch'].includes(c)) {
    return c === 'electronics' ? 'electronics' : c;
  }
  return c;
}

function categoriesCompatible(aRaw: string, bRaw: string): { exact: boolean; compatible: boolean } {
  const a = normalizeCategory(aRaw);
  const b = normalizeCategory(bRaw);
  if (!a || !b) return { exact: false, compatible: false };
  if (a === b) return { exact: true, compatible: true };

  const electronicsSub = new Set(['laptop', 'phone', 'tablet', 'headphones', 'earbuds', 'smartwatch', 'camera', 'electronics']);
  if (electronicsSub.has(a) && electronicsSub.has(b)) {
    if (a === 'electronics' || b === 'electronics') return { exact: false, compatible: true };
    return { exact: false, compatible: false };
  }

  const bagSub = new Set(['bag', 'backpack', 'luggage', 'pouch']);
  if (bagSub.has(a) && bagSub.has(b)) return { exact: false, compatible: true };

  return { exact: false, compatible: false };
}

export function computeCandidateMatch(input: {
  lostReport: LostReportRecord;
  foundReport: FoundReportRecord;
  lostAnalysis: Partial<ExtractedAttributes> | null;
  foundAnalysis: Partial<ExtractedAttributes> | null;
  visualEmbeddingScore?: number | null;
}): MatchComputationResult {
  const { lostReport, foundReport, lostAnalysis, foundAnalysis } = input;

  const matchingAttributes: string[] = [];
  const conflictingAttributes: string[] = [];

  // 1. Visual similarity (honest handling: only available if real vector similarity is provided)
  const hasVisualEmbedding =
    typeof input.visualEmbeddingScore === 'number' && Number.isFinite(input.visualEmbeddingScore);

  const visualSignal: SignalScore = hasVisualEmbedding
    ? {
        available: true,
        score: Math.round(Math.max(0, Math.min(100, input.visualEmbeddingScore!)) * 100) / 100,
        weight: 0.4,
        method: 'pgvector_image_embedding'
      }
    : {
        available: false,
        score: null,
        weight: 0.4,
        method: 'image_embedding_not_configured',
        reason: 'True image-embedding model is not configured; weights normalized across available signals.'
      };

  // 2. Description similarity (25%)
  const lostDescText = [
    lostReport.item_name,
    lostReport.description,
    lostReport.visible_characteristics ?? '',
    ...(lostAnalysis?.visible_features ?? []),
    ...(lostAnalysis?.distinctive_markings ?? [])
  ].join(' ');
  const foundDescText = [
    foundReport.item_name ?? '',
    foundReport.description,
    foundReport.visible_characteristics ?? '',
    ...(foundAnalysis?.visible_features ?? []),
    ...(foundAnalysis?.distinctive_markings ?? [])
  ].join(' ');

  const lostDescTokens = tokenize(lostDescText);
  const foundDescTokens = tokenize(foundDescText);
  const hasDescriptions = lostDescTokens.size > 0 && foundDescTokens.size > 0;
  const rawDescScore = hasDescriptions ? jaccardSimilarity(lostDescTokens, foundDescTokens) : null;

  const descSignal: SignalScore = hasDescriptions
    ? {
        available: true,
        score: Math.round(rawDescScore! * 100) / 100,
        weight: 0.25,
        method: 'normalized_token_and_attribute_overlap'
      }
    : {
        available: false,
        score: null,
        weight: 0.25,
        reason: 'Insufficient descriptive tokens.'
      };

  // 3. Item characteristics (15%): category, brand, colour, visible features/logos
  const lostCat = normalizeText(lostAnalysis?.category || lostReport.category);
  const foundCat = normalizeText(foundAnalysis?.category || foundReport.category);
  const catCompat = categoriesCompatible(lostReport.category, foundReport.category);
  const analysisCatCompat =
    lostCat && foundCat ? categoriesCompatible(lostCat, foundCat) : catCompat;

  let charPoints = 0;
  let charMax = 0;

  // Category check (40 pts)
  charMax += 40;
  if (catCompat.exact || analysisCatCompat.exact) {
    charPoints += 40;
    matchingAttributes.push(`Matching category (${lostReport.category})`);
  } else if (catCompat.compatible || analysisCatCompat.compatible) {
    charPoints += 28;
    matchingAttributes.push(`Related category (${lostReport.category} / ${foundReport.category})`);
  } else {
    conflictingAttributes.push(
      `Category difference: lost '${lostReport.category}' vs found '${foundReport.category}'`
    );
  }

  // Brand check (25 pts if either side has brand)
  const lostBrand = normalizeText(lostReport.brand || lostAnalysis?.brand);
  const foundBrand = normalizeText(foundReport.brand || foundAnalysis?.brand);
  if (lostBrand && foundBrand) {
    charMax += 25;
    if (lostBrand === foundBrand || lostBrand.includes(foundBrand) || foundBrand.includes(lostBrand)) {
      charPoints += 25;
      matchingAttributes.push(`Same brand (${lostReport.brand || lostAnalysis?.brand})`);
    } else {
      conflictingAttributes.push(
        `Brand conflict: '${lostReport.brand || lostAnalysis?.brand}' vs '${foundReport.brand || foundAnalysis?.brand}'`
      );
    }
  }

  // Colour check (25 pts if both have colour)
  const lostColour = normalizeText(lostReport.colour || lostAnalysis?.colour);
  const foundColour = normalizeText(foundReport.colour || foundAnalysis?.colour);
  if (lostColour && foundColour) {
    charMax += 25;
    if (lostColour === foundColour || lostColour.includes(foundColour) || foundColour.includes(lostColour)) {
      charPoints += 25;
      matchingAttributes.push(`Matching colour (${lostReport.colour || lostAnalysis?.colour})`);
    } else {
      conflictingAttributes.push(
        `Colour conflict: '${lostReport.colour || lostAnalysis?.colour}' vs '${foundReport.colour || foundAnalysis?.colour}'`
      );
    }
  }

  // Visible features / logos / markings overlap (20 pts)
  const lostTraits = tokenize(
    [
      lostReport.visible_characteristics ?? '',
      ...(lostAnalysis?.visible_features ?? []),
      ...(lostAnalysis?.visible_logos ?? []),
      ...(lostAnalysis?.distinctive_markings ?? [])
    ].join(' ')
  );
  const foundTraits = tokenize(
    [
      foundReport.visible_characteristics ?? '',
      ...(foundAnalysis?.visible_features ?? []),
      ...(foundAnalysis?.visible_logos ?? []),
      ...(foundAnalysis?.distinctive_markings ?? [])
    ].join(' ')
  );
  if (lostTraits.size > 0 && foundTraits.size > 0) {
    charMax += 20;
    const traitSim = jaccardSimilarity(lostTraits, foundTraits);
    charPoints += (traitSim / 100) * 20;
    if (traitSim >= 35) {
      matchingAttributes.push('Similar visible characteristics');
    } else if (traitSim === 0) {
      conflictingAttributes.push('Distinctive visible traits do not clearly overlap');
    }
  }

  const charScore = charMax > 0 ? Math.round((charPoints / charMax) * 10000) / 100 : null;
  const charSignal: SignalScore =
    charScore !== null
      ? {
          available: true,
          score: charScore,
          weight: 0.15,
          method: 'structured_attribute_comparison'
        }
      : {
          available: false,
          score: null,
          weight: 0.15,
          reason: 'Structured attributes unavailable.'
        };

  // 4. Location proximity (10%)
  let locSignal: ScoreBreakdown['location_proximity'];
  if (
    lostReport.last_seen_lat !== null &&
    lostReport.last_seen_lng !== null &&
    foundReport.found_lat !== null &&
    foundReport.found_lng !== null
  ) {
    const km = haversineKm(
      lostReport.last_seen_lat,
      lostReport.last_seen_lng,
      foundReport.found_lat,
      foundReport.found_lng
    );
    // 0 km -> 100, 1 km -> ~90, 5 km -> ~60, 25+ km -> ~10
    const score = Math.round(Math.max(5, 100 * Math.exp(-km / 8)) * 100) / 100;
    if (km <= 2) {
      matchingAttributes.push(`Nearby location (within ${Math.max(0.1, Number(km.toFixed(1)))} km)`);
    } else if (km > 20) {
      conflictingAttributes.push(`Locations are ~${km.toFixed(1)} km apart`);
    }
    locSignal = {
      available: true,
      score,
      weight: 0.1,
      method: 'coordinate_haversine_distance'
    };
  } else {
    const lostLocTokens = tokenize(lostReport.last_seen_location);
    const foundLocTokens = tokenize(foundReport.found_location);
    if (lostLocTokens.size > 0 && foundLocTokens.size > 0) {
      const locOverlap = jaccardSimilarity(lostLocTokens, foundLocTokens);
      if (locOverlap >= 40) {
        matchingAttributes.push('Similar reported location text');
      } else if (locOverlap === 0) {
        conflictingAttributes.push('Different location descriptions (exact coordinates unavailable)');
      }
      locSignal = {
        available: true,
        score: Math.round(locOverlap * 100) / 100,
        weight: 0.1,
        method: 'location_text_overlap'
      };
    } else {
      locSignal = {
        available: false,
        score: null,
        weight: 0.1,
        reason: 'Location context unavailable.'
      };
    }
  }

  // 5. Time proximity (10%)
  let timeSignal: ScoreBreakdown['time_proximity'];
  const lostMs = Date.parse(lostReport.last_seen_at);
  const foundMs = Date.parse(foundReport.found_at);
  if (Number.isFinite(lostMs) && Number.isFinite(foundMs)) {
    const diffHours = (foundMs - lostMs) / (1000 * 60 * 60);
    let score: number;
    if (diffHours < -48) {
      // Found more than 2 days before reported lost time -> likely conflict
      score = 10;
      conflictingAttributes.push('Found timestamp is significantly earlier than lost timestamp');
    } else if (diffHours < 0) {
      // Slightly before (e.g. approximate user timestamp within 48h)
      score = Math.max(35, 80 - Math.abs(diffHours));
    } else {
      // Found after lost time: 0h -> 100, 24h -> ~79, 72h -> ~50, 168h -> ~20
      score = Math.round(Math.max(10, 100 * Math.exp(-diffHours / 105)) * 100) / 100;
      if (diffHours <= 24) {
        matchingAttributes.push('Close timeframe (within 24 hours)');
      }
    }
    timeSignal = {
      available: true,
      score: Math.round(score * 100) / 100,
      weight: 0.1,
      method: 'timestamp_decay'
    };
  } else {
    timeSignal = {
      available: false,
      score: null,
      weight: 0.1,
      reason: 'Timestamp context unavailable.'
    };
  }

  // Normalize weights across AVAILABLE signals only
  const signals = [visualSignal, descSignal, charSignal, locSignal, timeSignal];
  const availableWeightSum = signals.reduce((acc, s) => (s.available ? acc + s.weight : acc), 0);

  let weightedScore = 0;
  if (availableWeightSum > 0) {
    for (const signal of signals) {
      if (signal.available && signal.score !== null) {
        const normalizedWeight = signal.weight / availableWeightSum;
        signal.normalized_weight = Math.round(normalizedWeight * 10000) / 10000;
        weightedScore += signal.score * normalizedWeight;
      }
    }
  }

  // Category incompatibility cap: if top-level categories are completely incompatible, cap at 35
  if (!catCompat.compatible && !analysisCatCompat.compatible) {
    weightedScore = Math.min(weightedScore, 35);
  }

  // Cap at 98.5 so a heuristic similarity score never claims 100% certainty
  const finalScore = Math.round(Math.max(0, Math.min(98.5, weightedScore)) * 100) / 100;

  const breakdown: ScoreBreakdown = {
    visual_similarity: visualSignal,
    description_similarity: descSignal,
    item_characteristics: charSignal,
    location_proximity: locSignal,
    time_proximity: timeSignal
  };

  const explanationParts: string[] = [];
  if (matchingAttributes.length > 0) {
    explanationParts.push(`Supporting signals: ${matchingAttributes.slice(0, 3).join(', ')}.`);
  }
  if (conflictingAttributes.length > 0) {
    explanationParts.push(`Conflicts or gaps: ${conflictingAttributes.slice(0, 2).join('; ')}.`);
  } else {
    explanationParts.push(
      'No major attribute conflicts were identified across available signals; ownership verification is still required.'
    );
  }
  if (!hasVisualEmbedding) {
    explanationParts.push(
      'Image-embedding vector similarity is not configured, so the score reflects available text, structured attributes, location, and time signals.'
    );
  }

  return {
    score: finalScore,
    score_breakdown: breakdown,
    matching_attributes: matchingAttributes,
    conflicting_attributes: conflictingAttributes,
    explanation: explanationParts.join(' ')
  };
}
