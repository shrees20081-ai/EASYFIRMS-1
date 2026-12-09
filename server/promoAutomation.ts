import { db, uid } from './db';
import { escapeHtml, isBrevoConfigured, sendEmailViaBrevo } from './brevoMailer';
import { getFirmPlanAndWhatsAppQuota } from './integrationResolver';
import {
  dispatchBulkWhatsAppMessage,
  hasRichAutomateConfigured,
  hasWhatsAppApiConfigured,
} from './whatsappMessenger';

export type PromoSegment = 'all' | 'free_trial' | 'paid' | 'expiring_trial';
export type PromoChannel = 'Email' | 'WhatsApp' | 'Both';
export type PromoTriggerType = 'on_signup' | 'recurring' | 'manual';

export interface PromoTarget {
  firm_id: string;
  firm_name: string;
  firm_type: string;
  city: string;
  plan_code: string;
  plan_name: string;
  is_paid: boolean;
  is_expiring_trial: boolean;
  days_remaining: number | null;
  trial_ends_at: string;
  registered_at: string;
  owner_user_id: string;
  owner_name: string;
  owner_email: string;
  owner_mobile: string;
}

const PLAN_NAMES: Record<string, string> = {
  free_trial: '7-Day Free Trial',
  starter_annual: 'Starter Practice',
  growth_annual: 'Growth Firm',
  enterprise_annual: 'Scale Practice',
};

export function resolveSuperAdminFirmId(): string {
  const demo = db.prepare("SELECT id FROM firms WHERE id = 'firm_demo_shree'").get() as { id: string } | undefined;
  if (demo) return demo.id;
  const hq = db.prepare("SELECT id FROM firms WHERE lower(email) = 'admin@easyfirms.in' LIMIT 1").get() as
    | { id: string }
    | undefined;
  if (hq) return hq.id;
  const first = db.prepare('SELECT id FROM firms ORDER BY created_at ASC LIMIT 1').get() as { id: string } | undefined;
  return first?.id || '';
}

function normalizeSafeCtaUrl(rawUrl?: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '/checkout';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // fallback to safe relative route
  }
  return '/checkout';
}

