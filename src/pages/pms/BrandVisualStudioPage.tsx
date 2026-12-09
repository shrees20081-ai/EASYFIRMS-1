import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  FolderLock,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pencil,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { api, downloadAuthenticatedFile, fetchAuthenticatedFileBlob, formatDateDisplay } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { EmptyState, LoadingSpinner, useToast } from '../../components/ui/SharedUI';

export interface BrandAssetItem {
  id: string;
  firm_id: string;
  mode: 'create' | 'edit';
  prompt: string;
  aspect_ratio: string;
  image_size: string;
  mime_type: string;
  file_name: string;
  text_note: string;
  saved_file_id: string;
  is_website_banner: number;
  created_by_name: string;
  created_at: string;
}

const CA_PROMPT_PRESETS = [
  {
    label: 'CA Website Hero Banner',
    aspect: '16:9',
    prompt:
      'Minimal architectural studio banner for an Indian Chartered Accountants advisory firm, warm walnut desk, brass emblem, dark slate glass facade, soft daylight, clean copy space on left, photorealistic editorial photography',
  },
  {
    label: 'GST Compliance Digest Visual',
    aspect: '4:3',
    prompt:
      'Modern corporate fintech illustration of Indian GST & Income Tax compliance workflow, cobalt blue and crisp ivory stationery, clean minimal desk composition, studio lighting',
  },
  {
    label: 'Wide Portal Header Ribbon',
    aspect: '4:1',
    prompt:
      'Wide subtle minimalist geometric skyline and frosted glass ribbon in deep slate blue and brushed gold accents, ideal for a Chartered Accountant client login header',
  },
  {
    label: 'Tax Audit Briefing Card',
    aspect: '1:1',
    prompt:
      'Editorial still life of bound statutory financial audit ledger, fountain pen, and precision brass scale on dark slate desk, warm directional studio lighting',
  },
];

export function AuthenticatedAssetImage({
  assetId,
  alt,
  className = '',
  directDataUrl,
}: {
  assetId: string;
  alt: string;
  className?: string;
  directDataUrl?: string;
}) {
  const [src, setSrc] = useState<string>(directDataUrl || '');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (directDataUrl) {
      setSrc(directDataUrl);
      setFailed(false);
      return;
    }
    let active = true;
    let objectUrl = '';
    const controller = new AbortController();

    fetchAuthenticatedFileBlob(`/ai-studio/assets/${assetId}/content`, controller.signal)
      .then(({ blob }) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
        setFailed(false);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [assetId, directDataUrl]);

  if (failed) {
    return (
      <div className={`flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-400 text-xs ${className}`}>
        Preview unavailable
      </div>
    );
  }

  if (!src) {
    return (
      <div className={`flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-400 text-xs ${className}`}>
        <Loader2 className="w-4 h-4 animate-spin" />
      </div>
    );
  }

  return <img src={src} alt={alt} onError={() => setFailed(true)} className={className} />;
}

