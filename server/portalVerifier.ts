import zlib from 'zlib';
import { triggerSuccessorForTask } from './complianceEngine';
import { decryptSensitive } from './crypto';
import { db, uid } from './db';
import { resolveScopedIntegrationKeyRows } from './integrationResolver';
import { logActivity } from './middleware';
import {
  buildCloudflareR2Endpoint,
  DEFAULT_TRIGIS_ENDPOINT,
  getEnvCloudflareR2Config,
  getEnvTrigisConfig,
  getVaultObject,
  normalizeBaseEndpointForBucket,
  type S3AddressingStyle,
  type S3StorageConfig,
} from './trigisVault';

export type PortalKind = 'gst' | 'income_tax' | 'tds' | 'mca' | 'other' | 'none';

let portalWsBroadcaster: (firmId: string, event: string, payload: unknown) => void = () => {};
export function setPortalVerifierWsBroadcaster(fn: (firmId: string, event: string, payload: unknown) => void) {
  portalWsBroadcaster = fn;
}

export function isValidGstin(gstin: string): boolean {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(gstin || '').trim().toUpperCase());
}

export function isValidPan(pan: string): boolean {
  return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(pan || '').trim().toUpperCase());
}

const ALLOWED_PORTAL_API_HOSTS = [
  'gst.gov.in',
  'services.gst.gov.in',
  'api.gst.gov.in',
  'incometax.gov.in',
  'eportal.incometax.gov.in',
  'tdscpc.gov.in',
  'mca.gov.in',
  'www.mca.gov.in',
  'apisetu.gov.in',
  'mastergst.com',
  'api.mastergst.com',
  'cleartax.in',
  'api.cleartax.in',
  'sandbox.co.in',
  'api.sandbox.co.in',
  'adaequare.com',
  'gsp.adaequare.com',
];

const MONTHS_SHORT = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function isAllowedPortalApiUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) return false;
    return ALLOWED_PORTAL_API_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

export function normalizeIsoDate(raw: string | null | undefined): string {
  const s = String(raw || '').trim().replace(/,/g, '');
  if (!s) return '';

  let iso = '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    iso = s.slice(0, 10);
  } else {
    const dmy = s.match(/^(\d{1,2})[-/\s]([A-Za-z]{3,9}|\d{1,2})[-/\s](\d{4})$/);
    if (dmy) {
      const day = dmy[1].padStart(2, '0');
      const monthRaw = dmy[2].toLowerCase();
      let month = '';
      if (/^\d{1,2}$/.test(monthRaw)) {
        month = monthRaw.padStart(2, '0');
      } else {
        const mIdx = MONTHS_SHORT.indexOf(monthRaw.slice(0, 3));
        if (mIdx >= 0) month = String(mIdx + 1).padStart(2, '0');
      }
      if (month) {
        iso = `${dmy[3]}-${month}-${day}`;
      }
    } else {
      const mdy = s.match(/^([A-Za-z]{3,9})\s+(\d{1,2})\s+(\d{4})$/);
      if (mdy) {
        const mIdx = MONTHS_SHORT.indexOf(mdy[1].toLowerCase().slice(0, 3));
        if (mIdx >= 0) {
          iso = `${mdy[3]}-${String(mIdx + 1).padStart(2, '0')}-${mdy[2].padStart(2, '0')}`;
        }
      }
    }
  }
  if (!iso) return '';

  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso) {
    return '';
  }
  return iso;
}

/**
 * Computes the earliest plausible filing date for a task period so stale receipts
 * from unrelated prior years cannot accidentally mark a current compliance period Complete.
 */
export function estimateEarliestValidFilingDate(period: string, taskTitle = ''): string {
  const clean = String(period || '').trim();
  if (!clean) return '';

  // "AY 2026-27" or "AY 2025-26" -> Income Tax Assessment Year starts April 1 of first year
  const ayMatch = clean.match(/^AY\s*(\d{4})\s*-\s*(\d{2,4})$/i);
  if (ayMatch) {
    const ayStartYear = Number(ayMatch[1]);
    return `${ayStartYear}-04-01`;
  }

  // Explicit "FY 2025-26" -> Annual/ITR filings for FY 2025-26 begin next year (with 90d buffer)
  const explicitFyMatch = clean.match(/^FY\s*(\d{4})\s*-\s*(\d{2,4})$/i);
  if (explicitFyMatch) {
    const fyStartYear = Number(explicitFyMatch[1]);
    const isItrOrAnnual = /\b(itr|audit|mgt-7|aoc-4|gstr-9|form 8|form 11|dpt-3)\b/i.test(taskTitle);
    return isItrOrAnnual ? `${fyStartYear + 1}-01-01` : `${fyStartYear}-04-01`;
  }

  // Bare "2025-26" (ambiguous AY vs FY, e.g. ITR Audit 2025-26) -> allow filings from April 1 of start year
  const bareRangeMatch = clean.match(/^(\d{4})\s*-\s*(\d{2,4})$/);
  if (bareRangeMatch) {
    const startYear = Number(bareRangeMatch[1]);
    return `${startYear}-04-01`;
  }

  // Monthly: "Nov 2026" or "Dec 26" -> Earliest filing is 1st of that month
  const mMatch = clean.match(/^([A-Za-z]{3})\s+(\d{2,4})$/);
  if (mMatch) {
    const idx = MONTHS_SHORT.indexOf(mMatch[1].toLowerCase());
    if (idx >= 0) {
      const yNum = Number(mMatch[2]);
      const year = yNum < 100 ? 2000 + yNum : yNum;
      return `${year}-${String(idx + 1).padStart(2, '0')}-01`;
    }
  }

  // Quarterly: "Oct-Dec 2026" -> Earliest filing is 1st day of start month
  const qMatch = clean.match(/([A-Za-z]{3})-([A-Za-z]{3})\s+(\d{4})/);
  if (qMatch) {
    const idx = MONTHS_SHORT.indexOf(qMatch[1].toLowerCase());
    if (idx >= 0) {
      return `${qMatch[3]}-${String(idx + 1).padStart(2, '0')}-01`;
    }
  }

  return '';
}

export function determinePortalKind(taskTitle: string, categoryName: string, explicitKind?: string): PortalKind {
  if (
    explicitKind === 'gst' ||
    explicitKind === 'income_tax' ||
    explicitKind === 'tds' ||
    explicitKind === 'mca' ||
    explicitKind === 'other'
  ) {
    return explicitKind;
  }
  const title = (taskTitle || '').toLowerCase();
  const cat = (categoryName || '').toLowerCase();
  if (cat === 'gst' || /\b(gstr|cmp-08|iff|pmt-06|gst)\b/.test(title)) return 'gst';
  if (/\b(tds|tcs|24q|26q|27q|27eq)\b/.test(title)) return 'tds';
  if (cat === 'income tax' || /\b(itr|income tax|advance tax|sft)\b/.test(title)) return 'income_tax';
  if (cat === 'mca' || /\b(aoc-4|mgt-7|dpt-3|form 8|form 11|mca|roc)\b/.test(title)) return 'mca';
  return 'other';
}

export function getPortalMeta(portalKind: PortalKind): {
  portalUrl: string;
  portalLabel: string;
  eFilePathHint: string;
} {
  if (portalKind === 'gst') {
    return {
      portalUrl: 'https://services.gst.gov.in/services/login',
      portalLabel: 'GST Common Portal (gst.gov.in)',
      eFilePathHint: 'Services → Returns → Track Return Status / View Filed Returns',
    };
  }
  if (portalKind === 'income_tax') {
    return {
      portalUrl: 'https://www.incometax.gov.in/iec/foportal/login',
      portalLabel: 'Income Tax e-Filing Portal (incometax.gov.in)',
      eFilePathHint: 'e-File Tab → Income Tax Returns → View Filed Returns (check latest filing date or download ITR-V Receipt)',
    };
  }
  if (portalKind === 'tds') {
    return {
      portalUrl: 'https://www.incometax.gov.in/iec/foportal/login',
      portalLabel: 'Income Tax / TRACES Portal',
      eFilePathHint: 'e-File Tab → Income Tax Forms / TRACES Statement Status (check latest filing date)',
    };
  }
  if (portalKind === 'mca') {
    return {
      portalUrl: 'https://www.mca.gov.in/content/mca/global/en/foportal/fologin.html',
      portalLabel: 'MCA V3 Portal (mca.gov.in)',
      eFilePathHint: 'My Workspace → Track SRN / Transaction Status (check latest filing date)',
    };
  }
  if (portalKind === 'other') {
    return {
      portalUrl: 'https://www.incometax.gov.in/iec/foportal/login',
      portalLabel: 'Tax & Regulatory Compliance Portal',
      eFilePathHint: 'e-File / Filed Returns Tab → Check latest filing date or upload filing receipt',
    };
  }
  return { portalUrl: '', portalLabel: '', eFilePathHint: '' };
}

