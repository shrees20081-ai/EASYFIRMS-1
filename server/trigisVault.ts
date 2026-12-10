import crypto from 'crypto';
import net from 'net';

export type S3AddressingStyle = 'auto' | 'virtual-hosted' | 'path-style';

export interface S3StorageConfig {
  id?: string;
  provider: 'TrigisAPI' | 'Cloudflare R2';
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  endpoint?: string;
  region?: string;
  accountId?: string;
  addressingStyle?: S3AddressingStyle;
  capacityMb?: number;
  usedBytes?: number;
  label?: string;
}

export const DEFAULT_TRIGIS_ENDPOINT = 'https://t3.storage.dev';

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

export function normalizeSafeS3Endpoint(rawEndpoint?: string, defaultEndpoint = DEFAULT_TRIGIS_ENDPOINT): string {
  const trimmed = String(rawEndpoint || '').trim().replace(/\/+$/, '');
  const candidate = trimmed ? (/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`) : defaultEndpoint;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Invalid storage endpoint URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Storage endpoint must use HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host === 'metadata.google.internal' ||
    isPrivateOrLoopbackIp(host)
  ) {
    throw new Error('Invalid storage endpoint host.');
  }
  return parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, ''));
}

export function buildCloudflareR2Endpoint(accountId?: string, explicitEndpoint?: string): string {
  if (explicitEndpoint && explicitEndpoint.trim()) {
    return normalizeSafeS3Endpoint(explicitEndpoint, DEFAULT_TRIGIS_ENDPOINT);
  }
  const acc = String(accountId || '').trim();
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(acc)) {
    throw new Error('Valid Cloudflare Account ID or R2 S3 Endpoint URL is required.');
  }
  return normalizeSafeS3Endpoint(`https://${acc}.r2.cloudflarestorage.com`);
}

export function getEnvTrigisConfig(): S3StorageConfig | null {
  const accessKeyId = (process.env.TRIGIS_ACCESS_KEY_ID || process.env.TIGRIS_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.TRIGIS_SECRET_ACCESS_KEY || process.env.TIGRIS_SECRET_ACCESS_KEY || '').trim();
  const bucket = (process.env.TRIGIS_BUCKET || process.env.TIGRIS_BUCKET || '').trim();
  const endpoint = (process.env.TRIGIS_ENDPOINT || process.env.TIGRIS_ENDPOINT || '').trim() || DEFAULT_TRIGIS_ENDPOINT;
  const region = (process.env.TRIGIS_REGION || process.env.TIGRIS_REGION || '').trim() || 'auto';
  const capacityMb = Math.max(0, Math.round(Number(process.env.TRIGIS_CAPACITY_MB || process.env.TIGRIS_CAPACITY_MB || 0)));
  if (!accessKeyId || !secretAccessKey || !bucket) return null;
  return {
    provider: 'TrigisAPI',
    accessKeyId,
    secretAccessKey,
    bucket,
    endpoint,
    region,
    capacityMb,
    label: 'Environment TrigisAPI Bucket',
  };
}

export function getEnvCloudflareR2Config(): S3StorageConfig | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim() || '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || '';
  const bucket = process.env.R2_BUCKET_NAME?.trim() || '';
  const capacityMb = Math.max(0, Math.round(Number(process.env.R2_CAPACITY_MB || 0)));
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  return {
    provider: 'Cloudflare R2',
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    region: 'auto',
    capacityMb,
    label: 'Environment Cloudflare R2 Bucket',
  };
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function encodeS3Path(pathname: string): string {
  return pathname
    .split('/')
    .map((seg) => encodeURIComponent(decodeURIComponentSafe(seg)).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()))
    .join('/');
}

export function normalizeBaseEndpointForBucket(
  rawEndpoint?: string,
  defaultEndpoint = DEFAULT_TRIGIS_ENDPOINT,
  bucket?: string
): string {
  const safe = normalizeSafeS3Endpoint(rawEndpoint, defaultEndpoint);
  const cleanBucket = String(bucket || '').trim().toLowerCase();
  if (!cleanBucket) return safe;
  const parsed = new URL(safe);
  const prefix = `${cleanBucket}.`;
  if (parsed.hostname.toLowerCase().startsWith(prefix)) {
    const strippedHost = parsed.hostname.slice(prefix.length);
    if (strippedHost.includes('.')) {
      const strippedUrl = `${parsed.protocol}//${strippedHost}${parsed.port ? `:${parsed.port}` : ''}${parsed.pathname === '/' ? '' : parsed.pathname}`;
      return normalizeSafeS3Endpoint(strippedUrl, defaultEndpoint);
    }
  }
  return safe;
}

