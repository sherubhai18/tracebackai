import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../config/env.js';
import type { AiService } from '../integrations/gemini/client.js';
import { MemoryRepository } from './helpers/memoryRepository.js';

function createTestHarness() {
  const repo = new MemoryRepository();
  const userAId = '11111111-1111-4111-8111-111111111111';
  const userBId = '22222222-2222-4222-8222-222222222222';
  const adminId = '33333333-3333-4333-8333-333333333333';

  repo.seedUser({
    token: 'tok-user-a',
    id: userAId,
    email: 'usera@example.test',
    fullName: 'Javid M.',
    role: 'user'
  });
  repo.seedUser({
    token: 'tok-user-b',
    id: userBId,
    email: 'userb@example.test',
    fullName: 'Akshay R.',
    role: 'user'
  });
  repo.seedUser({
    token: 'tok-admin',
    id: adminId,
    email: 'admin@example.test',
    fullName: 'Admin Reviewer',
    role: 'admin'
  });

  const mockAi: AiService = {
    isConfigured: () => true,
    async analyzeItem(input) {
      return {
        modelName: 'gemini-2.5-flash-test',
        metadata: { test: true },
        attributes: {
          category: input.categoryHint || 'laptop',
          brand: input.brandHint || 'HP',
          colour: input.colourHint || 'Silver',
          shape: 'rectangular laptop',
          material: 'aluminium',
          visible_logos: ['HP'],
          distinctive_markings: ['blue sticker on lid'],
          visible_features: ['silver lid', 'blue corner sticker'],
          uncertain_attributes: ['serial number']
        }
      };
    },
    async generateVerificationQuestions() {
      return [
        {
          question_id: 'q1',
          text: 'Describe any stickers or markings on the laptop lid.',
          clue_area: 'stickers'
        },
        {
          question_id: 'q2',
          text: 'Mention any scratches or physical wear on the body.',
          clue_area: 'distinctive_marks'
        }
      ];
    },
    async evaluateVerificationResponses({ answers }) {
      const joined = answers.map((a) => a.answer.toLowerCase()).join(' ');
      if (joined.includes('niat') && joined.includes('hinge')) {
        return {
          outcome_recommendation: 'supported',
          confidence_band: 'high',
          consistency_summary: 'Claimant answers aligned with protected evidence.',
          conflicts_detected: [],
          question_assessments: [],
          evaluated_by: 'gemini',
          evaluated_at: new Date().toISOString()
        };
      }
      return {
        outcome_recommendation: 'review_required',
        confidence_band: 'low',
        consistency_summary: 'Ambiguous responses routed to human review.',
        conflicts_detected: [],
        question_assessments: [],
        evaluated_by: 'gemini',
        evaluated_at: new Date().toISOString()
      };
    },
    async chatAssistant({ contextSummary }) {
      return {
        reply: `You currently have ${contextSummary.my_lost_reports} lost report(s).`,
        modelName: 'gemini-flash-latest'
      };
    }
  };

  const config = loadConfig({
    nodeEnv: 'test',
    supabaseUrl: 'https://test.supabase.co',
    supabaseServiceRoleKey: 'test-service-key',
    geminiApiKey: 'test-gemini-key'
  });

  const app = createApp(config, { repo, aiService: mockAi });
  return { app, repo, userAId, userBId, adminId };
}

