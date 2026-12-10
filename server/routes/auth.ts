import crypto from 'crypto';
import { Router, type Request, type Response } from 'express';
import { db, uid } from '../db';
import { hashPassword, hashToken, verifyPassword } from '../crypto';
import { seedFirmDefaults } from '../seed';
import {
  buildSessionCookieOptions,
  logActivity,
  rateLimit,
  requireAuth,
  requirePermission,
  requireSuperAdmin,
  STANDARD_SESSION_MS,
  SUPERADMIN_EMAIL,
  SUPERADMIN_SESSION_MS,
} from '../middleware';
import { issueWsTicket, logSecurityEvent } from '../security';
import { scheduleFirmDatabaseBackup } from './pmsOperations';
import {
  commitCloudDatabaseSnapshot,
  hasConfiguredCloudTargets,
  refreshPlatformSecretsFromCloudIfStale,
  syncPlatformSecretsToCloudVault,
} from '../cloudPersistence';
import { pushVariablesToRailway, resolveRailwaySyncConfig } from '../secretsManager';
import { renderOtpVerificationEmail, sendEmailViaBrevo } from '../brevoMailer';
import { runSignupPromotionalAutomations } from '../promoAutomation';

const router = Router();
const TRIAL_STORAGE_MB = 2048; // 2 GB free storage for 7-day trial
const STARTER_STORAGE_MB = 3072; // 3 GB storage for Starter Practice plan
const OTP_EXPIRY_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 45 * 1000;
const OTP_MAX_ATTEMPTS = 5;

function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function hashOtp(otp: string, salt: string): string {
  return crypto.createHmac('sha256', salt).update(otp).digest('hex');
}

