import net from 'net';
import nodemailer from 'nodemailer';
import { db } from './db';
import { decryptSensitive } from './crypto';
import { resolveScopedIntegrationKeyRows } from './integrationResolver';

export type BrevoMode = 'api' | 'smtp' | 'both';

export interface BrevoKeyCandidate {
  id?: string;
  firmId?: string;
  label: string;
  mode: BrevoMode;
  apiKey?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  senderEmail: string;
  senderName: string;
  source: 'db' | 'env';
}

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  firmId?: string;
  replyTo?: string;
  idempotencyKey?: string;
  attachments?: EmailAttachment[];
}

export interface SendEmailResult {
  sent: boolean;
  sandbox: boolean;
  provider: 'Brevo API' | 'Brevo SMTP' | 'sandbox';
  messageId?: string;
  keyLabel?: string;
  fromEmail?: string;
  error?: string;
}

export const DEFAULT_BREVO_SMTP_HOST = 'smtp-relay.brevo.com';
export const DEFAULT_BREVO_SMTP_PORT = 587;

export function escapeHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  const normalized = ip.replace(/^::ffff:/i, '');
  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    return false;
  }
  if (net.isIPv6(normalized)) {
    const lower = normalized.toLowerCase();
    if (lower === '::1' || lower === '::' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
  }
  return false;
}

export function normalizeSafeSmtpHost(rawHost?: string): string {
  const host = String(rawHost || DEFAULT_BREVO_SMTP_HOST)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split(':')[0];

  if (!host || !/^[a-z0-9.-]{3,253}$/.test(host)) {
    throw new Error('Invalid Brevo SMTP hostname.');
  }
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host === 'metadata.google.internal' ||
    isPrivateOrLoopbackIp(host)
  ) {
    throw new Error('SMTP host cannot target private or loopback network addresses.');
  }
  return host;
}

