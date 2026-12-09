import { GoogleGenAI } from '@google/genai';
import { Router } from 'express';
import { db, uid } from '../db';
import { logActivity, rateLimit, requireAuth } from '../middleware';
import { buildContentDisposition, hasPromptInjectionAttempt, logSecurityEvent } from '../security';
import { deleteVaultObject, getVaultObject } from '../trigisVault';
import { getAllStorageConfigsForFile, storeFirmDocumentWithTierRouting } from './pmsOperations';

const router = Router();
router.use('/ai-studio', requireAuth);
const DAILY_GENERATION_LIMIT = 50;
const MAX_REF_IMAGE_BYTES = 4 * 1024 * 1024;

const ALLOWED_ASPECT_RATIOS = new Set(['1:1', '3:4', '4:3', '9:16', '16:9', '1:4', '1:8', '4:1', '8:1']);
const ALLOWED_IMAGE_SIZES = new Set(['1K', '2K', '4K']);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseDataUrlImage(dataUrl: string): { mimeType: string; data: string } | null {
  const match = String(dataUrl || '')
    .trim()
    .match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  return { mimeType, data: match[2] };
}

router.get('/ai-studio/assets', (req, res) => {
  const firmId = req.auth!.firmId;
  const assets = db
    .prepare(
      `SELECT id, firm_id, mode, prompt, aspect_ratio, image_size, mime_type, file_name,
              text_note, saved_file_id, is_website_banner, created_by_name, created_at
       FROM firm_brand_assets
       WHERE firm_id = ?
       ORDER BY created_at DESC
       LIMIT 36`
    )
    .all(firmId) as any[];

  const websiteBannerAsset = assets.find((a) => Number(a.is_website_banner) === 1) || null;
  res.json({ assets, websiteBannerAsset });
});

router.get('/ai-studio/assets/:id/content', async (req, res) => {
  const firmId = req.auth!.firmId;
  const asset = db
    .prepare('SELECT id, mime_type, file_name, storage_key FROM firm_brand_assets WHERE id = ? AND firm_id = ?')
    .get(req.params.id, firmId) as any;
  if (!asset) {
    return res.status(404).json({ error: 'Visual asset not found.' });
  }
  const candidates = getAllStorageConfigsForFile('', firmId);
  const buf = await getVaultObject(asset.storage_key, candidates);
  if (!buf) {
    return res.status(404).json({ error: 'Visual asset bytes missing from storage.' });
  }
  res.setHeader('Content-Type', asset.mime_type || 'image/png');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', buildContentDisposition('inline', asset.file_name || 'brand-visual.png', 'brand-visual.png'));
  res.setHeader('Cache-Control', 'private, max-age=3600');
  return res.send(buf);
});

