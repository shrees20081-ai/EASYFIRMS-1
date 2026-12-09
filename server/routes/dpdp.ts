import { Router } from 'express';
import { booksDb, initBooksDatabase } from '../booksDb';
import { db, uid } from '../db';
import { logActivity, rateLimit, requireAuth, requireSuperAdmin } from '../middleware';
import { buildContentDisposition, logSecurityEvent } from '../security';

const router = Router();

export const DPDP_NOTICE_VERSION = '2025.1';

export const DPDP_PURPOSES = [
  {
    code: 'core_practice_workspace',
    title: 'Core Practice & Tax Compliance Workspace',
    description:
      'Authenticate your firm session, manage compliance tasks, GST/ITR/TDS trackers, documents, billing, and statutory audit logs.',
    essential: true,
    legalBasis: 'Specified legitimate use & contract performance under DPDP Act Sec 4 & Sec 7',
    retentionPeriod: 'Active subscription + minimum 8 years for statutory financial/tax records (IT Act Sec 149 / CGST Act Sec 36)',
  },
  {
    code: 'portal_verification_automation',
    title: 'Statutory Portal & Chrome Extension Status Checks',
    description:
      'Optional automated verification of GST, Income Tax e-Filing, and TRACES filing acknowledgments inside your authorized session.',
    essential: false,
    legalBasis: 'Itemized affirmative consent under DPDP Act Sec 6',
    retentionPeriod: 'While enabled; acknowledgments retained with task audit trail',
  },
  {
    code: 'analytics_diagnostics',
    title: 'Privacy-Safe Reliability & Security Telemetry',
    description:
      'Essential error diagnostics and rate-limit / security event auditing required to protect practice accounts (retained 1 year per Rules 2025 Rule 6).',
    essential: false,
    legalBasis: 'Itemized consent (with mandatory Rule 6 minimum 1-year security logs)',
    retentionPeriod: '365 days rolling security log retention per DPDP Rules 2025 Rule 6',
  },
  {
    code: 'product_updates_marketing',
    title: 'Compliance Circulars & Product Release Alerts',
    description:
      'Optional email or WhatsApp notifications on GST/Income Tax deadline changes, schema updates, and EASYFIRMS feature releases.',
    essential: false,
    legalBasis: 'Itemized opt-in consent (withdrawable any time)',
    retentionPeriod: 'Until consent withdrawal',
  },
  {
    code: 'contact_demo_inquiry',
    title: 'Demo Booking & Onboarding Consultation',
    description:
      'Processing name, work email, phone number, and firm details solely to respond to your consultation or demo request.',
    essential: false,
    legalBasis: 'Voluntary inquiry consent under DPDP Act Sec 5 & Sec 6',
    retentionPeriod: '12 months from last inquiry interaction or until erasure request',
  },
] as const;

const ALLOWED_PURPOSE_CODES = new Set<string>(DPDP_PURPOSES.map((p) => p.code));

export const GRIEVANCE_OFFICER = {
  name: 'Adv. Priya Deshmukh',
  designation: 'Data Protection & Grievance Officer (India)',
  email: 'grievance@easyfirms.in',
  phone: '+91 98239 94723',
  address: 'EASYFIRMS Privacy Desk, Pune & Mumbai Compliance Operations, Maharashtra, India',
  slaAcknowledgeHours: 24,
  slaResolveDays: 30,
};

