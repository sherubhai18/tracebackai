import { GoogleGenAI, createPartFromBase64 } from '@google/genai';
import { z } from 'zod';
import type {
  ExtractedAttributes,
  FoundReportRecord,
  LostReportRecord,
  PrivateCluePayload,
  VerificationAnswer,
  VerificationEvaluation,
  VerificationQuestion
} from '../../types/domain.js';
import { Errors } from '../../utils/errors.js';
import { logEvent } from '../../utils/logger.js';

const ExtractedAttributesSchema = z.object({
  category: z.string().trim().min(1).max(80),
  brand: z.string().trim().max(80).nullable(),
  colour: z.string().trim().max(60).nullable(),
  shape: z.string().trim().max(80).nullable(),
  material: z.string().trim().max(80).nullable(),
  visible_logos: z.array(z.string().trim().min(1).max(120)).max(15).default([]),
  distinctive_markings: z.array(z.string().trim().min(1).max(180)).max(15).default([]),
  visible_features: z.array(z.string().trim().min(1).max(180)).max(20).default([]),
  uncertain_attributes: z.array(z.string().trim().min(1).max(120)).max(20).default([])
});

const GeneratedQuestionsSchema = z.object({
  questions: z
    .array(
      z.object({
        question_id: z.string().trim().min(1).max(40),
        text: z.string().trim().min(8).max(300),
        clue_area: z.string().trim().min(1).max(60)
      })
    )
    .min(1)
    .max(5)
});

const EvaluationResultSchema = z.object({
  outcome_recommendation: z.enum([
    'supported',
    'review_required',
    'more_information_required',
    'unsuccessful'
  ]),
  confidence_band: z.enum(['high', 'moderate', 'low']),
  consistency_summary: z.string().trim().min(5).max(500),
  conflicts_detected: z.array(z.string().trim().min(1).max(200)).max(15).default([]),
  question_assessments: z
    .array(
      z.object({
        question_id: z.string().trim().min(1).max(40),
        consistent: z.enum(['consistent', 'partial', 'inconsistent', 'unverified']),
        note: z.string().trim().min(1).max(250)
      })
    )
    .max(10)
    .default([])
});

export interface AiAnalysisOutput {
  attributes: ExtractedAttributes;
  modelName: string;
  metadata: Record<string, unknown>;
}

export interface AiService {
  isConfigured(): boolean;
  analyzeItem(input: {
    reportType: 'lost' | 'found';
    description: string;
    categoryHint: string;
    brandHint: string | null;
    colourHint: string | null;
    imageBytes: Buffer | null;
    mimeType: string | null;
  }): Promise<AiAnalysisOutput>;
  generateVerificationQuestions(input: {
    lostReport: LostReportRecord;
    foundReport: FoundReportRecord;
    privateClues: PrivateCluePayload | null;
    foundAttributes: ExtractedAttributes | null;
  }): Promise<VerificationQuestion[]>;
  evaluateVerificationResponses(input: {
    lostReport: LostReportRecord;
    foundReport: FoundReportRecord;
    privateClues: PrivateCluePayload | null;
    foundAttributes: ExtractedAttributes | null;
    questions: VerificationQuestion[];
    answers: VerificationAnswer[];
  }): Promise<VerificationEvaluation>;
  chatAssistant(input: {
    userRole: 'USER' | 'ADMIN';
    userName: string;
    contextSummary: {
      my_lost_reports: number;
      my_found_reports: number;
      potential_matches: number;
      active_claims: number;
      recoveries: number;
    };
    messages: Array<{ role: 'user' | 'assistant'; text: string }>;
  }): Promise<{ reply: string; modelName: string }>;
}