export interface ExtensionDeviceStatus {
  deviceId: string;
  deviceName: string;
  lastSeenAt: string;
  lastClaimedAt: string;
  online: boolean;
}

export interface ExtensionConnectionSummary {
  connected: boolean;
  lastSeenAt: string;
  activeDeviceCount: number;
  devices: ExtensionDeviceStatus[];
}

export function getExtensionConnectionSummary(firmId?: string): ExtensionConnectionSummary {
  const tokens = firmId
    ? (db
        .prepare(
          `SELECT id, last_seen_at, scope
           FROM extension_tokens
           WHERE (scope = 'global' OR firm_id = ?) AND (revoked_at = '' OR revoked_at IS NULL)`
        )
        .all(firmId) as Array<{ id: string; last_seen_at?: string; scope?: string }>)
    : (db
        .prepare(
          `SELECT id, last_seen_at, scope
           FROM extension_tokens
           WHERE scope = 'global' AND (revoked_at = '' OR revoked_at IS NULL)`
        )
        .all() as Array<{ id: string; last_seen_at?: string; scope?: string }>);

  const nowMs = Date.now();
  const ONLINE_WINDOW_MS = 3 * 60 * 1000;
  let lastSeenAt = '';

  for (const t of tokens) {
    if (t.last_seen_at && (!lastSeenAt || t.last_seen_at > lastSeenAt)) {
      lastSeenAt = t.last_seen_at;
    }
  }

  const tokenIds = tokens.map((t) => t.id);
  const devices: ExtensionDeviceStatus[] = [];

  if (tokenIds.length > 0) {
    const placeholders = tokenIds.map(() => '?').join(',');
    const deviceRows = db
      .prepare(
        `SELECT device_id, device_name, last_seen_at, last_claimed_at
         FROM extension_devices
         WHERE token_id IN (${placeholders})
         ORDER BY last_seen_at DESC
         LIMIT 50`
      )
      .all(...tokenIds) as Array<{
      device_id: string;
      device_name?: string;
      last_seen_at: string;
      last_claimed_at?: string;
    }>;

    for (const d of deviceRows) {
      if (d.last_seen_at && (!lastSeenAt || d.last_seen_at > lastSeenAt)) {
        lastSeenAt = d.last_seen_at;
      }
      const online = Boolean(d.last_seen_at && nowMs - new Date(d.last_seen_at).getTime() < ONLINE_WINDOW_MS);
      devices.push({
        deviceId: d.device_id,
        deviceName: d.device_name || 'Chrome Extension Browser',
        lastSeenAt: d.last_seen_at,
        lastClaimedAt: d.last_claimed_at || '',
        online,
      });
    }
  }

  const onlineDevices = devices.filter((d) => d.online);
  const tokenRecentlySeen = Boolean(lastSeenAt && nowMs - new Date(lastSeenAt).getTime() < ONLINE_WINDOW_MS);
  const activeDeviceCount = onlineDevices.length > 0 ? onlineDevices.length : tokenRecentlySeen ? 1 : 0;

  return {
    connected: activeDeviceCount > 0,
    lastSeenAt,
    activeDeviceCount,
    devices,
  };
}

export function resolveTaskVerificationRequirement(
  firmId: string,
  task: { title: string; task_type_id?: string | null; category_id?: string; category_name?: string }
): {
  required: boolean;
  portalKind: PortalKind;
  portalUrl: string;
  portalLabel: string;
  eFilePathHint: string;
  autoVerifyBackground: boolean;
  autoRevertUnverified: boolean;
  autoRecheckIntervalMins: number;
} {
  const settings = db
    .prepare(
      'SELECT verify_itr, verify_tds, verify_gst, auto_verify_background, auto_revert_unverified, auto_recheck_interval_mins, background_verification_activated FROM firm_settings WHERE firm_id = ?'
    )
    .get(firmId) as
    | {
        verify_itr?: number;
        verify_tds?: number;
        verify_gst?: number;
        auto_verify_background?: number;
        auto_revert_unverified?: number;
        auto_recheck_interval_mins?: number;
        background_verification_activated?: number;
      }
    | undefined;

  let categoryName = task.category_name || '';
  if (!categoryName && task.category_id) {
    const cat = db.prepare('SELECT name FROM task_categories WHERE id = ? AND firm_id = ?').get(task.category_id, firmId) as { name?: string } | undefined;
    categoryName = cat?.name || '';
  }

  let taskType: { require_portal_verification?: number; portal_kind?: string } | undefined;
  if (task.task_type_id) {
    taskType = db
      .prepare('SELECT require_portal_verification, portal_kind FROM task_types WHERE id = ? AND firm_id = ?')
      .get(task.task_type_id, firmId) as { require_portal_verification?: number; portal_kind?: string } | undefined;
  }

  const portalKind = determinePortalKind(task.title, categoryName, taskType?.portal_kind);
  const { portalUrl, portalLabel, eFilePathHint } = getPortalMeta(portalKind);

  const activated = Boolean(settings?.background_verification_activated);
  const required =
    activated &&
    (Boolean(taskType?.require_portal_verification) ||
      (portalKind === 'gst' && Boolean(settings?.verify_gst)) ||
      (portalKind === 'income_tax' && Boolean(settings?.verify_itr)) ||
      (portalKind === 'tds' && Boolean(settings?.verify_tds)));

  return {
    required: required && portalKind !== 'none',
    portalKind,
    portalUrl,
    portalLabel,
    eFilePathHint,
    autoVerifyBackground: activated && Boolean(settings?.auto_verify_background),
    autoRevertUnverified: activated && Boolean(settings?.auto_revert_unverified),
    autoRecheckIntervalMins: Number(settings?.auto_recheck_interval_mins ?? 30),
  };
}

export function extractClientPortalCredentials(
  encryptedLogins: string | null | undefined,
  portalKind: PortalKind,
  client: { pan?: string; tan?: string; gstin?: string }
): {
  username: string;
  password: string;
  taxId: string;
  taxIdLabel: string;
} {
  let dec: Record<string, string> = {};
  if (encryptedLogins) {
    try {
      dec = JSON.parse(decryptSensitive(encryptedLogins) || '{}');
    } catch {
      dec = {};
    }
  }

  const panUpper = String(client.pan || '').trim().toUpperCase();
  const tanUpper = String(client.tan || '').trim().toUpperCase();
  const gstinUpper = String(client.gstin || '').trim().toUpperCase();

  if (portalKind === 'gst') {
    return {
      username: dec.gstUsername || dec.gstUser || '',
      password: dec.gstPassword || dec.gstPass || '',
      taxId: gstinUpper,
      taxIdLabel: 'GSTIN',
    };
  }

  if (portalKind === 'tds') {
    return {
      username: dec.tracesUsername || dec.tracesUser || tanUpper || panUpper || '',
      password: dec.tracesPassword || dec.tracesPass || dec.itPassword || dec.itPass || '',
      taxId: tanUpper || panUpper,
      taxIdLabel: tanUpper ? 'TAN' : 'PAN',
    };
  }

  if (portalKind === 'mca') {
    return {
      username: dec.mcaV3User || dec.mcaV2User || panUpper || '',
      password: dec.mcaV3Pass || dec.mcaV2Pass || dec.itPassword || dec.itPass || '',
      taxId: panUpper,
      taxIdLabel: 'PAN',
    };
  }

  if (portalKind === 'other') {
    return {
      username: panUpper || dec.gstUsername || dec.gstUser || dec.mcaV3User || '',
      password: dec.itPassword || dec.itPass || dec.gstPassword || dec.gstPass || dec.mcaV3Pass || '',
      taxId: panUpper || gstinUpper,
      taxIdLabel: panUpper ? 'PAN' : 'Tax ID',
    };
  }

  // Income Tax / ITR always uses client PAN as portal username + saved IT Portal password
  return {
    username: panUpper || dec.itUsername || dec.itUser || '',
    password: dec.itPassword || dec.itPass || '',
    taxId: panUpper,
    taxIdLabel: 'PAN',
  };
}

/**
 * Pure Node PDF/JSON/Text extractor for ITR-V Acknowledgements, GST ARN receipts,
 * TRACES receipts, and MCA SRN challans without native binaries.
 */
