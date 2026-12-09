import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import { triggerSuccessorForTask } from '../complianceEngine';
import { decryptSensitive, encryptSensitive, hashToken } from '../crypto';
import { db, uid } from '../db';
import { buildExtensionBundleZip } from '../extensionBundle';
import { isAllowedCorsOrigin, logActivity, requireAuth, requirePermission, requireSuperAdmin } from '../middleware';
import {
  broadcastTaskAndJob,
  extractClientPortalCredentials,
  getExtensionConnectionSummary,
  getPortalMeta,
  resolveTaskVerificationRequirement,
  verifyTaskFilingOnPortal,
  type PortalKind,
} from '../portalVerifier';

const router = Router();

interface ExtensionAuthContext {
  tokenId: string;
  firmId: string;
  firmName: string;
  label: string;
  scope: 'global' | 'firm';
  deviceId: string;
  deviceName: string;
}

declare global {
  namespace Express {
    interface Request {
      extAuth?: ExtensionAuthContext;
    }
  }
}

let wsBroadcast: (firmId: string, event: string, payload: unknown) => void = () => {};
export function setExtensionWsBroadcaster(fn: (firmId: string, event: string, payload: unknown) => void) {
  wsBroadcast = fn;
}

function broadcastHeartbeatAllFirms(payload: unknown) {
  const firms = db.prepare('SELECT id FROM firms').all() as Array<{ id: string }>;
  for (const f of firms) {
    wsBroadcast(f.id, 'extension:heartbeat', payload);
  }
}

