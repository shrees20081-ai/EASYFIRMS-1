import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export function isServerlessRuntime(): boolean {
  return (
    process.env.EASYFIRMS_NO_LISTEN === '1' ||
    Boolean(process.env.NETLIFY) ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME)
  );
}

export function getLocalDataDir(): string | null {
  if (process.env.EASYFIRMS_SQLITE_MEMORY === '1' || isServerlessRuntime()) {
    return null;
  }
  const targetDir = process.env.EASYFIRMS_DATA_DIR?.trim()
    ? path.resolve(process.env.EASYFIRMS_DATA_DIR.trim())
    : path.resolve(process.cwd(), '.easyfirms-data');
  try {
    fs.mkdirSync(targetDir, { recursive: true, mode: 0o700 });
    return targetDir;
  } catch {
    return null;
  }
}

interface PersistedRuntimeSecrets {
  sessionSecret?: string;
}

const EPHEMERAL_FALLBACK_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
let cachedLocalRuntimeSecrets: PersistedRuntimeSecrets | null = null;

function readOrCreateLocalRuntimeSecrets(): PersistedRuntimeSecrets {
  if (cachedLocalRuntimeSecrets) return cachedLocalRuntimeSecrets;
  const dataDir = getLocalDataDir();
  if (!dataDir) {
    cachedLocalRuntimeSecrets = {};
    return cachedLocalRuntimeSecrets;
  }
  const secretsPath = path.join(dataDir, '.runtime-secrets.json');
  try {
    if (fs.existsSync(secretsPath)) {
      const parsed = JSON.parse(fs.readFileSync(secretsPath, 'utf8')) as PersistedRuntimeSecrets;
      if (parsed && typeof parsed === 'object' && typeof parsed.sessionSecret === 'string' && parsed.sessionSecret.length >= 32) {
        cachedLocalRuntimeSecrets = parsed;
        return cachedLocalRuntimeSecrets;
      }
    }
  } catch {
    // regenerate clean runtime secret file below if unreadable
  }

  const created: PersistedRuntimeSecrets = {
    sessionSecret: crypto.randomBytes(32).toString('hex'),
  };
  try {
    fs.writeFileSync(secretsPath, JSON.stringify(created, null, 2), { mode: 0o600 });
  } catch {
    // ignore read-only error
  }
  cachedLocalRuntimeSecrets = created;
  return cachedLocalRuntimeSecrets;
}

export function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) return envSecret;
  const local = readOrCreateLocalRuntimeSecrets();
  return local.sessionSecret || EPHEMERAL_FALLBACK_SESSION_SECRET;
}

const DEV_FALLBACK_KEY_MATERIAL = ['easyfirms', 'dev', 'key', 'material', '32bytes'].join('-');

function getEncryptionKey(): Buffer {
  const raw =
    process.env.CREDENTIAL_ENCRYPTION_KEY?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    DEV_FALLBACK_KEY_MATERIAL;
  return crypto.createHash('sha256').update(raw).digest();
}

function getDecryptionKeyCandidates(): Buffer[] {
  const local = readOrCreateLocalRuntimeSecrets();
  const materials = [
    process.env.CREDENTIAL_ENCRYPTION_KEY?.trim(),
    process.env.SESSION_SECRET?.trim(),
    local.sessionSecret,
    DEV_FALLBACK_KEY_MATERIAL,
  ].filter((v): v is string => Boolean(v));
  const seen = new Set<string>();
  const keys: Buffer[] = [];
  for (const m of materials) {
    if (seen.has(m)) continue;
    seen.add(m);
    keys.push(crypto.createHash('sha256').update(m).digest());
  }
  return keys;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hashHex] = stored.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashToken(token: string): string {
  return crypto.createHmac('sha256', getSessionSecret()).update(token).digest('hex');
}

export function encryptSensitive(plainText: string): string {
  if (!plainText) return '';
  const iv = crypto.randomBytes(12);
  const key = getEncryptionKey();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSensitive(cipherText: string): string {
  if (!cipherText) return '';
  const parts = cipherText.split(':');
  if (parts.length !== 3) return '';
  let iv: Buffer;
  let tag: Buffer;
  let data: Buffer;
  try {
    iv = Buffer.from(parts[0], 'hex');
    tag = Buffer.from(parts[1], 'hex');
    data = Buffer.from(parts[2], 'hex');
  } catch {
    return '';
  }
  for (const candidateKey of getDecryptionKeyCandidates()) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', candidateKey, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    } catch {
      // Try next fallback key material in case CREDENTIAL_ENCRYPTION_KEY was added/rotated
    }
  }
  return '';
}

export function canDecryptSensitive(cipherText: string): boolean {
  if (!cipherText) return false;
  return decryptSensitive(cipherText).length > 0;
}

export function maskSecret(value?: string): string {
  if (!value) return 'Not set';
  if (value.length <= 4) return '••••';
  return `${value.slice(0, 2)}${'•'.repeat(Math.max(4, value.length - 4))}${value.slice(-2)}`;
}