const EXTRACTED_ATTRIBUTES_JSON_SCHEMA = {
  type: 'object',
  properties: {
    category: { type: 'string' },
    brand: { type: ['string', 'null'] },
    colour: { type: ['string', 'null'] },
    shape: { type: ['string', 'null'] },
    material: { type: ['string', 'null'] },
    visible_logos: { type: 'array', items: { type: 'string' } },
    distinctive_markings: { type: 'array', items: { type: 'string' } },
    visible_features: { type: 'array', items: { type: 'string' } },
    uncertain_attributes: { type: 'array', items: { type: 'string' } }
  },
  required: [
    'category',
    'brand',
    'colour',
    'shape',
    'material',
    'visible_logos',
    'distinctive_markings',
    'visible_features',
    'uncertain_attributes'
  ],
  additionalProperties: false
};

const QUESTIONS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          question_id: { type: 'string' },
          text: { type: 'string' },
          clue_area: { type: 'string' }
        },
        required: ['question_id', 'text', 'clue_area'],
        additionalProperties: false
      }
    }
  },
  required: ['questions'],
  additionalProperties: false
};

const EVALUATION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    outcome_recommendation: {
      type: 'string',
      enum: ['supported', 'review_required', 'more_information_required', 'unsuccessful']
    },
    confidence_band: {
      type: 'string',
      enum: ['high', 'moderate', 'low']
    },
    consistency_summary: { type: 'string' },
    conflicts_detected: { type: 'array', items: { type: 'string' } },
    question_assessments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          question_id: { type: 'string' },
          consistent: {
            type: 'string',
            enum: ['consistent', 'partial', 'inconsistent', 'unverified']
          },
          note: { type: 'string' }
        },
        required: ['question_id', 'consistent', 'note'],
        additionalProperties: false
      }
    }
  },
  required: [
    'outcome_recommendation',
    'confidence_band',
    'consistency_summary',
    'conflicts_detected',
    'question_assessments'
  ],
  additionalProperties: false
};

function parseStrictJson(rawText: string | undefined): unknown {
  if (!rawText || !rawText.trim()) {
    throw Errors.aiInvalid('AI provider returned an empty response.');
  }
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    throw Errors.aiInvalid('AI provider returned malformed JSON output.');
  }
}

function containsSensitiveLeak(questionText: string, clues: PrivateCluePayload | null): boolean {
  if (!clues) return false;
  const normalizedQ = questionText.toLowerCase();
  const forbiddenTokens: string[] = [];

  for (const val of [
    clues.distinctive_marks,
    clues.accessories,
    clues.private_description,
    clues.proof_reference,
    ...(clues.stickers ?? [])
  ]) {
    if (!val) continue;
    const words = val
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !['with', 'near', 'from', 'that', 'this', 'there', 'have', 'small', 'large', 'item', 'mark'].includes(w));
    forbiddenTokens.push(...words);
  }

  // If the question directly quotes specific clue words (e.g., "NIAT", "scratch", "mountain"),
  // sanitize so expected answers are never revealed to the claimant.
  let matches = 0;
  for (const token of new Set(forbiddenTokens)) {
    if (normalizedQ.includes(token)) {
      matches += 1;
    }
  }
  return matches >= 2;
}

export class GeminiAiService implements AiService {
  private readonly apiKey: string | null;
  private readonly model: string;
  private readonly client: GoogleGenAI | null;
  private readonly timeoutMs: number;

  constructor(options: { apiKey: string | null; model?: string; timeoutMs?: number }) {
    this.apiKey = options.apiKey;
    this.model = options.model || 'gemini-flash-latest';
    this.timeoutMs = options.timeoutMs ?? 25000;
    this.client = this.apiKey
      ? new GoogleGenAI({ apiKey: this.apiKey, apiVersion: 'v1beta' })
      : null;
  }

  isConfigured(): boolean {
    return Boolean(this.client);
  }