function verifyOtpDigest(otp: string, salt: string, expectedHex: string): boolean {
  const actualBuf = Buffer.from(hashOtp(otp, salt), 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length === 0 || actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function maskEmailAddress(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  if (!domain) return email;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

function issueSession(userId: string, firmId: string, req: Request, res: Response, isSuperAdmin = false): { token: string; expiresAt: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const ttlMs = isSuperAdmin ? SUPERADMIN_SESSION_MS : STANDARD_SESSION_MS;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  db.prepare('INSERT INTO sessions (id, user_id, firm_id, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)').run(
    uid('ses'),
    userId,
    firmId,
    tokenHash,
    expiresAt
  );
  res.cookie('ef_session', rawToken, buildSessionCookieOptions(req, ttlMs));
  if (isSuperAdmin) {
    res.setHeader('X-Session-Expires-At', expiresAt);
  }
  return { token: rawToken, expiresAt };
}

const SUPERADMIN_PERMS = {
  tasks: { view: true, create: true, edit: true, delete: true, export: true, verify: true },
  clients: { view: true, create: true, edit: true, delete: true, export: true, revealLogins: true },
  finance: { view: true, create: true, edit: true, delete: true, export: true, verify: true },
  reports: { view: true, export: true },
  settings: { manage: true },
};

function getFullUserPayload(userId: string, firmId: string, sessionExpiresAt?: string) {
  const user = db
    .prepare(
      'SELECT id, full_name, short_name, email, mobile, email_verified, mobile_verified, two_factor_method, avatar_url FROM users WHERE id = ?'
    )
    .get(userId) as any;
  const isSuperAdmin = String(user?.email || '').trim().toLowerCase() === SUPERADMIN_EMAIL;
  const firm = db.prepare('SELECT * FROM firms WHERE id = ?').get(firmId) as any;
  const membership = db
    .prepare('SELECT role, user_color, permissions_json FROM firm_memberships WHERE user_id = ? AND firm_id = ?')
    .get(userId, firmId) as any;

  const allFirms = isSuperAdmin
    ? db.prepare("SELECT id, name, firm_type, city, plan_code, storage_quota_mb, 'Super Admin' as role FROM firms ORDER BY created_at DESC").all()
    : db
        .prepare(
          `SELECT f.id, f.name, f.firm_type, f.city, f.plan_code, f.storage_quota_mb, fm.role
           FROM firm_memberships fm
           JOIN firms f ON f.id = fm.firm_id
           WHERE fm.user_id = ? AND fm.status = 'Active'`
        )
        .all(userId);

  const settings = db.prepare('SELECT * FROM firm_settings WHERE firm_id = ?').get(firmId);

  return {
    user,
    isSuperAdmin,
    sessionExpiresAt: sessionExpiresAt || null,
    sessionTimeoutMinutes: isSuperAdmin ? 15 : null,
    firm: firm
      ? {
          ...firm,
          onboarding: JSON.parse(firm.onboarding_json || '{}'),
        }
      : null,
    role: isSuperAdmin ? 'Super Admin' : membership?.role || 'Employee',
    permissions: isSuperAdmin ? SUPERADMIN_PERMS : JSON.parse(membership?.permissions_json || '{}'),
    firms: allFirms,
    settings,
  };
}

function ensureSuperAdminFirmStarterPlan(firmId: string) {
  const starterEnds = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
  db.prepare(
    `UPDATE firms
     SET plan_code = 'starter_annual',
         storage_quota_mb = CASE WHEN COALESCE(storage_quota_mb, 0) < ? THEN ? ELSE storage_quota_mb END,
         whatsapp_free_msgs_limit = CASE WHEN COALESCE(whatsapp_free_msgs_limit, 0) <= 0 THEN 90 ELSE whatsapp_free_msgs_limit END,
         trial_ends_at = ?
     WHERE id = ? AND COALESCE(plan_code, 'free_trial') = 'free_trial'`
  ).run(STARTER_STORAGE_MB, STARTER_STORAGE_MB, starterEnds, firmId);
}

function getDefaultFirmForSuperAdmin(): string {
  const demo = db.prepare("SELECT id FROM firms WHERE id = 'firm_demo_shree'").get() as { id: string } | undefined;
  if (demo) {
    ensureSuperAdminFirmStarterPlan(demo.id);
    return demo.id;
  }
  const existingHq = db
    .prepare('SELECT id FROM firms WHERE lower(email) = ? ORDER BY created_at ASC LIMIT 1')
    .get(SUPERADMIN_EMAIL) as { id: string } | undefined;
  if (existingHq) {
    ensureSuperAdminFirmStarterPlan(existingHq.id);
    return existingHq.id;
  }
  const first = db.prepare('SELECT id FROM firms ORDER BY created_at ASC LIMIT 1').get() as { id: string } | undefined;
  if (first) {
    ensureSuperAdminFirmStarterPlan(first.id);
    return first.id;
  }

  const firmId = uid('frm');
  const starterEnds = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
  db.prepare(
    `INSERT INTO firms (id, name, firm_type, email, plan_code, trial_ends_at, storage_quota_mb, whatsapp_free_msgs_limit)
     VALUES (?, 'EASYFIRMS Platform HQ', 'Chartered Accountants', ?, 'starter_annual', ?, ?, 90)`
  ).run(firmId, SUPERADMIN_EMAIL, starterEnds, STARTER_STORAGE_MB);
  seedFirmDefaults(firmId, 'user_superadmin');
  return firmId;
}

router.get('/auth/superadmin-status', async (_req, res) => {
  await refreshPlatformSecretsFromCloudIfStale(0).catch(() => undefined);
  const envPass = process.env.SUPERADMIN_PASSWORD?.trim();
  const row = db
    .prepare('SELECT password_hash FROM users WHERE lower(email) = ?')
    .get(SUPERADMIN_EMAIL) as { password_hash?: string } | undefined;
  return res.json({
    email: SUPERADMIN_EMAIL,
    configured: Boolean(envPass || (row?.password_hash && row.password_hash.length > 0)),
  });
});

router.post('/auth/superadmin-claim', rateLimit(15, 60_000), async (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || SUPERADMIN_EMAIL).trim().toLowerCase();
  if (cleanEmail !== SUPERADMIN_EMAIL) {
    return res.status(400).json({ error: `Super Admin email must be ${SUPERADMIN_EMAIL}.` });
  }
  if (!password || String(password).length < 8) {
    return res.status(400).json({ error: 'Set a strong Super Admin password (minimum 8 characters).' });
  }

  const envPass = process.env.SUPERADMIN_PASSWORD?.trim();
  const existing = db
    .prepare('SELECT id, password_hash FROM users WHERE lower(email) = ?')
    .get(SUPERADMIN_EMAIL) as { id: string; password_hash?: string } | undefined;

  if (envPass || (existing?.password_hash && existing.password_hash.length > 0)) {
    return res.status(409).json({ error: 'Super Admin password is already set. Please sign in.' });
  }

  const hashed = hashPassword(String(password));
  let userId = existing?.id || 'user_superadmin';
  if (existing) {
    db.prepare('UPDATE users SET password_hash = ?, full_name = ?, short_name = ? WHERE id = ?').run(
      hashed,
      'Platform Super Admin',
      'SA',
      userId
    );
  } else {
    db.prepare(
      `INSERT INTO users (id, full_name, short_name, email, mobile, password_hash, email_verified, mobile_verified)
       VALUES (?, 'Platform Super Admin', 'SA', ?, '', ?, 1, 1)`
    ).run(userId, SUPERADMIN_EMAIL, hashed);
  }

  db.prepare(
    "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('superadmin_ui_override', '1', datetime('now'))"
  ).run();
  db.prepare(
    "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('superadmin_password_updated_at', datetime('now'), datetime('now'))"
  ).run();

  const firmId = getDefaultFirmForSuperAdmin();
  db.prepare(
    `INSERT INTO firm_memberships (id, firm_id, user_id, role, user_color, permissions_json, status)
     VALUES (?, ?, ?, 'Super Admin', '#1D4ED8', ?, 'Active')
     ON CONFLICT(firm_id, user_id) DO UPDATE SET role = 'Super Admin', permissions_json = excluded.permissions_json, status = 'Active'`
  ).run(uid('mem'), firmId, userId, JSON.stringify(SUPERADMIN_PERMS));

  logActivity(firmId, userId, 'Platform Super Admin', 'Super Admin Initialized', 'Session', userId, 'Initial Super Admin password permanently stored in DB');
  logSecurityEvent({
    eventType: 'superadmin_claimed',
    severity: 'high',
    actorUserId: userId,
    actorEmail: SUPERADMIN_EMAIL,
    firmId,
    req,
    targetResource: 'superadmin',
    details: 'Initial Super Admin credentials configured',
  });
  if (hasConfiguredCloudTargets()) {
    await syncPlatformSecretsToCloudVault().catch(() => false);
    await commitCloudDatabaseSnapshot({ reason: 'superadmin_claim' }).catch(() => null);
  }
  const { token, expiresAt } = issueSession(userId, firmId, req, res, true);
  return res.status(201).json({ token, ...getFullUserPayload(userId, firmId, expiresAt) });
});

function provisionVerifiedFirmAndUser(
  payload: {
    fullName: string;
    email: string;
    mobile: string;
    passwordHash: string;
    firmName: string;
    firmType: string;
    city: string;
    gstin: string;
    pan: string;
    dpdpConsents?: {
      coreWorkspace?: boolean;
      marketingUpdates?: boolean;
      noticeVersion?: string;
    };
  },
  req: Request,
  res: Response
) {
  const userId = uid('usr');
  const firmId = uid('frm');
  const initials =
    String(payload.fullName)
      .trim()
      .split(/\s+/)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('')
      .slice(0, 2) || 'EF';

  const trialEnds = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const adminPerms = JSON.stringify(SUPERADMIN_PERMS);

  const initialOnboarding = JSON.stringify({
    staffAdded: false,
    staffSetupCompleted: false,
    clientAdded: false,
    gstConfigured: false,
    taskCreated: false,
  });

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO firms (id, name, firm_type, gstin, pan, city, phone, email, plan_code, trial_ends_at, storage_quota_mb, onboarding_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'free_trial', ?, ?, ?)`
    ).run(
      firmId,
      String(payload.firmName).trim(),
      payload.firmType || 'Chartered Accountants',
      (payload.gstin || '').toUpperCase(),
      (payload.pan || '').toUpperCase(),
      payload.city || '',
      payload.mobile || '',
      payload.email,
      trialEnds,
      TRIAL_STORAGE_MB,
      initialOnboarding
    );

    db.prepare(
      `INSERT INTO users (id, full_name, short_name, email, mobile, password_hash, email_verified, mobile_verified)
       VALUES (?, ?, ?, ?, ?, ?, 1, 0)`
    ).run(userId, String(payload.fullName).trim(), initials, payload.email, payload.mobile || '', payload.passwordHash);

    db.prepare(
      `INSERT INTO firm_memberships (id, firm_id, user_id, role, designation, user_color, permissions_json, status)
       VALUES (?, ?, ?, 'Admin', 'Partner / Owner', '#1D4ED8', ?, 'Active')`
    ).run(uid('mem'), firmId, userId, adminPerms);

    seedFirmDefaults(firmId, userId);

    const ipAddress = String(req.ip || req.headers['x-forwarded-for'] || '').split(',')[0].trim().slice(0, 64);
    const userAgent = String(req.headers['user-agent'] || '').slice(0, 220);
    const noticeVer = String(payload.dpdpConsents?.noticeVersion || '2025.1').slice(0, 20);
    db.prepare(
      `INSERT INTO dpdp_consents (id, firm_id, user_id, subject_email, subject_name, purpose, granted, notice_version, source, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, 'core_practice_workspace', 1, ?, 'signup_otp', ?, ?)`
    ).run(uid('con'), firmId, userId, payload.email, String(payload.fullName).trim(), noticeVer, ipAddress, userAgent);

    db.prepare(
      `INSERT INTO dpdp_consents (id, firm_id, user_id, subject_email, subject_name, purpose, granted, notice_version, source, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, 'product_updates_marketing', ?, ?, 'signup_otp', ?, ?)`
    ).run(
      uid('con'),
      firmId,
      userId,
      payload.email,
      String(payload.fullName).trim(),
      payload.dpdpConsents?.marketingUpdates ? 1 : 0,
      noticeVer,
      ipAddress,
      userAgent
    );
  });

  tx();
  logActivity(firmId, userId, payload.fullName, 'Firm Registered', 'Firm', firmId, `${payload.firmName} activated after email OTP verification`);
  logSecurityEvent({
    eventType: 'firm_registered_otp',
    severity: 'info',
    actorUserId: userId,
    actorEmail: payload.email,
    firmId,
    req,
    targetResource: firmId,
    details: 'Verified email OTP signup with itemized DPDP consent capture',
  });
  scheduleFirmDatabaseBackup(firmId);
  void runSignupPromotionalAutomations(firmId);
  const { token, expiresAt } = issueSession(userId, firmId, req, res, false);
  return { token, ...getFullUserPayload(userId, firmId, expiresAt) };
}

router.post('/auth/register/request-otp', rateLimit(12, 60_000), async (req, res) => {
  const {
    fullName,
    email,
    mobile = '',
    password,
    firmName,
    firmType = 'Chartered Accountants',
    city = '',
    gstin = '',
    pan = '',
    dpdpConsentCore = true,
    dpdpConsentMarketing = false,
    dpdpConsents,
  } = req.body || {};
  const coreConsentGranted =
    dpdpConsents && typeof dpdpConsents === 'object' && dpdpConsents.coreWorkspace !== undefined
      ? Boolean(dpdpConsents.coreWorkspace)
      : dpdpConsentCore !== false;
  const marketingConsentGranted =
    dpdpConsents && typeof dpdpConsents === 'object' && dpdpConsents.marketingUpdates !== undefined
      ? Boolean(dpdpConsents.marketingUpdates)
      : Boolean(dpdpConsentMarketing);
  const noticeVersion =
    dpdpConsents && typeof dpdpConsents === 'object' && typeof dpdpConsents.noticeVersion === 'string'
      ? dpdpConsents.noticeVersion.slice(0, 20)
      : '2025.1';
  if (!fullName || !email || !password || !firmName) {
    return res.status(400).json({ error: 'Full name, email, password, and firm name are required.' });
  }
  if (!coreConsentGranted) {
    return res.status(400).json({ error: 'Consent for core practice workspace processing (DPDP Section 6) is required to create an account.' });
  }
  const normalizedEmail = String(email).trim().toLowerCase();
  if (normalizedEmail === SUPERADMIN_EMAIL) {
    return res.status(403).json({ error: `${SUPERADMIN_EMAIL} is reserved for Platform Super Admin access.` });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
  }

  const latestPending = db
    .prepare(
      `SELECT id, resend_after FROM email_otp_verifications
       WHERE email = ? AND purpose = 'signup' AND consumed_at = ''
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(normalizedEmail) as { id: string; resend_after: string } | undefined;

  if (latestPending) {
    const cooldownLeftMs = Date.parse(latestPending.resend_after) - Date.now();
    if (cooldownLeftMs > 0) {
      const waitSec = Math.ceil(cooldownLeftMs / 1000);
      return res.status(429).json({
        error: `Please wait ${waitSec}s before requesting a new verification code.`,
        retryAfterSeconds: waitSec,
      });
    }
  }

  const otp = generateOtpCode();
  const salt = crypto.randomBytes(16).toString('hex');
  const otpHash = hashOtp(otp, salt);
  const verificationId = uid('otp');
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MS).toISOString();
  const resendAfter = new Date(Date.now() + OTP_RESEND_COOLDOWN_MS).toISOString();

  // Hash password before persisting pending payload so plaintext passwords are never saved
  const pendingPayload = {
    fullName: String(fullName).trim(),
    email: normalizedEmail,
    mobile: String(mobile || '').trim(),
    passwordHash: hashPassword(String(password)),
    firmName: String(firmName).trim(),
    firmType: String(firmType || 'Chartered Accountants'),
    city: String(city || '').trim(),
    gstin: String(gstin || '').trim().toUpperCase(),
    pan: String(pan || '').trim().toUpperCase(),
    dpdpConsents: {
      coreWorkspace: coreConsentGranted,
      marketingUpdates: marketingConsentGranted,
      noticeVersion,
    },
  };

  db.transaction(() => {
    db.prepare("UPDATE email_otp_verifications SET consumed_at = 'superseded' WHERE email = ? AND purpose = 'signup' AND consumed_at = ''").run(
      normalizedEmail
    );
    db.prepare(
      `INSERT INTO email_otp_verifications (id, purpose, email, otp_hash, otp_salt, payload_json, attempts, resend_after, expires_at)
       VALUES (?, 'signup', ?, ?, ?, ?, 0, ?, ?)`
    ).run(verificationId, normalizedEmail, otpHash, salt, JSON.stringify(pendingPayload), resendAfter, expiresAt);
  })();

  const mail = renderOtpVerificationEmail({
    fullName: pendingPayload.fullName,
    firmName: pendingPayload.firmName,
    otp,
    purpose: 'signup',
    expiresMinutes: 10,
  });

  const sendRes = await sendEmailViaBrevo({
    to: normalizedEmail,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    idempotencyKey: `signup-${verificationId}`,
  });

  if (!sendRes.sent && !sendRes.sandbox) {
    return res.status(502).json({
      error: `Unable to send OTP via Brevo: ${sendRes.error || 'Check Brevo API key, SMTP credentials, or verified sender.'}`,
    });
  }

  return res.json({
    ok: true,
    verificationId,
    maskedEmail: maskEmailAddress(normalizedEmail),
    expiresInSeconds: Math.round(OTP_EXPIRY_MS / 1000),
    resendAfterSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
    deliveryMode: sendRes.sandbox ? 'sandbox' : 'brevo',
    deliveryProvider: sendRes.provider,
    ...(sendRes.sandbox ? { sandboxOtp: otp } : {}),
    message: sendRes.sandbox
      ? `Brevo credentials not configured yet — preview verification code generated for ${maskEmailAddress(normalizedEmail)}.`
      : `Verification code sent via ${sendRes.provider} to ${maskEmailAddress(normalizedEmail)}.`,
  });
});