async function signedS3RequestSingle(
  cfg: S3StorageConfig,
  style: 'virtual-hosted' | 'path-style',
  method: 'GET' | 'PUT' | 'DELETE' | 'HEAD',
  objectKey: string | null,
  queryParams: Record<string, string> = {},
  body?: Buffer,
  contentType?: string,
  timeoutMs = 10000,
  extraHeaders: Record<string, string> = {}
): Promise<Response> {
  const defaultEp =
    cfg.provider === 'Cloudflare R2' && cfg.accountId
      ? `https://${cfg.accountId}.r2.cloudflarestorage.com`
      : DEFAULT_TRIGIS_ENDPOINT;
  const bucket = cfg.bucket.trim();
  const baseEndpoint = normalizeBaseEndpointForBucket(cfg.endpoint, defaultEp, bucket);
  const region = (cfg.region || 'auto').trim() || 'auto';

  const baseUrl = new URL(baseEndpoint);
  const basePath = baseUrl.pathname.replace(/\/+$/, '');
  const rawKeyPart = objectKey ? `/${objectKey.replace(/^\/+/, '')}` : '';

  let targetOrigin: string;
  let targetHostHeader: string;
  let fullPath: string;

  if (style === 'virtual-hosted') {
    const vhHost = `${bucket}.${baseUrl.hostname}`;
    const safeVhBase = normalizeSafeS3Endpoint(
      `${baseUrl.protocol}//${vhHost}${baseUrl.port ? `:${baseUrl.port}` : ''}`,
      defaultEp
    );
    const vhUrl = new URL(safeVhBase);
    targetOrigin = vhUrl.origin;
    targetHostHeader = vhUrl.host;
    fullPath = encodeS3Path((basePath || '') + (rawKeyPart || '/'));
  } else {
    targetOrigin = baseUrl.origin;
    targetHostHeader = baseUrl.host;
    fullPath = encodeS3Path(`${basePath}/${bucket}${rawKeyPart}` || '/');
  }

  const sortedQueryKeys = Object.keys(queryParams).sort();
  const canonicalQuery = sortedQueryKeys
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(queryParams[k])}`)
    .join('&');

  const urlStr = `${targetOrigin}${fullPath}${canonicalQuery ? `?${canonicalQuery}` : ''}`;
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payload = body || Buffer.alloc(0);
  const payloadHash = sha256Hex(payload);

  const headerMap: Record<string, string> = {
    host: targetHostHeader,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) {
    headerMap['content-type'] = contentType;
  }
  for (const [k, v] of Object.entries(extraHeaders)) {
    if (v !== undefined && v !== null && String(v).trim()) {
      headerMap[k.toLowerCase()] = String(v).trim();
    }
  }

  const signedHeaderKeys = Object.keys(headerMap).sort();
  const canonicalHeaders = signedHeaderKeys.map((k) => `${k}:${headerMap[k].trim()}\n`).join('');
  const signedHeaders = signedHeaderKeys.join(';');

  const canonicalRequest = [method, fullPath, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey.trim()}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  const authHeader = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId.trim()}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const fetchHeaders: Record<string, string> = {
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    Authorization: authHeader,
  };
  if (contentType) {
    fetchHeaders['Content-Type'] = contentType;
  }
  for (const [k, v] of Object.entries(extraHeaders)) {
    if (v !== undefined && v !== null && String(v).trim()) {
      fetchHeaders[k] = String(v).trim();
    }
  }

  return fetch(urlStr, {
    method,
    headers: fetchHeaders,
    body: method === 'PUT' ? new Uint8Array(payload) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
}

function resolveStyleCandidates(addressingStyle?: S3AddressingStyle): Array<'virtual-hosted' | 'path-style'> {
  if (addressingStyle === 'virtual-hosted') return ['virtual-hosted'];
  if (addressingStyle === 'path-style') return ['path-style'];
  return ['virtual-hosted', 'path-style'];
}

async function signedS3Request(
  cfg: S3StorageConfig,
  method: 'GET' | 'PUT' | 'DELETE' | 'HEAD',
  objectKey: string | null,
  queryParams: Record<string, string> = {},
  body?: Buffer,
  contentType?: string,
  timeoutMs = 10000,
  extraHeaders: Record<string, string> = {}
): Promise<{ res: Response; style: 'virtual-hosted' | 'path-style' }> {
  const styles = resolveStyleCandidates(cfg.addressingStyle);
  let lastRes: Response | null = null;
  let lastStyle: 'virtual-hosted' | 'path-style' = styles[0];
  let lastErr: unknown = null;

  for (let i = 0; i < styles.length; i++) {
    const style = styles[i];
    try {
      const res = await signedS3RequestSingle(
        cfg,
        style,
        method,
        objectKey,
        queryParams,
        body,
        contentType,
        timeoutMs,
        extraHeaders
      );
      if (res.ok) {
        return { res, style };
      }
      lastRes = res;
      lastStyle = style;
      const shouldRetryAlternate =
        i + 1 < styles.length && [400, 403, 404, 405, 501].includes(res.status);
      if (!shouldRetryAlternate) {
        return { res, style };
      }
    } catch (err) {
      lastErr = err;
      if (i + 1 >= styles.length && !lastRes) {
        throw err;
      }
    }
  }

  if (lastRes) {
    return { res: lastRes, style: lastStyle };
  }
  throw lastErr instanceof Error ? lastErr : new Error('Storage request failed');
}

function parseS3ErrorText(xml: string): { code: string; message: string } {
  const codeMatch = xml.match(/<Code>([^<]+)<\/Code>/i);
  const msgMatch = xml.match(/<Message>([^<]+)<\/Message>/i);
  return {
    code: codeMatch ? codeMatch[1].trim() : '',
    message: msgMatch ? msgMatch[1].trim() : '',
  };
}

export function isQuotaExceededS3Response(status: number, bodyText: string): boolean {
  if (status === 507 || status === 413) return true;
  const parsed = parseS3ErrorText(bodyText);
  return /QuotaExceeded|InsufficientStorage|AccountProblem|EntityTooLarge|StorageLimitExceeded|MaxSizeExceeded/i.test(
    `${parsed.code} ${parsed.message} ${bodyText}`
  );
}

export async function testS3StorageConnection(cfg: S3StorageConfig): Promise<{
  ok: boolean;
  addressingStyle?: 'virtual-hosted' | 'path-style';
  limitedPermission?: boolean;
  note?: string;
  error?: string;
}> {
  const accessKeyId = cfg.accessKeyId.trim();
  const secretAccessKey = cfg.secretAccessKey.trim();
  const bucket = cfg.bucket.trim();
  const displayName = cfg.provider === 'Cloudflare R2' ? 'Cloudflare R2' : 'TrigisAPI';

  if (accessKeyId.length < 4) {
    return { ok: false, error: `Valid ${displayName} Access Key ID is required.` };
  }
  if (secretAccessKey.length < 6) {
    return { ok: false, error: `Valid ${displayName} Secret Access Key is required.` };
  }
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) {
    return { ok: false, error: `Invalid ${displayName} bucket name (use 3–63 lowercase letters, numbers, dots, or hyphens).` };
  }

  let safeEndpoint: string;
  try {
    safeEndpoint =
      cfg.provider === 'Cloudflare R2'
        ? buildCloudflareR2Endpoint(cfg.accountId, cfg.endpoint)
        : normalizeBaseEndpointForBucket(cfg.endpoint, DEFAULT_TRIGIS_ENDPOINT, bucket);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : `Invalid ${displayName} endpoint.` };
  }

  const styles = resolveStyleCandidates(cfg.addressingStyle);
  let bestErrorStatus = 0;
  let bestParsed = { code: '', message: '' };
  let lastNetworkError = '';

  for (const style of styles) {
    try {
      const listRes = await signedS3RequestSingle(
        { ...cfg, endpoint: safeEndpoint },
        style,
        'GET',
        null,
        { 'list-type': '2', 'max-keys': '1' },
        undefined,
        undefined,
        8000
      );
      if (listRes.ok) {
        return {
          ok: true,
          addressingStyle: style,
          note: `${displayName} bucket "${bucket}" connected via ${style} (${safeEndpoint})`,
        };
      }

      const listBody = await listRes.text().catch(() => '');
      const listParsed = parseS3ErrorText(listBody);
      if (!bestErrorStatus || listRes.status === 403 || listRes.status === 404) {
        bestErrorStatus = listRes.status;
        bestParsed = listParsed;
      }

      if (listRes.status === 403) {
        const headRes = await signedS3RequestSingle(
          { ...cfg, endpoint: safeEndpoint },
          style,
          'HEAD',
          null,
          {},
          undefined,
          undefined,
          8000
        );
        if (headRes.ok) {
          return {
            ok: true,
            addressingStyle: style,
            limitedPermission: true,
            note: `${displayName} bucket "${bucket}" reachable via ${style} (scoped key without ListBucket permission)`,
          };
        }
      }
    } catch (err) {
      lastNetworkError = err instanceof Error ? err.message : `Unable to reach ${displayName} endpoint`;
    }
  }

  if (bestErrorStatus === 404 || bestParsed.code === 'NoSuchBucket') {
    return { ok: false, error: `${displayName} bucket "${bucket}" was not found at ${safeEndpoint}.` };
  }
  if (bestParsed.code === 'SignatureDoesNotMatch') {
    return {
      ok: false,
      error: `${displayName} rejected the request signature. Verify your Secret Access Key and set Region to "auto".`,
    };
  }
  if (bestParsed.code === 'InvalidAccessKeyId') {
    return {
      ok: false,
      error: `${displayName} Access Key ID was rejected. Check that the key matches your ${displayName} project.`,
    };
  }
  if (bestErrorStatus === 403 || bestParsed.code === 'AccessDenied') {
    return {
      ok: false,
      error: `Access Denied by ${displayName} (tried virtual-hosted and path-style URLs). Check Region ("auto"), Bucket Name ("${bucket}"), and key permissions — or save unverified for write-scoped tokens.`,
    };
  }
  if (bestErrorStatus > 0) {
    return { ok: false, error: bestParsed.message || `${displayName} responded with HTTP ${bestErrorStatus}` };
  }
  return {
    ok: false,
    error: lastNetworkError || `Unable to reach ${displayName} endpoint`,
  };
}

export async function putRemoteS3Object(
  storageKey: string,
  buffer: Buffer,
  contentType: string,
  cfg: S3StorageConfig
): Promise<{ ok: boolean; addressingStyle?: 'virtual-hosted' | 'path-style'; quotaFull?: boolean; error?: string }> {
  try {
    const { res, style } = await signedS3Request(
      cfg,
      'PUT',
      storageKey,
      {},
      buffer,
      contentType || 'application/octet-stream',
      15000
    );
    if (res.ok) {
      return { ok: true, addressingStyle: style };
    }
    const text = await res.text().catch(() => '');
    const quotaFull = isQuotaExceededS3Response(res.status, text);
    return { ok: false, quotaFull, error: `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, quotaFull: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