function isAllowedExtensionOrigin(req: Request, origin: string): boolean {
  if (!origin) return true;
  if (/^chrome-extension:\/\/[a-z]{16,48}$/i.test(origin)) return true;
  if (isAllowedCorsOrigin(req, origin)) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol === 'https:' && (parsed.hostname === 'easyfirms.in' || parsed.hostname.endsWith('.easyfirms.in'))) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function extensionWorkerCors(req: Request, res: Response, next: NextFunction) {
  const origin = String(req.headers.origin || '');
  if (origin) {
    if (!isAllowedExtensionOrigin(req, origin)) {
      return res.status(403).json({ error: 'Origin not permitted for extension worker endpoint' });
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type, X-Easyfirms-Sync-Token, X-Device-Id, X-Device-Label'
    );
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
}

function requireExtensionToken(req: Request, res: Response, next: NextFunction) {
  const authHeader = String(req.headers.authorization || '');
  const headerToken = String(req.headers['x-easyfirms-sync-token'] || '');
  const rawToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : headerToken.trim();

  if (!rawToken || !rawToken.startsWith('ef_ext_')) {
    return res.status(401).json({ error: 'Valid Shared Sync Token required' });
  }

  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT et.id as token_id, et.firm_id, et.label, COALESCE(et.scope, 'firm') as scope, f.name as firm_name
       FROM extension_tokens et
       JOIN firms f ON f.id = et.firm_id
       WHERE et.token_hash = ? AND (et.revoked_at = '' OR et.revoked_at IS NULL)`
    )
    .get(tokenHash) as
    | { token_id: string; firm_id: string; label: string; scope: string; firm_name: string }
    | undefined;

  if (!row) {
    return res.status(401).json({ error: 'Invalid or rotated Sync Token' });
  }

  const nowIso = new Date().toISOString();
  db.prepare('UPDATE extension_tokens SET last_seen_at = ? WHERE id = ?').run(nowIso, row.token_id);

  const rawDeviceId = String(req.headers['x-device-id'] || '').trim().slice(0, 80);
  const deviceId = rawDeviceId || 'chrome-browser-default';
  const deviceName = String(req.headers['x-device-label'] || 'Chrome Browser').trim().slice(0, 80) || 'Chrome Browser';

  db.prepare(
    `INSERT INTO extension_devices (id, token_id, device_id, device_name, last_seen_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(token_id, device_id) DO UPDATE SET
       device_name = excluded.device_name,
       last_seen_at = excluded.last_seen_at`
  ).run(uid('extdev'), row.token_id, deviceId, deviceName, nowIso);

  req.extAuth = {
    tokenId: row.token_id,
    firmId: row.firm_id,
    firmName: row.firm_name,
    label: row.label,
    scope: row.scope === 'global' ? 'global' : 'firm',
    deviceId,
    deviceName,
  };
  return next();
}

function getJobWithDetails(jobId: string, firmId: string) {
  return db
    .prepare(
      `SELECT j.*, t.title as task_title, t.period, t.status as task_status, t.portal_verification_state,
              t.portal_ack_no, t.portal_filed_date, t.portal_confidence,
              c.name as client_name, c.file_no, c.pan as client_pan, c.gstin as client_gstin
       FROM portal_verification_jobs j
       JOIN tasks t ON t.id = j.task_id
       JOIN clients c ON c.id = j.client_id
       WHERE j.id = ? AND j.firm_id = ?`
    )
    .get(jobId, firmId);
}

function broadcastJobUpdate(jobId: string, firmId: string) {
  const full = getJobWithDetails(jobId, firmId);
  if (full) {
    wsBroadcast(firmId, 'portal_job:updated', full);
  }
  return full;
}

function createSharedGlobalToken(firmId: string, userId: string, userName: string) {
  const rawToken = `ef_ext_${crypto.randomBytes(24).toString('hex')}`;
  const tokenHash = hashToken(rawToken);
  const tokenEnc = encryptSensitive(rawToken);
  const tokenPrefix = `${rawToken.slice(0, 12)}...${rawToken.slice(-4)}`;
  const id = uid('ext');
  const label = 'Workspace Shared Sync Token';

  db.prepare(
    `INSERT INTO extension_tokens (id, firm_id, label, token_hash, token_prefix, token_enc, scope, created_by_user_id, created_by_name)
     VALUES (?, ?, ?, ?, ?, ?, 'global', ?, ?)`
  ).run(id, firmId, label, tokenHash, tokenPrefix, tokenEnc, userId, userName);

  return {
    id,
    label,
    rawToken,
    tokenPrefix,
    lastSeenAt: '',
    createdByName: userName,
    createdAt: new Date().toISOString(),
  };
}

function getOrCreateSharedSyncToken(firmId: string, userId: string, userName: string) {
  const existing = db
    .prepare(
      `SELECT id, label, token_prefix, token_enc, created_by_name, last_seen_at, created_at
       FROM extension_tokens
       WHERE scope = 'global' AND (revoked_at = '' OR revoked_at IS NULL)
       ORDER BY created_at DESC
       LIMIT 1`
    )
    .get() as
    | {
        id: string;
        label: string;
        token_prefix: string;
        token_enc?: string;
        created_by_name?: string;
        last_seen_at?: string;
        created_at: string;
      }
    | undefined;

  if (existing && existing.token_enc) {
    const rawToken = decryptSensitive(existing.token_enc);
    if (rawToken && rawToken.startsWith('ef_ext_')) {
      return {
        id: existing.id,
        label: existing.label,
        rawToken,
        tokenPrefix: existing.token_prefix,
        lastSeenAt: existing.last_seen_at || '',
        createdByName: existing.created_by_name || 'Super Admin',
        createdAt: existing.created_at,
      };
    }
  }

  // Upgrade cleanly to encrypted shared token if none exists yet
  const nowIso = new Date().toISOString();
  db.prepare("UPDATE extension_tokens SET revoked_at = ? WHERE scope = 'global' AND (revoked_at = '' OR revoked_at IS NULL)").run(nowIso);
  return createSharedGlobalToken(firmId, userId, userName);
}

// ─── FIRM USER ENDPOINTS (Shared Sync Token, Download Bundle, Job Queue) ─────

router.get('/extension/status', requireAuth, (req, res) => {
  const firmId = req.auth!.firmId;
  const conn = getExtensionConnectionSummary(firmId);

  const queueStats = db
    .prepare(
      `SELECT
         SUM(CASE WHEN status = 'Queued' THEN 1 ELSE 0 END) as queued,
         SUM(CASE WHEN status IN ('OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile') THEN 1 ELSE 0 END) as in_progress,
         SUM(CASE WHEN status IN ('Completed', 'VerificationFalse') THEN 1 ELSE 0 END) as finished
       FROM portal_verification_jobs
       WHERE firm_id = ?`
    )
    .get(firmId) as { queued?: number; in_progress?: number; finished?: number };

  return res.json({
    connected: conn.connected,
    lastSeenAt: conn.lastSeenAt,
    activeDeviceCount: conn.activeDeviceCount,
    devices: conn.devices,
    stats: {
      queued: Number(queueStats?.queued || 0),
      inProgress: Number(queueStats?.in_progress || 0),
      finished: Number(queueStats?.finished || 0),
    },
  });
});

router.get('/extension/tokens', requireAuth, requireSuperAdmin, (req, res) => {
  const firmId = req.auth!.firmId;
  const sharedToken = getOrCreateSharedSyncToken(firmId, req.auth!.userId, req.auth!.fullName);
  const conn = getExtensionConnectionSummary(firmId);

  const tokens = db
    .prepare(
      `SELECT id, label, token_prefix, scope, created_by_name, last_seen_at, revoked_at, created_at
       FROM extension_tokens
       WHERE scope = 'global' OR firm_id = ?
       ORDER BY created_at DESC
       LIMIT 20`
    )
    .all(firmId);

  const queueStats = db
    .prepare(
      `SELECT
         SUM(CASE WHEN status = 'Queued' THEN 1 ELSE 0 END) as queued,
         SUM(CASE WHEN status IN ('OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile') THEN 1 ELSE 0 END) as in_progress,
         SUM(CASE WHEN status IN ('Completed', 'VerificationFalse') THEN 1 ELSE 0 END) as finished
       FROM portal_verification_jobs
       WHERE firm_id = ?`
    )
    .get(firmId) as { queued?: number; in_progress?: number; finished?: number };

  return res.json({
    sharedToken,
    tokens,
    connected: conn.connected,
    lastSeenAt: conn.lastSeenAt,
    activeDeviceCount: conn.activeDeviceCount,
    devices: conn.devices,
    stats: {
      queued: Number(queueStats?.queued || 0),
      inProgress: Number(queueStats?.in_progress || 0),
      finished: Number(queueStats?.finished || 0),
    },
  });
});

router.post('/extension/tokens/rotate', requireAuth, requireSuperAdmin, (req, res) => {
  const nowIso = new Date().toISOString();
  db.prepare(
    "UPDATE extension_tokens SET revoked_at = ? WHERE scope = 'global' AND (revoked_at = '' OR revoked_at IS NULL)"
  ).run(nowIso);

  const sharedToken = createSharedGlobalToken(req.auth!.firmId, req.auth!.userId, req.auth!.fullName);

  logActivity(
    req.auth!.firmId,
    req.auth!.userId,
    req.auth!.fullName,
    'Rotated Shared Extension Sync Token',
    'Extension',
    sharedToken.id,
    `New shared token prefix: ${sharedToken.tokenPrefix}`
  );

  broadcastHeartbeatAllFirms({
    connected: false,
    activeDeviceCount: 0,
    devices: [],
    rotated: true,
  });

  return res.status(201).json({ sharedToken });
});

router.post('/extension/tokens', requireAuth, requireSuperAdmin, (req, res) => {
  const sharedToken = getOrCreateSharedSyncToken(req.auth!.firmId, req.auth!.userId, req.auth!.fullName);
  return res.status(201).json(sharedToken);
});

router.post('/extension/tokens/:id/revoke', requireAuth, requireSuperAdmin, (req, res) => {
  const nowIso = new Date().toISOString();
  const result = db
    .prepare("UPDATE extension_tokens SET revoked_at = ? WHERE id = ? AND (revoked_at = '' OR revoked_at IS NULL)")
    .run(nowIso, req.params.id);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Active Sync Token not found' });
  }

  logActivity(req.auth!.firmId, req.auth!.userId, req.auth!.fullName, 'Revoked Extension Sync Token', 'Extension', req.params.id);
  broadcastHeartbeatAllFirms({ connected: false, activeDeviceCount: 0, revokedTokenId: req.params.id });
  return res.json({ ok: true });
});

router.get('/extension/download', requireAuth, requireSuperAdmin, (req, res) => {
  const requestedOrigin = String(req.query.origin || '').trim();
  let safeQueryOrigin = '';
  if (requestedOrigin) {
    try {
      const u = new URL(requestedOrigin);
      if ((u.protocol === 'https:' || u.protocol === 'http:') && u.origin === requestedOrigin.replace(/\/+$/, '')) {
        safeQueryOrigin = u.origin;
      }
    } catch {
      // ignore invalid origin param
    }
  }
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const envUrl = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL' ? process.env.APP_URL : '';
  const workspaceOrigin = safeQueryOrigin || (host ? `${proto}://${host}` : envUrl || 'http://localhost:3000');

  const zipBuf = buildExtensionBundleZip(workspaceOrigin);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="easyfirms-portal-sync-extension.zip"');
  res.setHeader('Content-Length', String(zipBuf.length));
  return res.send(zipBuf);
});

router.post('/extension/jobs', requireAuth, requirePermission('tasks', 'edit'), async (req, res) => {
  const firmId = req.auth!.firmId;
  const rawTaskIds: unknown[] = Array.isArray(req.body?.taskIds)
    ? req.body.taskIds
    : req.body?.taskId
      ? [req.body.taskId]
      : [];
  const taskIds: string[] = Array.from(
    new Set(rawTaskIds.map((x) => String(x || '').trim()).filter((s): s is string => Boolean(s)))
  );
  if (taskIds.length === 0) {
    return res.status(400).json({ error: 'Select at least one task to verify.' });
  }

  const completionDate = String(req.body?.completionDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const batchId = uid('batch');

  const queuedJobs: unknown[] = [];
  const gspResults: unknown[] = [];
  const skipped: Array<{ taskId: string; clientName: string; taskTitle: string; reason: string }> = [];

  for (const taskId of taskIds) {
    const task = db
      .prepare(
        `SELECT t.*, tc.name as category_name
         FROM tasks t
         JOIN task_categories tc ON tc.id = t.category_id
         WHERE t.id = ? AND t.firm_id = ?`
      )
      .get(taskId, firmId) as any;
    if (!task) {
      skipped.push({ taskId, clientName: 'Unknown', taskTitle: 'Task', reason: 'Task not found' });
      continue;
    }

    const client = db.prepare('SELECT * FROM clients WHERE id = ? AND firm_id = ?').get(task.client_id, firmId) as any;
    if (!client) {
      skipped.push({ taskId, clientName: 'Unknown', taskTitle: task.title, reason: 'Client not found' });
      continue;
    }

    const reqInfo = resolveTaskVerificationRequirement(firmId, task);
    const creds = extractClientPortalCredentials(client.encrypted_logins, reqInfo.portalKind, client);

    // Direct Chrome Extension path requires saved client portal credentials
    if (reqInfo.portalKind === 'income_tax' && !creds.username) {
      skipped.push({
        taskId: task.id,
        clientName: client.name,
        taskTitle: task.title,
        reason: 'Client PAN (Income Tax username) missing in Clients → Edit',
      });
      continue;
    }
    if (!creds.password) {
      skipped.push({
        taskId: task.id,
        clientName: client.name,
        taskTitle: task.title,
        reason: `Saved ${reqInfo.portalLabel || 'portal'} password missing in Clients → Logins`,
      });
      continue;
    }
    if ((reqInfo.portalKind === 'gst' || reqInfo.portalKind === 'tds' || reqInfo.portalKind === 'mca') && !creds.username) {
      skipped.push({
        taskId: task.id,
        clientName: client.name,
        taskTitle: task.title,
        reason: `Saved ${reqInfo.portalLabel} username missing in Clients → Logins`,
      });
      continue;
    }

    // Cancel superseded active jobs for the same task
    db.prepare(
      `UPDATE portal_verification_jobs
       SET status = 'Cancelled', step_message = 'Superseded by new sync job', updated_at = datetime('now')
       WHERE firm_id = ? AND task_id = ? AND status IN ('Queued', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile')`
    ).run(firmId, task.id);

    const jobId = uid('pjob');
    db.prepare(
      `INSERT INTO portal_verification_jobs
       (id, firm_id, batch_id, task_id, client_id, requested_by_user_id, requested_by_name, portal_kind, mode, status, completion_date, step_message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'extension', 'Queued', ?, ?)`
    ).run(
      jobId,
      firmId,
      batchId,
      task.id,
      client.id,
      req.auth!.userId,
      req.auth!.fullName,
      reqInfo.portalKind,
      completionDate,
      `Queued for Chrome Extension (${reqInfo.portalLabel})`
    );

    const full = broadcastJobUpdate(jobId, firmId);
    if (full) queuedJobs.push(full);
  }

  return res.status(201).json({
    batchId,
    queuedJobs,
    gspResults,
    skipped,
  });
});

router.get('/extension/jobs', requireAuth, (req, res) => {
  const firmId = req.auth!.firmId;
  const batchId = String(req.query.batchId || '').trim();
  const taskId = String(req.query.taskId || '').trim();
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 40)));

  let where = 'WHERE j.firm_id = ?';
  const params: unknown[] = [firmId];
  if (batchId) {
    where += ' AND j.batch_id = ?';
    params.push(batchId);
  }
  if (taskId) {
    where += ' AND j.task_id = ?';
    params.push(taskId);
  }
  params.push(limit);

  const rows = db
    .prepare(
      `SELECT j.*, t.title as task_title, t.period, t.status as task_status, t.portal_verification_state,
              t.portal_ack_no, t.portal_filed_date, t.portal_confidence,
              c.name as client_name, c.file_no, c.pan as client_pan, c.gstin as client_gstin
       FROM portal_verification_jobs j
       JOIN tasks t ON t.id = j.task_id
       JOIN clients c ON c.id = j.client_id
       ${where}
       ORDER BY j.created_at DESC
       LIMIT ?`
    )
    .all(...params);

  return res.json(rows);
});