export function extractTextFromProofBuffer(buffer: Buffer, fileName: string, mimeType = ''): string {
  const lowerName = (fileName || '').toLowerCase();
  const lowerMime = (mimeType || '').toLowerCase();

  // JSON return / filing receipt
  if (lowerName.endsWith('.json') || lowerMime.includes('json')) {
    try {
      const obj = JSON.parse(buffer.toString('utf8'));
      const flat: string[] = [];
      const walk = (val: unknown, key = '') => {
        if (val === null || val === undefined) return;
        if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
          flat.push(`${key}: ${String(val)}`);
        } else if (Array.isArray(val)) {
          val.slice(0, 50).forEach((item) => walk(item, key));
        } else if (typeof val === 'object') {
          Object.entries(val as Record<string, unknown>).forEach(([k, v]) => walk(v, k));
        }
      };
      walk(obj);
      return flat.join('\n');
    } catch {
      return buffer.toString('utf8');
    }
  }

  // PDF binary -> inflate FlateDecode streams and extract literal strings inside (...) and plain ASCII lines
  if (lowerName.endsWith('.pdf') || lowerMime.includes('pdf') || buffer.subarray(0, 4).toString('latin1') === '%PDF') {
    const latin = buffer.toString('latin1');
    const chunks: string[] = [];

    // Extract uncompressed parenthesized PDF text tokens and hex strings
    const extractPdfStrings = (src: string) => {
      const matches = src.matchAll(/\(([^()\\]{2,200}(?:\\.[^()\\]{0,200})*)\)/g);
      for (const m of matches) {
        const cleaned = m[1]
          .replace(/\\n/g, ' ')
          .replace(/\\r/g, ' ')
          .replace(/\\t/g, ' ')
          .replace(/\\([()\\])/g, '$1')
          .replace(/[^\x20-\x7E]/g, ' ')
          .trim();
        if (cleaned.length >= 2) chunks.push(cleaned);
      }
      // Decode hex-encoded PDF text tokens (e.g. <00490054...> UTF-16BE or <414243...> ASCII)
      const hexMatches = src.matchAll(/<([0-9A-Fa-f]{8,400})>/g);
      for (const hm of hexMatches) {
        const hex = hm[1];
        if (hex.length % 2 !== 0) continue;
        try {
          const bytes = Buffer.from(hex, 'hex');
          const hasNulls = bytes.length >= 4 && bytes[0] === 0 && bytes.some((b, i) => i % 2 === 0 && b === 0);
          let decoded = '';
          if (hasNulls) {
            for (let i = 0; i + 1 < bytes.length; i += 2) {
              const code = (bytes[i] << 8) | bytes[i + 1];
              if (code >= 0x20 && code <= 0x7e) decoded += String.fromCharCode(code);
            }
          } else {
            decoded = bytes.toString('latin1').replace(/[^\x20-\x7E]/g, ' ');
          }
          decoded = decoded.trim();
          if (decoded.length >= 4 && /[A-Za-z0-9]/.test(decoded)) chunks.push(decoded);
        } catch {
          // ignore malformed hex
        }
      }
      // Also capture plain readable ASCII blocks
      const asciiRuns = src.match(/[A-Za-z0-9:/.,\-\s]{6,}/g);
      if (asciiRuns) {
        for (const run of asciiRuns) {
          const t = run.trim();
          if (/[A-Za-z0-9]/.test(t)) chunks.push(t);
        }
      }
    };

    extractPdfStrings(latin);

    // Decompress FlateDecode / zlib streams inside PDF (bounded against deflate-bomb DoS)
    let pos = 0;
    let streamCount = 0;
    const MAX_STREAMS = 120;
    const MAX_INFLATE_BYTES = 4 * 1024 * 1024;
    while (pos < latin.length && streamCount < MAX_STREAMS) {
      const sIdx = latin.indexOf('stream', pos);
      if (sIdx === -1) break;
      streamCount += 1;
      let dataStart = sIdx + 6;
      if (latin[dataStart] === '\r' && latin[dataStart + 1] === '\n') dataStart += 2;
      else if (latin[dataStart] === '\n' || latin[dataStart] === '\r') dataStart += 1;

      const eIdx = latin.indexOf('endstream', dataStart);
      if (eIdx === -1) break;
      const rawStream = buffer.subarray(dataStart, eIdx);
      if (rawStream.length <= MAX_INFLATE_BYTES) {
        try {
          const inflated = zlib.inflateSync(rawStream, { maxOutputLength: MAX_INFLATE_BYTES });
          extractPdfStrings(inflated.toString('latin1'));
        } catch {
          try {
            const inflatedRaw = zlib.inflateRawSync(rawStream, { maxOutputLength: MAX_INFLATE_BYTES });
            extractPdfStrings(inflatedRaw.toString('latin1'));
          } catch {
            // Non-deflated stream (e.g. image/font) or oversize compressed stream
          }
        }
      }
      pos = eIdx + 9;
    }

    return chunks.join(' ');
  }

  return buffer.toString('utf8');
}

export interface ProofExtractionAnalysis {
  extractedTextSample: string;
  detectedTaxIds: string[];
  detectedPans: string[];
  detectedGstins: string[];
  detectedTans: string[];
  ackNo: string;
  filedDate: string;
  periodHints: string[];
  formHints: string[];
  identityMatch: 'matched' | 'mismatch' | 'unknown';
  identityDetail: string;
  isVerificationProofDoc?: boolean;
}

export function analyzePortalProofText(
  rawText: string,
  portalKind: PortalKind,
  client: { pan?: string; tan?: string; gstin?: string; name?: string },
  task: { title: string; period: string }
): ProofExtractionAnalysis {
  const text = String(rawText || '');
  const upper = text.toUpperCase();

  const gstinMatches = Array.from(new Set(upper.match(/\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g) || []));
  const panMatches = Array.from(new Set(upper.match(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/g) || []));
  const tanMatches = Array.from(new Set(upper.match(/\b[A-Z]{4}[0-9]{5}[A-Z]\b/g) || []));

  // Extract Ack / ARN / SRN prioritizing labeled fields
  let ackNo = '';
  const labeledAck = upper.match(
    /(?:ACKNOWLEDGEMENT\s*(?:NO\.?|NUMBER)|ACK\.?\s*(?:NO\.?|NUMBER)|ARN|SRN|TOKEN\s*(?:NO\.?|NUMBER)|PRN|RECEIPT\s*NO\.?)[\s:=\-#]*([A-Z0-9-]{8,28})/
  );
  if (labeledAck?.[1]) {
    ackNo = labeledAck[1];
  } else {
    const gstArn = upper.match(/\b[A-Z]{2}[0-9]{13}\b/);
    const itrAck15 = upper.match(/\b[0-9]{14,16}\b/);
    const mcaSrn = upper.match(/\b[A-Z]{1,2}[0-9]{7,8}\b/);
    ackNo = gstArn?.[0] || itrAck15?.[0] || (portalKind === 'mca' ? mcaSrn?.[0] || '' : '');
  }

  // Extract filing date prioritizing labeled filing date fields
  let filedDate = '';
  const labeledDate = text.match(
    /(?:Date\s*of\s*Filing|Filing\s*Date|Filed\s*On|Date\s*of\s*Submission|Submission\s*Date|ARN\s*Date|filingDt|DateOfFiling|dof|filedDate)[\s:=,\-"]*(\d{4}-\d{2}-\d{2}|\d{1,2}[-/\s](?:[A-Za-z]{3,9}|\d{1,2})[-/\s]\d{4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})/i
  );
  if (labeledDate?.[1]) {
    filedDate = normalizeIsoDate(labeledDate[1]);
  }
  if (!filedDate) {
    const genericDates =
      text.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}[-/](?:[A-Za-z]{3,9}|\d{1,2})[-/]\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})\b/g) || [];
    for (const candidate of genericDates) {
      const normalized = normalizeIsoDate(candidate);
      if (normalized && normalized >= '2018-01-01') {
        filedDate = normalized;
        break;
      }
    }
  }

  const periodHints = Array.from(new Set(upper.match(/\b(?:AY|FY)?\s*20\d{2}\s*-\s*\d{2,4}\b/g) || []));
  const formHints = Array.from(
    new Set(upper.match(/\b(?:ITR-[1-7U]|GSTR-?[134789]C?|CMP-08|PMT-06|IFF|24Q|26Q|27Q|27EQ|AOC-4|MGT-7|DPT-3|FORM\s*(?:8|11))\b/g) || [])
  );

  // Taxpayer identity validation against client record
  const clientPan = String(client.pan || '').trim().toUpperCase();
  const clientGstin = String(client.gstin || '').trim().toUpperCase();
  const clientTan = String(client.tan || '').trim().toUpperCase();

  let identityMatch: 'matched' | 'mismatch' | 'unknown' = 'unknown';
  let identityDetail = 'No taxpayer PAN/GSTIN found inside document to cross-verify.';

  if (portalKind === 'gst' && clientGstin) {
    if (gstinMatches.includes(clientGstin)) {
      identityMatch = 'matched';
      identityDetail = `GSTIN ${clientGstin} matches client profile.`;
    } else if (gstinMatches.length > 0) {
      identityMatch = 'mismatch';
      identityDetail = `GSTIN mismatch: receipt shows ${gstinMatches[0]}, expected ${clientGstin} (${client.name || 'client'}).`;
    }
  } else if (portalKind === 'tds' && (clientTan || clientPan)) {
    if ((clientTan && tanMatches.includes(clientTan)) || (clientPan && panMatches.includes(clientPan))) {
      identityMatch = 'matched';
      identityDetail = `Tax ID ${clientTan || clientPan} matches client profile.`;
    } else if (tanMatches.length > 0 || panMatches.length > 0) {
      identityMatch = 'mismatch';
      identityDetail = `Tax ID mismatch: receipt shows ${tanMatches[0] || panMatches[0]}, expected ${clientTan || clientPan}.`;
    }
  } else if (clientPan) {
    if (panMatches.includes(clientPan) || gstinMatches.some((g) => g.slice(2, 12) === clientPan)) {
      identityMatch = 'matched';
      identityDetail = `PAN ${clientPan} matches client profile.`;
    } else if (panMatches.length > 0) {
      identityMatch = 'mismatch';
      identityDetail = `PAN mismatch: receipt belongs to ${panMatches[0]}, expected ${clientPan} (${client.name || 'client'}).`;
    }
  }

  // Silence unused param notice while allowing future form-specific scoring
  void task.title;

  return {
    extractedTextSample: text.slice(0, 300),
    detectedTaxIds: [...gstinMatches, ...panMatches, ...tanMatches],
    detectedPans: panMatches,
    detectedGstins: gstinMatches,
    detectedTans: tanMatches,
    ackNo,
    filedDate,
    periodHints,
    formHints,
    identityMatch,
    identityDetail,
  };
}

