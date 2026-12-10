import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { SyncLog } from '../../src/models/SyncLog.js';
import { setupMongoMemory } from '../setup/mongoMemory.js';
import { mockExternal } from '../setup/externalMocks.js';
import { createUserModeratorAdmin } from '../helpers/auth.helper.js';
import { buildApodPayload } from '../helpers/fixtures.js';

setupMongoMemory();

describe('Integration: Admin Control Plane (/api/v1/admin)', () => {
  it('ADM-01: admin bans and unbans user and immediately blocks banned user requests', async () => {
    const { standard, admin } = await createUserModeratorAdmin();

    const banRes = await request(app)
      .patch(`/api/v1/admin/users/${standard.userId}/ban`)
      .set('Authorization', admin.authHeader)
      .send({ isBanned: true });

    expect(banRes.status).toBe(200);
    expect(banRes.body.success).toBe(true);
    expect(banRes.body.data.user.isBanned).toBe(true);

    const meWhileBanned = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', standard.authHeader);
    expect(meWhileBanned.status).toBe(403);
    expect(meWhileBanned.body.error.code).toBe('ACCOUNT_BANNED');

    const unbanRes = await request(app)
      .patch(`/api/v1/admin/users/${standard.userId}/ban`)
      .set('Authorization', admin.authHeader)
      .send({ isBanned: false });

    expect(unbanRes.status).toBe(200);
    expect(unbanRes.body.data.user.isBanned).toBe(false);

    const meAfterUnban = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', standard.authHeader);
    expect(meAfterUnban.status).toBe(200);
  });

  it('ADM-02: returns paginated and filtered SyncLog entries', async () => {
    const { admin } = await createUserModeratorAdmin();

    await SyncLog.create([
      { jobName: 'sync_apod', status: 'success', recordsProcessed: 1, durationMs: 42, triggeredBy: 'cron' },
      { jobName: 'sync_apod', status: 'failed', recordsProcessed: 0, durationMs: 120, errorMessage: 'Timeout', triggeredBy: 'cron' },
      { jobName: 'sync_launches', status: 'success', recordsProcessed: 10, durationMs: 200, triggeredBy: 'cron' }
    ]);

    const res = await request(app)
      .get('/api/v1/admin/sync-logs?jobName=sync_apod&status=success&page=1&limit=10')
      .set('Authorization', admin.authHeader);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.logs).toHaveLength(1);
    expect(res.body.data.logs[0].jobName).toBe('sync_apod');
    expect(res.body.data.logs[0].status).toBe('success');
    expect(res.body.meta).toMatchObject({ page: 1, limit: 10, total: 1 });
  });

  it('ADM-03: allows admin to manually trigger APOD sync with triggeredBy=admin_manual', async () => {
    const { admin } = await createUserModeratorAdmin();
    mockExternal.fetchApod.mockResolvedValueOnce(buildApodPayload({ date: '2026-12-10' }));

    const res = await request(app)
      .post('/api/v1/admin/sync/apod')
      .set('Authorization', admin.authHeader);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      jobName: 'sync_apod',
      status: 'success',
      recordsProcessed: 1,
      triggeredBy: 'admin_manual'
    });

    const log = await SyncLog.findOne({ jobName: 'sync_apod' }).lean();
    expect(log.triggeredBy).toBe('admin_manual');
  });

  it('ADM-04: blocks moderator from manual sync trigger with 403 FORBIDDEN', async () => {
    const { moderator } = await createUserModeratorAdmin();

    const res = await request(app)
      .post('/api/v1/admin/sync/apod')
      .set('Authorization', moderator.authHeader);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});