router.post('/extension/jobs/:id/cancel', requireAuth, requirePermission('tasks', 'edit'), (req, res) => {
  const firmId = req.auth!.firmId;
  const existingJob = db
    .prepare(
      `SELECT id, task_id, status
       FROM portal_verification_jobs
       WHERE id = ? AND firm_id = ? AND status IN ('Queued', 'Verifying', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile')`
    )
    .get(req.params.id, firmId) as { id: string; task_id: string; status: string } | undefined;

  if (!existingJob) {
    return res.status(404).json({ error: 'Active verification job not found' });
  }

  db.prepare(
    `UPDATE portal_verification_jobs
     SET status = 'Cancelled', step_message = 'Verification cancelled by staff user.', updated_at = datetime('now')
     WHERE id = ? AND firm_id = ?`
  ).run(existingJob.id, firmId);

  const taskRow = db
    .prepare(
      `SELECT t.*, tc.name as category_name
       FROM tasks t JOIN task_categories tc ON tc.id = t.category_id
       WHERE t.id = ? AND t.firm_id = ?`
    )
    .get(existingJob.task_id, firmId) as any;

  if (taskRow && taskRow.portal_verified !== 1 && taskRow.portal_verification_state === 'Verifying') {
    const reqInfo = resolveTaskVerificationRequirement(firmId, taskRow);
    const shouldRevert = reqInfo.autoRevertUnverified;
    const nextStatus = shouldRevert ? 'Pending' : taskRow.status;
    db.prepare(
      `UPDATE tasks SET
        status = ?,
        completed_at = CASE WHEN ? = 'Pending' THEN '' ELSE completed_at END,
        portal_verification_state = 'False',
        portal_verification_note = ?
       WHERE id = ? AND firm_id = ?`
    ).run(
      nextStatus,
      nextStatus,
      shouldRevert
        ? 'Portal verification cancelled by user. Task reverted to Pending.'
        : 'Portal verification cancelled by user.',
      taskRow.id,
      firmId
    );
  }

  const job = broadcastJobUpdate(existingJob.id, firmId);
  broadcastTaskAndJob(firmId, existingJob.task_id, existingJob.id);
  return res.json({ ok: true, job });
});