router.post('/auth/register/resend-otp', rateLimit(10, 60_000), async (req, res) => {
  const { verificationId, email } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!verificationId && !cleanEmail) {
    return res.status(400).json({ error: 'Verification session or email is required.' });
  }

  const row = (verificationId
    ? db.prepare("SELECT * FROM email_otp_verifications WHERE id = ? AND purpose = 'signup' AND consumed_at = ''").get(verificationId)
    : db
        .prepare("SELECT * FROM email_otp_verifications WHERE email = ? AND purpose = 'signup' AND consumed_at = '' ORDER BY created_at DESC LIMIT 1")
        .get(cleanEmail)) as any;

  if (!row) {
    return res.status(404).json({ error: 'Verification session expired. Please submit your signup details again.' });
  }

  const cooldownLeftMs = Date.parse(row.resend_after) - Date.now();
  if (cooldownLeftMs > 0) {
    const waitSec = Math.ceil(cooldownLeftMs / 1000);
    return res.status(429).json({ error: `Wait ${waitSec}s before resending the OTP.`, retryAfterSeconds: waitSec });
  }

  const otp = generateOtpCode();
  const salt = crypto.randomBytes(16).toString('hex');
  const otpHash = hashOtp(otp, salt);
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MS).toISOString();
  const resendAfter = new Date(Date.now() + OTP_RESEND_COOLDOWN_MS).toISOString();

  db.prepare(
    `UPDATE email_otp_verifications
     SET otp_hash = ?, otp_salt = ?, attempts = 0, expires_at = ?, resend_after = ?
     WHERE id = ?`
  ).run(otpHash, salt, expiresAt, resendAfter, row.id);

  const payload = JSON.parse(row.payload_json || '{}');
  const mail = renderOtpVerificationEmail({
    fullName: payload.fullName || 'Practice Owner',
    firmName: payload.firmName || 'EASYFIRMS Practice',
    otp,
    purpose: 'signup',
    expiresMinutes: 10,
  });

  const sendRes = await sendEmailViaBrevo({
    to: row.email,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
  });

  if (!sendRes.sent && !sendRes.sandbox) {
    return res.status(502).json({ error: `Brevo failed to resend OTP: ${sendRes.error || 'Unknown error'}` });
  }

  return res.json({
    ok: true,
    verificationId: row.id,
    maskedEmail: maskEmailAddress(row.email),
    resendAfterSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
    deliveryMode: sendRes.sandbox ? 'sandbox' : 'brevo',
    deliveryProvider: sendRes.provider,
    ...(sendRes.sandbox ? { sandboxOtp: otp } : {}),
    message: sendRes.sandbox
      ? `Preview OTP refreshed for ${maskEmailAddress(row.email)}.`
      : `A fresh verification code was sent via ${sendRes.provider} to ${maskEmailAddress(row.email)}.`,
  });
});