function normalizeCandidateConfigs(
  overrideCfg?: S3StorageConfig | S3StorageConfig[] | null
): S3StorageConfig[] {
  const list = Array.isArray(overrideCfg) ? overrideCfg : overrideCfg ? [overrideCfg] : [];
  const seen = new Set<string>();
  const deduped: S3StorageConfig[] = [];
  for (const cfg of list) {
    if (!cfg?.accessKeyId || !cfg?.secretAccessKey || !cfg?.bucket) continue;
    const key = `${cfg.provider}|${cfg.endpoint || ''}|${cfg.bucket}|${cfg.accessKeyId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(cfg);
  }
  return deduped;
}

export async function fetchVaultObjectDetailed(
  storageKey: string,
  overrideCfg?: S3StorageConfig | S3StorageConfig[] | null
): Promise<{
  buffer: Buffer | null;
  notFound: boolean;
  error?: string;
}> {
  const candidates = normalizeCandidateConfigs(overrideCfg);
  if (candidates.length === 0) {
    return { buffer: null, notFound: true };
  }
  let allConfirmedNotFound = true;
  const errors: string[] = [];

  for (const cfg of candidates) {
    try {
      const { res } = await signedS3Request(cfg, 'GET', storageKey, {}, undefined, undefined, 12000);
      if (res.ok) {
        const ab = await res.arrayBuffer();
        return { buffer: Buffer.from(ab), notFound: false };
      }
      const errText = await res.text().catch(() => '');
      const parsed = parseS3ErrorText(errText);
      if (res.status === 404 && (!parsed.code || parsed.code === 'NoSuchKey' || parsed.code === 'NotFound')) {
        continue;
      }
      allConfirmedNotFound = false;
      errors.push(`${cfg.bucket}: HTTP ${res.status}${parsed.code ? ` (${parsed.code})` : ''}`);
    } catch (err) {
      allConfirmedNotFound = false;
      errors.push(`${cfg.bucket}: ${err instanceof Error ? err.message : 'network error'}`);
    }
  }

  return {
    buffer: null,
    notFound: allConfirmedNotFound && errors.length === 0,
    error: errors.length > 0 ? errors.join('; ') : undefined,
  };
}

export async function getVaultObject(
  storageKey: string,
  overrideCfg?: S3StorageConfig | S3StorageConfig[] | null
): Promise<Buffer | null> {
  const res = await fetchVaultObjectDetailed(storageKey, overrideCfg);
  return res.buffer;
}

export async function deleteVaultObject(
  storageKey: string,
  overrideCfg?: S3StorageConfig | S3StorageConfig[] | null
): Promise<void> {
  const candidates = normalizeCandidateConfigs(overrideCfg);
  for (const cfg of candidates) {
    await signedS3Request(cfg, 'DELETE', storageKey, {}, undefined, undefined, 8000).catch(() => undefined);
  }
}

export async function headRemoteS3Object(
  cfg: S3StorageConfig,
  objectKey: string
): Promise<{
  exists: boolean;
  addressingStyle?: 'virtual-hosted' | 'path-style';
  contentLength?: number;
  lastModified?: string;
}> {
  try {
    const { res, style } = await signedS3Request(cfg, 'HEAD', objectKey, {}, undefined, undefined, 6000);
    if (res.ok) {
      const lenRaw = Number(res.headers.get('content-length') || 0);
      const lastModified = res.headers.get('last-modified') || undefined;
      return {
        exists: true,
        addressingStyle: style,
        contentLength: Number.isFinite(lenRaw) && lenRaw > 0 ? lenRaw : undefined,
        lastModified,
      };
    }
    return { exists: false };
  } catch {
    return { exists: false };
  }
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

function createPresignedS3MethodUrl(
  cfg: S3StorageConfig,
  method: 'GET' | 'PUT',
  objectKey: string,
  expiresSeconds = 300,
  downloadFilename?: string
): string {
  const defaultEp =
    cfg.provider === 'Cloudflare R2' && cfg.accountId
      ? `https://${cfg.accountId}.r2.cloudflarestorage.com`
      : DEFAULT_TRIGIS_ENDPOINT;
  const bucket = cfg.bucket.trim();
  const baseEndpoint = normalizeBaseEndpointForBucket(cfg.endpoint, defaultEp, bucket);
  const region = (cfg.region || 'auto').trim() || 'auto';

  const baseUrl = new URL(baseEndpoint);
  const basePath = baseUrl.pathname.replace(/\/+$/, '');
  const rawKeyPart = `/${objectKey.replace(/^\/+/, '')}`;
  const style: 'virtual-hosted' | 'path-style' =
    cfg.addressingStyle === 'path-style' ? 'path-style' : 'virtual-hosted';

  let targetOrigin: string;
  let targetHostHeader: string;
  let fullPath: string;

  if (style === 'virtual-hosted') {
    const vhHost = `${bucket}.${baseUrl.hostname}`;
    const safeVhBase = normalizeSafeS3Endpoint(
      `${baseUrl.protocol}//${vhHost}${baseUrl.port ? `:${baseUrl.port}` : ''}`,
      defaultEp
    );
    const vhUrl = new URL(safeVhBase);
    targetOrigin = vhUrl.origin;
    targetHostHeader = vhUrl.host;
    fullPath = encodeS3Path((basePath || '') + rawKeyPart);
  } else {
    targetOrigin = baseUrl.origin;
    targetHostHeader = baseUrl.host;
    fullPath = encodeS3Path(`${basePath}/${bucket}${rawKeyPart}`);
  }

  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const clampedExpires = Math.max(60, Math.min(604800, Math.round(expiresSeconds)));

  const queryParams: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${cfg.accessKeyId.trim()}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(clampedExpires),
    'X-Amz-SignedHeaders': 'host',
  };
  if (method === 'GET' && downloadFilename) {
    const safeFilename = downloadFilename.replace(/["\\\r\n]/g, '');
    if (safeFilename) {
      queryParams['response-content-disposition'] = `attachment; filename="${safeFilename}"`;
    }
  }

  const canonicalQuery = Object.keys(queryParams)
    .sort()
    .map((k) => `${encodeRfc3986(k)}=${encodeRfc3986(queryParams[k])}`)
    .join('&');

  const canonicalHeaders = `host:${targetHostHeader}\n`;
  const signedHeaders = 'host';
  const canonicalRequest = [method, fullPath, canonicalQuery, canonicalHeaders, signedHeaders, 'UNSIGNED-PAYLOAD'].join(
    '\n'
  );
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey.trim()}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  return `${targetOrigin}${fullPath}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export function createPresignedS3GetUrl(
  cfg: S3StorageConfig,
  objectKey: string,
  expiresSeconds = 300,
  downloadFilename?: string
): string {
  return createPresignedS3MethodUrl(cfg, 'GET', objectKey, expiresSeconds, downloadFilename);
}

export function createPresignedS3PutUrl(
  cfg: S3StorageConfig,
  objectKey: string,
  expiresSeconds = 600
): string {
  return createPresignedS3MethodUrl(cfg, 'PUT', objectKey, expiresSeconds);
}

function escapeXmlValue(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function ensureS3BucketCorsForOrigin(
  cfg: S3StorageConfig,
  allowedOrigin: string
): Promise<{ ok: boolean; error?: string }> {
  let originToUse = '*';
  try {
    const parsed = new URL(allowedOrigin);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      originToUse = parsed.origin;
    }
  } catch {
    originToUse = '*';
  }

  try {
    const existingRes = await signedS3Request(cfg, 'GET', null, { cors: '' }, undefined, undefined, 5000);
    if (existingRes.res.ok) {
      const xml = await existingRes.res.text().catch(() => '');
      if (
        (xml.includes(`<AllowedOrigin>${originToUse}</AllowedOrigin>`) ||
          xml.includes('<AllowedOrigin>*</AllowedOrigin>')) &&
        xml.includes('<AllowedMethod>PUT</AllowedMethod>')
      ) {
        return { ok: true };
      }
    }

    const corsXml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<CORSConfiguration>',
      '  <CORSRule>',
      `    <AllowedOrigin>${escapeXmlValue(originToUse)}</AllowedOrigin>`,
      '    <AllowedMethod>GET</AllowedMethod>',
      '    <AllowedMethod>HEAD</AllowedMethod>',
      '    <AllowedMethod>PUT</AllowedMethod>',
      '    <AllowedHeader>*</AllowedHeader>',
      '    <ExposeHeader>ETag</ExposeHeader>',
      '    <MaxAgeSeconds>3600</MaxAgeSeconds>',
      '  </CORSRule>',
      '</CORSConfiguration>',
    ].join('\n');

    const bodyBuf = Buffer.from(corsXml, 'utf8');
    const contentMd5 = crypto.createHash('md5').update(bodyBuf).digest('base64');
    const putRes = await signedS3Request(
      cfg,
      'PUT',
      null,
      { cors: '' },
      bodyBuf,
      'application/xml',
      7000,
      { 'Content-MD5': contentMd5 }
    );
    if (putRes.res.ok) {
      return { ok: true };
    }
    const errTxt = await putRes.res.text().catch(() => '');
    return { ok: false, error: errTxt || `HTTP ${putRes.res.status}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'CORS setup failed' };
  }
}