router.post('/extension/batches/:batchId/cancel', requireAuth, requirePermission('tasks', 'edit'), (req, res) => {
  const firmId = req.auth!.firmId;
  const activeRows = db
    .prepare(
      `SELECT id FROM portal_verification_jobs
       WHERE batch_id = ? AND firm_id = ? AND status IN ('Queued', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile')`
    )
    .all(req.params.batchId, firmId) as Array<{ id: string }>;

  db.prepare(
    `UPDATE portal_verification_jobs
     SET status = 'Cancelled', step_message = 'Batch cancelled by staff user', updated_at = datetime('now')
     WHERE batch_id = ? AND firm_id = ? AND status IN ('Queued', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile')`
  ).run(req.params.batchId, firmId);

  for (const r of activeRows) {
    broadcastJobUpdate(r.id, firmId);
  }
  return res.json({ ok: true, cancelledCount: activeRows.length });
});

// ─── EXTENSION WORKER ENDPOINTS (Shared Sync Token Authenticated) ────────────

router.use('/extension/worker', extensionWorkerCors);

router.get('/extension/worker/ping', requireExtensionToken, (req, res) => {
  const { firmId, firmName, label, tokenId, scope, deviceId, deviceName } = req.extAuth!;
  const row =
    scope === 'global'
      ? (db
          .prepare(
            "SELECT COUNT(*) as cnt FROM portal_verification_jobs WHERE status = 'Queued' AND COALESCE(mode, 'extension') IN ('extension', 'hybrid')"
          )
          .get() as { cnt: number })
      : (db
          .prepare(
            "SELECT COUNT(*) as cnt FROM portal_verification_jobs WHERE firm_id = ? AND status = 'Queued' AND COALESCE(mode, 'extension') IN ('extension', 'hybrid')"
          )
          .get(firmId) as { cnt: number });

  const nowIso = new Date().toISOString();
  const conn = getExtensionConnectionSummary(scope === 'global' ? undefined : firmId);
  const hbPayload = {
    connected: true,
    lastSeenAt: nowIso,
    activeDeviceCount: conn.activeDeviceCount,
    devices: conn.devices,
    tokenId,
    label,
    deviceId,
    deviceName,
  };
  if (scope === 'global') {
    broadcastHeartbeatAllFirms(hbPayload);
  } else {
    wsBroadcast(firmId, 'extension:heartbeat', hbPayload);
  }

  return res.json({
    ok: true,
    firmId,
    firmName: scope === 'global' ? 'All Paired Firms (Workspace Sync)' : firmName,
    label,
    scope,
    deviceId,
    deviceName,
    activeDeviceCount: conn.activeDeviceCount,
    queuedCount: Number(row?.cnt || 0),
    serverTime: nowIso,
  });
});