function computeFirmStatutoryHold(firmId: string): {
  active: boolean;
  reason: string;
  holdUntil: string;
  counts: { invoices: number; payments: number; completedTasks: number; booksVouchers: number };
} {
  const inv = (db.prepare('SELECT COUNT(*) as c FROM invoices WHERE firm_id = ?').get(firmId) as { c: number })?.c || 0;
  const pay = (db.prepare('SELECT COUNT(*) as c FROM receipts_payments WHERE firm_id = ?').get(firmId) as { c: number })?.c || 0;
  const comp = (db.prepare("SELECT COUNT(*) as c FROM tasks WHERE firm_id = ? AND status = 'Completed'").get(firmId) as { c: number })?.c || 0;
  let booksVouchers = 0;
  try {
    initBooksDatabase();
    booksVouchers =
      (booksDb.prepare('SELECT COUNT(*) as c FROM books_vouchers WHERE firm_id = ? AND is_deleted = 0').get(firmId) as { c: number })?.c || 0;
  } catch {
    booksVouchers = 0;
  }
  const hasStatutory = inv > 0 || pay > 0 || comp > 0 || booksVouchers > 0;
  const eightYearsOut = new Date();
  eightYearsOut.setFullYear(eightYearsOut.getFullYear() + 8);
  return {
    active: hasStatutory,
    reason: hasStatutory
      ? 'Indian Income Tax Act Sec 149 (up to 8 years), CGST Act Sec 36 (72 months + audit buffer), and ICAI working-paper retention mandates apply to active tax, billing, and ledger records.'
      : '',
    holdUntil: hasStatutory ? eightYearsOut.toISOString().slice(0, 10) : '',
    counts: { invoices: inv, payments: pay, completedTasks: comp, booksVouchers },
  };
}

// ─── PUBLIC DPDP ACT 2023 & RULES 2025 NOTICE + CONSENT CAPTURE ──────────────
router.get('/public/dpdp/notice', (_req, res) => {
  return res.json({
    noticeVersion: DPDP_NOTICE_VERSION,
    effectiveDate: '2025-11-14',
    framework: 'Digital Personal Data Protection Act, 2023 (India) & DPDP Rules, 2025',
    dataFiduciary: {
      legalName: 'EASYFIRMS Practice Management & Books Platform',
      jurisdiction: 'Republic of India',
      supportEmail: 'support@easyfirms.in',
    },
    dpoAndGrievanceOfficer: GRIEVANCE_OFFICER,
    purposes: DPDP_PURPOSES,
    statutoryRetention: {
      minimumYears: 8,
      rule6SecurityLogDays: 365,
      breachNotificationHours: 72,
      legalMandates: [
        'Income Tax Act, 1961 (Sec 44AA & Sec 149 — up to 8 assessment years retention)',
        'Central Goods and Services Tax Act, 2017 (Sec 36 — 72 months from annual return due date)',
        'Prevention of Money Laundering Act (PMLA) & ICAI Audit Documentation Standards',
        'DPDP Rules, 2025 Rule 6 (Minimum 1-year security event & unauthorized-access log retention)',
        'DPDP Rules, 2025 Rule 7 (72-hour breach reporting to Data Protection Board of India & affected Data Principals)',
        'DPDP Rules, 2025 Rule 14 (Right to nominate an individual to exercise Data Principal rights upon death or incapacity)',
      ],
    },
  });
});