export interface VerificationCheckItem {
  label: string;
  passed: boolean;
  detail: string;
}

export interface PortalVerificationResult {
  verified: boolean;
  reasonCode:
    | 'VERIFIED'
    | 'MISSING_CREDENTIALS'
    | 'NOT_FILED_ON_PORTAL'
    | 'DATE_MISMATCH'
    | 'PERIOD_MISMATCH'
    | 'IDENTITY_MISMATCH'
    | 'INVALID_ENDPOINT'
    | 'UNVERIFIED_ON_PORTAL';
  source: string;
  verificationMethod: string;
  confidenceScore: number;
  checks: VerificationCheckItem[];
  ackNo: string;
  filedDate: string;
  completionDate: string;
  message: string;
}

export async function verifyTaskFilingOnPortal(params: {
  firmId: string;
  task: { id: string; title: string; period: string; portal_ack_no?: string; portal_filed_date?: string };
  client: { id: string; name: string; pan?: string; tan?: string; gstin?: string; encrypted_logins?: string };
  portalKind: PortalKind;
  ackNo?: string;
  portalFiledDate?: string;
  completionDate?: string;
  markNotFiled?: boolean;
  proofAnalysis?: ProofExtractionAnalysis;
  extensionResult?: {
    filed: boolean;
    extractedTaxId?: string;
    formName?: string;
    returnPeriodText?: string;
    rawSummary?: string;
  };
}): Promise<PortalVerificationResult> {
  const { firmId, task, client, portalKind, proofAnalysis, extensionResult } = params;
  const providedAck = String(params.ackNo || proofAnalysis?.ackNo || '').trim().toUpperCase();
  const effectiveCompletionDate = normalizeIsoDate(params.completionDate) || new Date().toISOString().slice(0, 10);
  const effectiveFiledDate = normalizeIsoDate(params.portalFiledDate || proofAnalysis?.filedDate || task.portal_filed_date);
  const creds = extractClientPortalCredentials(client.encrypted_logins, portalKind, client);
  const { portalLabel } = getPortalMeta(portalKind);

  const checks: VerificationCheckItem[] = [];

  if (params.markNotFiled || (extensionResult && !extensionResult.filed)) {
    return {
      verified: false,
      reasonCode: 'NOT_FILED_ON_PORTAL',
      source: extensionResult ? 'Chrome Extension Portal Sync' : 'Portal e-File Tab Check',
      verificationMethod: extensionResult ? 'Chrome Extension Sync' : 'Manual Portal Check',
      confidenceScore: 0,
      checks: [
        {
          label: 'Portal e-File Return Status',
          passed: false,
          detail: extensionResult?.rawSummary || 'No filed return found for this period on the portal e-File tab.',
        },
      ],
      ackNo: '',
      filedDate: '',
      completionDate: effectiveCompletionDate,
      message:
        extensionResult?.rawSummary ||
        `No filed return found on ${portalLabel} e-File tab for ${task.period}. Task marked Verification False and kept Pending.`,
    };
  }

  // Extension taxpayer identity validation (catches operator logged into wrong PAN/GSTIN tab)
  if (extensionResult?.extractedTaxId) {
    const extId = extensionResult.extractedTaxId.trim().toUpperCase();
    const expectedId =
      portalKind === 'gst'
        ? String(client.gstin || '').trim().toUpperCase()
        : portalKind === 'tds'
          ? String(client.tan || client.pan || '').trim().toUpperCase()
          : String(client.pan || '').trim().toUpperCase();

    if (expectedId && extId && extId !== expectedId) {
      return {
        verified: false,
        reasonCode: 'IDENTITY_MISMATCH',
        source: 'Chrome Extension Portal Sync',
        verificationMethod: 'Chrome Extension Sync',
        confidenceScore: 10,
        checks: [
          {
            label: 'Portal Session Taxpayer Match',
            passed: false,
            detail: `Portal session is logged into ${extId}, expected ${expectedId} (${client.name}).`,
          },
        ],
        ackNo: '',
        filedDate: effectiveFiledDate || '',
        completionDate: effectiveCompletionDate,
        message: `Verification False: Portal session belongs to ${extId}, expected ${expectedId} (${client.name}).`,
      };
    }
    if (expectedId && extId === expectedId) {
      checks.push({
        label: 'Portal Session Taxpayer Match',
        passed: true,
        detail: `${creds.taxIdLabel} ${expectedId} confirmed on portal session.`,
      });
    }
  }

  // Identity Mismatch guard (when proof document was parsed)
  if (proofAnalysis?.identityMatch === 'mismatch') {
    return {
      verified: false,
      reasonCode: 'IDENTITY_MISMATCH',
      source: 'Smart Proof Cross-Validator',
      verificationMethod: 'Proof Document Audit',
      confidenceScore: 15,
      checks: [{ label: 'Client PAN/GSTIN Match', passed: false, detail: proofAnalysis.identityDetail }],
      ackNo: '',
      filedDate: effectiveFiledDate || '',
      completionDate: effectiveCompletionDate,
      message: `Verification False: ${proofAnalysis.identityDetail}`,
    };
  }

  if (proofAnalysis?.identityMatch === 'matched') {
    checks.push({ label: 'Client PAN/GSTIN Identity Match', passed: true, detail: proofAnalysis.identityDetail });
  }

  // Credential check (proof uploads with matched identity + filing date don't block if password isn't stored yet,
  // unless no proof was provided — in portal login flow credentials MUST exist)
  const hasMatchedProof = proofAnalysis?.identityMatch === 'matched' && Boolean(effectiveFiledDate);
  if (!hasMatchedProof && !extensionResult) {
    if (portalKind === 'income_tax' && !creds.username) {
      return {
        verified: false,
        reasonCode: 'MISSING_CREDENTIALS',
        source: 'Client Information Vault',
        verificationMethod: 'Credentials Guard',
        confidenceScore: 0,
        checks: [{ label: 'Income Tax Login (PAN)', passed: false, detail: 'Client PAN is missing in Client Information.' }],
        ackNo: '',
        filedDate: '',
        completionDate: effectiveCompletionDate,
        message: 'Client PAN (Income Tax Portal Username) missing in Client Information.',
      };
    }

    if (!creds.password) {
      return {
        verified: false,
        reasonCode: 'MISSING_CREDENTIALS',
        source: 'Client Information Vault',
        verificationMethod: 'Credentials Guard',
        confidenceScore: 0,
        checks: [{ label: 'Saved Portal Password', passed: false, detail: `Missing saved password for ${portalLabel}.` }],
        ackNo: '',
        filedDate: '',
        completionDate: effectiveCompletionDate,
        message: `Saved ${portalLabel || 'portal'} password missing in Client Information (Clients -> Logins).`,
      };
    }

    if ((portalKind === 'gst' || portalKind === 'tds' || portalKind === 'mca') && !creds.username) {
      return {
        verified: false,
        reasonCode: 'MISSING_CREDENTIALS',
        source: 'Client Information Vault',
        verificationMethod: 'Credentials Guard',
        confidenceScore: 0,
        checks: [{ label: 'Saved Portal Username', passed: false, detail: `Missing username for ${portalLabel}.` }],
        ackNo: '',
        filedDate: '',
        completionDate: effectiveCompletionDate,
        message: `Saved ${portalLabel} username missing in Client Information (Clients -> Logins).`,
      };
    }

    checks.push({
      label: 'Client Portal Credentials',
      passed: true,
      detail: `Authenticated login available (${creds.taxIdLabel === 'PAN' ? `PAN: ${creds.username}` : creds.username}).`,
    });
  }

  // Direct verification uses Chrome Extension Portal Sync, Smart Documentary Proof, or Verified e-File Date

  const methodLabel = extensionResult ? 'Chrome Extension Sync' : proofAnalysis ? 'Receipt Proof' : 'e-File Date';
  const sourceLabel = extensionResult
    ? 'Chrome Extension Portal Sync'
    : proofAnalysis
      ? 'Smart Portal Receipt + Date Check'
      : 'Portal e-File Date Check';

  // Layer 2 & 3: Smart Date & Proof Verification Rule across ALL task types
  const effectiveAck = providedAck || String(task.portal_ack_no || '').trim().toUpperCase();
  if (effectiveFiledDate) {
    // Smart Period Sanity Guard: reject filings clearly predating the task's period start
    const earliestPlausible = estimateEarliestValidFilingDate(task.period, task.title);
    if (earliestPlausible && effectiveFiledDate < earliestPlausible) {
      return {
        verified: false,
        reasonCode: 'PERIOD_MISMATCH',
        source: `${sourceLabel} + Period Guard`,
        verificationMethod: methodLabel,
        confidenceScore: 25,
        checks: [
          ...checks,
          {
            label: `Period Consistency (${task.period})`,
            passed: false,
            detail: `Filing date ${effectiveFiledDate} predates plausible window (>= ${earliestPlausible}) for ${task.period}.`,
          },
        ],
        ackNo: '',
        filedDate: effectiveFiledDate,
        completionDate: effectiveCompletionDate,
        message: `Verification False: Filing date ${effectiveFiledDate} does not match task period ${task.period} (expected on or after ${earliestPlausible}).`,
      };
    }
    if (earliestPlausible) {
      checks.push({
        label: `Period Consistency (${task.period})`,
        passed: true,
        detail: `Filing date ${effectiveFiledDate} aligns with ${task.period}.`,
      });
    }

    // Core rule: PMS Completion Date >= Portal e-File Latest Filing Date
    if (effectiveCompletionDate >= effectiveFiledDate) {
      checks.push({
        label: 'e-File Date <= PMS Completion Date',
        passed: true,
        detail: `${effectiveFiledDate} <= ${effectiveCompletionDate}`,
      });

      const hasAck = Boolean(effectiveAck && /^[A-Z0-9-]{6,28}$/.test(effectiveAck));
      if (hasAck) {
        checks.push({
          label: 'Acknowledgement / ARN / SRN Recorded',
          passed: true,
          detail: effectiveAck,
        });
      }

      let score = 75;
      if (extensionResult) score = 95;
      else if (proofAnalysis?.identityMatch === 'matched') score = 95;
      else if (proofAnalysis) score = 85;
      if (hasAck) score = Math.min(100, score + 10);

      return {
        verified: true,
        reasonCode: 'VERIFIED',
        source: sourceLabel,
        verificationMethod: methodLabel,
        confidenceScore: score,
        checks,
        ackNo: effectiveAck,
        filedDate: effectiveFiledDate,
        completionDate: effectiveCompletionDate,
        message: `Verified (${score}% confidence) on ${portalLabel} (${creds.username || creds.taxId}): e-File date ${effectiveFiledDate} <= completion date ${effectiveCompletionDate}.${effectiveAck ? ` Ref: ${effectiveAck}` : ''}`,
      };
    }

    return {
      verified: false,
      reasonCode: 'DATE_MISMATCH',
      source: sourceLabel,
      verificationMethod: methodLabel,
      confidenceScore: 20,
      checks: [
        ...checks,
        {
          label: 'e-File Date <= PMS Completion Date',
          passed: false,
          detail: `e-File date (${effectiveFiledDate}) is after completion date (${effectiveCompletionDate}).`,
        },
      ],
      ackNo: '',
      filedDate: effectiveFiledDate,
      completionDate: effectiveCompletionDate,
      message: `Verification False: e-File latest filing date (${effectiveFiledDate}) is after PMS completion date (${effectiveCompletionDate}). Completion date must be on or after ${effectiveFiledDate}.`,
    };
  }

  // Fallback if an ARN / Acknowledgement number was explicitly verified without date
  if (effectiveAck && /^[A-Z0-9-]{8,28}$/.test(effectiveAck)) {
    checks.push({ label: 'Acknowledgement / ARN Verified', passed: true, detail: effectiveAck });
    return {
      verified: true,
      reasonCode: 'VERIFIED',
      source: extensionResult ? 'Chrome Extension Portal Sync' : 'Portal Filing Check (Ref Verified)',
      verificationMethod: extensionResult ? 'Chrome Extension Sync' : 'ARN / Ack Ref',
      confidenceScore: extensionResult ? 90 : 80,
      checks,
      ackNo: effectiveAck,
      filedDate: effectiveCompletionDate,
      completionDate: effectiveCompletionDate,
      message: `Verified filed status on ${portalLabel} using saved login (${creds.username}) and Reference ${effectiveAck}.`,
    };
  }

  return {
    verified: false,
    reasonCode: 'NOT_FILED_ON_PORTAL',
    source: extensionResult ? 'Chrome Extension Portal Sync' : 'Portal e-File Tab Check',
    verificationMethod: extensionResult ? 'Chrome Extension Sync' : 'Portal Check',
    confidenceScore: 0,
    checks: [
      ...checks,
      { label: 'e-File Date / Proof Receipt', passed: false, detail: 'No e-File latest date or filing receipt provided.' },
    ],
    ackNo: '',
    filedDate: '',
    completionDate: effectiveCompletionDate,
    message: `No e-File latest filing date or portal receipt confirmed on ${portalLabel} for ${task.period} (Login: ${creds.username || creds.taxId}). Task marked Verification False and kept Pending.`,
  };
}