  private async callModelWithFallback<T>(
    fn: (modelName: string, signal: AbortSignal) => Promise<T>
  ): Promise<{ result: T; modelName: string }> {
    const candidates = Array.from(
      new Set([this.model, 'gemini-3-flash-preview', 'gemini-flash-lite-latest'].filter(Boolean))
    );

    let lastErr: unknown;
    for (let i = 0; i < candidates.length; i += 1) {
      const candidate = candidates[i]!;
      try {
        const result = await this.runWithTimeout((signal) => fn(candidate, signal));
        return { result, modelName: candidate };
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : '';
        const status = (err as { status?: number })?.status;
        const shouldFallback =
          status === 503 ||
          status === 429 ||
          status === 404 ||
          msg.includes('503') ||
          msg.includes('404') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('NOT_FOUND') ||
          msg.includes('high demand');
        if (!shouldFallback || i === candidates.length - 1) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
    throw lastErr;
  }

  private async runWithTimeout<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await fn(controller.signal);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw Errors.aiUnavailable('AI analysis timed out. Please retry.');
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async analyzeItem(input: {
    reportType: 'lost' | 'found';
    description: string;
    categoryHint: string;
    brandHint: string | null;
    colourHint: string | null;
    imageBytes: Buffer | null;
    mimeType: string | null;
  }): Promise<AiAnalysisOutput> {
    if (!this.client) {
      throw Errors.aiUnavailable('GEMINI_API_KEY is not configured on the backend.');
    }

    const promptText = [
      `You are analyzing a ${input.reportType} item report for a Lost & Found system.`,
      'Extract ONLY attributes that are visibly supported by the photograph or explicitly stated in the user description.',
      'NEVER invent serial numbers, hidden brands, or unseen markings. Put anything ambiguous or unreadable into uncertain_attributes.',
      `Category hint: ${input.categoryHint}`,
      input.brandHint ? `Brand hint: ${input.brandHint}` : 'Brand hint: not specified',
      input.colourHint ? `Colour hint: ${input.colourHint}` : 'Colour hint: not specified',
      `User description: ${input.description}`
    ].join('\n');

    const contents: unknown[] = [promptText];
    if (input.imageBytes && input.mimeType) {
      contents.push(createPartFromBase64(input.imageBytes.toString('base64'), input.mimeType));
    }

    let rawText: string | undefined;
    let usedModel = this.model;
    try {
      const { result: response, modelName } = await this.callModelWithFallback((model, abortSignal) =>
        this.client!.models.generateContent({
          model,
          contents: contents as Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'],
          config: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseJsonSchema: EXTRACTED_ATTRIBUTES_JSON_SCHEMA,
            abortSignal
          }
        })
      );
      rawText = response.text;
      usedModel = modelName;
    } catch (err) {
      if (err instanceof Error && err.name === 'AppError') throw err;
      logEvent('warn', 'Gemini analyzeItem request failed', {
        error: err instanceof Error ? err.message : 'unknown'
      });
      throw Errors.aiUnavailable('Gemini image analysis service failed or timed out.');
    }

    const parsed = parseStrictJson(rawText);
    const validated = ExtractedAttributesSchema.safeParse(parsed);
    if (!validated.success) {
      throw Errors.aiInvalid('Gemini analysis output failed schema validation.');
    }

    return {
      attributes: validated.data,
      modelName: usedModel,
      metadata: {
        schema_validated: true,
        has_image: Boolean(input.imageBytes),
        analyzed_at: new Date().toISOString()
      }
    };
  }

  async generateVerificationQuestions(input: {
    lostReport: LostReportRecord;
    foundReport: FoundReportRecord;
    privateClues: PrivateCluePayload | null;
    foundAttributes: ExtractedAttributes | null;
  }): Promise<VerificationQuestion[]> {
    const fallbackQuestions = buildSafeFallbackQuestions(input.lostReport, input.privateClues);
    if (!this.client) {
      return fallbackQuestions;
    }

    const prompt = [
      'Generate 3 concise ownership verification questions for a claimant trying to verify a lost/found item match.',
      'CRITICAL PRIVACY RULES:',
      '1. NEVER reveal, quote, or hint at any expected answer, sticker text, colour, location of scratch, or secret detail.',
      '2. Ask open-ended factual questions (e.g., "Describe any stickers, decals, or markings on the item and where they are located.").',
      `Item category: ${input.lostReport.category}`,
      `Item name: ${input.lostReport.item_name}`,
      `Clue areas present (confidential context for framing questions only): ${JSON.stringify(input.privateClues ?? {})}`,
      `Found report visible traits: ${JSON.stringify(input.foundAttributes?.visible_features ?? [])}`
    ].join('\n');

    try {
      const { result: response } = await this.callModelWithFallback((model, abortSignal) =>
        this.client!.models.generateContent({
          model,
          contents: prompt,
          config: {
            temperature: 0.2,
            responseMimeType: 'application/json',
            responseJsonSchema: QUESTIONS_JSON_SCHEMA,
            abortSignal
          }
        })
      );

      const parsed = parseStrictJson(response.text);
      const validated = GeneratedQuestionsSchema.safeParse(parsed);
      if (!validated.success) {
        return fallbackQuestions;
      }

      // Guardrail: reject any AI-generated question that accidentally leaks specific private clue words
      const safeQuestions = validated.data.questions.map((q, index) => {
        if (containsSensitiveLeak(q.text, input.privateClues)) {
          return fallbackQuestions[index] ?? {
            question_id: q.question_id,
            text: 'Describe any distinctive physical marks, accessories, or personalization on the item.',
            clue_area: q.clue_area
          };
        }
        return q;
      });

      return safeQuestions.slice(0, 3);
    } catch (err) {
      logEvent('warn', 'Gemini question generation failed, using safe fallback questions', {
        error: err instanceof Error ? err.message : 'unknown'
      });
      return fallbackQuestions;
    }
  }

  async evaluateVerificationResponses(input: {
    lostReport: LostReportRecord;
    foundReport: FoundReportRecord;
    privateClues: PrivateCluePayload | null;
    foundAttributes: ExtractedAttributes | null;
    questions: VerificationQuestion[];
    answers: VerificationAnswer[];
  }): Promise<VerificationEvaluation> {
    if (!this.client) {
      return deterministicEvaluateVerification(input);
    }

    const prompt = [
      'Evaluate a claimant’s ownership verification responses against protected evidence and found-item attributes.',
      'SECURITY RULES:',
      '- Never approve ownership unconditionally. If evidence is partial, ambiguous, missing, or conflicts with the found item attributes, set outcome_recommendation to "review_required".',
      '- Only recommend "supported" when multiple specific private facts align cleanly with both private clues and found item observations.',
      '- Recommend "unsuccessful" only when answers directly contradict core item facts.',
      '- Do not repeat full private clue secrets verbatim if avoidable; summarize consistency objectively.',
      `Lost item public summary: ${input.lostReport.item_name} (${input.lostReport.category}, ${input.lostReport.brand ?? 'unknown brand'}, ${input.lostReport.colour ?? 'unknown colour'})`,
      `Found item description & visible traits: ${input.foundReport.description}; traits=${JSON.stringify(input.foundAttributes?.visible_features ?? [])}; markings=${JSON.stringify(input.foundAttributes?.distinctive_markings ?? [])}`,
      `Protected private clues: ${JSON.stringify(input.privateClues ?? {})}`,
      `Questions asked: ${JSON.stringify(input.questions)}`,
      `Claimant answers: ${JSON.stringify(input.answers)}`
    ].join('\n');

    try {
      const { result: response } = await this.callModelWithFallback((model, abortSignal) =>
        this.client!.models.generateContent({
          model,
          contents: prompt,
          config: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseJsonSchema: EVALUATION_JSON_SCHEMA,
            abortSignal
          }
        })
      );

      const parsed = parseStrictJson(response.text);
      const validated = EvaluationResultSchema.safeParse(parsed);
      if (!validated.success) {
        return deterministicEvaluateVerification(input);
      }

      return {
        ...validated.data,
        evaluated_by: 'gemini',
        evaluated_at: new Date().toISOString()
      };
    } catch (err) {
      logEvent('warn', 'Gemini verification evaluation failed, using deterministic fallback', {
        error: err instanceof Error ? err.message : 'unknown'
      });
      return deterministicEvaluateVerification(input);
    }
  }

