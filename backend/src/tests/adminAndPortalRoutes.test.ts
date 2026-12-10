import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../config/env.js';
import type { AiService } from '../integrations/gemini/client.js';
import { JwksVerifier, resolveAuthMethodFromClaims } from '../integrations/supabase/jwksVerifier.js';
import { buildPlatformAnalyticsSummary, mimeFromPath, sanitizeSearchTerm } from '../integrations/supabase/supabaseHelpers.js';
import { buildPaginationMeta, optionalQueryString, parsePagination } from '../utils/pagination.js';
import { MemoryRepository } from './helpers/memoryRepository.js';

function createAdminHarness() {
  const repo = new MemoryRepository();
  const userId = '11111111-1111-4111-8111-111111111111';
  const adminId = '22222222-2222-4222-8222-222222222222';

  repo.seedUser({
    token: 'tok-user',
    id: userId,
    email: 'member@example.test',
    fullName: 'Member User',
    role: 'user'
  });
  repo.seedUser({
    token: 'tok-admin',
    id: adminId,
    email: 'admin@example.test',
    fullName: 'Platform Admin',
    role: 'admin'
  });

  const mockAi: AiService = {
    isConfigured: () => true,
    async analyzeItem() {
      return {
        modelName: 'gemini-flash-latest',
        metadata: { ok: true },
        attributes: {
          category: 'electronics',
          brand: 'Apple',
          colour: 'Silver',
          shape: 'rectangular',
          material: 'aluminium',
          visible_logos: ['Apple'],
          distinctive_markings: [],
          visible_features: [],
          uncertain_attributes: []
        }
      };
    },
    async generateVerificationQuestions() {
      return [];
    },
    async evaluateVerificationResponses() {
      return {
        outcome_recommendation: 'review_required',
        confidence_band: 'low',
        consistency_summary: 'Manual review needed.',
        conflicts_detected: [],
        question_assessments: [],
        evaluated_by: 'gemini',
        evaluated_at: new Date().toISOString()
      };
    },
    async chatAssistant() {
      return { reply: 'How can I assist?', modelName: 'gemini-flash-latest' };
    }
  };

  const config = loadConfig({
    nodeEnv: 'production',
    supabaseUrl: 'https://test.supabase.co',
    supabaseServiceRoleKey: 'test-service-key',
    geminiApiKey: 'test-gemini-key',
    frontendOrigins: ['https://tracebackai-phi.vercel.app']
  });

  const app = createApp(config, { repo, aiService: mockAi });
  return { app, repo, userId, adminId };
}

describe('Admin Governance, Security Headers, Pagination & Supabase Helpers', () => {
  it('sets hardened API security headers and disables x-powered-by', async () => {
    const { app } = createAdminHarness();
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });

  it('rejects disallowed production CORS origins cleanly', async () => {
    const { app } = createAdminHarness();
    const res = await request(app).get('/health').set('Origin', 'https://evil-site.example');
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('enforces ADMIN RBAC across governance endpoints and prevents self-suspension', async () => {
    const { app, userId, adminId } = createAdminHarness();

    const memberDash = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', 'Bearer tok-user');
    expect(memberDash.status).toBe(403);

    const adminDash = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', 'Bearer tok-admin');
    expect(adminDash.status).toBe(200);
    expect(adminDash.body.data).toHaveProperty('total_reports');
    expect(adminDash.body.data).toHaveProperty('recent_activities');

    const badUuid = await request(app)
      .patch('/api/v1/admin/users/not-a-uuid')
      .set('Authorization', 'Bearer tok-admin')
      .send({ account_status: 'restricted', reason: 'Invalid target format test' });
    expect(badUuid.status).toBe(400);

    const selfDisable = await request(app)
      .patch(`/api/v1/admin/users/${adminId}`)
      .set('Authorization', 'Bearer tok-admin')
      .send({ account_status: 'disabled', reason: 'Self disable should fail' });
    expect(selfDisable.status).toBe(403);

    const restrictMember = await request(app)
      .patch(`/api/v1/admin/users/${userId}`)
      .set('Authorization', 'Bearer tok-admin')
      .send({ account_status: 'restricted', reason: 'Duplicate spam reports check' });
    expect(restrictMember.status).toBe(200);
    expect(restrictMember.body.data.account_status).toBe('restricted');

    const settingsUpdate = await request(app)
      .patch('/api/v1/admin/settings')
      .set('Authorization', 'Bearer tok-admin')
      .send({ min_candidate_match_score: 50 });
    expect(settingsUpdate.status).toBe(200);
    expect(settingsUpdate.body.data.min_candidate_match_score).toBe(50);

    const logs = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', 'Bearer tok-admin');
    expect(logs.status).toBe(200);
    expect(logs.body.data.length).toBeGreaterThanOrEqual(2);
  });

  it('validates pagination, search sanitization, analytics aggregation, and JWKS claim checks', async () => {
    expect(parsePagination({ page: '0', limit: '999' })).toEqual({ page: 1, limit: 100 });
    expect(parsePagination({ page: '3', limit: '15' })).toEqual({ page: 3, limit: 15 });
    expect(buildPaginationMeta(2, 15, 31)).toEqual({ page: 2, limit: 15, total: 31, total_pages: 3 });
    expect(optionalQueryString('  hello ')).toBe('hello');
    expect(optionalQueryString('   ')).toBeUndefined();

    expect(mimeFromPath('user/photo.webp')).toBe('image/webp');
    expect(mimeFromPath('user/photo.jpg')).toBe('image/jpeg');
    expect(sanitizeSearchTerm('bag%_test')).toBe('bagtest');

    const analytics = buildPlatformAnalyticsSummary({
      lostRows: [{ category: 'Electronics', status: 'active', created_at: '2026-12-01T10:00:00Z' }],
      foundRows: [{ category: 'electronics', status: 'active', created_at: '2026-12-01T12:00:00Z' }],
      matchRows: [{ status: 'detected', created_at: '2026-12-01T13:00:00Z' }],
      verRows: [{ status: 'review_required', created_at: '2026-12-01T14:00:00Z' }],
      recRows: [{ status: 'recovered', created_at: '2026-12-01T15:00:00Z', completed_at: '2026-12-02T09:00:00Z' }]
    });
    expect(analytics.total_reports).toBe(2);
    expect(analytics.pending_verifications).toBe(1);
    expect(analytics.recovered_items).toBe(1);
    expect(analytics.reports_by_category).toEqual([{ category: 'electronics', count: 2 }]);

    expect(resolveAuthMethodFromClaims({ amr: [{ method: 'oauth', provider: 'google' }] })).toBe('google');
    expect(resolveAuthMethodFromClaims({ amr: [{ method: 'password' }] })).toBe('password');

    const verifier = new JwksVerifier('https://example.supabase.co');
    expect(await verifier.verifyToken('malformed')).toEqual({ status: 'unhandled' });
  });
});