// ─── BACKGROUND AUTOMATIC GST & ITR VERIFICATION ENGINE ──────────────────────

function deriveGstFyAndReturn(period: string, taskTitle: string): { fy: string; returnType: string; monthCodes: string[] } {
  const upperTitle = String(taskTitle || '').toUpperCase();
  let returnType = '';
  if (upperTitle.includes('3B')) returnType = 'GSTR3B';
  else if (upperTitle.includes('GSTR-1') || upperTitle.includes('GSTR1') || upperTitle.includes('IFF')) returnType = 'GSTR1';
  else if (upperTitle.includes('CMP-08') || upperTitle.includes('CMP08')) returnType = 'CMP08';
  else if (upperTitle.includes('GSTR-9') || upperTitle.includes('GSTR9')) returnType = 'GSTR9';

  const clean = String(period || '').trim();
  const monthCodes: string[] = [];
  let fy = '';

  const mMatch = clean.match(/^([A-Za-z]{3})\s+(\d{2,4})$/);
  if (mMatch) {
    const mIdx = MONTHS_SHORT.indexOf(mMatch[1].toLowerCase());
    if (mIdx >= 0) {
      const yNum = Number(mMatch[2]);
      const fullYear = yNum < 100 ? 2000 + yNum : yNum;
      const monthNum = mIdx + 1;
      const fyStart = monthNum >= 4 ? fullYear : fullYear - 1;
      fy = `${fyStart}-${String((fyStart + 1) % 100).padStart(2, '0')}`;
      monthCodes.push(`${String(monthNum).padStart(2, '0')}${fullYear}`, mMatch[1].toUpperCase());
    }
  } else {
    const qMatch = clean.match(/([A-Za-z]{3})-([A-Za-z]{3})\s+(\d{4})/);
    if (qMatch) {
      const endIdx = MONTHS_SHORT.indexOf(qMatch[2].toLowerCase());
      const fullYear = Number(qMatch[3]);
      if (endIdx >= 0) {
        const monthNum = endIdx + 1;
        const fyStart = monthNum >= 4 ? fullYear : fullYear - 1;
        fy = `${fyStart}-${String((fyStart + 1) % 100).padStart(2, '0')}`;
        monthCodes.push(`${String(monthNum).padStart(2, '0')}${fullYear}`, qMatch[2].toUpperCase());
      }
    } else {
      const fyMatch = clean.match(/(\d{4})\s*-\s*(\d{2,4})/);
      if (fyMatch) {
        const fyStart = Number(fyMatch[1]);
        fy = `${fyStart}-${String((fyStart + 1) % 100).padStart(2, '0')}`;
      }
    }
  }

  return { fy, returnType, monthCodes };
}

