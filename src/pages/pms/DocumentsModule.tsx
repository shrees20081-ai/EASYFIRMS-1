import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Download,
  Eye,
  FileText,
  FolderLock,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  api,
  downloadAuthenticatedFile,
  fetchAuthenticatedFileBlob,
  formatDateDisplay,
} from '../../lib/api';
import { EmptyState, Modal, TableSkeleton, useToast } from '../../components/ui/SharedUI';

const DOC_CATEGORIES = ['General', 'GST', 'Income Tax', 'Audit', 'MCA', 'KYC', 'DSC'] as const;

type PreviewKind = 'pdf' | 'image' | 'text' | 'unsupported';

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function detectPreviewKind(fileName: string, mimeType: string): PreviewKind {
  const lowerName = String(fileName || '').toLowerCase();
  const lowerMime = String(mimeType || '').toLowerCase();
  const ext = lowerName.includes('.') ? lowerName.slice(lowerName.lastIndexOf('.')) : '';

  if (ext === '.pdf' || lowerMime === 'application/pdf') return 'pdf';

  // Render markup/SVG strictly as plain text to avoid executing untrusted scripts
  if (
    ['.txt', '.json', '.csv', '.xml', '.log', '.md', '.html', '.htm', '.svg'].includes(ext) ||
    lowerMime.startsWith('text/') ||
    lowerMime.includes('json') ||
    lowerMime.includes('xml')
  ) {
    return 'text';
  }

  if (
    ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'].includes(ext) ||
    (lowerMime.startsWith('image/') && !lowerMime.includes('svg'))
  ) {
    return 'image';
  }

  return 'unsupported';
}

export interface PreviewFileRecord {
  id: string;
  file_name: string;
  mime_type?: string;
  size_bytes?: number;
  client_name?: string;
  doc_category?: string;
}