  async chatAssistant(input: {
    userRole: 'USER' | 'ADMIN';
    userName: string;
    contextSummary: {
      my_lost_reports: number;
      my_found_reports: number;
      potential_matches: number;
      active_claims: number;
      recoveries: number;
    };
    messages: Array<{ role: 'user' | 'assistant'; text: string }>;
  }): Promise<{ reply: string; modelName: string }> {
    if (!this.client) {
      throw Errors.aiUnavailable('GEMINI_API_KEY is not configured on the backend.');
    }

    const systemInstruction = [
      'You are the TRACEBACK AI Recovery Assistant inside an authenticated Lost & Found Recovery Platform.',
      'Be concise, calm, helpful, and factual.',
      'Explain how to report lost/found items, write clear non-sensitive descriptions vs private verification clues, interpret match score breakdowns (never claiming certainty or proof of ownership), complete ownership verification, and coordinate handovers.',
      'STRICT SECURITY RULES:',
      '- Never claim you can approve claims, change user roles, read other users’ private clues, or modify database state directly.',
      '- Never invent match percentages or pretend an item belongs to someone without verification and admin review.',
      `Current user: ${input.userName} (${input.userRole}).`,
      `Current user safe summary: lost_reports=${input.contextSummary.my_lost_reports}, found_reports=${input.contextSummary.my_found_reports}, potential_matches=${input.contextSummary.potential_matches}, active_claims=${input.contextSummary.active_claims}, recoveries=${input.contextSummary.recoveries}.`
    ].join('\n');

    const contents = input.messages.slice(-10).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text }]
    }));

    try {
      const { result: response, modelName } = await this.callModelWithFallback((model, abortSignal) =>
        this.client!.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction,
            temperature: 0.3,
            maxOutputTokens: 450,
            abortSignal
          }
        })
      );

      const text = response.text?.trim();
      if (!text) {
        throw Errors.aiInvalid('AI assistant returned an empty response.');
      }

      return { reply: text, modelName };
    } catch (err) {
      if (err instanceof Error && err.name === 'AppError') throw err;
      logEvent('warn', 'Gemini assistant chat failed', {
        error: err instanceof Error ? err.message : 'unknown'
      });
      throw Errors.aiUnavailable('Gemini assistant is temporarily unavailable. Please try again shortly.');
    }
  }
}