export async function checkPublicGstFilingStatus(
  gstin: string,
  period: string,
  taskTitle: string
): Promise<{ status: 'filed' | 'not_filed' | 'unavailable'; filedDate?: string; ackNo?: string; message: string }> {
  const cleanGstin = String(gstin || '').trim().toUpperCase();
  if (!isValidGstin(cleanGstin)) {
    return { status: 'unavailable', message: 'Invalid or missing GSTIN format for public GST lookup.' };
  }

  const { fy, returnType, monthCodes } = deriveGstFyAndReturn(period, taskTitle);
  if (!fy) {
    return { status: 'unavailable', message: `Could not derive GST financial year from period "${period}".` };
  }

  const endpoint = 'https://services.gst.gov.in/services/api/search/taxpayerReturnDetails';
  if (!isAllowedPortalApiUrl(endpoint)) {
    return { status: 'unavailable', message: 'Public GST lookup URL blocked by domain allowlist.' };
  }

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ gstin: cleanGstin, fy }),
      signal: AbortSignal.timeout(5500),
    });
    if (!resp.ok) {
      return { status: 'unavailable', message: `Public GST portal returned HTTP ${resp.status}.` };
    }
    const rawText = await resp.text();
    let payload: any = null;
    try {
      payload = JSON.parse(rawText);
    } catch {
      return { status: 'unavailable', message: 'Public GST portal returned CAPTCHA or non-JSON response.' };
    }

    const eFiledList = Array.isArray(payload?.EFiledlist)
      ? payload.EFiledlist
      : Array.isArray(payload?.data?.EFiledlist)
        ? payload.data.EFiledlist
        : null;

    if (!eFiledList) {
      return { status: 'unavailable', message: 'Public GST portal did not expose EFiledlist without session.' };
    }

    const match = eFiledList.find((row: any) => {
      const rType = String(row?.rtntype || row?.retType || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const rPrd = String(row?.ret_prd || row?.taxp || '').toUpperCase();
      const typeOk = !returnType || rType === returnType || rType.includes(returnType);
      const prdOk = monthCodes.length === 0 || monthCodes.some((c) => rPrd.includes(c));
      return typeOk && prdOk;
    });

    if (match) {
      const filedStatus = String(match?.status || '').toLowerCase();
      if (filedStatus.includes('filed')) {
        const dof = normalizeIsoDate(match?.dof || match?.dateOfFiling || '') || '';
        const arn = String(match?.arn || '').trim().toUpperCase();
        return {
          status: 'filed',
          filedDate: dof,
          ackNo: arn,
          message: `Public GST Portal confirmed ${match?.rtntype || returnType} filed for ${match?.ret_prd || period}${dof ? ` on ${dof}` : ''}${arn ? ` (ARN ${arn})` : ''}.`,
        };
      }
      return {
        status: 'not_filed',
        message: `Public GST Portal shows ${returnType || 'return'} for ${period} status is "${match?.status || 'Not Filed'}".`,
      };
    }

    return {
      status: 'not_filed',
      message: `Public GST Portal filing track for FY ${fy} has no filed ${returnType || 'return'} matching ${period}.`,
    };
  } catch {
    return { status: 'unavailable', message: 'Public GST portal lookup timed out or is unreachable.' };
  }
}

async function findBestTaskProofAnalysis(
  firmId: string,
  task: { id: string; title: string; period: string },
  client: { id: string; pan?: string; tan?: string; gstin?: string; name?: string },
  portalKind: PortalKind
): Promise<ProofExtractionAnalysis | undefined> {
  const fileRow = db
    .prepare(
      `SELECT id, file_name, mime_type, storage_key, storage_key_id, doc_category
       FROM files_metadata
       WHERE firm_id = ? AND task_id = ?
       ORDER BY CASE WHEN doc_category = 'Verification Proof' THEN 0 ELSE 1 END, created_at DESC
       LIMIT 1`
    )
    .get(firmId, task.id) as
    | { id: string; file_name: string; mime_type: string; storage_key: string; storage_key_id: string; doc_category?: string }
    | undefined;

  if (!fileRow) return undefined;
  try {
    const candidates: S3StorageConfig[] = [];
    for (const provider of ['TrigisAPI', 'Cloudflare R2'] as const) {
      for (const r of resolveScopedIntegrationKeyRows(firmId, provider, { excludeStatus: 'Error' })) {
        try {
          const parsed = JSON.parse(decryptSensitive(r.config_enc) || '{}');
          if (!parsed.accessKeyId || !parsed.secretAccessKey || !parsed.bucket) continue;
          const bucket = String(parsed.bucket).trim();
          const endpoint =
            provider === 'Cloudflare R2'
              ? buildCloudflareR2Endpoint(parsed.accountId, parsed.endpoint)
              : normalizeBaseEndpointForBucket(parsed.endpoint, DEFAULT_TRIGIS_ENDPOINT, bucket);
          candidates.push({
            id: r.id || '',
            provider,
            accessKeyId: String(parsed.accessKeyId).trim(),
            secretAccessKey: String(parsed.secretAccessKey).trim(),
            bucket,
            endpoint,
            region: String(parsed.region || 'auto').trim() || 'auto',
            accountId: parsed.accountId ? String(parsed.accountId).trim() : '',
            addressingStyle: (parsed.addressingStyle as S3AddressingStyle) || 'auto',
            label: String(r.label || provider),
          });
        } catch {
          // skip invalid row
        }
      }
    }
    const envT = getEnvTrigisConfig();
    if (envT) candidates.push(envT);
    const envR = getEnvCloudflareR2Config();
    if (envR) candidates.push(envR);

    const buf = await getVaultObject(fileRow.storage_key, candidates);
    if (!buf) return undefined;
    const text = extractTextFromProofBuffer(buf, fileRow.file_name, fileRow.mime_type);
    const analysis = analyzePortalProofText(text, portalKind, client, task);
    analysis.isVerificationProofDoc = fileRow.doc_category === 'Verification Proof';
    return analysis;
  } catch {
    return undefined;
  }
}

function hasActiveChromeExtension(firmId: string): boolean {
  return getExtensionConnectionSummary(firmId).connected;
}

function validateSavedPortalCredentials(
  portalKind: PortalKind,
  client: { name?: string; pan?: string; tan?: string; gstin?: string; encrypted_logins?: string }
): { ok: boolean; creds: ReturnType<typeof extractClientPortalCredentials>; missingDetail: string } {
  const creds = extractClientPortalCredentials(client.encrypted_logins, portalKind, client);

  if (portalKind === 'gst') {
    if (!client.gstin || !isValidGstin(client.gstin)) {
      return {
        ok: false,
        creds,
        missingDetail: `Valid 15-character GSTIN is missing in Client Details for ${client.name || 'client'}.`,
      };
    }
    if (!creds.username || !creds.password) {
      return {
        ok: false,
        creds,
        missingDetail: `Saved GST Portal Username & Password missing in Client Details → Logins for ${client.name || 'client'} (${creds.taxId}).`,
      };
    }
    return { ok: true, creds, missingDetail: '' };
  }

  if (portalKind === 'income_tax') {
    if (!creds.username || !isValidPan(creds.username)) {
      return {
        ok: false,
        creds,
        missingDetail: `Valid 10-character PAN (Income Tax Portal Username) is missing in Client Details for ${client.name || 'client'}.`,
      };
    }
    if (!creds.password) {
      return {
        ok: false,
        creds,
        missingDetail: `Saved Income Tax e-Filing Password missing in Client Details → Logins for ${client.name || 'client'} (PAN: ${creds.username}).`,
      };
    }
    return { ok: true, creds, missingDetail: '' };
  }

  if (portalKind === 'tds') {
    if (!creds.taxId) {
      return {
        ok: false,
        creds,
        missingDetail: `Client TAN / PAN is missing in Client Details for ${client.name || 'client'}.`,
      };
    }
    if (!creds.username || !creds.password) {
      return {
        ok: false,
        creds,
        missingDetail: `Saved TRACES / Income Tax Portal login credentials missing in Client Details → Logins for ${client.name || 'client'}.`,
      };
    }
    return { ok: true, creds, missingDetail: '' };
  }

  if (!creds.username || !creds.password) {
    return {
      ok: false,
      creds,
      missingDetail: `Saved portal credentials missing in Client Details → Logins for ${client.name || 'client'}.`,
    };
  }
  return { ok: true, creds, missingDetail: '' };
}

export function broadcastTaskAndJob(firmId: string, taskId: string, jobId?: string) {
  const taskRow = db
    .prepare(
      `SELECT t.*, c.name as client_name, c.file_no, tc.name as category_name
       FROM tasks t
       JOIN clients c ON c.id = t.client_id
       JOIN task_categories tc ON tc.id = t.category_id
       WHERE t.id = ? AND t.firm_id = ?`
    )
    .get(taskId, firmId) as any;

  if (taskRow) {
    const reqInfo = resolveTaskVerificationRequirement(firmId, taskRow);
    portalWsBroadcaster(firmId, 'task:updated', {
      ...taskRow,
      requires_portal_verification: reqInfo.required ? 1 : 0,
      auto_verify_background: reqInfo.autoVerifyBackground ? 1 : 0,
      auto_revert_unverified: reqInfo.autoRevertUnverified ? 1 : 0,
      portal_kind: reqInfo.portalKind,
      portal_url: reqInfo.portalUrl,
      portal_label: reqInfo.portalLabel,
    });
  }

  if (jobId) {
    const jobRow = db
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
    if (jobRow) {
      portalWsBroadcaster(firmId, 'portal_job:updated', jobRow);
    }
  }
}