router.post('/extension/worker/claim-next', requireExtensionToken, (req, res) => {
  const { firmId, tokenId, label, scope, deviceId, deviceName } = req.extAuth!;

  const claimedRow = db.transaction(() => {
    const nextJob =
      scope === 'global'
        ? (db
            .prepare(
              `SELECT j.*
               FROM portal_verification_jobs j
               WHERE j.status = 'Queued'
                 AND COALESCE(j.mode, 'extension') IN ('extension', 'hybrid')
               ORDER BY j.created_at ASC
               LIMIT 1`
            )
            .get() as any)
        : (db
            .prepare(
              `SELECT j.*
               FROM portal_verification_jobs j
               WHERE j.firm_id = ? AND j.status = 'Queued'
                 AND COALESCE(j.mode, 'extension') IN ('extension', 'hybrid')
               ORDER BY j.created_at ASC
               LIMIT 1`
            )
            .get(firmId) as any);

    if (!nextJob) return null;

    const upd = db
      .prepare(
        `UPDATE portal_verification_jobs
         SET status = 'OpeningPortal',
             claimed_by_token_id = ?,
             claimed_at = datetime('now'),
             step_message = ?,
             updated_at = datetime('now')
         WHERE id = ? AND status = 'Queued'`
      )
      .run(tokenId, `Claimed by Chrome Extension (${deviceName}). Opening portal tab...`, nextJob.id);

    if (upd.changes !== 1) return null;

    db.prepare('UPDATE extension_devices SET last_claimed_at = ? WHERE token_id = ? AND device_id = ?').run(
      new Date().toISOString(),
      tokenId,
      deviceId
    );

    return nextJob;
  })();

  if (!claimedRow) {
    return res.json({ job: null });
  }

  const targetFirmId = claimedRow.firm_id;

  const task = db
    .prepare(
      `SELECT t.*, tc.name as category_name
       FROM tasks t JOIN task_categories tc ON tc.id = t.category_id
       WHERE t.id = ? AND t.firm_id = ?`
    )
    .get(claimedRow.task_id, targetFirmId) as any;

  const client = db.prepare('SELECT * FROM clients WHERE id = ? AND firm_id = ?').get(claimedRow.client_id, targetFirmId) as any;
  if (!task || !client) {
    db.prepare(
      "UPDATE portal_verification_jobs SET status = 'Failed', error_message = 'Task or client missing', updated_at = datetime('now') WHERE id = ?"
    ).run(claimedRow.id);
    broadcastJobUpdate(claimedRow.id, targetFirmId);
    return res.json({ job: null });
  }

  const portalKind = (claimedRow.portal_kind || 'income_tax') as PortalKind;
  const meta = getPortalMeta(portalKind);
  const creds = extractClientPortalCredentials(client.encrypted_logins, portalKind, client);

  logActivity(
    targetFirmId,
    claimedRow.requested_by_user_id || '',
    claimedRow.requested_by_name || 'Extension Sync',
    'Extension Claimed Portal Verification',
    'Task',
    task.id,
    `Device "${deviceName}" (${label}) claimed ${client.name} · ${task.title} (${task.period})`
  );

  broadcastJobUpdate(claimedRow.id, targetFirmId);

  return res.json({
    job: {
      id: claimedRow.id,
      batchId: claimedRow.batch_id,
      taskId: task.id,
      clientId: client.id,
      clientName: client.name,
      taskTitle: task.title,
      period: task.period,
      portalKind,
      portalUrl: meta.portalUrl,
      portalLabel: meta.portalLabel,
      eFilePathHint: meta.eFilePathHint,
      completionDate: claimedRow.completion_date,
      taxId: creds.taxId,
      taxIdLabel: creds.taxIdLabel,
      username: creds.username,
      password: creds.password,
    },
  });
});

