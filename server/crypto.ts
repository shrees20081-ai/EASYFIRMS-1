import crypto from 'crypto';

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

export function getSessionSecret(): string {
  return process.env.SESSION_SECRET || EPHEMERAL_SESSION_SECRET;
}

function getEncryptionKey(): Buffer {
  const raw = process.env.CREDENTIAL_ENCRYPTION_KEY || process.env.SESSION_SECRET || 'easyfirms-dev-key-material-32bytes';
  return crypto.createHash('sha256').update(raw).digest();
}

function getDecryptionKeyCandidates(): Buffer[] {
  const materials = [
    process.env.CREDENTIAL_ENCRYPTION_KEY?.trim(),
    process.env.SESSION_SECRET?.trim(),
    'easyfirms-dev-key-material-32bytes',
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

export function maskSecret(value?: string): string {
  if (!value) return 'Not set';
  if (value.length <= 4) return '••••';
  return `${value.slice(0, 2)}${'•'.repeat(Math.max(4, value.length - 4))}${value.slice(-2)}`;
}