export function buildSafeFallbackQuestions(
  lostReport: LostReportRecord,
  clues: PrivateCluePayload | null
): VerificationQuestion[] {
  const questions: VerificationQuestion[] = [
    {
      question_id: 'q1',
      text: `Describe any distinctive marks, scratches, stickers, or personalization on your ${lostReport.item_name} and where they appear.`,
      clue_area: 'distinctive_marks'
    },
    {
      question_id: 'q2',
      text: 'What accessories, case, contents, or accompanying items were with it when last seen?',
      clue_area: clues?.accessories ? 'accessories' : 'contents'
    },
    {
      question_id: 'q3',
      text: 'Provide an additional detail only the owner would know (such as a lock screen, engraving, interior tag, or proof detail).',
      clue_area: 'private_description'
    }
  ];
  return questions;
}

export function deterministicEvaluateVerification(input: {
  lostReport: LostReportRecord;
  foundReport: FoundReportRecord;
  privateClues: PrivateCluePayload | null;
  foundAttributes: ExtractedAttributes | null;
  questions: VerificationQuestion[];
  answers: VerificationAnswer[];
}): VerificationEvaluation {
  const clueTokens = new Set<string>();
  const clue = input.privateClues;
  for (const val of [
    clue?.distinctive_marks,
    clue?.accessories,
    clue?.private_description,
    clue?.proof_reference,
    ...(clue?.stickers ?? [])
  ]) {
    if (!val) continue;
    for (const token of val.toLowerCase().split(/[^a-z0-9]+/)) {
      if (token.length >= 3) clueTokens.add(token);
    }
  }

  const foundText = [
    input.foundReport.description,
    input.foundReport.visible_characteristics ?? '',
    ...(input.foundAttributes?.visible_features ?? []),
    ...(input.foundAttributes?.distinctive_markings ?? [])
  ]
    .join(' ')
    .toLowerCase();

  const answerText = input.answers.map((a) => a.answer.toLowerCase()).join(' ');
  const answerTokens = new Set(answerText.split(/[^a-z0-9]+/).filter((t) => t.length >= 3));

  let overlapCount = 0;
  for (const token of clueTokens) {
    if (answerTokens.has(token)) overlapCount += 1;
  }

  const clueMatchRatio = clueTokens.size > 0 ? overlapCount / clueTokens.size : 0;
  const conflicts: string[] = [];

  // Check if claimant explicitly says "none" or "no sticker" when found report mentions one
  if (
    (foundText.includes('sticker') || (clue?.stickers && clue.stickers.length > 0)) &&
    (answerText.includes('no sticker') || answerText.includes('no mark'))
  ) {
    conflicts.push('Claimant denied stickers/markings that are present in protected evidence.');
  }

  const assessments = input.questions.map((q) => {
    const ans = input.answers.find((a) => a.question_id === q.question_id);
    if (!ans || ans.answer.trim().length < 4) {
      return {
        question_id: q.question_id,
        consistent: 'unverified' as const,
        note: 'No detailed answer provided.'
      };
    }
    if (conflicts.length > 0 && q.clue_area === 'distinctive_marks') {
      return {
        question_id: q.question_id,
        consistent: 'inconsistent' as const,
        note: 'Response conflicts with recorded item markings.'
      };
    }
    return {
      question_id: q.question_id,
      consistent: clueMatchRatio >= 0.35 ? ('consistent' as const) : ('partial' as const),
      note:
        clueMatchRatio >= 0.35
          ? 'Answer aligns with protected ownership details.'
          : 'Requires human admin review to confirm detail alignment.'
    };
  });

  if (conflicts.length > 0) {
    return {
      outcome_recommendation: 'review_required',
      confidence_band: 'low',
      consistency_summary: 'Conflicting details detected; routed to administrator review.',
      conflicts_detected: conflicts,
      question_assessments: assessments,
      evaluated_by: 'deterministic_fallback',
      evaluated_at: new Date().toISOString()
    };
  }

  if (input.answers.length < input.questions.length) {
    return {
      outcome_recommendation: 'more_information_required',
      confidence_band: 'low',
      consistency_summary: 'Not all verification questions were answered.',
      conflicts_detected: [],
      question_assessments: assessments,
      evaluated_by: 'deterministic_fallback',
      evaluated_at: new Date().toISOString()
    };
  }

  if (clueMatchRatio >= 0.45 && clueTokens.size >= 2) {
    return {
      outcome_recommendation: 'supported',
      confidence_band: 'high',
      consistency_summary:
        'Claimant responses consistently aligned with protected ownership evidence. Awaiting final admin confirmation.',
      conflicts_detected: [],
      question_assessments: assessments,
      evaluated_by: 'deterministic_fallback',
      evaluated_at: new Date().toISOString()
    };
  }

  return {
    outcome_recommendation: 'review_required',
    confidence_band: 'moderate',
    consistency_summary:
      'Claimant provided plausible answers, but protected evidence requires administrator verification.',
    conflicts_detected: [],
    question_assessments: assessments,
    evaluated_by: 'deterministic_fallback',
    evaluated_at: new Date().toISOString()
  };
}