router.post('/public/dpdp/consent', rateLimit(30, 60_000), (req, res) => {
  const b = req.body || {};
  const visitorId = String(b.visitorId || '').trim().slice(0, 80);
  const subjectEmail = String(b.subjectEmail || '').trim().toLowerCase().slice(0, 160);
  const subjectName = String(b.subjectName || '').trim().slice(0, 120);
  const source = String(b.source || 'cookie_banner').trim().slice(0, 40);
  const noticeVersion = String(b.noticeVersion || DPDP_NOTICE_VERSION).trim().slice(0, 20);
  const ipAddress = String(req.ip || req.headers['x-forwarded-for'] || '').split(',')[0].trim().slice(0, 64);
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 220);

  const entries: Array<{ purpose: string; granted: boolean }> = [];
  if (Array.isArray(b.consents)) {
    for (const item of b.consents) {
      const purpose = String(item?.purpose || '').trim();
      if (ALLOWED_PURPOSE_CODES.has(purpose)) {
        entries.push({ purpose, granted: Boolean(item?.granted) });
      }
    }
  } else if (b.consents && typeof b.consents === 'object') {
    for (const [k, v] of Object.entries(b.consents)) {
      if (ALLOWED_PURPOSE_CODES.has(k)) {
        entries.push({ purpose: k, granted: Boolean(v) });
      }
    }
  }

  if (entries.length === 0) {
    return res.status(400).json({ error: 'Provide at least one valid itemized DPDP consent purpose.' });
  }

  const ins = db.prepare(
    `INSERT INTO dpdp_consents (id, visitor_id, subject_email, subject_name, purpose, granted, notice_version, source, ip_address, user_agent, withdrawn_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  db.transaction(() => {
    for (const e of entries) {
      ins.run(
        uid('con'),
        visitorId,
        subjectEmail,
        subjectName,
        e.purpose,
        e.granted ? 1 : 0,
        noticeVersion,
        source,
        ipAddress,
        userAgent,
        e.granted ? '' : new Date().toISOString()
      );
    }
  })();

  return res.status(201).json({
    ok: true,
    noticeVersion,
    recordedCount: entries.length,
    recordedAt: new Date().toISOString(),
  });
});

// ─── AUTHENTICATED DATA PRINCIPAL PRIVACY CENTER (SEC 11–14 & RULES 2025) ────
router.get('/dpdp/overview', requireAuth, (req, res) => {
  const { userId, firmId, email } = req.auth!;
  const user = db
    .prepare('SELECT id, full_name, short_name, email, mobile, email_verified, mobile_verified, created_at FROM users WHERE id = ?')
    .get(userId) as any;
  const firm = db
    .prepare('SELECT id, name, firm_type, gstin, pan, city, plan_code, created_at FROM firms WHERE id = ?')
    .get(firmId) as any;

  const consentHistory = db
    .prepare(
      `SELECT * FROM dpdp_consents
       WHERE user_id = ? OR (LOWER(subject_email) = LOWER(?) AND subject_email != '')
       ORDER BY created_at DESC, rowid DESC`
    )
    .all(userId, email) as any[];

  const latestByPurpose = new Map<string, any>();
  for (const row of consentHistory) {
    if (!latestByPurpose.has(row.purpose)) {
      latestByPurpose.set(row.purpose, row);
    }
  }

  const consents = DPDP_PURPOSES.map((p) => {
    const rec = latestByPurpose.get(p.code);
    return {
      ...p,
      granted: rec ? Boolean(rec.granted) : p.essential,
      noticeVersion: rec?.notice_version || DPDP_NOTICE_VERSION,
      updatedAt: rec?.updated_at || rec?.created_at || user?.created_at || '',
      withdrawnAt: rec?.withdrawn_at || '',
      source: rec?.source || (p.essential ? 'account_onboarding' : 'default'),
    };
  });

  const requests = db
    .prepare('SELECT * FROM dpdp_requests WHERE user_id = ? AND firm_id = ? ORDER BY created_at DESC')
    .all(userId, firmId);

  const nominee = db.prepare('SELECT * FROM dpdp_nominees WHERE user_id = ?').get(userId) || null;
  const statutoryHold = computeFirmStatutoryHold(firmId);

  const clientsCount = (db.prepare('SELECT COUNT(*) as c FROM clients WHERE firm_id = ?').get(firmId) as { c: number })?.c || 0;
  const filesCount = (db.prepare('SELECT COUNT(*) as c FROM files_metadata WHERE firm_id = ?').get(firmId) as { c: number })?.c || 0;
  const tasksCount = (db.prepare('SELECT COUNT(*) as c FROM tasks WHERE firm_id = ?').get(firmId) as { c: number })?.c || 0;

  return res.json({
    noticeVersion: DPDP_NOTICE_VERSION,
    principal: user,
    firm,
    inventory: { clientsCount, tasksCount, filesCount, ...statutoryHold.counts },
    consents,
    requests,
    nominee,
    statutoryHold,
    grievanceOfficer: GRIEVANCE_OFFICER,
  });
});

router.put('/dpdp/consents', requireAuth, (req, res) => {
  const { userId, firmId, email, fullName } = req.auth!;
  const b = req.body || {};
  const updates: Array<{ purpose: string; granted: boolean }> = [];

  if (typeof b.purpose === 'string') {
    updates.push({ purpose: b.purpose.trim(), granted: Boolean(b.granted) });
  } else if (b.consents && typeof b.consents === 'object') {
    for (const [purpose, granted] of Object.entries(b.consents)) {
      updates.push({ purpose, granted: Boolean(granted) });
    }
  }

  if (updates.length === 0) {
    return res.status(400).json({ error: 'Specify consent purpose and decision.' });
  }

  for (const u of updates) {
    if (!ALLOWED_PURPOSE_CODES.has(u.purpose)) {
      return res.status(400).json({ error: `Unknown consent purpose: ${u.purpose}` });
    }
    if (u.purpose === 'core_practice_workspace' && !u.granted) {
      return res.status(400).json({
        error:
          'Core workspace processing is required to maintain your active account. Submit a Right to Erasure request below to close or review core data processing.',
      });
    }
  }

  const ipAddress = String(req.ip || req.headers['x-forwarded-for'] || '').split(',')[0].trim().slice(0, 64);
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 220);

  const ins = db.prepare(
    `INSERT INTO dpdp_consents (id, firm_id, user_id, subject_email, subject_name, purpose, granted, notice_version, source, ip_address, user_agent, withdrawn_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'privacy_center', ?, ?, ?)`
  );

  db.transaction(() => {
    for (const u of updates) {
      ins.run(
        uid('con'),
        firmId,
        userId,
        email,
        fullName,
        u.purpose,
        u.granted ? 1 : 0,
        DPDP_NOTICE_VERSION,
        ipAddress,
        userAgent,
        u.granted ? '' : new Date().toISOString()
      );
    }
  })();

  logSecurityEvent({
    eventType: 'dpdp_consent_updated',
    severity: 'info',
    actorUserId: userId,
    actorEmail: email,
    firmId,
    req,
    targetResource: 'dpdp_consents',
    details: updates.map((u) => `${u.purpose}=${u.granted ? 'granted' : 'withdrawn'}`).join(', '),
  });

  return res.json({ ok: true, updated: updates.length });
});

router.get('/dpdp/export', requireAuth, (req, res) => {
  const { userId, firmId, email, role } = req.auth!;
  const principal = db
    .prepare('SELECT id, full_name, short_name, email, mobile, email_verified, mobile_verified, created_at FROM users WHERE id = ?')
    .get(userId);
  const firm = db
    .prepare('SELECT id, name, firm_type, gstin, pan, city, phone, email, plan_code, trial_ends_at, created_at FROM firms WHERE id = ?')
    .get(firmId);
  const membership = db
    .prepare('SELECT id, role, designation, status, created_at FROM firm_memberships WHERE user_id = ? AND firm_id = ?')
    .get(userId, firmId);
  const consents = db
    .prepare('SELECT id, purpose, granted, notice_version, source, withdrawn_at, created_at FROM dpdp_consents WHERE user_id = ? OR LOWER(subject_email) = LOWER(?) ORDER BY created_at DESC')
    .all(userId, email);
  const requests = db
    .prepare('SELECT * FROM dpdp_requests WHERE user_id = ? AND firm_id = ? ORDER BY created_at DESC')
    .all(userId, firmId);
  const nominee = db.prepare('SELECT id, nominee_name, relationship, nominee_email, nominee_phone, updated_at FROM dpdp_nominees WHERE user_id = ?').get(userId) || null;
  const activityHistory = db
    .prepare('SELECT action, entity_type, entity_id, details, created_at FROM activity_logs WHERE firm_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 100')
    .all(firmId, userId);

  const exportPayload = {
    schema: 'EASYFIRMS-DPDP-SEC11-PORTABLE-EXPORT-V1',
    noticeVersion: DPDP_NOTICE_VERSION,
    exportedAt: new Date().toISOString(),
    principal,
    firmMembership: membership,
    firmProfile: req.auth!.isSuperAdmin || role === 'Admin' ? firm : undefined,
    consents,
    rightsRequests: requests,
    rule14Nominee: nominee,
    statutoryRetention: computeFirmStatutoryHold(firmId),
    activityHistory,
  };

  logSecurityEvent({
    eventType: 'dpdp_data_exported',
    severity: 'info',
    actorUserId: userId,
    actorEmail: email,
    firmId,
    req,
    targetResource: userId,
    details: 'Data Principal downloaded portable personal data archive (Sec 11)',
  });

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', buildContentDisposition('attachment', `easyfirms-dpdp-export-${userId}.json`));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  return res.send(JSON.stringify(exportPayload, null, 2));
});

router.post('/dpdp/requests', requireAuth, (req, res) => {
  const { userId, firmId, email, fullName } = req.auth!;
  const requestType = String(req.body?.requestType || '').trim().toLowerCase();
  const details = String(req.body?.details || '').trim().slice(0, 2000);
  const allowedTypes = new Set(['correction', 'erasure', 'grievance', 'access_review']);
  if (!allowedTypes.has(requestType)) {
    return res.status(400).json({ error: 'Select a valid request type (correction, erasure, grievance, or access_review).' });
  }
  if (!details || details.length < 10) {
    return res.status(400).json({ error: 'Please describe your request or grievance (minimum 10 characters).' });
  }

  let status = 'Submitted';
  let holdReason = '';
  let holdUntil = '';
  if (requestType === 'erasure') {
    const hold = computeFirmStatutoryHold(firmId);
    if (hold.active) {
      status = 'Statutory Hold';
      holdReason = hold.reason;
      holdUntil = hold.holdUntil;
    }
  }

  const id = uid('dreq');
  db.prepare(
    `INSERT INTO dpdp_requests (
      id, firm_id, user_id, requester_name, requester_email, request_type, status, details, statutory_hold_reason, statutory_hold_until
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, firmId, userId, fullName, email, requestType, status, details, holdReason, holdUntil);

  logActivity(firmId, userId, fullName, `DPDP ${requestType} request`, 'DPDP', id, status);
  logSecurityEvent({
    eventType: `dpdp_request_${requestType}`,
    severity: requestType === 'erasure' || requestType === 'grievance' ? 'warning' : 'info',
    actorUserId: userId,
    actorEmail: email,
    firmId,
    req,
    targetResource: id,
    details: `status=${status}`,
  });

  return res.status(201).json({
    id,
    requestType,
    status,
    statutoryHoldReason: holdReason,
    statutoryHoldUntil: holdUntil,
  });
});