router.post('/extension/worker/jobs/:id/progress', requireExtensionToken, (req, res) => {
  const { firmId, scope } = req.extAuth!;
  const allowedStatuses = new Set(['OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile', 'Failed']);
  const status = String(req.body?.status || '').trim();
  if (!allowedStatuses.has(status)) {
    return res.status(400).json({ error: 'Invalid job progress status' });
  }
  const stepMessage = String(req.body?.stepMessage || '').slice(0, 260);
  const errorMessage = String(req.body?.errorMessage || '').slice(0, 300);

  const jobRow =
    scope === 'global'
      ? (db.prepare('SELECT id, firm_id FROM portal_verification_jobs WHERE id = ?').get(req.params.id) as
          | { id: string; firm_id: string }
          | undefined)
      : (db.prepare('SELECT id, firm_id FROM portal_verification_jobs WHERE id = ? AND firm_id = ?').get(req.params.id, firmId) as
          | { id: string; firm_id: string }
          | undefined);

  if (!jobRow) {
    return res.status(404).json({ error: 'Active job not found' });
  }

  const targetFirmId = jobRow.firm_id;
  const result = db
    .prepare(
      `UPDATE portal_verification_jobs
       SET status = ?, step_message = ?, error_message = ?, updated_at = datetime('now')
       WHERE id = ? AND firm_id = ? AND status NOT IN ('Completed', 'VerificationFalse', 'Cancelled')`
    )
    .run(status, stepMessage, errorMessage, req.params.id, targetFirmId);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Active job not found' });
  }

  const job = broadcastJobUpdate(req.params.id, targetFirmId);
  return res.json({ ok: true, job });
});