export function DocumentPreviewModal({
  file,
  onClose,
}: {
  file: PreviewFileRecord | null;
  onClose: () => void;
}) {
  const { notify } = useToast();
  const [previewKind, setPreviewKind] = useState<PreviewKind>('unsupported');
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string>('');
  const [previewText, setPreviewText] = useState<string>('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string>('');
  const [reloadTick, setReloadTick] = useState(0);
  const previewAbortRef = useRef<AbortController | null>(null);
  const previewUrlRef = useRef<string>('');

  const cleanupPreviewResources = () => {
    if (previewAbortRef.current) {
      previewAbortRef.current.abort();
      previewAbortRef.current = null;
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = '';
    }
  };

  useEffect(() => {
    cleanupPreviewResources();
    setPreviewBlobUrl('');
    setPreviewText('');
    setPreviewError('');

    if (!file) {
      setPreviewLoading(false);
      return;
    }

    const kind = detectPreviewKind(file.file_name, file.mime_type || '');
    setPreviewKind(kind);

    if (kind === 'unsupported') {
      setPreviewLoading(false);
      return;
    }

    const controller = new AbortController();
    previewAbortRef.current = controller;
    setPreviewLoading(true);

    (async () => {
      try {
        const { blob } = await fetchAuthenticatedFileBlob(`/files/${file.id}/view`, controller.signal);
        if (controller.signal.aborted) return;

        if (!blob || blob.size === 0) {
          if (kind === 'text') {
            setPreviewText('(Empty document)');
          } else {
            setPreviewError('This file appears to be empty (0 bytes).');
          }
          return;
        }

        if (kind === 'text') {
          const text = await blob.text();
          if (!controller.signal.aborted) {
            setPreviewText(text);
          }
        } else {
          const typedBlob =
            kind === 'pdf' && blob.type !== 'application/pdf'
              ? new Blob([blob], { type: 'application/pdf' })
              : blob;
          const objectUrl = URL.createObjectURL(typedBlob);
          previewUrlRef.current = objectUrl;
          setPreviewBlobUrl(objectUrl);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setPreviewError(err instanceof Error ? err.message : 'Unable to preview document');
        }
      } finally {
        if (!controller.signal.aborted) {
          setPreviewLoading(false);
        }
      }
    })();

    return () => {
      cleanupPreviewResources();
    };
  }, [file?.id, reloadTick]);

  return (
    <Modal
      open={Boolean(file)}
      onClose={() => {
        cleanupPreviewResources();
        onClose();
      }}
      title={file?.file_name || 'Document Preview'}
      subtitle={
        file
          ? `${file.client_name ? `${file.client_name} · ` : ''}${file.doc_category || 'General'} · ${formatBytes(Number(file.size_bytes || 0))}`
          : undefined
      }
      maxWidth="max-w-4xl"
    >
      {file && (
        <div className="space-y-4">
          {previewLoading ? (
            <div className="h-[50vh] flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              <span>Loading document preview...</span>
            </div>
          ) : previewError ? (
            <div className="p-6 text-center space-y-3 border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50/50 dark:bg-slate-950/50">
              <p className="text-xs text-red-600 dark:text-red-400">{previewError}</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setReloadTick((t) => t + 1)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium rounded-lg"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Retry Preview
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadAuthenticatedFile(`/files/${file.id}/download`, file.file_name).catch((err) =>
                      notify(err instanceof Error ? err.message : 'Download failed', 'error')
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" /> Download File
                </button>
              </div>
            </div>
          ) : previewKind === 'pdf' && previewBlobUrl ? (
            <object
              data={previewBlobUrl}
              type="application/pdf"
              aria-label={file.file_name}
              className="w-full h-[65vh] rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
            >
              <div className="h-[50vh] flex flex-col items-center justify-center p-6 text-center space-y-3 bg-slate-50 dark:bg-slate-950 rounded-lg">
                <FileText className="w-8 h-8 text-blue-600" />
                <div className="text-sm font-medium text-slate-900 dark:text-white">
                  Inline PDF plugin is unavailable in this embedded browser frame
                </div>
                <p className="text-xs text-slate-500 max-w-md">
                  Download "{file.file_name}" directly to view it cleanly on your device.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    downloadAuthenticatedFile(`/files/${file.id}/download`, file.file_name).catch((err) =>
                      notify(err instanceof Error ? err.message : 'Download failed', 'error')
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" /> Download PDF
                </button>
              </div>
            </object>
          ) : previewKind === 'image' && previewBlobUrl ? (
            <div className="flex items-center justify-center bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
              <img
                src={previewBlobUrl}
                alt={file.file_name}
                onError={() => setPreviewError('Image could not be decoded by the browser.')}
                className="max-h-[65vh] max-w-full object-contain rounded"
              />
            </div>
          ) : previewKind === 'text' ? (
            <pre className="max-h-[65vh] overflow-auto p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
              {previewText || '(Empty document)'}
            </pre>
          ) : (
            <div className="p-8 text-center space-y-3 border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50/50 dark:bg-slate-950/50">
              <FileText className="w-8 h-8 text-slate-400 mx-auto" />
              <div className="text-sm font-medium text-slate-900 dark:text-white">
                Preview is not supported in browser for this file format
              </div>
              <p className="text-xs text-slate-500">
                Download "{file.file_name}" to view it with a compatible desktop application.
              </p>
              <button
                type="button"
                onClick={() =>
                  downloadAuthenticatedFile(`/files/${file.id}/download`, file.file_name).catch((err) =>
                    notify(err instanceof Error ? err.message : 'Download failed', 'error')
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
              >
                <Download className="w-3.5 h-3.5" /> Download Document
              </button>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <button
              type="button"
              onClick={() =>
                downloadAuthenticatedFile(`/files/${file.id}/download`, file.file_name).catch((err) =>
                  notify(err instanceof Error ? err.message : 'Download failed', 'error')
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
            >
              <Download className="w-3.5 h-3.5" /> Download
            </button>
            <button
              type="button"
              onClick={() => {
                cleanupPreviewResources();
                onClose();
              }}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function ClientDocumentsPage() {
  const { notify } = useToast();
  const [files, setFiles] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [selectedClientId, setSelectedClientId] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Upload Modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadClientId, setUploadClientId] = useState('');
  const [uploadCategory, setUploadCategory] = useState<string>('General');
  const [uploadDocumentName, setUploadDocumentName] = useState('');
  const [hideFromClient, setHideFromClient] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  // In-app Preview Modal
  const [previewFile, setPreviewFile] = useState<any | null>(null);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedClientId) params.set('clientId', selectedClientId);
      if (selectedCategory !== 'All') params.set('category', selectedCategory);
      const query = params.toString() ? `?${params.toString()}` : '';

      const [fRows, cRows] = await Promise.all([
        api.get(`/files${query}`),
        api.get('/clients'),
      ]);
      setFiles(Array.isArray(fRows) ? fRows : []);
      setClients(Array.isArray(cRows) ? cRows : []);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load client documents', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [selectedClientId, selectedCategory]);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) =>
        String(f.file_name || '').toLowerCase().includes(q) ||
        String(f.client_name || '').toLowerCase().includes(q) ||
        String(f.client_file_no || '').toLowerCase().includes(q) ||
        String(f.doc_category || '').toLowerCase().includes(q)
    );
  }, [files, searchQuery]);

  const openUploadModal = () => {
    setUploadClientId(selectedClientId || clients[0]?.id || '');
    setUploadCategory(selectedCategory !== 'All' ? selectedCategory : 'General');
    setUploadDocumentName('');
    setHideFromClient(false);
    setUploadFile(null);
    setUploadOpen(true);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadClientId) {
      notify('Please select a client for this document.', 'error');
      return;
    }
    if (!uploadFile) {
      notify('Please choose a file to upload.', 'error');
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', uploadFile);
      fd.append('clientId', uploadClientId);
      fd.append('docCategory', uploadCategory);
      if (uploadDocumentName.trim()) {
        fd.append('documentName', uploadDocumentName.trim());
      }
      fd.append('hideFromClient', String(hideFromClient));
      const res = await api.upload('/files/upload', fd);
      notify(`Saved "${res.fileName || uploadFile.name}"`);
      setUploadOpen(false);
      setUploadDocumentName('');
      setUploadFile(null);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Document upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const deleteDocument = async (file: any) => {
    setBusyFileId(file.id);
    try {
      await api.del(`/files/${file.id}`);
      notify(`Deleted "${file.file_name}"`);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete document', 'error');
    } finally {
      setBusyFileId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FolderLock className="w-6 h-6 text-blue-700 dark:text-blue-400" />
            Client Documents
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Save, categorize, view, and retrieve statutory returns, KYC records, audit papers, and DSC proofs per client.
          </p>
        </div>

        <button
          type="button"
          onClick={openUploadModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Upload Client Document
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by file name, client name, or file no..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
          />
        </div>

        <select
          value={selectedClientId}
          onChange={(e) => setSelectedClientId(e.target.value)}
          className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 min-w-[200px]"
        >
          <option value="">All Clients ({clients.length})</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id} className="text-slate-900">
              {c.file_no} - {c.name}
            </option>
          ))}
        </select>

        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
        >
          <option value="All">All Categories</option>
          {DOC_CATEGORIES.map((cat) => (
            <option key={cat} value={cat} className="text-slate-900">
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Documents Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : filteredFiles.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No client documents found"
            description="Upload PAN, GST certificates, audit papers, ITR-Vs, or KYC files to organize them per client."
            actionLabel="Upload First Document"
            onAction={openUploadModal}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 font-semibold">DOCUMENT</th>
                  <th className="px-4 py-3 font-semibold">CLIENT</th>
                  <th className="px-4 py-3 font-semibold">CATEGORY</th>
                  <th className="px-4 py-3 font-semibold">SIZE</th>
                  <th className="px-4 py-3 font-semibold">UPLOADED</th>
                  <th className="px-4 py-3 font-semibold text-right">ACTION</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredFiles.map((f) => {
                  const busy = busyFileId === f.id;
                  return (
                    <tr key={f.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900 dark:text-white flex items-center gap-2">
                          <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span className="truncate max-w-[260px]" title={f.file_name}>
                            {f.file_name}
                          </span>
                        </div>
                        {f.task_title && (
                          <div className="text-[11px] text-slate-500 ml-5 truncate">Task: {f.task_title}</div>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        {f.client_id ? (
                          <Link
                            to={`/pms/clients/${f.client_id}`}
                            className="font-medium text-blue-700 dark:text-blue-400 hover:underline"
                          >
                            {f.client_file_no ? `${f.client_file_no} · ` : ''}
                            {f.client_name || 'Client Profile'}
                          </Link>
                        ) : (
                          <span className="text-slate-400">Firm General</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-300">
                        {f.doc_category || 'General'}
                      </td>
                      <td className="px-4 py-2.5 font-mono-tabular text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatBytes(Number(f.size_bytes || 0))}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <div className="font-mono-tabular text-slate-700 dark:text-slate-300">
                          {formatDateDisplay(f.created_at)}
                        </div>
                        {f.uploaded_by_name && (
                          <div className="text-[11px] text-slate-500">{f.uploaded_by_name}</div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-3">
                          <button
                            type="button"
                            onClick={() => setPreviewFile(f)}
                            className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 hover:text-blue-700 dark:hover:text-blue-400 hover:underline font-medium whitespace-nowrap shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5" /> View
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadAuthenticatedFile(`/files/${f.id}/download`, f.file_name).catch((err) =>
                                notify(err instanceof Error ? err.message : 'Download failed', 'error')
                              )
                            }
                            className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline font-medium whitespace-nowrap shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" /> Download
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => deleteDocument(f)}
                            className="inline-flex items-center gap-1 text-red-600 hover:underline font-medium whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Upload Document Modal */}
      <Modal
        open={uploadOpen}
        onClose={() => !uploading && setUploadOpen(false)}
        title="Upload Client Document"
        subtitle="Save a client document in your firm workspace."
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Client *</label>
            <select
              required
              value={uploadClientId}
              onChange={(e) => setUploadClientId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            >
              <option value="">Select Client...</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id} className="text-slate-900">
                  {c.file_no} - {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Document Category</label>
            <select
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            >
              {DOC_CATEGORIES.map((cat) => (
                <option key={cat} value={cat} className="text-slate-900">
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Document Name <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <input
              type="text"
              value={uploadDocumentName}
              onChange={(e) => setUploadDocumentName(e.target.value)}
              placeholder="Enter custom name (keeps original file extension)"
              maxLength={140}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Choose File *</label>
            <label className="flex flex-col items-center justify-center gap-1.5 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg p-5 cursor-pointer hover:border-blue-600 transition-colors text-center">
              <Upload className="w-5 h-5 text-blue-600" />
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {uploadFile ? uploadFile.name : 'Click to select PDF, Excel, JSON, image, or document'}
              </span>
              {uploadFile && (
                <span className="font-mono-tabular text-[11px] text-slate-500">
                  {formatBytes(uploadFile.size)}
                </span>
              )}
              <input
                type="file"
                onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={hideFromClient}
              onChange={(e) => setHideFromClient(e.target.checked)}
            />
            <span>Hide from Client Portal (staff-only internal working file)</span>
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={uploading}
              onClick={() => setUploadOpen(false)}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white rounded-lg font-semibold"
            >
              {uploading ? 'Uploading...' : 'Save Document'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reusable In-App Document Preview Modal */}
      <DocumentPreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </div>
  );
}