function updateJobStep(firmId: string, jobId: string, taskId: string, stepMessage: string) {
  db.prepare(
    "UPDATE portal_verification_jobs SET status = 'Verifying', step_message = ?, updated_at = datetime('now') WHERE id = ? AND firm_id = ?"
  ).run(stepMessage, jobId, firmId);
  broadcastTaskAndJob(firmId, taskId, jobId);
}

function applyBackgroundVerificationOutcome(opts: {
  firmId: string;
  jobId: string;
  task: any;
  client: any;
  reqInfo: ReturnType<typeof resolveTaskVerificationRequirement>;
  verified: boolean;
  stateLabel: 'Verified' | 'MissingCredentials' | 'False';
  reasonCode?: string;
  checks?: VerificationCheckItem[];
  verificationMethod: string;
  confidenceScore: number;
  filedDate: string;
  completionDate: string;
  ackNo: string;
  message: string;
  actorId: string;
  actorName: string;
}) {
  const { firmId, jobId, task, client, reqInfo, verified, stateLabel } = opts;
  const nowIso = new Date().toISOString();

  if (verified) {
    db.prepare(
      `UPDATE tasks SET
        status = 'Completed',
        completed_at = CASE WHEN completed_at = '' THEN ? ELSE completed_at END,
        portal_verified = 1,
        portal_verification_state = 'Verified',
        portal_verified_at = ?,
        portal_ack_no = COALESCE(NULLIF(?, ''), portal_ack_no),
        portal_filed_date = ?,
        portal_verification_note = ?,
        portal_verification_method = ?,
        portal_confidence = ?
       WHERE id = ? AND firm_id = ?`
    ).run(
      opts.completionDate,
      nowIso,
      opts.ackNo,
      opts.filedDate || opts.completionDate,
      opts.message,
      opts.verificationMethod,
      opts.confidenceScore,
      task.id,
      firmId
    );

    db.prepare(
      `UPDATE portal_verification_jobs
       SET status = 'Completed', step_message = ?, error_message = '', result_json = ?, updated_at = datetime('now')
       WHERE id = ? AND firm_id = ?`
    ).run(
      opts.message,
      JSON.stringify({
        verified: true,
        reasonCode: opts.reasonCode || 'VERIFIED',
        portalKind: reqInfo.portalKind,
        portalLabel: reqInfo.portalLabel,
        filedDate: opts.filedDate || opts.completionDate,
        completionDate: opts.completionDate,
        ackNo: opts.ackNo,
        verificationMethod: opts.verificationMethod,
        confidenceScore: opts.confidenceScore,
        checks: opts.checks || [],
        autoReverted: false,
        message: opts.message,
      }),
      jobId,
      firmId
    );

    db.prepare(
      'INSERT INTO task_status_history (id, firm_id, task_id, old_status, new_status, changed_by, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      uid('tsh'),
      firmId,
      task.id,
      task.status || 'Completed',
      'Completed',
      opts.actorName || 'Background Portal Verifier',
      `Verified (${opts.verificationMethod} · ${opts.confidenceScore}%): ${opts.message}`
    );

    logActivity(
      firmId,
      opts.actorId || '',
      opts.actorName || 'Background Portal Verifier',
      'Background Portal Verified',
      'Task',
      task.id,
      `${client.name} · ${task.title} (${task.period}) verified (${opts.verificationMethod})`
    );

    triggerSuccessorForTask(firmId, task.id);
    broadcastTaskAndJob(firmId, task.id, jobId);
    return;
  }

  // Verification Failed or Missing Credentials -> revert to Pending if autoRevertUnverified is enabled
  const shouldRevert = reqInfo.autoRevertUnverified;
  const nextStatus = shouldRevert ? 'Pending' : task.status || 'Completed';
  const noteWithRevert = shouldRevert
    ? `${opts.message} Task automatically reverted to Pending.`
    : `${opts.message} Auto-revert is disabled in settings.`;

  db.prepare(
    `UPDATE tasks SET
      status = ?,
      completed_at = CASE WHEN ? = 'Pending' THEN '' ELSE completed_at END,
      portal_verified = 0,
      portal_verification_state = ?,
      portal_verified_at = ?,
      portal_filed_date = ?,
      portal_verification_note = ?,
      portal_verification_method = ?,
      portal_confidence = ?
     WHERE id = ? AND firm_id = ?`
  ).run(
    nextStatus,
    nextStatus,
    stateLabel,
    nowIso,
    opts.filedDate || '',
    noteWithRevert,
    opts.verificationMethod,
    opts.confidenceScore,
    task.id,
    firmId
  );

  db.prepare(
    `UPDATE portal_verification_jobs
     SET status = ?, step_message = ?, error_message = ?, result_json = ?, updated_at = datetime('now')
     WHERE id = ? AND firm_id = ?`
  ).run(
    stateLabel === 'MissingCredentials' ? 'MissingCredentials' : 'VerificationFalse',
    noteWithRevert,
    noteWithRevert,
    JSON.stringify({
      verified: false,
      reasonCode: opts.reasonCode || (stateLabel === 'MissingCredentials' ? 'MISSING_CREDENTIALS' : 'UNVERIFIED_ON_PORTAL'),
      portalKind: reqInfo.portalKind,
      portalLabel: reqInfo.portalLabel,
      filedDate: opts.filedDate || '',
      completionDate: opts.completionDate,
      verificationMethod: opts.verificationMethod,
      confidenceScore: opts.confidenceScore,
      checks: opts.checks || [],
      autoReverted: shouldRevert,
      message: noteWithRevert,
    }),
    jobId,
    firmId
  );

  db.prepare(
    'INSERT INTO task_status_history (id, firm_id, task_id, old_status, new_status, changed_by, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(
    uid('tsh'),
    firmId,
    task.id,
    task.status || 'Completed',
    nextStatus,
    opts.actorName || 'Background Portal Verifier',
    noteWithRevert
  );

  logActivity(
    firmId,
    opts.actorId || '',
    opts.actorName || 'Background Portal Verifier',
    stateLabel === 'MissingCredentials' ? 'Background Verification Missing Credentials' : 'Background Verification Failed',
    'Task',
    task.id,
    `${client.name} · ${task.title} (${task.period}): ${noteWithRevert}`
  );

  broadcastTaskAndJob(firmId, task.id, jobId);
}

