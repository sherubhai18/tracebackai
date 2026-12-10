import { describe, expect, it, vi } from 'vitest';
import {
  GeminiAiService,
  deterministicEvaluateVerification,
  type AiService
} from '../integrations/gemini/client.js';
import { AnalysisService } from '../modules/ai-analysis/analysisService.js';
import { MatchingService } from '../modules/matching/matchingService.js';
import { Errors } from '../utils/errors.js';
import { MemoryRepository } from './helpers/memoryRepository.js';

describe('Gemini Failure Handling & Verification Privacy Guardrails', () => {
  it('fails explicitly when GEMINI_API_KEY is unconfigured rather than faking AI extraction', async () => {
    const gemini = new GeminiAiService({ apiKey: null });
    expect(gemini.isConfigured()).toBe(false);
    await expect(
      gemini.analyzeItem({
        reportType: 'lost',
        description: 'Silver laptop',
        categoryHint: 'laptop',
        brandHint: 'HP',
        colourHint: 'Silver',
        imageBytes: null,
        mimeType: null
      })
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_UNAVAILABLE' });
  });

  it('preserves lost report and marks retry_required when Gemini fails or returns malformed output', async () => {
    const repo = new MemoryRepository();
    const failingAi: AiService = {
      isConfigured: () => true,
      async analyzeItem() {
        throw Errors.aiInvalid('Simulated malformed JSON from Gemini');
      },
      async generateVerificationQuestions() {
        return [];
      },
      async evaluateVerificationResponses() {
        throw Errors.aiUnavailable();
      },
      async chatAssistant() {
        return { reply: 'Assistant test reply', modelName: 'gemini-flash-latest' };
      }
    };

    const lost = await repo.createLostReport({
      user_id: '00000000-0000-4000-8000-000000000101',
      item_name: 'Silver HP Laptop',
      category: 'laptop',
      brand: 'HP',
      colour: 'Silver',
      description: 'Silver laptop left in college library',
      visible_characteristics: null,
      last_seen_location: 'College Library',
      last_seen_lat: null,
      last_seen_lng: null,
      last_seen_at: '2026-12-10T08:00:00Z',
      image_path: 'u1/lost/1/lap.jpg'
    });

    const matchingService = new MatchingService(repo);
    const analysisService = new AnalysisService(repo, failingAi, matchingService);

    const outcome = await analysisService.analyzeReport('lost', lost.id, lost.user_id);
    const storedReport = await repo.getLostReportById(lost.id);

    expect(storedReport).not.toBeNull();
    expect(storedReport?.analysis_status).toBe('retry_required');
    expect(outcome.analysis.status).toBe('retry_required');
    expect(outcome.analysis.error_code).toBe('AI_OUTPUT_INVALID');
  });

  it('flags conflicting verification answers for human admin review', () => {
    const evalResult = deterministicEvaluateVerification({
      lostReport: {
        id: 'l1',
        user_id: 'u1',
        item_name: 'Silver HP Laptop',
        category: 'laptop',
        brand: 'HP',
        colour: 'Silver',
        description: 'Silver laptop',
        visible_characteristics: null,
        last_seen_location: 'Library',
        last_seen_lat: null,
        last_seen_lng: null,
        last_seen_at: '2026-12-10T08:00:00Z',
        image_path: 'p',
        status: 'active',
        analysis_status: 'completed',
        created_at: '',
        updated_at: ''
      },
      foundReport: {
        id: 'f1',
        user_id: 'u2',
        item_name: 'Laptop',
        category: 'laptop',
        brand: 'HP',
        colour: 'Silver',
        description: 'Found laptop with blue corner sticker',
        visible_characteristics: 'Blue sticker',
        found_location: 'Library',
        found_lat: null,
        found_lng: null,
        found_at: '2026-12-10T09:00:00Z',
        image_path: 'p2',
        custody_notes: null,
        status: 'active',
        analysis_status: 'completed',
        created_at: '',
        updated_at: ''
      },
      privateClues: {
        distinctive_marks: 'Diagonal scratch near left hinge',
        stickers: ['Blue NIAT geometric sticker']
      },
      foundAttributes: null,
      questions: [
        { question_id: 'q1', text: 'Describe stickers or marks', clue_area: 'distinctive_marks' }
      ],
      answers: [
        {
          question_id: 'q1',
          answer: 'There is no sticker at all on the lid.',
          submitted_at: new Date().toISOString()
        }
      ]
    });

    expect(evalResult.outcome_recommendation).toBe('review_required');
    expect(evalResult.conflicts_detected.length).toBeGreaterThan(0);
  });

  it('rejects malformed JSON and schema-invalid responses from Gemini client', async () => {
    const gemini = new GeminiAiService({ apiKey: 'fake-key-for-mocked-client' });
    const mockGenerate = vi.fn().mockResolvedValue({ text: '{ not valid json' });
    (gemini as unknown as { client: { models: { generateContent: typeof mockGenerate } } }).client = {
      models: { generateContent: mockGenerate }
    };

    await expect(
      gemini.analyzeItem({
        reportType: 'lost',
        description: 'Silver laptop',
        categoryHint: 'laptop',
        brandHint: null,
        colourHint: null,
        imageBytes: null,
        mimeType: null
      })
    ).rejects.toMatchObject({ code: 'AI_OUTPUT_INVALID' });

    mockGenerate.mockResolvedValueOnce({ text: JSON.stringify({ brand: 'HP' }) });
    await expect(
      gemini.analyzeItem({
        reportType: 'lost',
        description: 'Silver laptop',
        categoryHint: 'laptop',
        brandHint: null,
        colourHint: null,
        imageBytes: null,
        mimeType: null
      })
    ).rejects.toMatchObject({ code: 'AI_OUTPUT_INVALID' });
  });

  it('sanitizes verification questions that accidentally quote private clue keywords', async () => {
    const gemini = new GeminiAiService({ apiKey: 'fake-key-for-mocked-client' });
    const mockGenerate = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        questions: [
          {
            question_id: 'q1',
            text: 'Does your laptop have a Blue NIAT geometric sticker on the top corner?',
            clue_area: 'stickers'
          }
        ]
      })
    });
    (gemini as unknown as { client: { models: { generateContent: typeof mockGenerate } } }).client = {
      models: { generateContent: mockGenerate }
    };

    const questions = await gemini.generateVerificationQuestions({
      lostReport: {
        id: 'l1',
        user_id: 'u1',
        item_name: 'HP Laptop',
        category: 'laptop',
        brand: 'HP',
        colour: 'Silver',
        description: 'Silver laptop',
        visible_characteristics: null,
        last_seen_location: 'Library',
        last_seen_lat: null,
        last_seen_lng: null,
        last_seen_at: '2026-12-10T08:00:00Z',
        image_path: 'p',
        status: 'active',
        analysis_status: 'completed',
        created_at: '',
        updated_at: ''
      },
      foundReport: {
        id: 'f1',
        user_id: 'u2',
        item_name: 'Laptop',
        category: 'laptop',
        brand: 'HP',
        colour: 'Silver',
        description: 'Silver laptop',
        visible_characteristics: null,
        found_location: 'Library',
        found_lat: null,
        found_lng: null,
        found_at: '2026-12-10T09:00:00Z',
        image_path: 'p2',
        custody_notes: null,
        status: 'active',
        analysis_status: 'completed',
        created_at: '',
        updated_at: ''
      },
      privateClues: {
        stickers: ['Blue NIAT geometric sticker'],
        distinctive_marks: 'Diagonal scratch near left hinge'
      },
      foundAttributes: null
    });

    expect(questions[0]!.text.toLowerCase()).not.toContain('niat');
    expect(questions[0]!.text.toLowerCase()).not.toContain('geometric');
  });
});