function verifyAndActivateSignupOtp(verificationId: string, email: string, otp: string, req: Request, res: Response) {
  const cleanOtp = String(otp || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!/^\d{6}$/.test(cleanOtp)) {
    return { status: 400, body: { error: 'Enter the 6-digit verification code sent to your email.' } };
  }

  const row = (verificationId
    ? db.prepare("SELECT * FROM email_otp_verifications WHERE id = ? AND purpose = 'signup' AND consumed_at = ''").get(verificationId)
    : db
        .prepare("SELECT * FROM email_otp_verifications WHERE email = ? AND purpose = 'signup' AND consumed_at = '' ORDER BY created_at DESC LIMIT 1")
        .get(cleanEmail)) as any;

  if (!row) {
    return { status: 404, body: { error: 'Verification request not found or already used. Request a new code.' } };
  }
  if (Date.parse(row.expires_at) < Date.now()) {
    return { status: 400, body: { error: 'This verification code has expired. Click Resend Code for a new OTP.' } };
  }
  if (Number(row.attempts || 0) >= OTP_MAX_ATTEMPTS) {
    return { status: 429, body: { error: 'Too many incorrect attempts. Click Resend Code to get a fresh OTP.' } };
  }

  if (!verifyOtpDigest(cleanOtp, row.otp_salt, row.otp_hash)) {
    const nextAttempts = Number(row.attempts || 0) + 1;
    db.prepare('UPDATE email_otp_verifications SET attempts = ? WHERE id = ?').run(nextAttempts, row.id);
    const remaining = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts);
    return {
      status: 400,
      body: {
        error:
          remaining > 0
            ? `Incorrect verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
            : 'Maximum attempts reached. Request a new OTP code.',
      },
    };
  }

  const payload = JSON.parse(row.payload_json || '{}');
  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(payload.email);
  if (existing) {
    db.prepare("UPDATE email_otp_verifications SET consumed_at = 'duplicate' WHERE id = ?").run(row.id);
    return { status: 409, body: { error: 'An account with this email already exists. Please sign in.' } };
  }

  db.prepare("UPDATE email_otp_verifications SET consumed_at = datetime('now') WHERE id = ?").run(row.id);
  const result = provisionVerifiedFirmAndUser(payload, req, res);
  return { status: 201, body: result };
}

router.post('/auth/register/verify-otp', rateLimit(15, 60_000), (req, res) => {
  const { verificationId = '', email = '', otp = '' } = req.body || {};
  const outcome = verifyAndActivateSignupOtp(verificationId, email, otp, req, res);
  return res.status(outcome.status).json(outcome.body);
});

router.post('/auth/register', rateLimit(20, 60_000), (req, res) => {
  const { verificationId, otp, email } = req.body || {};
  if (!verificationId || !otp) {
    return res.status(400).json({
      error: 'Email OTP verification is required before activating your firm workspace.',
      code: 'EMAIL_OTP_REQUIRED',
    });
  }
  const outcome = verifyAndActivateSignupOtp(String(verificationId), String(email || ''), String(otp), req, res);
  return res.status(outcome.status).json(outcome.body);
});

router.post('/auth/login', rateLimit(30, 60_000), async (req, res) => {
  const { identifier, password, acceptedTerms } = req.body || {};
  if (!identifier || !password) {
    return res.status(400).json({ error: 'Email or mobile and password are required.' });
  }
  if (acceptedTerms === false) {
    return res.status(400).json({ error: "Please agree to EasyFirms' Terms & Conditions and Privacy Policy." });
  }
  const clean = String(identifier).trim().toLowerCase();

  if (clean === SUPERADMIN_EMAIL) {
    await refreshPlatformSecretsFromCloudIfStale(0).catch(() => undefined);
    const envPass = process.env.SUPERADMIN_PASSWORD?.trim();
    let user = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(SUPERADMIN_EMAIL) as any;
    const uiOverrideRow = db
      .prepare("SELECT value FROM platform_secrets_meta WHERE key = 'superadmin_ui_override'")
      .get() as { value?: string } | undefined;
    const hasUiOverride = uiOverrideRow?.value === '1';

    if (!envPass && (!user || !user.password_hash)) {
      return res.status(403).json({
        error: 'Super Admin password is not set yet. Complete the first-time Super Admin password setup first.',
        code: 'SUPERADMIN_NOT_CLAIMED',
      });
    }

    const matchesStored = Boolean(user?.password_hash && verifyPassword(String(password), user.password_hash));
    const matchesEnv = Boolean(!hasUiOverride && envPass && String(password) === envPass);

    if (!matchesEnv && !matchesStored) {
      logSecurityEvent({
        eventType: 'superadmin_login_failed',
        severity: 'warning',
        actorEmail: SUPERADMIN_EMAIL,
        req,
        targetResource: 'auth',
        details: 'Failed Super Admin sign-in attempt',
      });
      return res.status(401).json({ error: 'Invalid Super Admin password.' });
    }

    if (!user) {
      db.prepare(
        `INSERT INTO users (id, full_name, short_name, email, mobile, password_hash, email_verified, mobile_verified)
         VALUES ('user_superadmin', 'Platform Super Admin', 'SA', ?, '', ?, 1, 1)`
      ).run(SUPERADMIN_EMAIL, hashPassword(String(password)));
      user = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(SUPERADMIN_EMAIL) as any;
    }

    const firmId = getDefaultFirmForSuperAdmin();
    const { token, expiresAt } = issueSession(user.id, firmId, req, res, true);
    logActivity(firmId, user.id, user.full_name, 'Super Admin Signed In', 'Session', user.id, 'Super Admin portal access');
    logSecurityEvent({
      eventType: 'superadmin_login_success',
      severity: 'info',
      actorUserId: user.id,
      actorEmail: SUPERADMIN_EMAIL,
      firmId,
      req,
      targetResource: 'auth',
      details: 'Super Admin authenticated with 15m sliding session',
    });
    return res.json({ token, ...getFullUserPayload(user.id, firmId, expiresAt) });
  }

  const user = db
    .prepare('SELECT * FROM users WHERE lower(email) = ? OR mobile = ?')
    .get(clean, String(identifier).trim()) as any;

  if (!user || !user.password_hash || !verifyPassword(String(password), user.password_hash)) {
    logSecurityEvent({
      eventType: 'login_failed',
      severity: 'warning',
      actorEmail: clean,
      req,
      targetResource: 'auth',
      details: 'Invalid credentials during login',
    });
    return res.status(401).json({ error: 'Invalid credentials. Please check your email/mobile and password.' });
  }

  const membership = db
    .prepare("SELECT firm_id FROM firm_memberships WHERE user_id = ? AND status = 'Active' LIMIT 1")
    .get(user.id) as { firm_id: string } | undefined;

  if (!membership) {
    return res.status(403).json({ error: 'No active firm workspace found for this user.' });
  }

  const { token, expiresAt } = issueSession(user.id, membership.firm_id, req, res, false);
  logActivity(membership.firm_id, user.id, user.full_name, 'Signed In', 'Session', user.id, 'Password login');
  logSecurityEvent({
    eventType: 'login_success',
    severity: 'info',
    actorUserId: user.id,
    actorEmail: user.email,
    firmId: membership.firm_id,
    req,
    targetResource: 'auth',
    details: 'Standard workspace password login',
  });
  return res.json({ token, ...getFullUserPayload(user.id, membership.firm_id, expiresAt) });
});

router.post('/auth/demo-login', rateLimit(15, 60_000), (req, res) => {
  if (process.env.ENABLE_DEMO_LOGIN === 'false') {
    return res.status(403).json({ error: 'Demo sandbox login is disabled in this environment.' });
  }
  const persona = String(req.body?.persona || 'owner');
  if (!['owner', 'employee', 'manager', 'isolated'].includes(persona)) {
    return res.status(400).json({ error: 'Invalid demo persona.' });
  }
  let userId = 'user_demo_shree';
  let firmId = 'firm_demo_shree';
  if (persona === 'employee') {
    userId = 'user_demo_rohan';
  } else if (persona === 'manager') {
    userId = 'user_demo_priya';
  } else if (persona === 'isolated') {
    userId = 'user_demo_verma';
    firmId = 'firm_demo_isolated';
  }
  const { token, expiresAt } = issueSession(userId, firmId, req, res, false);
  return res.json({ token, ...getFullUserPayload(userId, firmId, expiresAt) });
});

router.post('/auth/forgot-password', rateLimit(10, 60_000), async (req, res) => {
  const { email } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return res.status(400).json({ error: 'Email is required' });
  if (cleanEmail === SUPERADMIN_EMAIL) {
    return res.status(403).json({ error: 'Super Admin password cannot be reset via self-service code.' });
  }

  const user = db.prepare('SELECT id, full_name, email FROM users WHERE lower(email) = ?').get(cleanEmail) as any;
  if (!user) {
    return res.json({
      ok: true,
      deliveryMode: 'brevo',
      message: `If an account exists for ${cleanEmail}, a 6-digit security OTP has been sent via Brevo.`,
    });
  }

  const otp = generateOtpCode();
  const salt = crypto.randomBytes(16).toString('hex');
  const otpHash = hashOtp(otp, salt);
  const verificationId = uid('otp');
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MS).toISOString();
  const resendAfter = new Date(Date.now() + OTP_RESEND_COOLDOWN_MS).toISOString();

  db.transaction(() => {
    db.prepare("UPDATE email_otp_verifications SET consumed_at = 'superseded' WHERE email = ? AND purpose = 'password_reset' AND consumed_at = ''").run(
      cleanEmail
    );
    db.prepare(
      `INSERT INTO email_otp_verifications (id, purpose, email, otp_hash, otp_salt, payload_json, attempts, resend_after, expires_at)
       VALUES (?, 'password_reset', ?, ?, ?, '{}', 0, ?, ?)`
    ).run(verificationId, cleanEmail, otpHash, salt, resendAfter, expiresAt);
  })();

  const mail = renderOtpVerificationEmail({
    fullName: user.full_name || 'User',
    otp,
    purpose: 'password_reset',
    expiresMinutes: 10,
  });

  const sendRes = await sendEmailViaBrevo({
    to: cleanEmail,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
  });

  if (!sendRes.sent && !sendRes.sandbox) {
    return res.status(502).json({ error: `Unable to dispatch reset OTP via Brevo: ${sendRes.error || 'Check configuration.'}` });
  }

  return res.json({
    ok: true,
    verificationId,
    deliveryMode: sendRes.sandbox ? 'sandbox' : 'brevo',
    deliveryProvider: sendRes.provider,
    ...(sendRes.sandbox ? { sandboxResetCode: otp } : {}),
    message: sendRes.sandbox
      ? `Brevo credentials not configured yet — preview reset OTP generated for ${maskEmailAddress(cleanEmail)}.`
      : `A 6-digit password reset OTP was sent via ${sendRes.provider} to ${maskEmailAddress(cleanEmail)}.`,
  });
});

router.post('/auth/reset-password', rateLimit(15, 60_000), (req, res) => {
  const { email, otp, newPassword } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanOtp = String(otp || '').trim();
  if (!cleanEmail || !/^\d{6}$/.test(cleanOtp) || !newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ error: 'Valid email, 6-digit OTP code, and password (min 6 chars) required.' });
  }
  if (cleanEmail === SUPERADMIN_EMAIL) {
    return res.status(403).json({ error: 'Super Admin password must be updated from Super Admin Profile.' });
  }

  const otpRow = db
    .prepare(
      "SELECT * FROM email_otp_verifications WHERE email = ? AND purpose = 'password_reset' AND consumed_at = '' ORDER BY created_at DESC LIMIT 1"
    )
    .get(cleanEmail) as any;

  if (!otpRow || Date.parse(otpRow.expires_at) < Date.now()) {
    return res.status(400).json({ error: 'Reset OTP is missing or expired. Request a new reset code.' });
  }
  if (Number(otpRow.attempts || 0) >= OTP_MAX_ATTEMPTS) {
    return res.status(429).json({ error: 'Too many incorrect OTP attempts. Request a new reset code.' });
  }
  if (!verifyOtpDigest(cleanOtp, otpRow.otp_salt, otpRow.otp_hash)) {
    db.prepare('UPDATE email_otp_verifications SET attempts = attempts + 1 WHERE id = ?').run(otpRow.id);
    return res.status(400).json({ error: 'Incorrect 6-digit reset OTP.' });
  }

  const user = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(cleanEmail) as any;
  if (!user) return res.status(404).json({ error: 'Account not found.' });

  db.transaction(() => {
    db.prepare("UPDATE email_otp_verifications SET consumed_at = datetime('now') WHERE id = ?").run(otpRow.id);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(String(newPassword)), user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
  })();

  return res.json({ ok: true, message: 'Password updated successfully. Please sign in with your new password.' });
});

router.get('/auth/me', requireAuth, (req, res) => {
  return res.json(getFullUserPayload(req.auth!.userId, req.auth!.firmId, req.auth!.sessionExpiresAt));
});

router.post('/auth/ws-ticket', requireAuth, rateLimit(60, 60_000), (req, res) => {
  const issued = issueWsTicket(req.auth!);
  return res.json(issued);
});

router.post('/auth/session-keepalive', requireAuth, (req, res) => {
  return res.json({
    ok: true,
    isSuperAdmin: req.auth!.isSuperAdmin,
    sessionExpiresAt: req.auth!.sessionExpiresAt,
  });
});

router.post('/auth/logout', requireAuth, (req, res) => {
  db.prepare('DELETE FROM sessions WHERE id = ?').run(req.auth!.sessionId);
  res.clearCookie('ef_session', buildSessionCookieOptions(req));
  return res.json({ ok: true });
});

router.post('/auth/switch-firm', requireAuth, (req, res) => {
  const { firmId } = req.body || {};
  if (req.auth!.isSuperAdmin) {
    const firmExists = db.prepare('SELECT id FROM firms WHERE id = ?').get(firmId);
    if (!firmExists) return res.status(404).json({ error: 'Firm workspace not found.' });
    db.prepare('UPDATE sessions SET firm_id = ? WHERE id = ?').run(firmId, req.auth!.sessionId);
    return res.json(getFullUserPayload(req.auth!.userId, firmId, req.auth!.sessionExpiresAt));
  }

  const membership = db
    .prepare("SELECT id FROM firm_memberships WHERE user_id = ? AND firm_id = ? AND status = 'Active'")
    .get(req.auth!.userId, firmId);
  if (!membership) return res.status(403).json({ error: 'Access denied to requested firm.' });
  db.prepare('UPDATE sessions SET firm_id = ? WHERE id = ?').run(firmId, req.auth!.sessionId);
  return res.json(getFullUserPayload(req.auth!.userId, firmId, req.auth!.sessionExpiresAt));
});

router.put('/auth/profile', requireAuth, requireSuperAdmin, async (req, res) => {
  const { fullName, shortName, mobile, twoFactorMethod, currentPassword, newPassword, syncToRailway } = req.body || {};
  let railwaySynced = false;
  let railwayNote = '';

  if (newPassword) {
    if (String(newPassword).length < 8) {
      return res.status(400).json({ error: 'New Super Admin password must be at least 8 characters.' });
    }
    const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.auth!.userId) as any;
    const envPass = process.env.SUPERADMIN_PASSWORD?.trim();
    const uiOverrideRow = db
      .prepare("SELECT value FROM platform_secrets_meta WHERE key = 'superadmin_ui_override'")
      .get() as { value?: string } | undefined;
    const hasUiOverride = uiOverrideRow?.value === '1';

    const currentMatches =
      (user?.password_hash && currentPassword && verifyPassword(currentPassword, user.password_hash)) ||
      Boolean(!hasUiOverride && envPass && currentPassword === envPass);
    if (!currentMatches) {
      return res.status(400).json({ error: 'Current password is required and must match.' });
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.auth!.userId);
    db.prepare(
      "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('superadmin_ui_override', '1', datetime('now'))"
    ).run();
    db.prepare(
      "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('superadmin_password_updated_at', datetime('now'), datetime('now'))"
    ).run();

    if (syncToRailway !== false && resolveRailwaySyncConfig().configured) {
      const pushRes = await pushVariablesToRailway({ SUPERADMIN_PASSWORD: String(newPassword) }, { skipDeploys: true });
      railwaySynced = pushRes.ok;
      railwayNote = pushRes.ok ? 'Synced new SUPERADMIN_PASSWORD to Railway.' : pushRes.error || 'Railway sync failed.';
      if (pushRes.ok) {
        process.env.SUPERADMIN_PASSWORD = String(newPassword);
        const envDigest = crypto.createHash('sha256').update(`ef_sa:${String(newPassword)}`).digest('hex');
        db.prepare(
          "INSERT OR REPLACE INTO platform_secrets_meta (key, value, updated_at) VALUES ('superadmin_env_digest', ?, datetime('now'))"
        ).run(envDigest);
      }
    }
  }
  db.prepare(
    `UPDATE users SET full_name = COALESCE(?, full_name), short_name = COALESCE(?, short_name),
     mobile = COALESCE(?, mobile), two_factor_method = COALESCE(?, two_factor_method) WHERE id = ?`
  ).run(fullName || null, shortName || null, mobile || null, twoFactorMethod || null, req.auth!.userId);

  if (hasConfiguredCloudTargets()) {
    await syncPlatformSecretsToCloudVault().catch(() => false);
    await commitCloudDatabaseSnapshot({ reason: 'superadmin_profile_update' }).catch(() => null);
  }

  return res.json({
    ...getFullUserPayload(req.auth!.userId, req.auth!.firmId, req.auth!.sessionExpiresAt),
    railwaySynced,
    railwayNote,
  });
});

router.post('/firms', requireAuth, requireSuperAdmin, (req, res) => {
  const { name, firmType, city, gstin, pan } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Firm name is required' });
  const firmId = uid('frm');
  const trialEnds = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const fullPerms = JSON.stringify(SUPERADMIN_PERMS);
  db.transaction(() => {
    db.prepare(
      `INSERT INTO firms (id, name, firm_type, city, gstin, pan, email, plan_code, trial_ends_at, storage_quota_mb)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'free_trial', ?, ?)`
    ).run(firmId, name, firmType || 'Chartered Accountants', city || '', gstin || '', pan || '', req.auth!.email, trialEnds, TRIAL_STORAGE_MB);
    db.prepare(
      `INSERT INTO firm_memberships (id, firm_id, user_id, role, user_color, permissions_json)
       VALUES (?, ?, ?, 'Super Admin', '#1D4ED8', ?)`
    ).run(uid('mem'), firmId, req.auth!.userId, fullPerms);
    seedFirmDefaults(firmId, req.auth!.userId);
  })();
  db.prepare('UPDATE sessions SET firm_id = ? WHERE id = ?').run(firmId, req.auth!.sessionId);
  return res.status(201).json(getFullUserPayload(req.auth!.userId, firmId, req.auth!.sessionExpiresAt));
});

const ALLOWED_ONBOARDING_KEYS = new Set([
  'staffAdded',
  'staffSetupCompleted',
  'clientAdded',
  'gstConfigured',
  'taskCreated',
]);

router.put('/firms/current', requireAuth, requirePermission('settings', 'manage'), (req, res) => {
  const { name, firmType, gstin, pan, city, phone, onboarding } = req.body || {};
  const firm = db.prepare('SELECT onboarding_json FROM firms WHERE id = ?').get(req.auth!.firmId) as any;
  const currentOnboarding = JSON.parse(firm?.onboarding_json || '{}');
  if (onboarding && typeof onboarding === 'object') {
    for (const [key, val] of Object.entries(onboarding)) {
      if (ALLOWED_ONBOARDING_KEYS.has(key) && typeof val === 'boolean') {
        currentOnboarding[key] = val;
      }
    }
  }
  const mergedOnboarding = JSON.stringify(currentOnboarding);
  db.prepare(
    `UPDATE firms SET name = COALESCE(?, name), firm_type = COALESCE(?, firm_type), gstin = COALESCE(?, gstin),
     pan = COALESCE(?, pan), city = COALESCE(?, city), phone = COALESCE(?, phone), onboarding_json = ? WHERE id = ?`
  ).run(
    name ? String(name).trim().slice(0, 160) : null,
    firmType ? String(firmType).trim().slice(0, 80) : null,
    gstin !== undefined ? String(gstin).trim().toUpperCase().slice(0, 15) : null,
    pan !== undefined ? String(pan).trim().toUpperCase().slice(0, 10) : null,
    city !== undefined ? String(city).trim().slice(0, 80) : null,
    phone !== undefined ? String(phone).trim().slice(0, 20) : null,
    mergedOnboarding,
    req.auth!.firmId
  );
  return res.json(getFullUserPayload(req.auth!.userId, req.auth!.firmId, req.auth!.sessionExpiresAt));
});

export default router;