router.post('/extension/worker/jobs/:id/complete', requireExtensionToken, async (req, res) => {
  const { firmId, label, scope } = req.extAuth!;
  const job =
    scope === 'global'
      ? (db.prepare('SELECT * FROM portal_verification_jobs WHERE id = ?').get(req.params.id) as any)
      : (db.prepare('SELECT * FROM portal_verification_jobs WHERE id = ? AND firm_id = ?').get(req.params.id, firmId) as any);

  if (!job) {
    return res.status(404).json({ error: 'Verification job not found' });
  }
  if (job.status === 'Cancelled') {
    return res.status(409).json({ error: 'Verification job was cancelled' });
  }

  const targetFirmId = job.firm_id;
  const task = db
    .prepare(
      `SELECT t.*, tc.name as category_name
       FROM tasks t JOIN task_categories tc ON tc.id = t.category_id
       WHERE t.id = ? AND t.firm_id = ?`
    )
    .get(job.task_id, targetFirmId) as any;
  const client = db.prepare('SELECT * FROM clients WHERE id = ? AND firm_id = ?').get(job.client_id, targetFirmId) as any;

  if (!task || !client) {
    return res.status(404).json({ error: 'Task or client no longer exists' });
  }

  const body = req.body || {};
  const filed = Boolean(body.filed);
  const portalKind = (job.portal_kind || 'income_tax') as PortalKind;

  const verification = await verifyTaskFilingOnPortal({
    firmId: targetFirmId,
    task,
    client,
    portalKind,
    ackNo: String(body.ackNo || ''),
    portalFiledDate: String(body.portalFiledDate || ''),
    completionDate: job.completion_date,
    extensionResult: {
      filed,
      extractedTaxId: String(body.extractedTaxId || ''),
      formName: String(body.formName || ''),
      returnPeriodText: String(body.returnPeriodText || ''),
      rawSummary: String(body.rawSummary || ''),
    },
  });

  const nowIso = new Date().toISOString();
  const actorName = job.requested_by_name ? `${job.requested_by_name} (Extension)` : `Extension (${label})`;

  if (verification.verified) {
    db.prepare(
      `UPDATE tasks SET
        status = 'Completed',
        completed_at = ?,
        portal_verified = 1,
        portal_verification_state = 'Verified',
        portal_verified_at = ?,
        portal_ack_no = ?,
        portal_filed_date = ?,
        portal_verification_note = ?,
        portal_verification_method = ?,
        portal_confidence = ?
       WHERE id = ? AND firm_id = ?`
    ).run(
      verification.completionDate,
      nowIso,
      verification.ackNo,
      verification.filedDate,
      verification.message,
      verification.verificationMethod,
      verification.confidenceScore,
      task.id,
      targetFirmId
    );

    db.prepare(
      'INSERT INTO task_status_history (id, firm_id, task_id, old_status, new_status, changed_by, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      uid('tsh'),
      targetFirmId,
      task.id,
      task.status,
      'Completed',
      actorName,
      `Portal Verified via Chrome Extension (${verification.confidenceScore}%) · e-File Date: ${verification.filedDate}${verification.ackNo ? ` · Ref: ${verification.ackNo}` : ''}`
    );

    logActivity(
      targetFirmId,
      job.requested_by_user_id || '',
      actorName,
      'Extension Verified Portal Filing',
      'Task',
      task.id,
      `${client.name} · ${task.title} (${task.period}) verified via Chrome Extension (${verification.confidenceScore}%)`
    );

    triggerSuccessorForTask(targetFirmId, task.id);

    db.prepare(
      `UPDATE portal_verification_jobs
       SET status = 'Completed',
           step_message = ?,
           error_message = '',
           result_json = ?,
           updated_at = datetime('now')
       WHERE id = ? AND firm_id = ?`
    ).run(verification.message, JSON.stringify(verification), job.id, targetFirmId);
  } else {
    db.prepare(
      `UPDATE tasks SET
        status = 'Pending',
        completed_at = '',
        portal_verified = 0,
        portal_verification_state = 'False',
        portal_verified_at = ?,
        portal_filed_date = ?,
        portal_verification_note = ?,
        portal_verification_method = ?,
        portal_confidence = ?
       WHERE id = ? AND firm_id = ?`
    ).run(
      nowIso,
      verification.filedDate || '',
      verification.message,
      verification.verificationMethod,
      verification.confidenceScore,
      task.id,
      targetFirmId
    );

    db.prepare(
      'INSERT INTO task_status_history (id, firm_id, task_id, old_status, new_status, changed_by, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      uid('tsh'),
      targetFirmId,
      task.id,
      task.status,
      'Pending',
      actorName,
      `Extension Verification False (${verification.reasonCode}): ${verification.message}`
    );

    logActivity(
      targetFirmId,
      job.requested_by_user_id || '',
      actorName,
      'Extension Verification False',
      'Task',
      task.id,
      `${client.name} · ${task.title} (${task.period}): ${verification.message}`
    );

    db.prepare(
      `UPDATE portal_verification_jobs
       SET status = 'VerificationFalse',
           step_message = ?,
           error_message = ?,
           result_json = ?,
           updated_at = datetime('now')
       WHERE id = ? AND firm_id = ?`
    ).run(verification.message, verification.message, JSON.stringify(verification), job.id, targetFirmId);
  }

  const updatedJob = broadcastJobUpdate(job.id, targetFirmId);
  broadcastTaskAndJob(targetFirmId, task.id, job.id);
  return res.json({ ok: true, verification, job: updatedJob });
});

export default router;