export function listWebsiteSignupTargets(options?: {
  segment?: string;
  search?: string;
  expiringWithinDays?: number;
  firmId?: string;
}): PromoTarget[] {
  const segment = (String(options?.segment || 'all').toLowerCase() as PromoSegment) || 'all';
  const search = String(options?.search || '').trim().toLowerCase();
  const expiringWindowDays = Math.max(0, Math.min(30, Number(options?.expiringWithinDays ?? 3) || 3));
  const specificFirmId = String(options?.firmId || '').trim();

  const rows = db
    .prepare(
      `SELECT f.id as firm_id, f.name as firm_name, f.firm_type, f.city, f.phone as firm_phone, f.email as firm_email,
              f.plan_code, f.trial_ends_at, f.created_at as registered_at,
              owner.id as owner_user_id, owner.full_name as owner_name,
              owner.email as owner_email, owner.mobile as owner_mobile
       FROM firms f
       LEFT JOIN users owner ON owner.id = (
         SELECT u.id FROM firm_memberships fm
         JOIN users u ON u.id = fm.user_id
         WHERE fm.firm_id = f.id AND lower(u.email) != 'admin@easyfirms.in'
         ORDER BY CASE fm.role WHEN 'Admin' THEN 0 WHEN 'Manager' THEN 1 ELSE 2 END, fm.created_at ASC
         LIMIT 1
       )
       WHERE (? = '' OR f.id = ?)
       ORDER BY f.created_at DESC`
    )
    .all(specificFirmId, specificFirmId) as any[];

  const nowMs = Date.now();
  const mapped: PromoTarget[] = rows.map((r) => {
    const planCode = String(r.plan_code || 'free_trial').trim() || 'free_trial';
    const isPaid = planCode !== 'free_trial';
    const trialEndsAt = String(r.trial_ends_at || '').trim();
    let daysRemaining: number | null = null;
    if (trialEndsAt) {
      const endMs = Date.parse(trialEndsAt);
      if (!Number.isNaN(endMs)) {
        daysRemaining = Math.ceil((endMs - nowMs) / 86400000);
      }
    }
    const isExpiringTrial =
      !isPaid && (daysRemaining === null || (daysRemaining <= expiringWindowDays && daysRemaining >= -7));

    return {
      firm_id: r.firm_id,
      firm_name: r.firm_name || 'Practice Firm',
      firm_type: r.firm_type || 'Chartered Accountants',
      city: r.city || '',
      plan_code: planCode,
      plan_name: PLAN_NAMES[planCode] || planCode,
      is_paid: isPaid,
      is_expiring_trial: isExpiringTrial,
      days_remaining: daysRemaining,
      trial_ends_at: trialEndsAt,
      registered_at: r.registered_at || '',
      owner_user_id: r.owner_user_id || '',
      owner_name: r.owner_name || r.firm_name || 'Practice Owner',
      owner_email: String(r.owner_email || r.firm_email || '').trim(),
      owner_mobile: String(r.owner_mobile || r.firm_phone || '').trim(),
    };
  });

  return mapped.filter((t) => {
    if (segment === 'free_trial' && t.is_paid) return false;
    if (segment === 'paid' && !t.is_paid) return false;
    if (segment === 'expiring_trial' && !t.is_expiring_trial) return false;
    if (search) {
      const hay = `${t.firm_name} ${t.owner_name} ${t.owner_email} ${t.owner_mobile} ${t.city} ${t.plan_name}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });
}

export function interpolatePromoText(raw: string, target: PromoTarget, appOrigin = ''): string {
  const upgradeUrl = appOrigin ? `${appOrigin.replace(/\/+$/, '')}/checkout` : 'https://easyfirms.in/checkout';
  return String(raw || '')
    .replace(/\{\{\s*OwnerName\s*\}\}/gi, target.owner_name || 'Practice Partner')
    .replace(/\{\{\s*FirmName\s*\}\}/gi, target.firm_name || 'Your Practice')
    .replace(/\{\{\s*PlanName\s*\}\}/gi, target.plan_name || 'Starter Practice')
    .replace(/\{\{\s*PlanStatus\s*\}\}/gi, target.is_paid ? 'Paid Subscriber' : 'Free Trial')
    .replace(/\{\{\s*TrialEndsAt\s*\}\}/gi, target.trial_ends_at || 'Soon')
    .replace(/\{\{\s*City\s*\}\}/gi, target.city || 'India')
    .replace(/\{\{\s*UpgradeLink\s*\}\}/gi, upgradeUrl);
}

export function renderPromotionalEmail(opts: {
  recipientName: string;
  firmName: string;
  headline: string;
  bodyText: string;
  ctaLabel?: string;
  ctaUrl?: string;
  planBadge: string;
}): { html: string; text: string } {
  const safeName = escapeHtml(opts.recipientName || 'Practice Partner');
  const safeFirm = escapeHtml(opts.firmName || 'EASYFIRMS Practice');
  const safeHeadline = escapeHtml(opts.headline || 'Grow Your CA Practice with EASYFIRMS');
  const safeBodyHtml = escapeHtml(opts.bodyText).replace(/\n/g, '<br />');
  const safeBadge = escapeHtml(opts.planBadge || 'Practice Growth Update');
  const safeCtaLabel = escapeHtml(opts.ctaLabel || 'View Plans & Upgrade');
  const safeCtaUrl = escapeHtml(normalizeSafeCtaUrl(opts.ctaUrl));

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F1F5F9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;background-color:#FFFFFF;border:1px solid #CBD5E1;border-radius:14px;overflow:hidden;">
          <tr><td style="height:4px;background-color:#1D4ED8;font-size:0;line-height:0;">&nbsp;</td></tr>
          <tr>
            <td style="padding:22px 28px;border-bottom:1px solid #E2E8F0;">
              <div style="font-size:17px;font-weight:800;color:#0F172A;">EASYFIRMS</div>
              <div style="font-size:11px;color:#64748B;margin-top:3px;">${safeBadge} &middot; ${safeFirm}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 28px;">
              <h1 style="margin:0 0 12px 0;font-size:20px;line-height:1.35;font-weight:700;color:#0F172A;">${safeHeadline}</h1>
              <p style="margin:0 0 12px 0;font-size:13px;color:#475569;">Hello ${safeName},</p>
              <div style="font-size:14px;line-height:1.65;color:#334155;">${safeBodyHtml}</div>
              ${
                opts.ctaLabel
                  ? `<div style="margin-top:24px;">
                      <a href="${safeCtaUrl}" style="display:inline-block;padding:11px 22px;background-color:#1D4ED8;color:#FFFFFF;text-decoration:none;border-radius:8px;font-size:13px;font-weight:600;">${safeCtaLabel}</a>
                    </div>`
                  : ''
              }
            </td>
          </tr>
          <tr>
            <td style="padding:14px 28px;background-color:#F8FAFC;border-top:1px solid #E2E8F0;font-size:11px;color:#64748B;">
              EASYFIRMS Practice Suite &middot; Automated Outreach via SuperAdmin Console
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = `${opts.headline}\n\nHello ${opts.recipientName},\n\n${opts.bodyText}\n\n${opts.ctaLabel ? `${opts.ctaLabel}: ${normalizeSafeCtaUrl(opts.ctaUrl)}` : ''}`;
  return { html, text };
}

function hasRecentDelivery(ruleId: string, targetFirmId: string, channel: string, cooldownHours: number): boolean {
  if (!ruleId || cooldownHours <= 0) return false;
  const row = db
    .prepare(
      `SELECT id FROM promo_delivery_logs
       WHERE rule_id = ?
         AND target_firm_id = ?
         AND channel = ?
         AND status IN ('Sent', 'Sent (Sandbox)')
         AND created_at >= datetime('now', ?)`
    )
    .get(ruleId, targetFirmId, channel, `-${Math.max(1, Math.round(cooldownHours))} hours`);
  return Boolean(row);
}

function recordPromoLog(entry: {
  ruleId?: string;
  ruleName: string;
  templateId?: string;
  target: PromoTarget;
  channel: 'Email' | 'WhatsApp';
  deliveryProvider: string;
  providerMessageId: string;
  status: string;
  errorMessage: string;
  dispatchSource: string;
}) {
  db.prepare(
    `INSERT INTO promo_delivery_logs
       (id, rule_id, rule_name, template_id, target_firm_id, target_firm_name, target_user_id, recipient_name,
        recipient_email, recipient_mobile, channel, delivery_provider, provider_message_id, status, error_message, dispatch_source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    uid('plog'),
    entry.ruleId || '',
    entry.ruleName,
    entry.templateId || '',
    entry.target.firm_id,
    entry.target.firm_name,
    entry.target.owner_user_id || '',
    entry.target.owner_name,
    entry.target.owner_email,
    entry.target.owner_mobile,
    entry.channel,
    entry.deliveryProvider,
    entry.providerMessageId,
    entry.status,
    entry.errorMessage,
    entry.dispatchSource
  );
}

export async function dispatchPromoToTargets(opts: {
  targets: PromoTarget[];
  channel: PromoChannel;
  ruleId?: string;
  ruleName: string;
  templateId?: string;
  subject: string;
  headline: string;
  ctaLabel?: string;
  ctaUrl?: string;
  emailBody: string;
  whatsappBody: string;
  dispatchSource: 'manual' | 'on_signup' | 'recurring';
  respectCooldown?: boolean;
  cooldownHours?: number;
  appOrigin?: string;
}): Promise<{
  sentCount: number;
  failedCount: number;
  skippedCooldownCount: number;
  emailEngineReady: boolean;
  whatsAppEngineReady: boolean;
}> {
  const superAdminFirmId = resolveSuperAdminFirmId();
  const brevoReady = isBrevoConfigured(superAdminFirmId);
  const waReady = hasRichAutomateConfigured(superAdminFirmId) || hasWhatsAppApiConfigured(superAdminFirmId);

  let sentCount = 0;
  let failedCount = 0;
  let skippedCooldownCount = 0;

  const sendEmail = opts.channel === 'Email' || opts.channel === 'Both';
  const sendWa = opts.channel === 'WhatsApp' || opts.channel === 'Both';

  for (const target of opts.targets) {
    if (sendEmail) {
      if (opts.respectCooldown && opts.ruleId && hasRecentDelivery(opts.ruleId, target.firm_id, 'Email', opts.cooldownHours || 72)) {
        skippedCooldownCount++;
      } else if (!target.owner_email) {
        failedCount++;
        recordPromoLog({
          ruleId: opts.ruleId,
          ruleName: opts.ruleName,
          templateId: opts.templateId,
          target,
          channel: 'Email',
          deliveryProvider: brevoReady ? 'Brevo API / SMTP' : 'Sandbox Preview',
          providerMessageId: '',
          status: 'Failed',
          errorMessage: 'No registered owner email address',
          dispatchSource: opts.dispatchSource,
        });
      } else {
        const renderedSubject = interpolatePromoText(opts.subject || 'EASYFIRMS Practice Update', target, opts.appOrigin);
        const renderedHeadline = interpolatePromoText(opts.headline || renderedSubject, target, opts.appOrigin);
        const renderedBody = interpolatePromoText(opts.emailBody, target, opts.appOrigin);
        const emailPayload = renderPromotionalEmail({
          recipientName: target.owner_name,
          firmName: target.firm_name,
          headline: renderedHeadline,
          bodyText: renderedBody,
          ctaLabel: opts.ctaLabel,
          ctaUrl: opts.ctaUrl,
          planBadge: target.plan_name,
        });

        if (brevoReady) {
          const emailRes = await sendEmailViaBrevo({
            firmId: superAdminFirmId,
            to: target.owner_email,
            subject: renderedSubject,
            html: emailPayload.html,
            text: emailPayload.text,
            idempotencyKey: `promo-mail-${opts.ruleId || 'manual'}-${target.firm_id}-${Date.now()}`,
          });
          if (emailRes.sent) {
            sentCount++;
            recordPromoLog({
              ruleId: opts.ruleId,
              ruleName: opts.ruleName,
              templateId: opts.templateId,
              target,
              channel: 'Email',
              deliveryProvider: emailRes.provider,
              providerMessageId: emailRes.messageId || '',
              status: 'Sent',
              errorMessage: '',
              dispatchSource: opts.dispatchSource,
            });
          } else {
            failedCount++;
            recordPromoLog({
              ruleId: opts.ruleId,
              ruleName: opts.ruleName,
              templateId: opts.templateId,
              target,
              channel: 'Email',
              deliveryProvider: emailRes.provider,
              providerMessageId: '',
              status: 'Failed',
              errorMessage: emailRes.error || 'Email delivery failed',
              dispatchSource: opts.dispatchSource,
            });
          }
        } else {
          sentCount++;
          recordPromoLog({
            ruleId: opts.ruleId,
            ruleName: opts.ruleName,
            templateId: opts.templateId,
            target,
            channel: 'Email',
            deliveryProvider: 'Sandbox Preview (Add Brevo Key)',
            providerMessageId: `sbx_${uid('')}`,
            status: 'Sent (Sandbox)',
            errorMessage: '',
            dispatchSource: opts.dispatchSource,
          });
        }
      }
    }

    if (sendWa) {
      if (opts.respectCooldown && opts.ruleId && hasRecentDelivery(opts.ruleId, target.firm_id, 'WhatsApp', opts.cooldownHours || 72)) {
        skippedCooldownCount++;
      } else if (!target.owner_mobile) {
        failedCount++;
        recordPromoLog({
          ruleId: opts.ruleId,
          ruleName: opts.ruleName,
          templateId: opts.templateId,
          target,
          channel: 'WhatsApp',
          deliveryProvider: waReady ? 'RichAutomate / WhatsApp API' : 'WhatsApp Sandbox',
          providerMessageId: '',
          status: 'Failed',
          errorMessage: 'No registered mobile/WhatsApp number',
          dispatchSource: opts.dispatchSource,
        });
      } else {
        const renderedWa = interpolatePromoText(opts.whatsappBody || opts.emailBody, target, opts.appOrigin);
        if (waReady) {
          const waRes = await dispatchBulkWhatsAppMessage({
            firmId: superAdminFirmId,
            toPhone: target.owner_mobile,
            messageText: renderedWa,
            idempotencyKey: `promo-wa-${opts.ruleId || 'manual'}-${target.firm_id}-${Date.now()}`,
          });
          if (waRes.sent) {
            sentCount++;
            recordPromoLog({
              ruleId: opts.ruleId,
              ruleName: opts.ruleName,
              templateId: opts.templateId,
              target,
              channel: 'WhatsApp',
              deliveryProvider: waRes.provider,
              providerMessageId: waRes.messageId || '',
              status: 'Sent',
              errorMessage: '',
              dispatchSource: opts.dispatchSource,
            });
          } else {
            failedCount++;
            recordPromoLog({
              ruleId: opts.ruleId,
              ruleName: opts.ruleName,
              templateId: opts.templateId,
              target,
              channel: 'WhatsApp',
              deliveryProvider: waRes.provider,
              providerMessageId: '',
              status: 'Failed',
              errorMessage: waRes.apiError || 'WhatsApp dispatch failed',
              dispatchSource: opts.dispatchSource,
            });
          }
        } else {
          sentCount++;
          recordPromoLog({
            ruleId: opts.ruleId,
            ruleName: opts.ruleName,
            templateId: opts.templateId,
            target,
            channel: 'WhatsApp',
            deliveryProvider: 'Sandbox Preview (Add RichAutomate / WA Key)',
            providerMessageId: `sbx_${uid('')}`,
            status: 'Sent (Sandbox)',
            errorMessage: '',
            dispatchSource: opts.dispatchSource,
          });
        }
      }
    }
  }

  return {
    sentCount,
    failedCount,
    skippedCooldownCount,
    emailEngineReady: brevoReady,
    whatsAppEngineReady: waReady,
  };
}

export async function executePromoAutomationRule(
  ruleId: string,
  options?: { dispatchSource?: 'manual' | 'on_signup' | 'recurring'; firmId?: string; respectCooldown?: boolean; appOrigin?: string }
) {
  const rule = db
    .prepare(
      `SELECT r.*, t.name as template_name, t.subject as tpl_subject, t.headline as tpl_headline,
              t.cta_label as tpl_cta_label, t.cta_url as tpl_cta_url,
              t.email_body as tpl_email_body, t.whatsapp_body as tpl_whatsapp_body
       FROM promo_automation_rules r
       LEFT JOIN promo_templates t ON t.id = r.template_id
       WHERE r.id = ?`
    )
    .get(ruleId) as any;

  if (!rule) {
    throw new Error('Promotional automation rule not found');
  }

  const targets = listWebsiteSignupTargets({
    segment: rule.target_segment || 'all',
    expiringWithinDays: Number(rule.expiring_within_days || 3),
    firmId: options?.firmId,
  });

  const dispatchSource = options?.dispatchSource || 'manual';
  const result = await dispatchPromoToTargets({
    targets,
    channel: (rule.channel || 'Both') as PromoChannel,
    ruleId: rule.id,
    ruleName: rule.name,
    templateId: rule.template_id || '',
    subject: rule.tpl_subject || `${rule.name} · EASYFIRMS`,
    headline: rule.tpl_headline || rule.name,
    ctaLabel: rule.tpl_cta_label || 'Explore EASYFIRMS Plans',
    ctaUrl: rule.tpl_cta_url || '/checkout',
    emailBody:
      rule.tpl_email_body ||
      'Hello {{OwnerName}}, welcome {{FirmName}} on {{PlanName}}. Unlock automated GST, ITR & WhatsApp client reminders for your practice.',
    whatsappBody:
      rule.tpl_whatsapp_body ||
      'Hello {{OwnerName}}, your EASYFIRMS practice {{FirmName}} ({{PlanName}}) is ready. Upgrade anytime at {{UpgradeLink}}.',
    dispatchSource,
    respectCooldown: options?.respectCooldown ?? dispatchSource !== 'manual',
    cooldownHours: Number(rule.cooldown_hours || 72),
    appOrigin: options?.appOrigin,
  });

  db.prepare("UPDATE promo_automation_rules SET last_run_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(
    rule.id
  );

  return {
    ruleId: rule.id,
    ruleName: rule.name,
    matchedTargets: targets.length,
    ...result,
  };
}

export async function runSignupPromotionalAutomations(newFirmId: string) {
  if (!newFirmId) return;
  const rules = db
    .prepare("SELECT id FROM promo_automation_rules WHERE is_active = 1 AND trigger_type = 'on_signup'")
    .all() as Array<{ id: string }>;

  for (const r of rules) {
    try {
      await executePromoAutomationRule(r.id, {
        dispatchSource: 'on_signup',
        firmId: newFirmId,
        respectCooldown: true,
      });
    } catch {
      // keep user registration flow resilient even if external promo providers fail
    }
  }
}

export function getSuperAdminPromoEngineStatus() {
  const superAdminFirmId = resolveSuperAdminFirmId();
  const quota = getFirmPlanAndWhatsAppQuota(superAdminFirmId);
  return {
    superAdminFirmId,
    planCode: quota.planCode,
    planName: PLAN_NAMES[quota.planCode] || quota.planCode,
    isPaid: quota.isPaid,
    freeUsed: quota.freeUsed,
    freeLimit: quota.freeLimit,
    freeRemaining: quota.freeRemaining,
    brevoReady: isBrevoConfigured(superAdminFirmId),
    richAutomateReady: hasRichAutomateConfigured(superAdminFirmId),
    whatsappApiReady: hasWhatsAppApiConfigured(superAdminFirmId),
  };
}

let promoSchedulerTimer: ReturnType<typeof setInterval> | null = null;
let promoSchedulerRunning = false;

export async function runDueRecurringPromoRules() {
  if (promoSchedulerRunning) return;
  promoSchedulerRunning = true;
  try {
    const dueRules = db
      .prepare(
        `SELECT id FROM promo_automation_rules
         WHERE is_active = 1
           AND trigger_type = 'recurring'
           AND (
             last_run_at = ''
             OR last_run_at IS NULL
             OR datetime(last_run_at, '+' || MAX(1, interval_hours) || ' hours') <= datetime('now')
           )`
      )
      .all() as Array<{ id: string }>;

    for (const rule of dueRules) {
      await executePromoAutomationRule(rule.id, {
        dispatchSource: 'recurring',
        respectCooldown: true,
      });
    }
  } catch {
    // non-fatal background tick
  } finally {
    promoSchedulerRunning = false;
  }
}

export function startPromoAutomationScheduler() {
  if (promoSchedulerTimer) return;
  // Poll every 60 seconds for due recurring promotional automation rules
  promoSchedulerTimer = setInterval(() => {
    void runDueRecurringPromoRules();
  }, 60_000);
  promoSchedulerTimer.unref?.();
}

export function stopPromoAutomationScheduler() {
  if (promoSchedulerTimer) {
    clearInterval(promoSchedulerTimer);
    promoSchedulerTimer = null;
  }
}