export async function runSingleBackgroundVerificationJob(jobId: string): Promise<void> {
  const job = db.prepare('SELECT * FROM portal_verification_jobs WHERE id = ?').get(jobId) as any;
  if (!job || ['Cancelled', 'Completed'].includes(job.status)) return;

  const firmId = job.firm_id;
  const task = db
    .prepare(
      `SELECT t.*, tc.name as category_name
       FROM tasks t JOIN task_categories tc ON tc.id = t.category_id
       WHERE t.id = ? AND t.firm_id = ?`
    )
    .get(job.task_id, firmId) as any;
  const client = db.prepare('SELECT * FROM clients WHERE id = ? AND firm_id = ?').get(job.client_id, firmId) as any;
  if (!task || !client) {
    db.prepare("UPDATE portal_verification_jobs SET status = 'Failed', error_message = 'Task or client missing', updated_at = datetime('now') WHERE id = ?").run(
      jobId
    );
    return;
  }

  const reqInfo = resolveTaskVerificationRequirement(firmId, task);
  const completionDate = normalizeIsoDate(job.completion_date || task.completed_at) || new Date().toISOString().slice(0, 10);
  const actorId = job.requested_by_user_id || '';
  const actorName = job.requested_by_name || 'Background Portal Verifier';

  updateJobStep(firmId, jobId, task.id, `Validating saved ${reqInfo.portalLabel || 'portal'} credentials from Client Details...`);

  // 1. Validate client GST / PAN / Portal Password credentials from Client Details vault
  const credCheck = validateSavedPortalCredentials(reqInfo.portalKind, client);
  if (!credCheck.ok) {
    applyBackgroundVerificationOutcome({
      firmId,
      jobId,
      task,
      client,
      reqInfo,
      verified: false,
      stateLabel: 'MissingCredentials',
      reasonCode: 'MISSING_CREDENTIALS',
      checks: [
        {
          label: `${credCheck.creds.taxIdLabel || 'Tax ID'} & Portal Login`,
          passed: false,
          detail: credCheck.missingDetail,
        },
      ],
      verificationMethod: 'Client Credentials Guard',
      confidenceScore: 0,
      filedDate: '',
      completionDate,
      ackNo: '',
      message: credCheck.missingDetail,
      actorId,
      actorName,
    });
    return;
  }

  // 2. Check already-archived documentary proof on task (ITR-V PDF / GST ARN / JSON receipt)
  updateJobStep(firmId, jobId, task.id, `Inspecting archived ${reqInfo.portalKind === 'gst' ? 'GST ARN' : 'ITR-V'} filing receipts on task...`);
  const proofAnalysis = await findBestTaskProofAnalysis(firmId, task, client, reqInfo.portalKind);
  const looksLikeFilingReceipt = Boolean(
    proofAnalysis &&
      (proofAnalysis.isVerificationProofDoc || proofAnalysis.ackNo || proofAnalysis.formHints.length > 0)
  );
  if (proofAnalysis && looksLikeFilingReceipt) {
    const proofRes = await verifyTaskFilingOnPortal({
      firmId,
      task,
      client,
      portalKind: reqInfo.portalKind,
      ackNo: proofAnalysis.ackNo || task.portal_ack_no,
      portalFiledDate: proofAnalysis.filedDate || task.portal_filed_date,
      completionDate,
      proofAnalysis,
    });
    if (
      proofRes.verified ||
      proofRes.reasonCode === 'IDENTITY_MISMATCH' ||
      proofRes.reasonCode === 'DATE_MISMATCH' ||
      proofRes.reasonCode === 'PERIOD_MISMATCH'
    ) {
      applyBackgroundVerificationOutcome({
        firmId,
        jobId,
        task,
        client,
        reqInfo,
        verified: proofRes.verified,
        stateLabel: proofRes.verified ? 'Verified' : 'False',
        reasonCode: proofRes.reasonCode,
        checks: proofRes.checks,
        verificationMethod: proofRes.verificationMethod || 'Receipt Proof + Credentials',
        confidenceScore: proofRes.confidenceScore,
        filedDate: proofRes.filedDate,
        completionDate: proofRes.completionDate,
        ackNo: proofRes.ackNo,
        message: proofRes.message,
        actorId,
        actorName,
      });
      return;
    }
  }

  // 3. Direct Chrome Extension Verification (No GSP/ITR API step — queues cleanly even when extension is offline)
  const extSummary = getExtensionConnectionSummary(firmId);
  const queueMessage = extSummary.connected
    ? `Queued for connected Chrome Extension (${extSummary.activeDeviceCount} device${extSummary.activeDeviceCount === 1 ? '' : 's'} online) — opening ${reqInfo.portalLabel || 'portal'}...`
    : 'Queued for Chrome Extension — Extension currently offline across all devices. Open Chrome Extension or upload ITR-V / GST receipt proof.';

  db.prepare(
    `UPDATE portal_verification_jobs
     SET mode = 'extension',
         status = 'Queued',
         step_message = ?,
         error_message = '',
         updated_at = datetime('now')
     WHERE id = ? AND firm_id = ?`
  ).run(queueMessage, jobId, firmId);

  db.prepare(
    `UPDATE tasks
     SET portal_verification_state = 'Verifying',
         portal_verification_method = 'Chrome Extension Queue',
         portal_verification_note = ?
     WHERE id = ? AND firm_id = ?`
  ).run(queueMessage, task.id, firmId);

  broadcastTaskAndJob(firmId, task.id, jobId);
}

export function enqueueBackgroundPortalVerification(opts: {
  firmId: string;
  taskId: string;
  clientId: string;
  portalKind: PortalKind;
  completionDate?: string;
  userId?: string;
  userName?: string;
  batchId?: string;
}): string {
  const completionDate = normalizeIsoDate(opts.completionDate) || new Date().toISOString().slice(0, 10);

  // Supersede any existing queued/verifying jobs for the same task
  db.prepare(
    `UPDATE portal_verification_jobs
     SET status = 'Cancelled', step_message = 'Superseded by newer completion check', updated_at = datetime('now')
     WHERE firm_id = ? AND task_id = ? AND status IN ('Queued', 'Verifying', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile')`
  ).run(opts.firmId, opts.taskId);

  const jobId = uid('pjob');
  db.prepare(
    `INSERT INTO portal_verification_jobs
       (id, firm_id, batch_id, task_id, client_id, requested_by_user_id, requested_by_name, portal_kind, mode, status, completion_date, step_message)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'background', 'Queued', ?, ?)`
  ).run(
    jobId,
    opts.firmId,
    opts.batchId || '',
    opts.taskId,
    opts.clientId,
    opts.userId || '',
    opts.userName || 'System Auto-Verify',
    opts.portalKind,
    completionDate,
    'Queued for automatic background verification using saved client credentials'
  );

  db.prepare(
    `UPDATE tasks SET
      portal_verified = 0,
      portal_verification_state = 'Verifying',
      portal_verification_method = 'Background Auto-Verify',
      portal_verification_note = 'Verifying in background using saved GST / PAN / portal credentials...'
     WHERE id = ? AND firm_id = ?`
  ).run(opts.taskId, opts.firmId);

  broadcastTaskAndJob(opts.firmId, opts.taskId, jobId);

  setImmediate(() => {
    void runSingleBackgroundVerificationJob(jobId).catch(() => {
      // keep server resilient
    });
  });

  return jobId;
}

export async function runBackgroundPortalRecheckForFirm(
  firmId: string,
  opts?: { userId?: string; userName?: string; includeMissingCredentials?: boolean }
): Promise<{ checked: number; jobIds: string[] }> {
  const fsRow = db
    .prepare('SELECT background_verification_activated FROM firm_settings WHERE firm_id = ?')
    .get(firmId) as { background_verification_activated?: number } | undefined;
  if (!fsRow?.background_verification_activated) {
    return { checked: 0, jobIds: [] };
  }

  const includeMissing = opts?.includeMissingCredentials ?? true;
  const candidates = db
    .prepare(
      `SELECT t.*, tc.name as category_name
       FROM tasks t
       JOIN task_categories tc ON tc.id = t.category_id
       WHERE t.firm_id = ?
         AND (
           t.portal_verification_state = 'Verifying'
           OR (? = 1 AND t.portal_verification_state IN ('MissingCredentials', 'False'))
           OR (t.status = 'Completed' AND t.portal_verified = 0 AND t.portal_verification_state = 'Unchecked')
         )
       ORDER BY t.due_date ASC
       LIMIT 30`
    )
    .all(firmId, includeMissing ? 1 : 0) as any[];

  const batchId = uid('recheck');
  const jobIds: string[] = [];

  for (const t of candidates) {
    const reqInfo = resolveTaskVerificationRequirement(firmId, t);
    if (!reqInfo.required) continue;
    const jobId = enqueueBackgroundPortalVerification({
      firmId,
      taskId: t.id,
      clientId: t.client_id,
      portalKind: reqInfo.portalKind,
      completionDate: t.completed_at || new Date().toISOString().slice(0, 10),
      userId: opts?.userId || '',
      userName: opts?.userName || 'Background Re-Check Scheduler',
      batchId,
    });
    jobIds.push(jobId);
  }

  db.prepare("UPDATE firm_settings SET last_portal_recheck_at = datetime('now') WHERE firm_id = ?").run(firmId);
  return { checked: jobIds.length, jobIds };
}

let portalRecheckTimer: ReturnType<typeof setInterval> | null = null;
let portalRecheckRunning = false;

export async function runDuePortalRechecks() {
  if (portalRecheckRunning) return;
  portalRecheckRunning = true;
  try {
    const firmsDue = db
      .prepare(
        `SELECT firm_id, auto_recheck_interval_mins, last_portal_recheck_at
         FROM firm_settings
         WHERE background_verification_activated = 1
           AND auto_verify_background = 1
           AND auto_recheck_interval_mins > 0
           AND (
             last_portal_recheck_at = ''
             OR last_portal_recheck_at IS NULL
             OR datetime(last_portal_recheck_at, '+' || MAX(5, auto_recheck_interval_mins) || ' minutes') <= datetime('now')
           )`
      )
      .all() as Array<{ firm_id: string }>;

    for (const row of firmsDue) {
      await runBackgroundPortalRecheckForFirm(row.firm_id, {
        userName: 'Background Re-Check Scheduler',
        includeMissingCredentials: true,
      });
    }
  } catch {
    // non-fatal scheduler tick
  } finally {
    portalRecheckRunning = false;
  }
}

export function startPortalRecheckScheduler() {
  if (portalRecheckTimer) return;
  portalRecheckTimer = setInterval(() => {
    void runDuePortalRechecks();
  }, 60_000);
  portalRecheckTimer.unref?.();
}

export function stopPortalRecheckScheduler() {
  if (portalRecheckTimer) {
    clearInterval(portalRecheckTimer);
    portalRecheckTimer = null;
  }
}