router.put('/dpdp/nominee', requireAuth, (req, res) => {
  const { userId, firmId, email } = req.auth!;
  const nomineeName = String(req.body?.nomineeName || '').trim().slice(0, 120);
  const relationship = String(req.body?.relationship || '').trim().slice(0, 60);
  const nomineeEmail = String(req.body?.nomineeEmail || '').trim().toLowerCase().slice(0, 160);
  const nomineePhone = String(req.body?.nomineePhone || '').trim().slice(0, 32);
  const identityNote = String(req.body?.identityNote || '').trim().slice(0, 240);

  if (!nomineeName || !relationship) {
    return res.status(400).json({ error: 'Nominee full name and relationship are required.' });
  }
  if (nomineeEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nomineeEmail)) {
    return res.status(400).json({ error: 'Enter a valid email address for your nominee.' });
  }

  db.prepare(
    `INSERT INTO dpdp_nominees (id, user_id, firm_id, nominee_name, relationship, nominee_email, nominee_phone, identity_note, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       firm_id = excluded.firm_id,
       nominee_name = excluded.nominee_name,
       relationship = excluded.relationship,
       nominee_email = excluded.nominee_email,
       nominee_phone = excluded.nominee_phone,
       identity_note = excluded.identity_note,
       updated_at = datetime('now')`
  ).run(uid('nom'), userId, firmId, nomineeName, relationship, nomineeEmail, nomineePhone, identityNote);

  logSecurityEvent({
    eventType: 'dpdp_rule14_nominee_updated',
    severity: 'info',
    actorUserId: userId,
    actorEmail: email,
    firmId,
    req,
    targetResource: userId,
    details: `Nominee updated (${relationship})`,
  });

  const saved = db.prepare('SELECT * FROM dpdp_nominees WHERE user_id = ?').get(userId);
  return res.json(saved);
});

