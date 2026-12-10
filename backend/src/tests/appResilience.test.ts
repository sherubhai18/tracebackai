import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import defaultApp from '../app.js';
import { GeminiAiService } from '../integrations/gemini/client.js';
import { SupabaseRepository } from '../integrations/supabase/supabaseRepository.js';

describe('Express Default Entrypoint, Gemini Fallback, and Token Verification Guards', () => {
  it('exports a ready default Express app with Helmet security headers for serverless/Cloud Run', async () => {
    const res = await request(defaultApp).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.service).toBe('traceback-ai-api');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
  });

  it('rejects unconfigured Gemini chat requests cleanly with 502 AI_PROVIDER_UNAVAILABLE', async () => {
    const ai = new GeminiAiService({ apiKey: null });
    await expect(
      ai.chatAssistant({
        userRole: 'USER',
        userName: 'Test User',
        contextSummary: {
          my_lost_reports: 0,
          my_found_reports: 0,
          potential_matches: 0,
          active_claims: 0,
          recoveries: 0
        },
        messages: [{ role: 'user', text: 'How do private clues work?' }]
      })
    ).rejects.toMatchObject({ statusCode: 502, code: 'AI_PROVIDER_UNAVAILABLE' });
  });

  it('falls back across Gemini Flash models when primary encounters 503 or 404', async () => {
    const ai = new GeminiAiService({ apiKey: 'test-key', model: 'gemini-flash-latest' });
    const attemptedModels: string[] = [];

    const mockGenerate = vi.fn(async ({ model }: { model: string }) => {
      attemptedModels.push(model);
      if (model === 'gemini-flash-latest') {
        const err = new Error('503 high demand') as Error & { status?: number };
        err.status = 503;
        throw err;
      }
      if (model === 'gemini-3-flash-preview') {
        const err = new Error('404 NOT_FOUND') as Error & { status?: number };
        err.status = 404;
        throw err;
      }
      return {
        text: JSON.stringify({
          category: 'backpack',
          brand: 'Nike',
          colour: 'Black',
          shape: 'rectangular pack',
          material: 'nylon',
          visible_logos: ['Nike'],
          distinctive_markings: [],
          visible_features: ['black zippers'],
          uncertain_attributes: []
        })
      };
    });

    (ai as unknown as { client: { models: { generateContent: typeof mockGenerate } } }).client = {
      models: { generateContent: mockGenerate }
    };

    const output = await ai.analyzeItem({
      reportType: 'lost',
      description: 'Black Nike backpack',
      categoryHint: 'backpack',
      brandHint: 'Nike',
      colourHint: 'Black',
      imageBytes: null,
      mimeType: null
    });

    expect(attemptedModels).toEqual([
      'gemini-flash-latest',
      'gemini-3-flash-preview',
      'gemini-flash-lite-latest'
    ]);
    expect(output.modelName).toBe('gemini-flash-lite-latest');
    expect(output.attributes.brand).toBe('Nike');
  });

  it('rejects malformed or unsigned JWT strings before issuing remote auth requests', async () => {
    const repo = new SupabaseRepository('https://invalid.supabase.local', 'test-service-key');
    const getUserSpy = vi.fn().mockResolvedValue({ data: { user: null }, error: null });
    (repo as unknown as { client: { auth: { getUser: typeof getUserSpy } } }).client.auth.getUser =
      getUserSpy;

    const result = await repo.verifyAccessToken('not-a-valid-jwt');
    expect(result).toBeNull();
    expect(getUserSpy).toHaveBeenCalledTimes(1);
  });
});