router.post('/ai-studio/generate', rateLimit(20, 60_000), async (req, res) => {
  const firmId = req.auth!.firmId;
  const rawPrompt = String(req.body?.prompt || '').trim();
  if (!rawPrompt || rawPrompt.length < 4) {
    return res.status(400).json({ error: 'Please enter a descriptive visual prompt (at least 4 characters).' });
  }
  if (rawPrompt.length > 2000) {
    return res.status(400).json({ error: 'Prompt must be 2,000 characters or fewer.' });
  }
  if (hasPromptInjectionAttempt(rawPrompt)) {
    logSecurityEvent({
      eventType: 'ai_prompt_injection_blocked',
      severity: 'warning',
      actorUserId: req.auth!.userId,
      actorEmail: req.auth!.email,
      firmId,
      req,
      targetResource: 'ai_studio',
      details: 'Blocked disallowed instruction-override or secret-exfiltration phrase in image prompt',
    });
    return res.status(400).json({ error: 'Prompt contains disallowed instruction-override phrases. Describe only the visual artwork.' });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error:
        'Gemini API key is not configured yet. Please select a paid Gemini API key in AI Studio Settings / Secrets to run gemini-nano-banana-2.1.',
    });
  }

  const recentCount = (
    db
      .prepare("SELECT COUNT(*) as c FROM firm_brand_assets WHERE firm_id = ? AND created_at >= datetime('now', '-24 hours')")
      .get(firmId) as { c: number }
  )?.c;
  if (Number(recentCount || 0) >= DAILY_GENERATION_LIMIT) {
    return res.status(429).json({ error: `Daily AI visual limit (${DAILY_GENERATION_LIMIT}/24h) reached for this firm.` });
  }

  const mode = req.body?.mode === 'edit' ? 'edit' : 'create';
  const aspectRatio = ALLOWED_ASPECT_RATIOS.has(String(req.body?.aspectRatio || ''))
    ? String(req.body.aspectRatio)
    : '16:9';
  const imageSize = ALLOWED_IMAGE_SIZES.has(String(req.body?.imageSize || ''))
    ? String(req.body.imageSize)
    : '1K';
  const sourceAssetId = String(req.body?.sourceAssetId || '').trim();
  const sourceImageDataUrl = String(req.body?.sourceImageDataUrl || '').trim();

  const parts: Array<
    | { text: string }
    | { inlineData: { data: string; mimeType: string } }
  > = [];

  if (mode === 'edit') {
    let sourceBase64 = '';
    let sourceMime = 'image/png';

    if (sourceAssetId) {
      const existing = db
        .prepare('SELECT id, mime_type, storage_key FROM firm_brand_assets WHERE id = ? AND firm_id = ?')
        .get(sourceAssetId, firmId) as any;
      if (!existing) {
        return res.status(404).json({ error: 'Selected source visual was not found in your firm gallery.' });
      }
      const existingBuf = await getVaultObject(existing.storage_key);
      if (!existingBuf) {
        return res.status(404).json({ error: 'Source visual content could not be loaded.' });
      }
      sourceBase64 = existingBuf.toString('base64');
      sourceMime = existing.mime_type || 'image/png';
    } else if (sourceImageDataUrl) {
      const parsed = parseDataUrlImage(sourceImageDataUrl);
      if (!parsed) {
        return res.status(400).json({ error: 'Uploaded reference image must be a valid PNG, JPEG, or WebP file.' });
      }
      if (Buffer.byteLength(parsed.data, 'base64') > MAX_REF_IMAGE_BYTES) {
        return res.status(400).json({ error: 'Reference image exceeds maximum size of 4 MB.' });
      }
      sourceBase64 = parsed.data;
      sourceMime = parsed.mimeType;
    } else {
      return res.status(400).json({ error: 'Edit mode requires either a reference image upload or an existing gallery visual.' });
    }

    parts.push({
      inlineData: {
        data: sourceBase64,
        mimeType: sourceMime,
      },
    });
  }

  parts.push({
    text: `Generate a professional visual illustration only for an Indian CA/tax practice brand asset. Visual specification: ${rawPrompt}`,
  });

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-nano-banana-2.1',
      contents: { parts },
      config: {
        imageConfig: {
          aspectRatio,
          imageSize,
        },
      },
    });

    let generatedBase64 = '';
    let generatedMime = 'image/png';
    const textNotes: string[] = [];

    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        generatedBase64 = part.inlineData.data;
        generatedMime = part.inlineData.mimeType || 'image/png';
      } else if (part.text) {
        textNotes.push(part.text);
      }
    }

    if (!generatedBase64) {
      return res.status(502).json({
        error: textNotes.join(' ').trim() || 'Model completed without returning an image. Please refine your prompt and retry.',
      });
    }

    const buffer = Buffer.from(generatedBase64, 'base64');
    const ext = generatedMime.includes('jpeg') ? 'jpg' : generatedMime.includes('webp') ? 'webp' : 'png';
    const id = uid('brd');
    const fileName = `brand-studio-${id}.${ext}`;
    const storageKey = `${firmId}/brand-studio/${fileName}`;

    await storeFirmDocumentWithTierRouting({
      storageKey,
      firmId,
      fileName,
      mimeType: generatedMime,
      buffer,
      actorName: req.auth!.fullName,
    });

    const textNote = textNotes.join('\n').trim();
    db.prepare(
      `INSERT INTO firm_brand_assets (id, firm_id, mode, prompt, aspect_ratio, image_size, mime_type, storage_key, file_name, text_note, created_by_user_id, created_by_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      firmId,
      mode,
      rawPrompt,
      aspectRatio,
      imageSize,
      generatedMime,
      storageKey,
      fileName,
      textNote,
      req.auth!.userId,
      req.auth!.fullName
    );

    const asset = db.prepare('SELECT * FROM firm_brand_assets WHERE id = ?').get(id);
    logActivity(firmId, req.auth!.userId, req.auth!.fullName, 'AI Brand Studio', 'firm_brand_asset', id, `${mode} (${aspectRatio}, ${imageSize})`);

    return res.status(201).json({
      asset,
      textNote,
      dataUrl: `data:${generatedMime};base64,${generatedBase64}`,
    });
  } catch (err: any) {
    const status = Number(err?.status || err?.statusCode || 502);
    const rawMsg = err?.message || 'Image generation failed.';
    let friendly = rawMsg;
    if (/PERMISSION_DENIED|API_KEY_INVALID/i.test(rawMsg)) {
      friendly = 'Gemini API key permission denied or invalid. Check your selected key in Settings > Secrets.';
    } else if (/RESOURCE_EXHAUSTED|429/i.test(rawMsg)) {
      friendly = 'Gemini quota exceeded or paid key required for gemini-nano-banana-2.1. Select a billing-enabled key in Settings > Secrets.';
    }
    return res.status(status >= 400 && status < 600 ? status : 502).json({ error: friendly });
  }
});

router.post('/ai-studio/assets/:id/apply-website-banner', (req, res) => {
  const firmId = req.auth!.firmId;
  const asset = db
    .prepare('SELECT id, file_name FROM firm_brand_assets WHERE id = ? AND firm_id = ?')
    .get(req.params.id, firmId) as any;
  if (!asset) {
    return res.status(404).json({ error: 'Visual asset not found.' });
  }
  db.prepare('UPDATE firm_brand_assets SET is_website_banner = 0 WHERE firm_id = ?').run(firmId);
  db.prepare('UPDATE firm_brand_assets SET is_website_banner = 1 WHERE id = ? AND firm_id = ?').run(asset.id, firmId);
  logActivity(firmId, req.auth!.userId, req.auth!.fullName, 'Applied Website Banner', 'firm_brand_asset', asset.id, asset.file_name);
  return res.json({ ok: true, bannerAssetId: asset.id });
});

router.post('/ai-studio/assets/:id/save-to-vault', async (req, res) => {
  const firmId = req.auth!.firmId;
  const asset = db
    .prepare('SELECT * FROM firm_brand_assets WHERE id = ? AND firm_id = ?')
    .get(req.params.id, firmId) as any;
  if (!asset) {
    return res.status(404).json({ error: 'Visual asset not found.' });
  }
  if (asset.saved_file_id) {
    return res.json({ ok: true, fileId: asset.saved_file_id, alreadySaved: true });
  }
  const candidates = getAllStorageConfigsForFile('', firmId);
  const buffer = await getVaultObject(asset.storage_key, candidates);
  if (!buffer) {
    return res.status(404).json({ error: 'Visual bytes missing from storage.' });
  }

  const fileId = uid('fil');
  const vaultStorageKey = `${firmId}/${fileId}-${asset.file_name}`;
  const stored = await storeFirmDocumentWithTierRouting({
    firmId,
    clientId: '',
    fileName: asset.file_name,
    mimeType: asset.mime_type || 'image/png',
    buffer,
    storageKey: vaultStorageKey,
    actorName: req.auth!.fullName,
  });

  db.prepare(
    `INSERT INTO files_metadata (id, firm_id, client_id, task_id, contact_id, file_name, mime_type, size_bytes, storage_key, storage_provider, storage_key_id, doc_category, hide_from_client, uploaded_by)
     VALUES (?, ?, '', '', '', ?, ?, ?, ?, ?, ?, 'Brand Studio', 0, ?)`
  ).run(
    fileId,
    firmId,
    asset.file_name,
    asset.mime_type || 'image/png',
    buffer.length,
    vaultStorageKey,
    stored.provider,
    stored.storageKeyId || '',
    req.auth!.userId
  );

  db.prepare('UPDATE firm_brand_assets SET saved_file_id = ? WHERE id = ? AND firm_id = ?').run(fileId, asset.id, firmId);
  logActivity(firmId, req.auth!.userId, req.auth!.fullName, 'Archived Brand Visual to Vault', 'file', fileId, asset.file_name);

  return res.json({ ok: true, fileId, provider: stored.provider });
});

router.delete('/ai-studio/assets/:id', async (req, res) => {
  const firmId = req.auth!.firmId;
  const asset = db
    .prepare('SELECT id, storage_key FROM firm_brand_assets WHERE id = ? AND firm_id = ?')
    .get(req.params.id, firmId) as any;
  if (!asset) {
    return res.status(404).json({ error: 'Visual asset not found.' });
  }
  db.prepare('DELETE FROM firm_brand_assets WHERE id = ? AND firm_id = ?').run(asset.id, firmId);
  await deleteVaultObject(asset.storage_key);
  return res.json({ ok: true });
});

export default router;