describe('API Security, Privacy, and End-to-End Recovery Workflow', () => {
  it('rejects unauthenticated requests, prevents role self-elevation, and blocks non-admin admin access', async () => {
    const { app } = createTestHarness();

    const health = await request(app).get('/health');
    expect(health.status).toBe(200);
    expect(health.body.data.status).toBe('ok');

    const unauth = await request(app).get('/api/v1/me');
    expect(unauth.status).toBe(401);
    expect(unauth.body.error.code).toBe('AUTH_REQUIRED');

    const badToken = await request(app)
      .get('/api/v1/me')
      .set('Authorization', 'Bearer expired-invalid');
    expect(badToken.status).toBe(401);

    const roleSpoof = await request(app)
      .patch('/api/v1/me')
      .set('Authorization', 'Bearer tok-user-a')
      .send({ full_name: 'Hacker', role: 'admin' });
    expect(roleSpoof.status).toBe(400);

    const adminForbidden = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', 'Bearer tok-user-a');
    expect(adminForbidden.status).toBe(403);
    expect(adminForbidden.body.error.code).toBe('FORBIDDEN');

    // Google OAuth allowed for member accounts, strictly blocked for platform admins
    const { repo } = createTestHarness();
    repo.seedUser({
      token: 'tok-google-user',
      id: '44444444-4444-4444-8444-444444444444',
      email: 'googlemember@example.test',
      fullName: 'Google Member',
      role: 'user',
      authMethod: 'google'
    });
    repo.seedUser({
      token: 'tok-google-admin',
      id: '55555555-5555-4555-8555-555555555555',
      email: 'googleadmin@example.test',
      fullName: 'Google Admin Attempt',
      role: 'admin',
      authMethod: 'google'
    });
    const appWithOAuth = createApp(
      loadConfig({
        nodeEnv: 'test',
        supabaseUrl: 'https://test.supabase.co',
        supabaseServiceRoleKey: 'test-service-key',
        geminiApiKey: 'test-gemini-key'
      }),
      { repo }
    );
    const memberGoogleOk = await request(appWithOAuth)
      .get('/api/v1/me')
      .set('Authorization', 'Bearer tok-google-user');
    expect(memberGoogleOk.status).toBe(200);
    expect(memberGoogleOk.body.data.role).toBe('USER');

    const adminGoogleBlocked = await request(appWithOAuth)
      .get('/api/v1/me')
      .set('Authorization', 'Bearer tok-google-admin');
    expect(adminGoogleBlocked.status).toBe(403);
    expect(adminGoogleBlocked.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects oversized uploads, invalid MIME types, cross-user image attachment, and missing storage objects', async () => {
    const { app, userBId } = createTestHarness();

    const tooLarge = await request(app)
      .post('/api/v1/media/upload-authorizations')
      .set('Authorization', 'Bearer tok-user-a')
      .send({ report_type: 'lost', mime_type: 'image/jpeg', file_size: 10 * 1024 * 1024 });
    expect(tooLarge.status).toBe(413);

    const badMime = await request(app)
      .post('/api/v1/media/upload-authorizations')
      .set('Authorization', 'Bearer tok-user-a')
      .send({ report_type: 'lost', mime_type: 'application/pdf', file_size: 10000 });
    expect(badMime.status).toBe(415);

    const svgBlocked = await request(app)
      .post('/api/v1/media/upload-authorizations')
      .set('Authorization', 'Bearer tok-user-a')
      .send({ report_type: 'lost', mime_type: 'image/svg+xml', file_size: 4000 });
    expect(svgBlocked.status).toBe(415);

    for (const mime of ['image/jpeg', 'image/pjpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic']) {
      const okAuth = await request(app)
        .post('/api/v1/media/upload-authorizations')
        .set('Authorization', 'Bearer tok-user-a')
        .send({ report_type: 'lost', mime_type: mime, file_size: 12000 });
      expect(okAuth.status).toBe(201);
    }

    const crossUserAttach = await request(app)
      .post('/api/v1/reports/lost')
      .set('Authorization', 'Bearer tok-user-a')
      .send({
        item_name: 'Laptop',
        category: 'laptop',
        description: 'Lost laptop in library.',
        last_seen_location: 'Library',
        last_seen_at: '2026-12-10T08:00:00Z',
        image_path: `${userBId}/lost/fake/pic.jpg`
      });
    expect(crossUserAttach.status).toBe(403);

    const missingStorage = await request(app)
      .post('/api/v1/reports/lost')
      .set('Authorization', 'Bearer tok-user-a')
      .send({
        item_name: 'Laptop',
        category: 'laptop',
        description: 'Lost laptop in library.',
        last_seen_location: 'Library',
        last_seen_at: '2026-12-10T08:00:00Z',
        image_path: `11111111-1111-4111-8111-111111111111/lost/not-uploaded/pic.jpg`
      });
    expect(missingStorage.status).toBe(400);
  });

  it('executes complete vertical slice: lost -> found -> match -> claim -> verification -> admin approval -> recovery', async () => {
    const { app, repo } = createTestHarness();

    // 1. User A authorizes & uploads lost item photo
    const authUpA = await request(app)
      .post('/api/v1/media/upload-authorizations')
      .set('Authorization', 'Bearer tok-user-a')
      .send({ report_type: 'lost', mime_type: 'image/jpeg', file_size: 120000 });
    expect(authUpA.status).toBe(201);
    const lostImagePath = authUpA.body.data.object_path as string;
    repo.storageObjects.set(lostImagePath, { buffer: Buffer.from('fakejpeg'), mimeType: 'image/jpeg' });

    // 2. User A creates lost report with private clues
    const createLost = await request(app)
      .post('/api/v1/reports/lost')
      .set('Authorization', 'Bearer tok-user-a')
      .set('Idempotency-Key', 'lost-create-1')
      .send({
        item_name: 'Silver HP Laptop',
        category: 'laptop',
        brand: 'HP',
        colour: 'Silver',
        description: 'Silver HP laptop left on library desk.',
        visible_characteristics: 'Blue sticker on corner',
        last_seen_location: 'College Library',
        last_seen_at: '2026-12-10T08:00:00Z',
        image_path: lostImagePath,
        private_clues: {
          distinctive_marks: 'Small scratch near left hinge',
          stickers: ['Blue NIAT geometric sticker']
        }
      });
    expect(createLost.status).toBe(201);
    const lostId = createLost.body.data.id as string;

    // Verify private clues are NEVER exposed in ordinary report reads
    const getLost = await request(app)
      .get(`/api/v1/reports/lost/${lostId}`)
      .set('Authorization', 'Bearer tok-user-a');
    expect(getLost.status).toBe(200);
    expect(JSON.stringify(getLost.body)).not.toContain('Small scratch near left hinge');
    expect(JSON.stringify(getLost.body)).not.toContain('Blue NIAT geometric sticker');

    // Verify User B cannot read User A's private lost report
    const crossRead = await request(app)
      .get(`/api/v1/reports/lost/${lostId}`)
      .set('Authorization', 'Bearer tok-user-b');
    expect(crossRead.status).toBe(404);

    // 3. User B uploads photo & creates matching found report
    const authUpB = await request(app)
      .post('/api/v1/media/upload-authorizations')
      .set('Authorization', 'Bearer tok-user-b')
      .send({ report_type: 'found', mime_type: 'image/jpeg', file_size: 110000 });
    const foundImagePath = authUpB.body.data.object_path as string;
    repo.storageObjects.set(foundImagePath, { buffer: Buffer.from('fakejpeg2'), mimeType: 'image/jpeg' });

    const createFound = await request(app)
      .post('/api/v1/reports/found')
      .set('Authorization', 'Bearer tok-user-b')
      .send({
        item_name: 'Silver Laptop',
        category: 'laptop',
        brand: 'HP',
        colour: 'Silver',
        description: 'Silver HP laptop found near college library entrance.',
        visible_characteristics: 'Blue corner sticker visible',
        found_location: 'College Library Entrance',
        found_at: '2026-12-10T09:15:00Z',
        image_path: foundImagePath,
        custody_notes: 'Stored with campus security desk.'
      });
    expect(createFound.status).toBe(201);
    expect(createFound.body.data.matches_generated).toBeGreaterThanOrEqual(1);

    // 4. User A lists matches; private clues and finder custody notes must not leak
    const matchesRes = await request(app)
      .get('/api/v1/matches')
      .set('Authorization', 'Bearer tok-user-a');
    expect(matchesRes.status).toBe(200);
    expect(matchesRes.body.data.length).toBe(1);
    const matchId = matchesRes.body.data[0].id as string;
    expect(JSON.stringify(matchesRes.body)).not.toContain('Stored with campus security desk');
    expect(JSON.stringify(matchesRes.body)).not.toContain('Small scratch near left hinge');

    // 5. User B (the finder) cannot claim User A's lost item
    const finderClaimAttempt = await request(app)
      .post(`/api/v1/matches/${matchId}/claims`)
      .set('Authorization', 'Bearer tok-user-b')
      .send({ submitted_note: 'Trying to claim someone else lost item' });
    expect(finderClaimAttempt.status).toBe(403);

    // 6. User A submits claim (with idempotency + duplicate protection)
    const claimRes = await request(app)
      .post(`/api/v1/matches/${matchId}/claims`)
      .set('Authorization', 'Bearer tok-user-a')
      .set('Idempotency-Key', 'claim-key-1')
      .send({ submitted_note: 'This is my laptop.' });
    expect(claimRes.status).toBe(201);
    const claimId = claimRes.body.data.id as string;

    const replayClaim = await request(app)
      .post(`/api/v1/matches/${matchId}/claims`)
      .set('Authorization', 'Bearer tok-user-a')
      .set('Idempotency-Key', 'claim-key-1')
      .send({ submitted_note: 'This is my laptop.' });
    expect(replayClaim.status).toBe(201);
    expect(replayClaim.body.data.id).toBe(claimId);

    const dupClaim = await request(app)
      .post(`/api/v1/matches/${matchId}/claims`)
      .set('Authorization', 'Bearer tok-user-a')
      .send({ submitted_note: 'Duplicate claim' });
    expect(dupClaim.status).toBe(409);
    expect(dupClaim.body.error.code).toBe('DUPLICATE_CLAIM');

    // 7. User A starts verification session; expected answers NEVER reach browser
    const startVer = await request(app)
      .post(`/api/v1/claims/${claimId}/verification-sessions`)
      .set('Authorization', 'Bearer tok-user-a');
    expect(startVer.status).toBe(201);
    const sessionId = startVer.body.data.session_id as string;
    expect(JSON.stringify(startVer.body)).not.toContain('Small scratch near left hinge');

    // User B cannot access User A's verification session
    const crossVer = await request(app)
      .get(`/api/v1/verification/${sessionId}`)
      .set('Authorization', 'Bearer tok-user-b');
    expect(crossVer.status).toBe(404);

    // 8. User A submits answers and completes verification
    await request(app)
      .post(`/api/v1/verification/${sessionId}/answers`)
      .set('Authorization', 'Bearer tok-user-a')
      .send({ question_id: 'q1', answer: 'Blue NIAT sticker on top right lid.' })
      .expect(200);

    await request(app)
      .post(`/api/v1/verification/${sessionId}/answers`)
      .set('Authorization', 'Bearer tok-user-a')
      .send({ question_id: 'q2', answer: 'Small scratch near the left hinge.' })
      .expect(200);

    const completeVer = await request(app)
      .post(`/api/v1/verification/${sessionId}/complete`)
      .set('Authorization', 'Bearer tok-user-a');
    expect(completeVer.status).toBe(200);
    expect(completeVer.body.data.status).toBe('supported');
    // Gemini verification alone must NOT auto-create a recovery record!
    expect(repo.recoveries.size).toBe(0);

    // 9. Admin reviews verification and approves for recovery
    const adminReview = await request(app)
      .get(`/api/v1/admin/verifications/${sessionId}`)
      .set('Authorization', 'Bearer tok-admin');
    expect(adminReview.status).toBe(200);
    expect(adminReview.body.data.protected_clue_summary).toBeDefined();

    const adminApprove = await request(app)
      .post(`/api/v1/admin/claims/${claimId}/decision`)
      .set('Authorization', 'Bearer tok-admin')
      .send({
        decision: 'approve_for_recovery',
        reason: 'Private scratch and NIAT sticker verified.',
        handover_location: 'Campus Security Desk'
      });
    expect(adminApprove.status).toBe(200);
    const recoveryId = adminApprove.body.data.recovery.id as string;

    // 10. Admin arranges handover, Finder hands over, Claimant confirms recovered
    await request(app)
      .post(`/api/v1/admin/recoveries/${recoveryId}/transitions`)
      .set('Authorization', 'Bearer tok-admin')
      .send({
        next_status: 'arranged',
        reason: 'Scheduled pickup at Campus Security Desk.'
      })
      .expect(200);

    await request(app)
      .post(`/api/v1/recoveries/${recoveryId}/confirm-handover`)
      .set('Authorization', 'Bearer tok-user-b')
      .send({ action: 'mark_handed_over', reason: 'Handed laptop to claimant.' })
      .expect(200);

    const finalRec = await request(app)
      .post(`/api/v1/recoveries/${recoveryId}/confirm-handover`)
      .set('Authorization', 'Bearer tok-user-a')
      .send({ action: 'confirm_received', reason: 'Received laptop in good condition.' });
    expect(finalRec.status).toBe(200);
    expect(finalRec.body.data.status).toBe('recovered');

    // Verify audit logs and notifications were persisted
    const auditRes = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', 'Bearer tok-admin');
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.length).toBeGreaterThanOrEqual(5);

    const notifRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', 'Bearer tok-user-a');
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.items.length).toBeGreaterThanOrEqual(3);

    const chatRes = await request(app)
      .post('/api/v1/assistant/chat')
      .set('Authorization', 'Bearer tok-user-a')
      .send({ messages: [{ role: 'user', text: 'How does verification work?' }] });
    expect(chatRes.status).toBe(200);
    expect(chatRes.body.data.reply).toContain('lost report');
  });

  it('rate-limits excessive verification answer attempts', async () => {
    const { app, repo } = createTestHarness();
    const match = (
      await repo.upsertMatch({
        lost_report_id: (
          await repo.createLostReport({
            user_id: '11111111-1111-4111-8111-111111111111',
            item_name: 'Wallet',
            category: 'wallet',
            brand: null,
            colour: 'Black',
            description: 'Black leather wallet',
            visible_characteristics: null,
            last_seen_location: 'Cafeteria',
            last_seen_lat: null,
            last_seen_lng: null,
            last_seen_at: '2026-12-10T08:00:00Z',
            image_path: '11111111-1111-4111-8111-111111111111/lost/w/w.jpg'
          })
        ).id,
        found_report_id: (
          await repo.createFoundReport({
            user_id: '22222222-2222-4222-8222-222222222222',
            item_name: 'Wallet',
            category: 'wallet',
            brand: null,
            colour: 'Black',
            description: 'Black wallet found',
            visible_characteristics: null,
            found_location: 'Cafeteria',
            found_lat: null,
            found_lng: null,
            found_at: '2026-12-10T09:00:00Z',
            image_path: '22222222-2222-4222-8222-222222222222/found/w/w.jpg',
            custody_notes: null
          })
        ).id,
        score: 85,
        score_breakdown: {
          visual_similarity: { available: false, score: null, weight: 0.4 },
          description_similarity: { available: true, score: 85, weight: 0.25 },
          item_characteristics: { available: true, score: 85, weight: 0.15 },
          location_proximity: { available: true, score: 85, weight: 0.1 },
          time_proximity: { available: true, score: 85, weight: 0.1 }
        },
        matching_attributes: ['Black colour'],
        conflicting_attributes: [],
        explanation: 'Test match',
        algorithm_version: 'v1'
      })
    ).match;

    const claim = await repo.createClaim({
      match_id: match.id,
      claimant_user_id: '11111111-1111-4111-8111-111111111111',
      submitted_note: null
    });

    const startRes = await request(app)
      .post(`/api/v1/claims/${claim.id}/verification-sessions`)
      .set('Authorization', 'Bearer tok-user-a');
    const sessionId = startRes.body.data.session_id as string;

    for (let i = 0; i < 10; i++) {
      const ok = await request(app)
        .post(`/api/v1/verification/${sessionId}/answers`)
        .set('Authorization', 'Bearer tok-user-a')
        .send({ question_id: 'q1', answer: `Attempt ${i}` });
      expect(ok.status).toBe(200);
    }

    const blocked = await request(app)
      .post(`/api/v1/verification/${sessionId}/answers`)
      .set('Authorization', 'Bearer tok-user-a')
      .send({ question_id: 'q1', answer: 'Attempt 11' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });
});