router.delete('/dpdp/nominee', requireAuth, (req, res) => {
  db.prepare('DELETE FROM dpdp_nominees WHERE user_id = ?').run(req.auth!.userId);
  logSecurityEvent({
    eventType: 'dpdp_rule14_nominee_removed',
    severity: 'info',
    actorUserId: req.auth!.userId,
    actorEmail: req.auth!.email,
    firmId: req.auth!.firmId,
    req,
    targetResource: req.auth!.userId,
    details: 'Rule 14 nominee removed by Data Principal',
  });
  return res.json({ ok: true });
});

// ─── SUPER ADMIN DPDP GOVERNANCE: REQUESTS, 72H BREACH LOGS & 1-YR AUDIT ──────
router.get('/superadmin/dpdp/requests', requireAuth, requireSuperAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT dr.*, f.name as firm_name
       FROM dpdp_requests dr
       LEFT JOIN firms f ON f.id = dr.firm_id
       ORDER BY CASE WHEN dr.status IN ('Submitted', 'In Review') THEN 0 ELSE 1 END, dr.created_at DESC
       LIMIT 200`
    )
    .all();
  return res.json(rows);
});

router.put('/superadmin/dpdp/requests/:id', requireAuth, requireSuperAdmin, (req, res) => {
  const allowed = new Set(['Submitted', 'In Review', 'Statutory Hold', 'Fulfilled', 'Rejected']);
  const status = String(req.body?.status || '').trim();
  const resolutionNote = String(req.body?.resolutionNote || '').trim().slice(0, 600);
  if (!allowed.has(status)) {
    return res.status(400).json({ error: 'Invalid status value.' });
  }
  const existing = db.prepare('SELECT * FROM dpdp_requests WHERE id = ?').get(req.params.id) as any;
  if (!existing) return res.status(404).json({ error: 'DPDP request not found.' });

  const resolvedAt = status === 'Fulfilled' || status === 'Rejected' ? new Date().toISOString() : '';
  db.prepare(
    `UPDATE dpdp_requests
     SET status = ?, resolution_note = ?, resolved_by = ?, resolved_at = COALESCE(NULLIF(?, ''), resolved_at), updated_at = datetime('now')
     WHERE id = ?`
  ).run(status, resolutionNote, req.auth!.email, resolvedAt, existing.id);

  logSecurityEvent({
    eventType: 'superadmin_dpdp_request_updated',
    severity: 'info',
    actorUserId: req.auth!.userId,
    actorEmail: req.auth!.email,
    firmId: existing.firm_id,
    req,
    targetResource: existing.id,
    details: `Request ${existing.request_type} -> ${status}`,
  });

  return res.json({ ok: true, status });
});

router.get('/superadmin/dpdp/breaches', requireAuth, requireSuperAdmin, (_req, res) => {
  const rows = db
    .prepare('SELECT * FROM dpdp_breach_incidents ORDER BY discovered_at DESC, created_at DESC LIMIT 100')
    .all() as any[];

  const enriched = rows.map((row) => {
    const discoveredMs = Date.parse(row.discovered_at || row.created_at || '') || Date.now();
    const deadlineMs = discoveredMs + 72 * 3600 * 1000;
    const hoursRemaining = Math.round(((deadlineMs - Date.now()) / 3600000) * 10) / 10;
    return {
      ...row,
      notificationDeadline72h: new Date(deadlineMs).toISOString(),
      hoursRemaining,
      slaBreached: !row.board_notified_at && hoursRemaining < 0,
    };
  });
  return res.json(enriched);
});

router.post('/superadmin/dpdp/breaches', requireAuth, requireSuperAdmin, (req, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim().slice(0, 160);
  const summary = String(b.summary || '').trim().slice(0, 2000);
  const containmentActions = String(b.containmentActions || '').trim().slice(0, 2000);
  const severity = ['Low', 'Medium', 'High', 'Critical'].includes(String(b.severity)) ? String(b.severity) : 'Medium';
  const affectedFirmsCount = Math.max(0, Math.floor(Number(b.affectedFirmsCount || 0)));
  const affectedPrincipalsCount = Math.max(0, Math.floor(Number(b.affectedPrincipalsCount || 0)));
  const discoveredAt = String(b.discoveredAt || new Date().toISOString()).trim().slice(0, 40);

  if (!title || !summary) {
    return res.status(400).json({ error: 'Incident title and summary are required.' });
  }

  const id = uid('brch');
  db.prepare(
    `INSERT INTO dpdp_breach_incidents (
      id, title, severity, affected_firms_count, affected_principals_count,
      summary, containment_actions, discovered_at, status, reported_by
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Investigating', ?)`
  ).run(id, title, severity, affectedFirmsCount, affectedPrincipalsCount, summary, containmentActions, discoveredAt, req.auth!.email);

  logSecurityEvent({
    eventType: 'dpdp_breach_incident_logged',
    severity: severity === 'Critical' || severity === 'High' ? 'critical' : 'warning',
    actorUserId: req.auth!.userId,
    actorEmail: req.auth!.email,
    firmId: req.auth!.firmId,
    req,
    targetResource: id,
    details: `${severity} breach logged: ${title}`,
  });

  return res.status(201).json({ id });
});

