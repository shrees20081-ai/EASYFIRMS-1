import { db } from './db';
import { decryptSensitive } from './crypto';
import {
  DEFAULT_RICHAUTOMATE_BASE_URL,
  getFirmPlanAndWhatsAppQuota,
  incrementFirmWhatsAppFreeUsage,
  normalizeSafeHttpsUrl,
  resolveScopedIntegrationKeyRows,
} from './integrationResolver';

export interface WhatsAppSendResult {
  sent: boolean;
  mode: 'api' | 'web';
  provider: string;
  toPhone: string;
  messageId?: string;
  whatsappUrl: string;
  messageText: string;
  apiError?: string;
  usedFreeQuota?: boolean;
}

export function normalizeWhatsAppDigits(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppWebUrl(rawPhone: string, messageText: string): string {
  const digits = normalizeWhatsAppDigits(rawPhone);
  const encoded = encodeURIComponent(messageText);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

interface WhatsAppCandidate {
  id?: string;
  token: string;
  phoneNumberId: string;
}

interface RichAutomateCandidate {
  id?: string;
  apiKey: string;
  senderId: string;
  baseUrl: string;
}

function resolveWhatsAppCandidate(firmId: string): WhatsAppCandidate | null {
  const rows = resolveScopedIntegrationKeyRows(firmId, 'WhatsApp', { excludeStatus: 'Error' });

  for (const row of rows) {
    try {
      const cfg = JSON.parse(decryptSensitive(row.config_enc) || '{}');
      const token = String(cfg.apiKey || cfg.token || cfg.accessToken || '').trim();
      const phoneNumberId = String(cfg.phoneNumberId || cfg.endpointOrSender || '').trim();
      if (token && phoneNumberId && !phoneNumberId.includes('http')) {
        return { id: row.id, token, phoneNumberId };
      }
    } catch {
      // ignore malformed encrypted config
    }
  }

  const envToken = String(process.env.WHATSAPP_API_TOKEN || '').trim();
  const envPhoneId = String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  if (envToken && envPhoneId) {
    return { token: envToken, phoneNumberId: envPhoneId };
  }

  return null;
}

function resolveRichAutomateCandidate(firmId: string): RichAutomateCandidate | null {
  const rows = resolveScopedIntegrationKeyRows(firmId, 'RichAutomate', { excludeStatus: 'Error' });

  for (const row of rows) {
    try {
      const cfg = JSON.parse(decryptSensitive(row.config_enc) || '{}');
      const apiKey = String(cfg.apiKey || cfg.token || '').trim();
      const senderId = String(cfg.senderId || cfg.instanceId || cfg.phoneNumberId || cfg.endpointOrSender || '').trim();
      const rawUrl = String(cfg.baseUrl || cfg.endpoint || '').trim();
      if (apiKey) {
        const baseUrl = normalizeSafeHttpsUrl(rawUrl, DEFAULT_RICHAUTOMATE_BASE_URL);
        return { id: row.id, apiKey, senderId, baseUrl };
      }
    } catch {
      // ignore malformed encrypted config
    }
  }

  const envKey = String(process.env.RICHAUTOMATE_API_KEY || '').trim();
  if (envKey) {
    const envSender = String(process.env.RICHAUTOMATE_SENDER_ID || '').trim();
    const baseUrl = normalizeSafeHttpsUrl(process.env.RICHAUTOMATE_BASE_URL, DEFAULT_RICHAUTOMATE_BASE_URL);
    return { apiKey: envKey, senderId: envSender, baseUrl };
  }

  return null;
}

export function hasRichAutomateConfigured(firmId: string): boolean {
  return Boolean(resolveRichAutomateCandidate(firmId));
}

export function hasWhatsAppApiConfigured(firmId: string): boolean {
  return Boolean(resolveWhatsAppCandidate(firmId));
}

export async function dispatchViaRichAutomate(opts: {
  firmId: string;
  toPhone: string;
  messageText: string;
  idempotencyKey?: string;
}): Promise<WhatsAppSendResult> {
  const digits = normalizeWhatsAppDigits(opts.toPhone);
  const whatsappUrl = buildWhatsAppWebUrl(opts.toPhone, opts.messageText);

  if (!digits) {
    return {
      sent: false,
      mode: 'web',
      provider: 'RichAutomate API',
      toPhone: '',
      whatsappUrl,
      messageText: opts.messageText,
      apiError: 'No valid client WhatsApp or mobile number found.',
    };
  }

  const candidate = resolveRichAutomateCandidate(opts.firmId);
  if (!candidate) {
    return {
      sent: false,
      mode: 'web',
      provider: 'RichAutomate API',
      toPhone: digits,
      whatsappUrl,
      messageText: opts.messageText,
      apiError: 'RichAutomate API key is not configured for this firm.',
    };
  }

  const sendUrl = candidate.baseUrl.endsWith('/send-message')
    ? candidate.baseUrl
    : `${candidate.baseUrl}/send-message`;

  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${candidate.apiKey}`,
      'Content-Type': 'application/json',
    };
    if (opts.idempotencyKey) {
      headers['Idempotency-Key'] = opts.idempotencyKey;
    }

    const resp = await fetch(sendUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        phone: digits,
        type: 'text',
        message: opts.messageText,
        text: opts.messageText,
        ...(candidate.senderId ? { sender_id: candidate.senderId, instance_id: candidate.senderId } : {}),
      }),
    });

    const data = (await resp.json().catch(() => ({}))) as any;
    const msgId = data?.message_id || data?.messageId || data?.id || data?.data?.message_id || data?.messages?.[0]?.id;
    const explicitFailure = data?.success === false || data?.status === 'failed' || Boolean(data?.error);

    if (resp.ok && !explicitFailure) {
      if (candidate.id) {
        db.prepare("UPDATE integration_keys SET status = 'Connected', last_error = '', last_tested_at = datetime('now') WHERE id = ?").run(
          candidate.id
        );
      }
      return {
        sent: true,
        mode: 'api',
        provider: 'RichAutomate API',
        toPhone: digits,
        messageId: msgId ? String(msgId) : `ra_${Date.now()}`,
        whatsappUrl,
        messageText: opts.messageText,
      };
    }

    const errMsg = String(data?.error?.message || data?.error || data?.message || `RichAutomate HTTP ${resp.status}`);
    return {
      sent: false,
      mode: 'web',
      provider: 'RichAutomate API',
      toPhone: digits,
      whatsappUrl,
      messageText: opts.messageText,
      apiError: errMsg,
    };
  } catch (err: any) {
    return {
      sent: false,
      mode: 'web',
      provider: 'RichAutomate API',
      toPhone: digits,
      whatsappUrl,
      messageText: opts.messageText,
      apiError: err?.message || 'RichAutomate API unreachable',
    };
  }
}

export async function dispatchWhatsAppMessage(opts: {
  firmId: string;
  toPhone: string;
  messageText: string;
}): Promise<WhatsAppSendResult> {
  const digits = normalizeWhatsAppDigits(opts.toPhone);
  const whatsappUrl = buildWhatsAppWebUrl(opts.toPhone, opts.messageText);

  if (!digits) {
    return {
      sent: false,
      mode: 'web',
      provider: 'WhatsApp Web',
      toPhone: '',
      whatsappUrl,
      messageText: opts.messageText,
      apiError: 'No valid client WhatsApp or mobile number found.',
    };
  }

  const candidate = resolveWhatsAppCandidate(opts.firmId);
  if (!candidate) {
    return {
      sent: false,
      mode: 'web',
      provider: 'WhatsApp Web Fallback',
      toPhone: digits,
      whatsappUrl,
      messageText: opts.messageText,
    };
  }

  try {
    const resp = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(candidate.phoneNumberId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${candidate.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: digits,
        type: 'text',
        text: { preview_url: false, body: opts.messageText },
      }),
    });

    const data = (await resp.json().catch(() => ({}))) as any;
    const msgId = data?.messages?.[0]?.id;
    if (resp.ok && msgId) {
      if (candidate.id) {
        db.prepare("UPDATE integration_keys SET status = 'Connected', last_error = '', last_tested_at = datetime('now') WHERE id = ?").run(
          candidate.id
        );
      }
      return {
        sent: true,
        mode: 'api',
        provider: 'WhatsApp Cloud API',
        toPhone: digits,
        messageId: String(msgId),
        whatsappUrl,
        messageText: opts.messageText,
      };
    }

    const errMsg = String(data?.error?.message || `WhatsApp API HTTP ${resp.status}`);
    return {
      sent: false,
      mode: 'web',
      provider: 'WhatsApp Web Fallback',
      toPhone: digits,
      whatsappUrl,
      messageText: opts.messageText,
      apiError: errMsg,
    };
  } catch (err: any) {
    return {
      sent: false,
      mode: 'web',
      provider: 'WhatsApp Web Fallback',
      toPhone: digits,
      whatsappUrl,
      messageText: opts.messageText,
      apiError: err?.message || 'WhatsApp API unreachable',
    };
  }
}

/**
 * Primary + Fallback orchestrator for Bulk WhatsApp messages:
 * 1. Only paid firms are permitted to send bulk WhatsApp messages.
 * 2. Primary engine: RichAutomate API while the firm has remaining allowance within its 90 free messages once.
 * 3. Once 90 free messages are exhausted (or if RichAutomate is unavailable), routes through WhatsApp Cloud API.
 */
export async function dispatchBulkWhatsAppMessage(opts: {
  firmId: string;
  toPhone: string;
  messageText: string;
  idempotencyKey?: string;
}): Promise<WhatsAppSendResult> {
  const quota = getFirmPlanAndWhatsAppQuota(opts.firmId);
  if (!quota.isPaid) {
    return {
      sent: false,
      mode: 'web',
      provider: 'Paid Plan Required',
      toPhone: normalizeWhatsAppDigits(opts.toPhone),
      whatsappUrl: buildWhatsAppWebUrl(opts.toPhone, opts.messageText),
      messageText: opts.messageText,
      apiError: 'WhatsApp bulk messaging is only available for paid users.',
    };
  }

  if (quota.freeRemaining > 0 && hasRichAutomateConfigured(opts.firmId)) {
    const richRes = await dispatchViaRichAutomate(opts);
    if (richRes.sent) {
      const consumed = incrementFirmWhatsAppFreeUsage(opts.firmId);
      return { ...richRes, usedFreeQuota: consumed };
    }
    // If RichAutomate failed for this message, fail over cleanly to WhatsApp Cloud API
    const waFallback = await dispatchWhatsAppMessage({
      firmId: opts.firmId,
      toPhone: opts.toPhone,
      messageText: opts.messageText,
    });
    if (waFallback.sent) return waFallback;
    return {
      ...waFallback,
      apiError: waFallback.apiError || richRes.apiError,
    };
  }

  return dispatchWhatsAppMessage({
    firmId: opts.firmId,
    toPhone: opts.toPhone,
    messageText: opts.messageText,
  });
}