export function BrandVisualStudioWorkspace({
  compactForWebsiteBuilder = false,
  onBannerApplied,
}: {
  compactForWebsiteBuilder?: boolean;
  onBannerApplied?: (asset: BrandAssetItem) => void;
}) {
  const { firm } = useAuth();
  const { notify } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [assets, setAssets] = useState<BrandAssetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'create' | 'edit'>('create');
  const [prompt, setPrompt] = useState(CA_PROMPT_PRESETS[0].prompt);
  const [aspectRatio, setAspectRatio] = useState<'1:1' | '16:9' | '4:3' | '3:4' | '4:1'>('16:9');
  const [imageSize, setImageSize] = useState<'1K' | '2K'>('1K');

  const [sourceAssetId, setSourceAssetId] = useState<string>('');
  const [uploadedRefDataUrl, setUploadedRefDataUrl] = useState<string>('');
  const [uploadedRefName, setUploadedRefName] = useState<string>('');

  const [generating, setGenerating] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<BrandAssetItem | null>(null);
  const [latestDataUrl, setLatestDataUrl] = useState<Record<string, string>>({});
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const loadAssets = async () => {
    try {
      const res = await api.get<{ assets: BrandAssetItem[]; websiteBannerAsset: BrandAssetItem | null }>('/ai-studio/assets');
      setAssets(res.assets || []);
      if (!selectedAsset && res.assets?.[0]) {
        setSelectedAsset(res.assets[0]);
      }
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAssets();
  }, []);

  const handleUploadReference = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      notify('Please select a PNG, JPEG, or WebP image file.', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      notify('Reference image must be 8 MB or smaller.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result) {
        setUploadedRefDataUrl(result);
        setUploadedRefName(file.name);
        setSourceAssetId('');
        setMode('edit');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) {
      notify('Enter a visual description prompt first.', 'error');
      return;
    }
    if (mode === 'edit' && !sourceAssetId && !uploadedRefDataUrl) {
      notify('Upload a reference image or click "Edit This Visual" on an existing firm asset.', 'error');
      return;
    }
    setGenerating(true);
    try {
      const res = await api.post<{ asset: BrandAssetItem; dataUrl: string; textNote?: string }>('/ai-studio/generate', {
        mode,
        prompt: prompt.trim(),
        aspectRatio,
        imageSize,
        sourceAssetId: mode === 'edit' ? sourceAssetId || undefined : undefined,
        sourceImageDataUrl: mode === 'edit' && !sourceAssetId ? uploadedRefDataUrl : undefined,
      });
      setLatestDataUrl((prev) => ({ ...prev, [res.asset.id]: res.dataUrl }));
      setAssets((prev) => [res.asset, ...prev]);
      setSelectedAsset(res.asset);
      notify(mode === 'edit' ? 'Edited visual generated via Gemini Nano Banana 2.1.' : 'New firm visual generated.');
    } catch (err: any) {
      notify(err.message || 'Image generation failed.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const startEditAsset = (asset: BrandAssetItem) => {
    setMode('edit');
    setSourceAssetId(asset.id);
    setUploadedRefDataUrl('');
    setUploadedRefName('');
    setPrompt(`Refine and enhance this visual for ${firm?.name || 'our CA firm'}: `);
  };

  const saveToVault = async (asset: BrandAssetItem) => {
    setActionBusyId(asset.id);
    try {
      const res = await api.post<{ fileId: string; provider?: string }>(`/ai-studio/assets/${asset.id}/save-to-vault`);
      setAssets((prev) => prev.map((a) => (a.id === asset.id ? { ...a, saved_file_id: res.fileId } : a)));
      setSelectedAsset((prev) => (prev?.id === asset.id ? { ...prev, saved_file_id: res.fileId } : prev));
      notify(`Saved to Firm Documents Vault (${res.provider || 'Vault'}).`);
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const applyAsWebsiteBanner = async (asset: BrandAssetItem) => {
    setActionBusyId(asset.id);
    try {
      await api.post(`/ai-studio/assets/${asset.id}/apply-website-banner`);
      setAssets((prev) => prev.map((a) => ({ ...a, is_website_banner: a.id === asset.id ? 1 : 0 })));
      const updated = { ...asset, is_website_banner: 1 };
      setSelectedAsset((prev) => (prev?.id === asset.id ? updated : prev));
      onBannerApplied?.(updated);
      notify('Applied as your CA Firm Website hero banner.');
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  const deleteAsset = async (asset: BrandAssetItem) => {
    setActionBusyId(asset.id);
    try {
      await api.del(`/ai-studio/assets/${asset.id}`);
      const remaining = assets.filter((a) => a.id !== asset.id);
      setAssets(remaining);
      if (selectedAsset?.id === asset.id) {
        setSelectedAsset(remaining[0] || null);
      }
      if (sourceAssetId === asset.id) {
        setSourceAssetId('');
      }
      notify('Visual removed from Brand Studio.');
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Left: Prompt & Reference Composer (5 cols) */}
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-white">
              <Wand2 className="w-4 h-4 text-blue-600" />
              <span>Create &amp; Edit Visuals</span>
            </div>
            <span className="font-mono-tabular text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900">
              gemini-nano-banana-2.1
            </span>
          </div>

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setMode('create')}
              className={`py-2 px-3 rounded-md font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                mode === 'create'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" /> Create from Text
            </button>
            <button
              type="button"
              onClick={() => setMode('edit')}
              className={`py-2 px-3 rounded-md font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                mode === 'edit'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" /> Edit Image
            </button>
          </div>

          {/* Reference Image Area when in Edit Mode */}
          {mode === 'edit' && (
            <div className="p-3.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-200">Reference Image Source</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadReference}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-500 font-medium"
                >
                  <Upload className="w-3 h-3" /> Upload Image
                </button>
              </div>

              {sourceAssetId ? (
                <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AuthenticatedAssetImage
                      assetId={sourceAssetId}
                      directDataUrl={latestDataUrl[sourceAssetId]}
                      alt="Selected source visual"
                      className="w-12 h-9 rounded object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                    />
                    <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                      Gallery Asset · {sourceAssetId}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSourceAssetId('')}
                    aria-label="Clear source asset"
                    className="p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : uploadedRefDataUrl ? (
                <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={uploadedRefDataUrl}
                      alt={uploadedRefName}
                      className="w-12 h-9 rounded object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                    />
                    <span className="truncate font-medium text-slate-700 dark:text-slate-200">{uploadedRefName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedRefDataUrl('');
                      setUploadedRefName('');
                    }}
                    aria-label="Clear uploaded image"
                    className="p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Upload any PNG/JPG/WebP photo above or click &ldquo;Edit This Visual&rdquo; on any item in your firm gallery.
                </p>
              )}
            </div>
          )}

          {/* Quick CA Presets */}
          {mode === 'create' && (
            <div>
              <div className="text-[11px] font-semibold text-slate-500 mb-1.5">CA Practice Prompt Templates</div>
              <div className="flex flex-wrap gap-1.5">
                {CA_PROMPT_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setPrompt(preset.prompt);
                      setAspectRatio(preset.aspect as any);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:border-blue-500 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Prompt */}
          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              {mode === 'edit' ? 'Edit Instructions *' : 'Visual Description Prompt *'}
            </label>
            <textarea
              required
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                mode === 'edit'
                  ? 'Describe changes (e.g., Warm sunset lighting, add brass CA emblem on left, replace backdrop with glass boardroom)'
                  : 'Describe the CA firm website banner, poster, or brand graphic...'
              }
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-transparent focus:outline-none focus:border-blue-600"
            />
          </div>

          {/* Aspect Ratio & Quality */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">Aspect Ratio</label>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as any)}
                className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              >
                <option value="16:9">16:9 · Website Hero</option>
                <option value="4:1">4:1 · Wide Header Banner</option>
                <option value="4:3">4:3 · Case Study Card</option>
                <option value="1:1">1:1 · Social / Portal Tile</option>
                <option value="3:4">3:4 · Vertical Poster</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">Resolution</label>
              <select
                value={imageSize}
                onChange={(e) => setImageSize(e.target.value as any)}
                className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              >
                <option value="1K">1K · Fast Studio</option>
                <option value="2K">2K · High Resolution</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={generating}
            className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {generating
              ? mode === 'edit'
                ? 'Applying Edit with Nano Banana 2.1...'
                : 'Generating Firm Visual...'
              : mode === 'edit'
                ? 'Generate Edited Visual'
                : 'Generate Firm Visual'}
          </button>
        </form>

        {/* Right: Active Result Stage & Firm Gallery (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          {/* Active Canvas Preview */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-blue-600" />
                <span>{selectedAsset ? `Active Preview · ${selectedAsset.aspect_ratio} (${selectedAsset.image_size})` : 'Studio Canvas'}</span>
              </div>
              {selectedAsset && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => startEditAsset(selectedAsset)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-500 font-medium"
                  >
                    <Pencil className="w-3 h-3" /> Edit This Visual
                  </button>
                  <button
                    type="button"
                    disabled={actionBusyId === selectedAsset.id}
                    onClick={() => saveToVault(selectedAsset)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-500 font-medium disabled:opacity-50"
                  >
                    <FolderLock className="w-3 h-3" />
                    {selectedAsset.saved_file_id ? 'Saved in Vault' : 'Save to Vault'}
                  </button>
                  <button
                    type="button"
                    disabled={actionBusyId === selectedAsset.id}
                    onClick={() => applyAsWebsiteBanner(selectedAsset)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold transition-colors disabled:opacity-50 ${
                      selectedAsset.is_website_banner
                        ? 'bg-emerald-600 text-white'
                        : 'bg-blue-700 hover:bg-blue-800 text-white'
                    }`}
                  >
                    {selectedAsset.is_website_banner ? <CheckCircle2 className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                    {selectedAsset.is_website_banner ? 'Active Website Banner' : 'Use in Website Builder'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadAuthenticatedFile(`/ai-studio/assets/${selectedAsset.id}/content`, selectedAsset.file_name).catch(
                        (err) => notify(err.message, 'error')
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    title="Download PNG/JPG"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {loading ? (
              <div className="p-12">
                <LoadingSpinner label="Loading firm brand visuals..." />
              </div>
            ) : selectedAsset ? (
              <div>
                <div className="bg-slate-950 flex items-center justify-center max-h-[380px] overflow-hidden">
                  <AuthenticatedAssetImage
                    assetId={selectedAsset.id}
                    directDataUrl={latestDataUrl[selectedAsset.id]}
                    alt={selectedAsset.prompt}
                    className="max-h-[380px] w-full object-contain"
                  />
                </div>
                <div className="p-3.5 border-t border-slate-100 dark:border-slate-800 text-xs space-y-1">
                  <p className="text-slate-700 dark:text-slate-200 font-medium line-clamp-2">{selectedAsset.prompt}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      Created by {selectedAsset.created_by_name} · {formatDateDisplay(selectedAsset.created_at)}
                    </span>
                    <span className="font-mono-tabular uppercase">{selectedAsset.mode}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8">
                <EmptyState
                  icon={Sparkles}
                  title="Create your first CA brand visual"
                  description="Pick a template or enter a custom prompt on the left to generate banners, client portal headers, and compliance visuals."
                />
              </div>
            )}
          </div>

          {/* Firm Brand Gallery Grid */}
          {!compactForWebsiteBuilder && assets.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-blue-600" />
                  {firm?.name || 'Firm'} Visual Library ({assets.length})
                </span>
                <span className="text-[11px] text-slate-500">Click any visual to inspect, edit, or publish</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {assets.map((item) => {
                  const active = selectedAsset?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`group rounded-xl border overflow-hidden transition-all ${
                        active
                          ? 'border-blue-600 ring-1 ring-blue-600'
                          : 'border-slate-200 dark:border-slate-800 hover:border-blue-400'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedAsset(item)}
                        className="w-full block text-left"
                      >
                        <div className="aspect-[16/10] bg-slate-950 overflow-hidden relative">
                          <AuthenticatedAssetImage
                            assetId={item.id}
                            directDataUrl={latestDataUrl[item.id]}
                            alt={item.prompt}
                            className="w-full h-full object-cover"
                          />
                          {Number(item.is_website_banner) === 1 && (
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold">
                              Website Banner
                            </span>
                          )}
                        </div>
                      </button>
                      <div className="p-2 flex items-center justify-between gap-1.5 text-[11px] bg-white dark:bg-slate-900">
                        <span className="truncate text-slate-600 dark:text-slate-300 font-mono-tabular">
                          {item.aspect_ratio} · {item.mode}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditAsset(item)}
                            title="Edit visual"
                            className="p-1 text-slate-500 hover:text-blue-600"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteAsset(item)}
                            title="Delete visual"
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function BrandVisualStudioPage() {
  const { firm } = useAuth();
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-blue-600" />
            Brand &amp; Visual Studio
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Create and edit bespoke CA firm website banners, compliance infographics, and portal headers for {firm?.name || 'your firm'}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Link
            to="/pms/books"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg font-medium hover:border-blue-500"
          >
            <Globe className="w-3.5 h-3.5 text-blue-600" /> Open EASYFIRMS Books
          </Link>
          <Link
            to="/pms/documents"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg font-medium hover:border-blue-500"
          >
            <FolderLock className="w-3.5 h-3.5 text-blue-600" /> Firm Documents Vault
          </Link>
        </div>
      </div>

      <BrandVisualStudioWorkspace />
    </div>
  );
}