router.put('/superadmin/dpdp/breaches/:id', requireAuth, requireSuperAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM dpdp_breach_incidents WHERE id = ?').get(req.params.id) as any;
  if (!existing) return res.status(404).json({ error: 'Breach incident not found.' });

  const b = req.body || {};
  const allowedStatuses = new Set(['Investigating', 'Contained', 'Board Notified', 'Closed']);
  const nextStatus = b.status && allowedStatuses.has(String(b.status)) ? String(b.status) : existing.status;
  const markBoardNotified = b.markBoardNotified ? new Date().toISOString() : b.boardNotifiedAt ?? existing.board_notified_at;
  const markPrincipalsNotified = b.markPrincipalsNotified
    ? new Date().toISOString()
    : b.principalsNotifiedAt ?? existing.principals_notified_at;

  db.prepare(
    `UPDATE dpdp_breach_incidents
     SET status = ?, containment_actions = ?, board_notified_at = ?, principals_notified_at = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    nextStatus,
    String(b.containmentActions ?? existing.containment_actions).slice(0, 2000),
    String(markBoardNotified || ''),
    String(markPrincipalsNotified || ''),
    existing.id
  );

  logSecurityEvent({
    eventType: 'dpdp_breach_incident_updated',
    severity: 'warning',
    actorUserId: req.auth!.userId,
    actorEmail: req.auth!.email,
    firmId: req.auth!.firmId,
    req,
    targetResource: existing.id,
    details: `status=${nextStatus}, boardNotified=${Boolean(markBoardNotified)}`,
  });

  return res.json({ ok: true });
});

router.get('/superadmin/dpdp/security-logs', requireAuth, requireSuperAdmin, (_req, res) => {
  const logs = db
    .prepare('SELECT * FROM dpdp_security_logs ORDER BY created_at DESC LIMIT 200')
    .all();
  const totalCount = (db.prepare('SELECT COUNT(*) as c FROM dpdp_security_logs').get() as { c: number })?.c || 0;
  return res.json({ totalRetainedCount: totalCount, retentionPolicyDays: 365, logs });
});

export default router;