export function parseSenderIdentity(
  rawEmail: unknown,
  rawName?: unknown,
  fallbackName = 'EASYFIRMS'
): { email: string; name: string } {
  const str = String(rawEmail || '').trim();
  const explicitName = String(rawName || '').trim();
  const bracketMatch = str.match(/^(.+?)\s*<\s*([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)\s*>$/);
  if (bracketMatch) {
    return {
      name: explicitName || bracketMatch[1].replace(/^["']|["']$/g, '').trim() || fallbackName,
      email: bracketMatch[2].trim().toLowerCase(),
    };
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) {
    return {
      name: explicitName || fallbackName,
      email: str.toLowerCase(),
    };
  }
  return { email: '', name: explicitName || fallbackName };
}

export function formatSenderHeader(name: string, email: string): string {
  const safeName = String(name || 'EASYFIRMS').replace(/["<>]/g, '').trim() || 'EASYFIRMS';
  return `"${safeName}" <${email}>`;
}

export function resolveBrevoCandidates(firmId?: string): BrevoKeyCandidate[] {
  const candidates: BrevoKeyCandidate[] = [];

  const rows = resolveScopedIntegrationKeyRows(firmId, 'Brevo Email', { excludeStatus: 'Error' });

  for (const row of rows) {
    try {
      const cfg = JSON.parse(decryptSensitive(row.config_enc) || '{}');
      const apiKey = String(cfg.apiKey || '').trim();
      const smtpUser = String(cfg.smtpUser || '').trim();
      const smtpPass = String(cfg.smtpPass || '').trim();
      const smtpHost = String(cfg.smtpHost || DEFAULT_BREVO_SMTP_HOST).trim() || DEFAULT_BREVO_SMTP_HOST;
      const smtpPort = Number(cfg.smtpPort || DEFAULT_BREVO_SMTP_PORT) || DEFAULT_BREVO_SMTP_PORT;
      const modeRaw = String(cfg.mode || '').trim().toLowerCase();
      const mode: BrevoMode =
        modeRaw === 'api' || modeRaw === 'smtp' || modeRaw === 'both'
          ? (modeRaw as BrevoMode)
          : apiKey && smtpPass
            ? 'both'
            : smtpPass
              ? 'smtp'
              : 'api';

      const parsed = parseSenderIdentity(
        cfg.senderEmail || cfg.fromEmail || cfg.endpointOrSender || row.endpoint_or_target || process.env.BREVO_SENDER_EMAIL,
        cfg.senderName || process.env.BREVO_SENDER_NAME
      );
      if (!parsed.email) continue;
      if ((mode === 'api' && !apiKey) || (mode === 'smtp' && (!smtpUser || !smtpPass))) continue;

      candidates.push({
        id: row.id,
        firmId: row.firm_id,
        label: row.label || 'Brevo Key',
        mode,
        apiKey: apiKey || undefined,
        smtpHost,
        smtpPort,
        smtpUser: smtpUser || undefined,
        smtpPass: smtpPass || undefined,
        senderEmail: parsed.email,
        senderName: parsed.name,
        source: 'db',
      });
    } catch {
      // Ignore malformed encrypted row
    }
  }

  const envSender = parseSenderIdentity(
    process.env.BREVO_SENDER_EMAIL || process.env.SMTP_FROM || process.env.BREVO_SMTP_USER || process.env.SMTP_USER,
    process.env.BREVO_SENDER_NAME
  );
  const envApiKey = String(process.env.BREVO_API_KEY || '').trim();
  const envSmtpUser = String(process.env.BREVO_SMTP_USER || process.env.SMTP_USER || '').trim();
  const envSmtpPass = String(process.env.BREVO_SMTP_PASS || process.env.SMTP_PASS || '').trim();
  const envSmtpHost = String(process.env.BREVO_SMTP_HOST || process.env.SMTP_HOST || DEFAULT_BREVO_SMTP_HOST).trim();
  const envSmtpPort = Number(process.env.BREVO_SMTP_PORT || process.env.SMTP_PORT || DEFAULT_BREVO_SMTP_PORT) || DEFAULT_BREVO_SMTP_PORT;

  if ((envApiKey || (envSmtpUser && envSmtpPass)) && envSender.email) {
    candidates.push({
      label: 'Environment Brevo Config',
      mode: envApiKey && envSmtpUser && envSmtpPass ? 'both' : envApiKey ? 'api' : 'smtp',
      apiKey: envApiKey || undefined,
      smtpHost: envSmtpHost,
      smtpPort: envSmtpPort,
      smtpUser: envSmtpUser || undefined,
      smtpPass: envSmtpPass || undefined,
      senderEmail: envSender.email,
      senderName: envSender.name,
      source: 'env',
    });
  }

  return candidates;
}

export function isBrevoConfigured(firmId?: string): boolean {
  return resolveBrevoCandidates(firmId).length > 0;
}

export async function verifyBrevoCredentials(opts: {
  mode: BrevoMode;
  apiKey?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  senderEmail: string;
}): Promise<{ ok: boolean; note: string }> {
  const sender = parseSenderIdentity(opts.senderEmail);
  if (!sender.email) {
    return {
      ok: false,
      note: 'A valid verified Brevo Sender Email address (e.g. noreply@yourdomain.com) is required.',
    };
  }

  const notes: string[] = [];
  let apiVerified = false;

  if (opts.mode === 'api' || opts.mode === 'both') {
    const key = String(opts.apiKey || '').trim();
    if (!key || key.length < 12) {
      return {
        ok: false,
        note: 'Enter a valid Brevo API v3 key (from Brevo Dashboard -> SMTP & API -> API Keys, starts with xkeysib-).',
      };
    }
    try {
      const resp = await fetch('https://api.brevo.com/v3/account', {
        method: 'GET',
        headers: {
          accept: 'application/json',
          'api-key': key,
          'User-Agent': 'easyfirms/1.0',
        },
      });
      const body = (await resp.json().catch(() => ({}))) as any;
      if (!resp.ok) {
        const msg = String(body?.message || body?.code || `HTTP ${resp.status}`);
        return { ok: false, note: `Brevo API rejected key: ${msg}` };
      }
      const company = body?.companyName || body?.email || 'Verified Account';
      apiVerified = true;
      notes.push(`Brevo HTTPS API verified (${company})`);
    } catch (err) {
      return {
        ok: false,
        note: `Unable to reach Brevo API: ${err instanceof Error ? err.message : 'Network error'}`,
      };
    }
  }

  if (opts.mode === 'smtp' || opts.mode === 'both') {
    const user = String(opts.smtpUser || '').trim();
    const pass = String(opts.smtpPass || '').trim();
    if (!user || !pass) {
      return {
        ok: false,
        note: 'Brevo SMTP Login and SMTP Key / Password are required for SMTP verification.',
      };
    }
    let safeHost = DEFAULT_BREVO_SMTP_HOST;
    try {
      safeHost = normalizeSafeSmtpHost(opts.smtpHost);
    } catch (err: any) {
      return { ok: false, note: err?.message || 'Invalid Brevo SMTP host.' };
    }
    const port = Number(opts.smtpPort || DEFAULT_BREVO_SMTP_PORT) || DEFAULT_BREVO_SMTP_PORT;
    if (![25, 465, 587, 2525].includes(port)) {
      return { ok: false, note: 'SMTP port must be 587 (STARTTLS), 465 (SSL), or 2525.' };
    }

    try {
      const transporter = nodemailer.createTransport({
        host: safeHost,
        port,
        secure: port === 465,
        auth: { user, pass },
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 8000,
      });
      await transporter.verify();
      transporter.close();
      notes.push(`Brevo SMTP verified (${safeHost}:${port})`);
    } catch (err: any) {
      const rawMsg = String(err?.message || 'Authentication failed');
      const code = String(err?.code || '');
      const isNetworkBlockOrTimeout =
        /timeout|ETIMEDOUT|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|Greeting never received/i.test(`${rawMsg} ${code}`);

      if (opts.mode === 'both' && apiVerified && isNetworkBlockOrTimeout) {
        notes.push(
          `SMTP (${safeHost}:${port}) timed out (Railway Free/Hobby plans block outbound SMTP ports) — active via Brevo HTTPS API v3`
        );
      } else if (isNetworkBlockOrTimeout) {
        return {
          ok: false,
          note: `Brevo SMTP handshake failed (${safeHost}:${port}): ${rawMsg}. Railway Free/Hobby/Trial plans block outbound SMTP ports — switch Delivery Mode to "Brevo API Only" (HTTPS port 443) or upgrade to Railway Pro.`,
        };
      } else {
        return {
          ok: false,
          note: `Brevo SMTP handshake failed (${safeHost}:${port}): ${rawMsg}`,
        };
      }
    }
  }

  return { ok: true, note: notes.join(' · ') || 'Brevo credentials verified.' };
}

export async function sendEmailViaBrevo(input: SendEmailInput): Promise<SendEmailResult> {
  const recipients = (Array.isArray(input.to) ? input.to : [input.to])
    .map((e) => String(e || '').trim())
    .filter(Boolean);

  if (recipients.length === 0) {
    return { sent: false, sandbox: false, provider: 'sandbox', error: 'No recipient email provided' };
  }

  const candidates = resolveBrevoCandidates(input.firmId);
  if (candidates.length === 0) {
    return {
      sent: false,
      sandbox: true,
      provider: 'sandbox',
      error: 'No Brevo API key or Brevo SMTP relay configured in environment or Super Admin Integrations.',
    };
  }

  const apiCandidates = candidates.filter((c) => (c.mode === 'api' || c.mode === 'both') && Boolean(c.apiKey));
  const smtpCandidates = candidates.filter(
    (c) => (c.mode === 'smtp' || c.mode === 'both') && Boolean(c.smtpUser) && Boolean(c.smtpPass)
  );

  let lastError = 'Brevo delivery failed';

  // Phase 1 (Primary): Brevo Transactional REST API v3
  for (const cand of apiCandidates) {
    try {
      const payload: Record<string, unknown> = {
        sender: { name: cand.senderName, email: cand.senderEmail },
        to: recipients.map((email) => ({ email })),
        subject: input.subject,
        htmlContent: input.html,
        textContent: input.text,
      };
      if (input.replyTo) {
        payload.replyTo = { email: input.replyTo };
      }
      if (input.attachments && input.attachments.length > 0) {
        payload.attachment = input.attachments.map((att) => ({
          name: att.filename,
          content: att.content.toString('base64'),
        }));
      }

      const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': cand.apiKey!,
          'User-Agent': 'easyfirms/1.0',
        },
        body: JSON.stringify(payload),
      });

      const body = (await resp.json().catch(() => ({}))) as any;
      if (resp.ok && (body?.messageId || resp.status === 201 || resp.status === 202)) {
        if (cand.id) {
          db.prepare("UPDATE integration_keys SET status = 'Connected', last_error = '', last_tested_at = datetime('now') WHERE id = ?").run(
            cand.id
          );
        }
        return {
          sent: true,
          sandbox: false,
          provider: 'Brevo API',
          messageId: String(body?.messageId || `brevo_api_${Date.now()}`),
          keyLabel: cand.label,
          fromEmail: cand.senderEmail,
        };
      }

      lastError = String(body?.message || body?.code || `Brevo API HTTP ${resp.status}`);
      if (cand.id && cand.mode === 'api' && (resp.status === 401 || resp.status === 403)) {
        db.prepare("UPDATE integration_keys SET status = 'Error', last_error = ?, last_tested_at = datetime('now') WHERE id = ?").run(
          lastError,
          cand.id
        );
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Brevo API network error';
    }
  }

  // Phase 2 (Failover): Brevo SMTP Relay
  for (const cand of smtpCandidates) {
    try {
      const safeHost = normalizeSafeSmtpHost(cand.smtpHost);
      const port = Number(cand.smtpPort || DEFAULT_BREVO_SMTP_PORT) || DEFAULT_BREVO_SMTP_PORT;
      const transporter = nodemailer.createTransport({
        host: safeHost,
        port,
        secure: port === 465,
        auth: {
          user: cand.smtpUser!,
          pass: cand.smtpPass!,
        },
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 12000,
      });

      const info = await transporter.sendMail({
        from: formatSenderHeader(cand.senderName, cand.senderEmail),
        to: recipients.join(', '),
        replyTo: input.replyTo || undefined,
        subject: input.subject,
        text: input.text,
        html: input.html,
        attachments: input.attachments?.map((att) => ({
          filename: att.filename,
          content: att.content,
          contentType: att.contentType || 'application/pdf',
        })),
      });
      transporter.close();

      if (cand.id) {
        db.prepare("UPDATE integration_keys SET status = 'Connected', last_error = '', last_tested_at = datetime('now') WHERE id = ?").run(
          cand.id
        );
      }
      return {
        sent: true,
        sandbox: false,
        provider: 'Brevo SMTP',
        messageId: String(info.messageId || `brevo_smtp_${Date.now()}`),
        keyLabel: cand.label,
        fromEmail: cand.senderEmail,
      };
    } catch (err: any) {
      lastError = `Brevo SMTP failover error: ${err?.message || 'SMTP send failed'}`;
      if (cand.id && (err?.responseCode === 535 || err?.code === 'EAUTH')) {
        db.prepare("UPDATE integration_keys SET status = 'Error', last_error = ?, last_tested_at = datetime('now') WHERE id = ?").run(
          lastError,
          cand.id
        );
      }
    }
  }

  return {
    sent: false,
    sandbox: false,
    provider: apiCandidates.length > 0 ? 'Brevo API' : 'Brevo SMTP',
    error: lastError,
  };
}

export function renderOtpVerificationEmail(opts: {
  fullName: string;
  firmName?: string;
  otp: string;
  purpose: 'signup' | 'password_reset';
  expiresMinutes?: number;
}): { subject: string; html: string; text: string } {
  const expires = opts.expiresMinutes ?? 10;
  const safeName = escapeHtml(opts.fullName || 'Practice Owner');
  const safeFirm = escapeHtml(opts.firmName || 'your EASYFIRMS workspace');
  const safeOtp = escapeHtml(opts.otp);
  const isSignup = opts.purpose === 'signup';

  const subject = isSignup
    ? `${opts.otp} is your EASYFIRMS workspace verification code`
    : `${opts.otp} is your EASYFIRMS password reset OTP`;

  const badgeLabel = isSignup ? 'Workspace Activation' : 'Account Security Reset';
  const heading = isSignup ? 'Confirm your email to activate your workspace' : 'Verify your password reset request';
  const leadText = isSignup
    ? `Welcome to EASYFIRMS. Enter the 6-digit verification code below to confirm your email address and activate <strong>${safeFirm}</strong> with your 7-day trial and 2 GB encrypted vault.`
    : `We received a request to reset the password for your EASYFIRMS account. Enter the 6-digit security code below to authorize your new password.`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F1F5F9;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#FFFFFF;border:1px solid #CBD5E1;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="height:4px;background-color:#1D4ED8;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="background-color:#0F172A;padding:22px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="font-size:19px;font-weight:800;letter-spacing:-0.02em;color:#FFFFFF;">
                    EASY<span style="color:#60A5FA;">FIRMS</span>
                  </td>
                  <td align="right" style="font-size:11px;font-weight:600;color:#94A3B8;letter-spacing:0.04em;">
                    ${badgeLabel}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:30px 32px 14px 32px;">
              <h1 style="margin:0 0 14px 0;font-size:21px;line-height:1.35;font-weight:700;color:#0F172A;">
                ${heading}
              </h1>
              <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
                Hello ${safeName},
              </p>
              <p style="margin:0 0 24px 0;font-size:14px;line-height:1.65;color:#334155;">
                ${leadText}
              </p>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F8FAFC;border:1px solid #CBD5E1;border-radius:12px;">
                <tr>
                  <td align="center" style="padding:26px 16px;">
                    <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;color:#475569;text-transform:uppercase;margin-bottom:12px;">
                      One-Time Verification Code
                    </div>
                    <div style="display:inline-block;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:10px;padding:12px 24px;font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:34px;line-height:1.2;font-weight:700;letter-spacing:0.32em;color:#0F172A;padding-left:calc(24px + 0.32em);">
                      ${safeOtp}
                    </div>
                    <div style="margin-top:14px;font-size:12px;color:#64748B;">
                      Valid for <strong style="color:#0F172A;">${expires} minutes</strong> &middot; Do not share this code with anyone
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px 28px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #E2E8F0;padding-top:16px;">
                <tr>
                  <td style="font-size:12px;line-height:1.6;color:#64748B;">
                    If you did not initiate this request on EASYFIRMS, you can safely ignore this email. No account or workspace change occurs without verifying this code.
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 32px;background-color:#F8FAFC;border-top:1px solid #E2E8F0;font-size:11px;line-height:1.5;color:#64748B;">
              EASYFIRMS Software &middot; Practice Management for Indian CA, CS &amp; Tax Firms &middot; Delivered via Brevo
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = `${heading}\n\nHello ${opts.fullName || 'Practice Owner'},\n\nYour EASYFIRMS 6-digit verification code is: ${opts.otp}\n\nThis code is valid for ${expires} minutes. Do not share this code with anyone.\n\nIf you did not request this, you can safely ignore this email.`;

  return { subject, html, text };
}

export function renderFirmNotificationEmail(opts: {
  firmName: string;
  clientName: string;
  headline: string;
  bodyText: string;
  metaRows?: Array<{ label: string; value: string }>;
  footerNote?: string;
}): { html: string; text: string } {
  const safeFirm = escapeHtml(opts.firmName || 'EASYFIRMS Practice');
  const safeClient = escapeHtml(opts.clientName || 'Client');
  const safeHeadline = escapeHtml(opts.headline);
  const safeBodyHtml = escapeHtml(opts.bodyText).replace(/\n/g, '<br />');
  const metaRows = opts.metaRows || [];

  const metaHtml =
    metaRows.length > 0
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;">
          ${metaRows
            .map(
              (r, idx) => `<tr>
                <td style="padding:10px 14px;font-size:12px;color:#64748B;${idx > 0 ? 'border-top:1px solid #E2E8F0;' : ''}">${escapeHtml(r.label)}</td>
                <td align="right" style="padding:10px 14px;font-size:12px;font-weight:600;color:#0F172A;font-family:'JetBrains Mono',ui-monospace,monospace;${idx > 0 ? 'border-top:1px solid #E2E8F0;' : ''}">${escapeHtml(r.value)}</td>
              </tr>`
            )
            .join('')}
        </table>`
      : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F1F5F9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#FFFFFF;border:1px solid #CBD5E1;border-radius:14px;overflow:hidden;">
          <tr><td style="height:4px;background-color:#1D4ED8;font-size:0;line-height:0;">&nbsp;</td></tr>
          <tr>
            <td style="padding:22px 28px;border-bottom:1px solid #F1F5F9;">
              <div style="font-size:16px;font-weight:800;color:#0F172A;">${safeFirm}</div>
              <div style="font-size:11px;color:#64748B;margin-top:2px;">Client Compliance &amp; Advisory Desk &middot; EASYFIRMS</div>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;">
              <h2 style="margin:0 0 12px 0;font-size:18px;font-weight:700;color:#0F172A;">${safeHeadline}</h2>
              <p style="margin:0 0 10px 0;font-size:13px;color:#475569;">Dear ${safeClient},</p>
              <div style="font-size:14px;line-height:1.65;color:#334155;">${safeBodyHtml}</div>
              ${metaHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:14px 28px;background-color:#F8FAFC;border-top:1px solid #E2E8F0;font-size:11px;color:#64748B;">
              ${escapeHtml(opts.footerNote || `Sent on behalf of ${opts.firmName || 'your CA Practice'} via Brevo`)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const metaText = metaRows.map((r) => `${r.label}: ${r.value}`).join('\n');
  const text = `${opts.firmName}\n${opts.headline}\n\nDear ${opts.clientName},\n\n${opts.bodyText}${metaText ? `\n\n${metaText}` : ''}`;
  return { html, text };
}
