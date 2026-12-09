import { buildBrandIconPng, buildZipArchive } from './zipBuilder';

/**
 * Builds a complete, ready-to-load Manifest V3 Chrome Extension ZIP pre-configured
 * with the current EASYFIRMS workspace URL (zero secrets bundled inside).
 */
export function buildExtensionBundleZip(workspaceOrigin: string): Buffer {
  const cleanOrigin = workspaceOrigin.replace(/\/+$/, '');
  const originPattern = `${cleanOrigin}/*`;
  const workspaceHostMatches = Array.from(
    new Set([
      originPattern,
      'https://*.run.app/*',
      'https://*.easyfirms.in/*',
      'http://localhost/*',
      'http://127.0.0.1/*',
    ])
  );

  const manifest = {
    manifest_version: 3,
    name: 'EASYFIRMS Portal Sync',
    version: '1.2.0',
    description:
      'Auto-fills saved client credentials on Income Tax & GST portals, pauses cleanly for CAPTCHA/OTP, and syncs e-File return status back to EASYFIRMS.',
    icons: {
      '16': 'icons/icon16.png',
      '48': 'icons/icon48.png',
      '128': 'icons/icon128.png',
    },
    permissions: ['tabs', 'storage', 'alarms', 'scripting', 'activeTab'],
    host_permissions: [
      'https://*.incometax.gov.in/*',
      'https://*.gst.gov.in/*',
      'https://*.tdscpc.gov.in/*',
      'https://*.mca.gov.in/*',
      'https://*.run.app/*',
      'https://aistudio.google.com/*',
      'https://*.easyfirms.in/*',
      'http://localhost:*/*',
      'http://127.0.0.1:*/*',
      originPattern,
    ],
    background: {
      service_worker: 'background.js',
    },
    action: {
      default_popup: 'popup.html',
      default_title: 'EASYFIRMS Portal Sync',
      default_icon: {
        '16': 'icons/icon16.png',
        '48': 'icons/icon48.png',
      },
    },
    content_scripts: [
      {
        matches: [
          'https://*.incometax.gov.in/*',
          'https://*.gst.gov.in/*',
          'https://*.tdscpc.gov.in/*',
          'https://*.mca.gov.in/*',
        ],
        js: ['portal-sync.js'],
        run_at: 'document_idle',
      },
      {
        matches: workspaceHostMatches,
        js: ['workspace-bridge.js'],
        all_frames: true,
        run_at: 'document_idle',
      },
    ],
  };

  const configJson = {
    workspaceUrl: cleanOrigin,
  };

  const workspaceBridgeJs = `(function () {
  if (/(^|\\.)google\\.com$/i.test(window.location.hostname)) return;
  if (window.__easyfirmsWorkspaceBridgeLoaded) return;
  window.__easyfirmsWorkspaceBridgeLoaded = true;

  function isEasyfirmsPage() {
    try {
      if (/(^|\\.)google\\.com$/i.test(window.location.hostname)) return false;
      if (!document.getElementById('root')) return false;
      const title = String(document.title || '').toUpperCase();
      if (title.includes('EASYFIRMS')) return true;
      const meta = document.querySelector('meta[name="description"]');
      if (meta && String(meta.getAttribute('content') || '').toUpperCase().includes('EASYFIRMS')) return true;
      if (window.location.pathname.startsWith('/pms') || window.location.pathname.startsWith('/login')) return true;
    } catch {}
    return false;
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg) return;
    if (!isEasyfirmsPage()) return;

    if (msg.type === 'EASYFIRMS_PING_WORKSPACE') {
      sendResponse({
        ok: true,
        origin: window.location.origin,
      });
      return;
    }

    if (msg.type === 'EASYFIRMS_API_PROXY') {
      (async () => {
        try {
          const targetPath = String(msg.path || '');
          const resp = await fetch(targetPath, {
            method: msg.method || 'GET',
            headers: msg.headers || {},
            body: msg.body || undefined,
            credentials: 'include',
          });
          const ct = (resp.headers.get('content-type') || '').toLowerCase();
          if (!ct.includes('application/json')) {
            sendResponse({
              ok: false,
              status: resp.status,
              error: 'Workspace proxy returned non-JSON response (' + resp.status + '). Refresh the EASYFIRMS tab and retry.',
            });
            return;
          }
          const data = await resp.json().catch(() => null);
          sendResponse({
            ok: resp.ok && data !== null,
            status: resp.status,
            data,
            resolvedOrigin: window.location.origin,
            error: (data && data.error) || (!resp.ok ? 'Request failed (' + resp.status + ')' : ''),
          });
        } catch (err) {
          sendResponse({
            ok: false,
            status: 0,
            error: err && err.message ? err.message : 'Workspace bridge fetch failed',
          });
        }
      })();
      return true;
    }
  });
})();
`;

  const popupHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>EASYFIRMS Portal Sync</title>
  <style>
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    body { width: 350px; margin: 0; padding: 14px; background: #0f172a; color: #f8fafc; font-size: 12px; }
    .hdr { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px solid #1e293b; }
    .brand { font-size: 14px; font-weight: 700; letter-spacing: -0.01em; color: #ffffff; }
    .status { font-size: 11px; font-weight: 600; }
    .ok { color: #34d399; }
    .warn { color: #fbbf24; }
    .err { color: #f87171; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 8px; padding: 10px; margin-bottom: 10px; }
    label { display: block; font-size: 11px; color: #94a3b8; margin-bottom: 4px; font-weight: 600; }
    input { width: 100%; padding: 7px 9px; border-radius: 6px; border: 1px solid #475569; background: #0f172a; color: #f8fafc; font-size: 11px; margin-bottom: 8px; font-family: ui-monospace, monospace; }
    button { width: 100%; padding: 8px 10px; border-radius: 6px; border: 0; font-size: 12px; font-weight: 600; cursor: pointer; }
    button:disabled { opacity: 0.6; cursor: wait; }
    .btn-primary { background: #2563eb; color: #ffffff; }
    .btn-primary:hover { background: #1d4ed8; }
    .btn-secondary { background: #334155; color: #e2e8f0; margin-top: 6px; }
    .btn-danger { background: #7f1d1d; color: #fecaca; margin-top: 6px; }
    .meta { font-size: 11px; color: #cbd5e1; line-height: 1.45; }
    .mono { font-family: ui-monospace, monospace; font-variant-numeric: tabular-nums; }
    .hidden { display: none; }
  </style>
</head>
<body>
  <div class="hdr">
    <div class="brand">EASYFIRMS Portal Sync</div>
    <div id="connBadge" class="status warn">Not Connected</div>
  </div>

  <div id="setupBox" class="card">
    <label for="workspaceUrl">EASYFIRMS Workspace URL</label>
    <input id="workspaceUrl" type="url" placeholder="https://your-workspace-url" />
    <label for="syncToken">Shared Sync Token (from Account → Integrations)</label>
    <input id="syncToken" type="password" placeholder="ef_ext_..." autocomplete="off" spellcheck="false" />
    <div class="meta" style="color:#94a3b8;margin-bottom:8px;">Click <strong>Copy Sync Token</strong> in EASYFIRMS and paste it above. Keep one EASYFIRMS tab open if using a private preview URL.</div>
    <button id="connectBtn" class="btn-primary">Connect Workspace</button>
    <div id="setupMsg" class="meta" style="margin-top:8px;"></div>
  </div>

  <div id="connectedBox" class="card hidden">
    <div class="meta"><strong>Workspace:</strong> <span id="firmName">—</span></div>
    <div class="meta"><strong>Device:</strong> <span id="deviceLabel">—</span></div>
    <div class="meta"><strong>Online Devices:</strong> <span id="activeDevices" class="mono">1</span></div>
    <div class="meta"><strong>Queued Jobs:</strong> <span id="queuedCount" class="mono">0</span></div>
    <div class="meta" id="activeJobLine" style="margin-top:6px;">Idle · Waiting for verification jobs</div>
    <button id="syncNowBtn" class="btn-primary" style="margin-top:10px;">Check Queue Now</button>
    <button id="disconnectBtn" class="btn-danger">Disconnect Device</button>
  </div>

  <script src="popup.js"></script>
</body>
</html>
`;

  const popupJs = `async function getDefaultWorkspaceUrl() {
  try {
    const resp = await fetch(chrome.runtime.getURL('config.json'));
    const cfg = await resp.json();
    return cfg.workspaceUrl || '';
  } catch {
    return '';
  }
}

function normalizeOriginInput(raw) {
  const val = String(raw || '').trim();
  if (!val) return '';
  try {
    const withProto = /^https?:\\/\\//i.test(val) ? val : 'https://' + val;
    return new URL(withProto).origin;
  } catch {
    return val.replace(/\\/+$/, '');
  }
}

function cleanTokenInput(raw) {
  return String(raw || '').trim().replace(/^["']|["']$/g, '').replace(/\\s+/g, '');
}

async function detectOpenWorkspaceOrigin() {
  try {
    const res = await chrome.runtime.sendMessage({ type: 'DETECT_WORKSPACE_ORIGIN' });
    return (res && res.origin) || '';
  } catch {
    return '';
  }
}

async function refreshStatus() {
  const res = await chrome.runtime.sendMessage({ type: 'GET_EXTENSION_STATUS' });
  const badge = document.getElementById('connBadge');
  const setupBox = document.getElementById('setupBox');
  const connectedBox = document.getElementById('connectedBox');

  if (res && res.connected) {
    badge.textContent = 'Connected';
    badge.className = 'status ok';
    setupBox.classList.add('hidden');
    connectedBox.classList.remove('hidden');
    document.getElementById('firmName').textContent = res.firmName || 'Workspace Sync';
    document.getElementById('deviceLabel').textContent = res.deviceName || res.tokenLabel || 'Chrome Browser';
    document.getElementById('activeDevices').textContent = String(res.activeDeviceCount ?? 1);
    document.getElementById('queuedCount').textContent = String(res.queuedCount ?? 0);
    document.getElementById('activeJobLine').textContent = res.activeJobSummary || 'Idle · Ready for background verification';
  } else {
    badge.textContent = res && res.hasToken ? 'Offline / Reconnecting' : 'Not Connected';
    badge.className = res && res.hasToken ? 'status err' : 'status warn';
    setupBox.classList.remove('hidden');
    connectedBox.classList.add('hidden');
    if (res && res.lastError) {
      document.getElementById('setupMsg').textContent = res.lastError;
      document.getElementById('setupMsg').className = 'meta err';
    }
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const stored = await chrome.storage.local.get(['workspaceUrl', 'lastConnected']);
  const defUrl = await getDefaultWorkspaceUrl();
  const openUrl = await detectOpenWorkspaceOrigin();
  const preferredUrl = openUrl || (stored.lastConnected && stored.workspaceUrl ? stored.workspaceUrl : '') || defUrl || stored.workspaceUrl || '';
  document.getElementById('workspaceUrl').value = preferredUrl;

  document.getElementById('connectBtn').addEventListener('click', async () => {
    const btn = document.getElementById('connectBtn');
    const workspaceUrl = normalizeOriginInput(document.getElementById('workspaceUrl').value);
    const syncToken = cleanTokenInput(document.getElementById('syncToken').value);
    const msg = document.getElementById('setupMsg');

    if (!workspaceUrl || !syncToken) {
      msg.textContent = 'Workspace URL and Shared Sync Token are required.';
      msg.className = 'meta err';
      return;
    }
    if (syncToken.includes('...') || syncToken.includes('\\u2022')) {
      msg.textContent = 'Masked token detected. Click "Copy Sync Token" (or "Reveal") in EASYFIRMS → Account → Integrations.';
      msg.className = 'meta err';
      return;
    }
    if (!syncToken.startsWith('ef_ext_')) {
      msg.textContent = 'Sync Token must start with ef_ext_. Click "Copy Sync Token" in EASYFIRMS.';
      msg.className = 'meta err';
      return;
    }

    document.getElementById('workspaceUrl').value = workspaceUrl;
    btn.disabled = true;
    msg.textContent = 'Connecting to EASYFIRMS workspace...';
    msg.className = 'meta';
    try {
      const out = await chrome.runtime.sendMessage({ type: 'CONNECT_TOKEN', workspaceUrl, syncToken });
      if (out && out.ok) {
        document.getElementById('syncToken').value = '';
        msg.textContent = '';
        await refreshStatus();
      } else {
        msg.textContent = (out && out.error) || 'Failed to connect. Check Workspace URL & Sync Token.';
        msg.className = 'meta err';
      }
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('syncNowBtn').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'POLL_NOW' });
    await refreshStatus();
  });

  document.getElementById('disconnectBtn').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'DISCONNECT_TOKEN' });
    await refreshStatus();
  });

  await refreshStatus();
  setInterval(refreshStatus, 4000);
});
`;

  const backgroundJs = `const POLL_ALARM = 'easyfirms-queue-poll';
let activeJob = null; // Full job in ephemeral memory (includes password during login only)
let activeTabId = null;
let pollingBusy = false;

function detectDeviceLabel() {
  try {
    const ua = navigator.userAgent || '';
    let os = 'Desktop';
    if (/Windows/i.test(ua)) os = 'Windows PC';
    else if (/Macintosh|Mac OS/i.test(ua)) os = 'Mac';
    else if (/Linux/i.test(ua)) os = 'Linux PC';
    else if (/CrOS/i.test(ua)) os = 'Chromebook';
    return 'Chrome (' + os + ')';
  } catch {
    return 'Chrome Browser';
  }
}

async function getOrCreateDeviceIdentity() {
  const stored = await chrome.storage.local.get(['deviceId', 'deviceLabel']);
  let deviceId = stored.deviceId;
  if (!deviceId) {
    deviceId = 'dev_' + (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
    await chrome.storage.local.set({ deviceId });
  }
  const deviceLabel = stored.deviceLabel || detectDeviceLabel();
  if (!stored.deviceLabel) {
    await chrome.storage.local.set({ deviceLabel });
  }
  return { deviceId, deviceLabel };
}

function getSessionStore() {
  return chrome.storage && chrome.storage.session ? chrome.storage.session : chrome.storage.local;
}

async function saveActiveState(job, tabId) {
  activeJob = job || null;
  activeTabId = tabId || null;
  const store = getSessionStore();
  if (job) {
    // Store non-secret metadata only so MV3 service worker sleep never loses active Income Tax / GST jobs
    const safeMeta = {
      id: job.id,
      taskId: job.taskId,
      clientName: job.clientName,
      taskTitle: job.taskTitle,
      period: job.period,
      portalKind: job.portalKind,
      portalUrl: job.portalUrl,
      taxId: job.taxId,
      taxIdLabel: job.taxIdLabel,
      username: job.username,
    };
    await store.set({ efActiveJobMeta: safeMeta, efActiveTabId: tabId || null }).catch(() => {});
  } else {
    await store.remove(['efActiveJobMeta', 'efActiveTabId']).catch(() => {});
  }
}

async function restoreActiveState() {
  if (activeJob) return { job: activeJob, tabId: activeTabId };
  try {
    const store = getSessionStore();
    const st = await store.get(['efActiveJobMeta', 'efActiveTabId']);
    if (st && st.efActiveJobMeta) {
      activeJob = { ...st.efActiveJobMeta, password: '' };
      activeTabId = st.efActiveTabId || null;
    }
  } catch {}
  return { job: activeJob, tabId: activeTabId };
}

async function getConfig() {
  const data = await chrome.storage.local.get(['workspaceUrl', 'syncToken', 'firmName', 'tokenLabel', 'deviceLabel', 'activeDeviceCount']);
  if (!data.workspaceUrl) {
    try {
      const resp = await fetch(chrome.runtime.getURL('config.json'));
      const cfg = await resp.json();
      if (cfg.workspaceUrl) data.workspaceUrl = cfg.workspaceUrl;
    } catch {}
  }
  return data;
}

async function findWorkspaceTabs(preferredOrigin = '') {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
  const tier1 = [];
  const tier2 = [];
  const tier3 = [];
  const tier4 = [];
  for (const t of tabs) {
    if (!t.id || !t.url) continue;
    try {
      const u = new URL(t.url);
      if (preferredOrigin && u.origin === preferredOrigin) {
        tier1.push(t);
      } else if (u.hostname.endsWith('.run.app') || u.hostname.endsWith('.easyfirms.in') || u.hostname === 'localhost' || u.hostname === '127.0.0.1') {
        tier2.push(t);
      } else if (u.hostname === 'aistudio.google.com' || String(t.title || '').toUpperCase().includes('EASYFIRMS')) {
        tier3.push(t);
      } else if (t.active) {
        tier4.push(t);
      }
    } catch {}
  }
  return [...tier1, ...tier2, ...tier3, ...tier4];
}

async function sendToWorkspaceBridge(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch (err) {
    const msg = err && err.message ? String(err.message) : '';
    if (msg.includes('Receiving end does not exist') || msg.includes('Could not establish connection')) {
      if (chrome.scripting && chrome.scripting.executeScript) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId, allFrames: true },
            files: ['workspace-bridge.js'],
          });
          return await chrome.tabs.sendMessage(tabId, message);
        } catch {}
      }
    }
    throw err;
  }
}

async function detectOpenWorkspaceOrigin() {
  const tabs = await findWorkspaceTabs();
  for (const t of tabs) {
    try {
      const pong = await sendToWorkspaceBridge(t.id, { type: 'EASYFIRMS_PING_WORKSPACE' });
      if (pong && pong.ok && pong.origin) return pong.origin;
    } catch {}
  }
  return '';
}

async function relayViaWorkspaceTab(workspaceOrigin, path, method, headers, body) {
  const candidateTabs = await findWorkspaceTabs(workspaceOrigin);
  for (const t of candidateTabs) {
    try {
      const res = await sendToWorkspaceBridge(t.id, {
        type: 'EASYFIRMS_API_PROXY',
        path: '/api/v1' + path,
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res) continue;
      if (!res.ok) {
        throw new Error(res.error || 'Request failed (' + (res.status || 'proxy') + ')');
      }
      return res.data;
    } catch (err) {
      const m = err && err.message ? String(err.message) : '';
      if (m && !m.includes('Receiving end does not exist') && !m.includes('Could not establish connection') && !m.includes('message port closed')) {
        throw err;
      }
    }
  }
  return null;
}

async function apiCall(path, method = 'GET', body = null) {
  const cfg = await chrome.storage.local.get(['workspaceUrl', 'syncToken', 'preferTabRelay']);
  const fullCfg = cfg.workspaceUrl ? cfg : await getConfig();
  const { workspaceUrl, syncToken } = fullCfg;
  if (!workspaceUrl || !syncToken) throw new Error('Extension not connected');
  const cleanOrigin = workspaceUrl.replace(/\\/+$/, '');
  const { deviceId, deviceLabel } = await getOrCreateDeviceIdentity();
  const headers = {
    Authorization: 'Bearer ' + syncToken,
    'X-Easyfirms-Sync-Token': syncToken,
    'Content-Type': 'application/json',
    'X-Device-Id': deviceId,
    'X-Device-Label': deviceLabel,
  };

  if (cfg.preferTabRelay) {
    const relayedFirst = await relayViaWorkspaceTab(cleanOrigin, path, method, headers, body);
    if (relayedFirst !== null) return relayedFirst;
  }

  let directErr = null;
  try {
    const fetchOpts = {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    };
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      fetchOpts.signal = AbortSignal.timeout(4000);
    }
    const resp = await fetch(cleanOrigin + '/api/v1' + path, fetchOpts);
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('application/json')) {
      const json = await resp.json().catch(() => null);
      if (resp.ok && json && typeof json === 'object') {
        if (cfg.preferTabRelay) await chrome.storage.local.set({ preferTabRelay: false });
        return json;
      }
      const msg = (json && json.error) || 'Request failed (' + resp.status + ')';
      if (resp.status === 401 && json && json.error && /Sync Token/i.test(json.error)) {
        throw new Error(msg);
      }
      directErr = new Error(msg);
    } else {
      directErr = new Error('Workspace returned non-JSON response (' + resp.status + ')');
    }
  } catch (err) {
    if (err && err.message && /Sync Token/i.test(err.message)) {
      throw err;
    }
    directErr = err;
  }

  // Fallback for authenticated preview environments (e.g. AI Studio iframe / Cloud Run IAP proxy): relay via open EASYFIRMS frame
  const relayed = await relayViaWorkspaceTab(cleanOrigin, path, method, headers, body);
  if (relayed !== null) {
    await chrome.storage.local.set({ preferTabRelay: true });
    return relayed;
  }

  const baseMsg = directErr && directErr.message ? directErr.message : 'Unable to reach EASYFIRMS workspace';
  if (/Failed to fetch|non-JSON|aborted|timeout/i.test(baseMsg)) {
    throw new Error('Could not reach workspace. Ensure the EASYFIRMS preview tab is open, then click Connect Workspace.');
  }
  throw new Error(baseMsg);
}

async function sendPing() {
  try {
    const info = await apiCall('/extension/worker/ping', 'GET');
    if (!info || info.ok !== true) {
      throw new Error((info && info.error) || 'Unexpected response from EASYFIRMS workspace');
    }
    await chrome.storage.local.set({
      firmName: info.firmName || 'Workspace Sync',
      tokenLabel: info.label || '',
      deviceLabel: info.deviceName || detectDeviceLabel(),
      activeDeviceCount: info.activeDeviceCount || 1,
      lastConnected: true,
      lastError: '',
      queuedCount: info.queuedCount || 0,
    });
    return info;
  } catch (err) {
    await chrome.storage.local.set({
      lastConnected: false,
      lastError: err && err.message ? err.message : 'Disconnected',
    });
    return null;
  }
}

async function reportJobProgress(jobId, status, stepMessage, errorMessage = '') {
  try {
    await apiCall('/extension/worker/jobs/' + encodeURIComponent(jobId) + '/progress', 'POST', {
      status,
      stepMessage,
      errorMessage,
    });
  } catch {}
}

function getRegisteredPortalDomain(hostname) {
  const parts = String(hostname || '').toLowerCase().split('.').filter(Boolean);
  if (parts.length >= 3 && parts[parts.length - 2] === 'gov' && parts[parts.length - 1] === 'in') {
    return parts.slice(-3).join('.'); // e.g. incometax.gov.in, gst.gov.in, tdscpc.gov.in, mca.gov.in
  }
  if (parts.length >= 2) {
    return parts.slice(-2).join('.');
  }
  return hostname;
}

async function openOrReusePortalTab(portalUrl, active = false) {
  const urlObj = new URL(portalUrl);
  const regDomain = getRegisteredPortalDomain(urlObj.hostname);
  const existing = await chrome.tabs.query({ url: '*://*.' + regDomain + '/*' });
  if (existing && existing.length > 0 && existing[0].id) {
    const tab = existing[0];
    const currentUrl = String(tab.url || '').toLowerCase();
    const isAlreadyLoggedInSession =
      currentUrl.includes(regDomain) &&
      !currentUrl.includes('/login') &&
      !currentUrl.includes('fologin');
    if (isAlreadyLoggedInSession) {
      await chrome.tabs.update(tab.id, { active });
    } else {
      await chrome.tabs.update(tab.id, { url: portalUrl, active });
    }
    return tab.id;
  }
  const created = await chrome.tabs.create({ url: portalUrl, active });
  return created.id;
}

async function dispatchJobToTab(tabId, job) {
  for (let attempt = 0; attempt < 18; attempt++) {
    try {
      await chrome.tabs.sendMessage(tabId, {
        type: 'EASYFIRMS_START_JOB',
        job: {
          id: job.id,
          taskId: job.taskId,
          clientName: job.clientName,
          taskTitle: job.taskTitle,
          period: job.period,
          portalKind: job.portalKind,
          taxId: job.taxId,
          taxIdLabel: job.taxIdLabel,
          username: job.username,
          password: job.password || '',
        },
      });
      return true;
    } catch {
      await new Promise((r) => setTimeout(r, 800));
    }
  }
  return false;
}

async function pollAndProcessQueue() {
  await restoreActiveState();
  if (pollingBusy || activeJob) return;
  const cfg = await getConfig();
  if (!cfg.workspaceUrl || !cfg.syncToken) return;
  pollingBusy = true;
  try {
    const ping = await sendPing();
    if (!ping || !ping.queuedCount) return;

    const claimed = await apiCall('/extension/worker/claim-next', 'POST', {});
    if (!claimed || !claimed.job) return;

    await saveActiveState(claimed.job, null);
    chrome.action.setBadgeText({ text: 'SYNC' });
    chrome.action.setBadgeBackgroundColor({ color: '#2563eb' });

    await reportJobProgress(
      activeJob.id,
      'OpeningPortal',
      'Opening ' + (activeJob.portalKind === 'gst' ? 'GST Portal' : 'Income Tax Portal') + ' tab...'
    );

    const tabId = await openOrReusePortalTab(activeJob.portalUrl, false);
    await saveActiveState(activeJob, tabId);
    const ok = await dispatchJobToTab(tabId, activeJob);
    if (!ok) {
      await reportJobProgress(activeJob.id, 'Failed', 'Portal tab did not respond', 'Unable to attach content script to portal tab.');
      await saveActiveState(null, null);
      chrome.action.setBadgeText({ text: '' });
    }
  } catch {
    // Keep existing Sync Token; retry on next poll cycle
  } finally {
    pollingBusy = false;
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(POLL_ALARM, { periodInMinutes: 0.5 });
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create(POLL_ALARM, { periodInMinutes: 0.5 });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === POLL_ALARM) {
    pollAndProcessQueue();
  }
});

// Fast lightweight loop while service worker is awake so single/bulk jobs start within ~3 seconds
setInterval(() => {
  pollAndProcessQueue();
}, 3500);

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status !== 'complete') return;
  restoreActiveState().then(({ job, tabId: activeId }) => {
    if (job && activeId === tabId) {
      dispatchJobToTab(tabId, job);
    }
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  restoreActiveState().then(({ job, tabId: activeId }) => {
    if (job && activeId === tabId) {
      const cancelledId = job.id;
      saveActiveState(null, null);
      chrome.action.setBadgeText({ text: '' });
      reportJobProgress(cancelledId, 'Failed', 'Portal tab was closed before verification finished.', 'Portal tab closed by user.');
    }
  });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'DETECT_WORKSPACE_ORIGIN') {
    detectOpenWorkspaceOrigin().then((origin) => sendResponse({ origin }));
    return true;
  }

  if (msg.type === 'CONNECT_TOKEN') {
    (async () => {
      await chrome.storage.local.set({ workspaceUrl: msg.workspaceUrl, syncToken: msg.syncToken });
      chrome.alarms.create(POLL_ALARM, { periodInMinutes: 0.5 });
      const ping = await sendPing();
      if (ping) {
        pollAndProcessQueue();
        sendResponse({ ok: true, ping });
      } else {
        const st = await chrome.storage.local.get(['lastError']);
        await chrome.storage.local.remove(['syncToken']);
        sendResponse({ ok: false, error: st.lastError || 'Invalid Sync Token' });
      }
    })();
    return true;
  }

  if (msg.type === 'DISCONNECT_TOKEN') {
    saveActiveState(null, null);
    chrome.action.setBadgeText({ text: '' });
    chrome.storage.local.remove(['syncToken', 'firmName', 'tokenLabel', 'lastConnected', 'lastError', 'queuedCount']).then(() => {
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === 'GET_EXTENSION_STATUS') {
    restoreActiveState().then(() => {
      chrome.storage.local.get(['syncToken', 'firmName', 'tokenLabel', 'deviceLabel', 'activeDeviceCount', 'lastConnected', 'lastError', 'queuedCount']).then((st) => {
        sendResponse({
          hasToken: Boolean(st.syncToken),
          connected: Boolean(st.syncToken && st.lastConnected),
          firmName: st.firmName || '',
          tokenLabel: st.tokenLabel || '',
          deviceName: st.deviceLabel || '',
          activeDeviceCount: st.activeDeviceCount || 1,
          lastError: st.lastError || '',
          queuedCount: st.queuedCount || 0,
          activeJobSummary: activeJob ? activeJob.clientName + ' · ' + activeJob.taskTitle : '',
        });
      });
    });
    return true;
  }

  if (msg.type === 'POLL_NOW') {
    pollAndProcessQueue().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === 'JOB_PROGRESS') {
    (async () => {
      const { job } = await restoreActiveState();
      const targetJobId = msg.jobId || (job && job.id);
      if (!targetJobId) {
        sendResponse({ ok: false });
        return;
      }
      await reportJobProgress(targetJobId, msg.status, msg.stepMessage || '', msg.errorMessage || '');
      if (msg.status === 'WaitingForCaptcha' && sender.tab && sender.tab.id) {
        chrome.action.setBadgeText({ text: 'OTP' });
        chrome.action.setBadgeBackgroundColor({ color: '#d97706' });
        await chrome.tabs.update(sender.tab.id, { active: true }).catch(() => {});
      } else if (msg.status === 'ReadingEFile') {
        chrome.action.setBadgeText({ text: 'READ' });
        chrome.action.setBadgeBackgroundColor({ color: '#2563eb' });
        if (activeJob) activeJob.password = '';
      }
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (msg.type === 'JOB_COMPLETE') {
    (async () => {
      const { job } = await restoreActiveState();
      const targetJobId = msg.jobId || (job && job.id);
      if (!targetJobId) {
        sendResponse({ ok: false });
        return;
      }
      try {
        await apiCall('/extension/worker/jobs/' + encodeURIComponent(targetJobId) + '/complete', 'POST', msg.payload || {});
      } catch (err) {
        await reportJobProgress(targetJobId, 'Failed', 'Failed to report filing result', err && err.message ? err.message : 'Server error');
      } finally {
        await saveActiveState(null, null);
        chrome.action.setBadgeText({ text: '' });
        setTimeout(() => pollAndProcessQueue(), 1000);
      }
      sendResponse({ ok: true });
    })();
    return true;
  }
});
`;

  const portalSyncJs = `(function () {
  if (window.__easyfirmsPortalSyncLoaded) return;
  window.__easyfirmsPortalSyncLoaded = true;

  let currentJob = null;
  let bannerEl = null;
  let loopTimer = null;
  let panFilled = false;
  let passFilled = false;
  let notifiedCaptcha = false;
  let notifiedReading = false;
  let submitted = false;

  function setNativeValue(el, value) {
    if (!el || value === undefined || value === null) return;
    const proto = window.HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) {
      desc.set.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  function ensureBanner(statusText, tone = 'info', showManualBtn = false) {
    if (!document.body) return;
    if (!bannerEl) {
      bannerEl = document.createElement('div');
      bannerEl.id = 'easyfirms-sync-banner';
      bannerEl.style.cssText =
        'position:fixed;bottom:16px;right:16px;z-index:2147483647;max-width:390px;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:10px;padding:12px 14px;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;font-size:12px;box-shadow:0 12px 28px rgba(15,23,42,0.35);';
      document.body.appendChild(bannerEl);
    }
    bannerEl.replaceChildren();
    const title = document.createElement('div');
    title.style.cssText = 'font-weight:700;margin-bottom:4px;display:flex;justify-content:space-between;align-items:center;gap:8px;';
    title.textContent = 'EASYFIRMS Portal Sync';

    const msg = document.createElement('div');
    msg.style.cssText = 'color:' + (tone === 'warn' ? '#fde68a' : tone === 'ok' ? '#6ee7b7' : '#cbd5e1') + ';line-height:1.4;';
    msg.textContent = statusText;

    bannerEl.appendChild(title);
    bannerEl.appendChild(msg);

    if (showManualBtn && currentJob && !submitted) {
      const row = document.createElement('div');
      row.style.cssText = 'margin-top:8px;display:flex;gap:8px;';
      const scanBtn = document.createElement('button');
      scanBtn.type = 'button';
      scanBtn.textContent = 'Read Current Page Status';
      scanBtn.style.cssText = 'background:#2563eb;color:#fff;border:0;border-radius:6px;padding:6px 10px;font-size:11px;font-weight:600;cursor:pointer;';
      scanBtn.addEventListener('click', () => scanPageForFiling(true));

      const notFiledBtn = document.createElement('button');
      notFiledBtn.type = 'button';
      notFiledBtn.textContent = 'Mark Not Filed';
      notFiledBtn.style.cssText = 'background:#7f1d1d;color:#fecaca;border:0;border-radius:6px;padding:6px 10px;font-size:11px;font-weight:600;cursor:pointer;';
      notFiledBtn.addEventListener('click', () => finishJob({ filed: false, rawSummary: 'Confirmed Not Filed on portal e-File page.' }));

      row.appendChild(scanBtn);
      row.appendChild(notFiledBtn);
      bannerEl.appendChild(row);
    }
  }

  function sendProgress(status, stepMessage) {
    chrome.runtime.sendMessage({
      type: 'JOB_PROGRESS',
      jobId: currentJob ? currentJob.id : '',
      status,
      stepMessage,
    }).catch(() => {});
  }

  function finishJob(payload) {
    if (submitted || !currentJob) return;
    submitted = true;
    const jobId = currentJob.id;
    if (loopTimer) clearInterval(loopTimer);
    ensureBanner(payload.filed ? 'Filing status captured & synced to EASYFIRMS.' : 'Marked Verification False in EASYFIRMS.', payload.filed ? 'ok' : 'warn', false);
    chrome.runtime.sendMessage({ type: 'JOB_COMPLETE', jobId, payload }).catch(() => {});
    setTimeout(() => {
      if (bannerEl) bannerEl.remove();
      bannerEl = null;
      currentJob = null;
    }, 3500);
  }

  function normalizeDateString(raw) {
    if (!raw) return '';
    const s = String(raw).trim().replace(/,/g, '');
    if (/^\\d{4}-\\d{2}-\\d{2}$/.test(s)) return s;
    const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
    // DD-MMM-YYYY / DD Month YYYY / DD/MM/YYYY
    const dmy = s.match(/^(\\d{1,2})[-/\\s]([A-Za-z]{3,9}|\\d{1,2})[-/\\s](\\d{4})$/);
    if (dmy) {
      const d = dmy[1].padStart(2, '0');
      let mo = '';
      if (/^\\d{1,2}$/.test(dmy[2])) mo = dmy[2].padStart(2, '0');
      else {
        const idx = months.indexOf(dmy[2].toLowerCase().slice(0, 3));
        if (idx >= 0) mo = String(idx + 1).padStart(2, '0');
      }
      return mo ? dmy[3] + '-' + mo + '-' + d : '';
    }
    // Month DD YYYY (e.g. August 29 2026)
    const mdy = s.match(/^([A-Za-z]{3,9})\\s+(\\d{1,2})\\s+(\\d{4})$/);
    if (mdy) {
      const idx = months.indexOf(mdy[1].toLowerCase().slice(0, 3));
      if (idx >= 0) {
        return mdy[3] + '-' + String(idx + 1).padStart(2, '0') + '-' + mdy[2].padStart(2, '0');
      }
    }
    return '';
  }

  function extractFiledDateFromText(rowText) {
    const labeled = rowText.match(
      /(?:Date\\s*of\\s*Filing|Filed\\s*On|Filing\\s*Date|Submitted\\s*On|Date\\s*of\\s*Submission|ARN\\s*Date)[^\\dA-Za-z]{0,12}(\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[-/\\s](?:[A-Za-z]{3,9}|\\d{1,2})[-/\\s]\\d{4}|[A-Za-z]{3,9}\\s+\\d{1,2},?\\s+\\d{4})/i
    );
    if (labeled && labeled[1]) {
      const d = normalizeDateString(labeled[1]);
      if (d) return d;
    }
    const candidates =
      rowText.match(/\\b(\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[-/](?:[A-Za-z]{3,9}|\\d{1,2})[-/]\\d{4}|\\d{1,2}\\s+[A-Za-z]{3,9}\\s+\\d{4}|[A-Za-z]{3,9}\\s+\\d{1,2},?\\s+\\d{4})\\b/g) || [];
    for (const c of candidates) {
      const norm = normalizeDateString(c);
      if (norm && norm >= '2018-01-01') return norm;
    }
    return '';
  }

  function extractTaxIdFromBody(portalKind) {
    const text = (document.body ? document.body.innerText || '' : '').toUpperCase();
    const expected = currentJob && currentJob.taxId ? String(currentJob.taxId).trim().toUpperCase() : '';
    if (portalKind === 'gst') {
      const matches = text.match(/\\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\\b/g) || [];
      if (expected && matches.includes(expected)) return expected;
      return matches[0] || '';
    }
    const matches = text.match(/\\b[A-Z]{5}[0-9]{4}[A-Z]\\b/g) || [];
    if (expected && matches.includes(expected)) return expected;
    return matches[0] || '';
  }

  function periodTokens(period, portalKind) {
    const clean = String(period || '').trim().toUpperCase();
    const tokens = [clean];
    const ayExplicit = /^AY\\b/i.test(clean);
    const fyExplicit = /^FY\\b/i.test(clean);
    const ay = clean.match(/(\\d{4})\\s*-\\s*(\\d{2,4})/);
    if (ay) {
      const y1 = Number(ay[1]);
      const end2 = ay[2].slice(-2);
      const end4 = ay[2].length === 2 ? '20' + ay[2] : ay[2];
      tokens.push(y1 + '-' + end2);
      tokens.push(y1 + '-' + end4);
      if (portalKind === 'income_tax' && !ayExplicit) {
        // An FY / bare year like 2025-26 corresponds to AY 2026-27 on Income Tax e-Filing Portal
        const next1 = y1 + 1;
        const next2 = String((next1 + 1) % 100).padStart(2, '0');
        const next4 = String(next1 + 1);
        tokens.push('AY ' + next1 + '-' + next2);
        tokens.push(next1 + '-' + next2);
        tokens.push(next1 + '-' + next4);
        if (!fyExplicit) {
          tokens.push('AY ' + y1 + '-' + end2);
        }
      }
    }
    const my = clean.match(/([A-Z]{3})\\s+(\\d{4})/);
    if (my) {
      tokens.push(my[1]);
      tokens.push(my[2]);
    }
    return Array.from(new Set(tokens.filter(Boolean)));
  }

  function scanPageForFiling(forceAllowMissing = false) {
    if (!currentJob || submitted) return;
    const host = window.location.hostname.toLowerCase();
    const text = document.body ? document.body.innerText || '' : '';
    const pTokens = periodTokens(currentJob.period, currentJob.portalKind);
    const taxIdOnPage = extractTaxIdFromBody(currentJob.portalKind);

    const rows = Array.from(
      document.querySelectorAll(
        'mat-expansion-panel, .mat-expansion-panel, .mat-mdc-card, .mat-card, tr, .mat-row, .p-datatable-tbody > tr, .card, [class*="return" i], [class*="filed" i], .panel'
      )
    );
    let matchedRowsFound = 0;

    for (const row of rows) {
      const rowText = (row.innerText || '').trim();
      if (!rowText || rowText.length < 15 || rowText.length > 2200) continue;
      const rowUpper = rowText.toUpperCase();
      const hasPeriod = pTokens.some((tok) => rowUpper.includes(tok));
      const looksFiled = /\\b(FILED|SUBMITTED|E-VERIFIED|VERIFIED|PROCESSED|ITR-[1-7U]|GSTR-?[139]|ACKNOWLEDGEMENT)\\b/.test(rowUpper);
      if (!hasPeriod && !forceAllowMissing) continue;
      if (!looksFiled) continue;
      matchedRowsFound++;

      const filedDate = extractFiledDateFromText(rowText);
      const labeledAck = rowUpper.match(/(?:ACKNOWLEDGEMENT\\s*(?:NO\\.?|NUMBER)?|ACK\\.?\\s*(?:NO\\.?|NUMBER)?|ARN)\\s*[:\\-#]*\\s*([A-Z0-9]{10,22})/);
      const arnMatch = rowUpper.match(/\\b([A-Z]{2}[0-9]{13}|[0-9]{15})\\b/);
      const ackNo = (labeledAck && labeledAck[1]) || (arnMatch && arnMatch[1]) || '';

      if (filedDate || ackNo) {
        finishJob({
          filed: true,
          portalFiledDate: filedDate,
          ackNo,
          extractedTaxId: taxIdOnPage || currentJob.taxId || '',
          returnPeriodText: currentJob.period,
          rawSummary: rowText.replace(/\\s+/g, ' ').slice(0, 220),
        });
        return;
      }
    }

    const onFiledReturnsView =
      /view\\s*filed\\s*returns|track\\s*return\\s*status|filed\\s*returns|acknowledgement\\s*number/i.test(text) &&
      (host.includes('incometax.gov.in') || host.includes('gst.gov.in'));

    if (onFiledReturnsView && forceAllowMissing && matchedRowsFound === 0) {
      finishJob({
        filed: false,
        extractedTaxId: taxIdOnPage || '',
        rawSummary: 'No filed return row matched ' + currentJob.period + ' on portal e-File page.',
      });
    }
  }

  function tick() {
    if (!currentJob || submitted) return;
    const host = window.location.hostname.toLowerCase();
    const url = window.location.href.toLowerCase();

    if (host.includes('incometax.gov.in')) {
      const userInput = document.querySelector('#panAdhaarUserId, input[formcontrolname="panAdhaarUserId"], input[name="panAdhaarUserId"], input[placeholder*="PAN" i]');
      const secureCheckbox = document.querySelector('#passwordCheckBox, input[type="checkbox"][formcontrolname*="check" i], input[type="checkbox"]');
      const passInput = document.querySelector('#loginPasswordField, input[type="password"]');
      const otpOrCaptcha = document.querySelector('input[placeholder*="OTP" i], input[placeholder*="Captcha" i], img[alt*="captcha" i]');

      if (userInput && !panFilled && currentJob.username && !passInput) {
        if (!userInput.value) {
          setNativeValue(userInput, currentJob.username);
        }
        panFilled = true;
        ensureBanner('Filled PAN (' + currentJob.username + '). Click Continue on the portal to proceed.', 'info', false);
      }

      if (passInput) {
        if (secureCheckbox && !secureCheckbox.checked) {
          secureCheckbox.click();
        }
        if (!passFilled && currentJob.password && !passInput.disabled && !passInput.value) {
          setNativeValue(passInput, currentJob.password);
          passFilled = true;
        }
      }

      const isLoginUrl = url.includes('/login') || Boolean(userInput || passInput);
      if (isLoginUrl && (otpOrCaptcha || passInput || userInput)) {
        if (passInput && !notifiedCaptcha) {
          notifiedCaptcha = true;
          sendProgress('WaitingForCaptcha', 'Credentials auto-filled on Income Tax Portal. Waiting for CAPTCHA / OTP.');
        }
        ensureBanner(
          passInput
            ? 'Credentials filled for ' + currentJob.clientName + '. Complete CAPTCHA / OTP and sign in — sync resumes automatically.'
            : 'PAN filled for ' + currentJob.clientName + '. Click Continue and sign in — sync resumes automatically.',
          passInput ? 'warn' : 'info',
          false
        );
        return;
      }

      if (!isLoginUrl) {
        if (!notifiedReading) {
          notifiedReading = true;
          sendProgress('ReadingEFile', 'Authenticated on Income Tax Portal. Reading e-File / View Filed Returns...');
        }
        ensureBanner('Logged in. Open e-File → Income Tax Returns → View Filed Returns for ' + currentJob.period + ' (or click Read Current Page Status).', 'info', true);
        scanPageForFiling(false);
      }
      return;
    }

    if (host.includes('gst.gov.in')) {
      const userInput = document.querySelector('#username, input[name="user_name"]');
      const passInput = document.querySelector('#user_pass, input[type="password"]');
      const captchaInput = document.querySelector('#captcha, input[name="captcha"]');
      const isLoginUrl = url.includes('/login') || Boolean(userInput && passInput);

      if (isLoginUrl) {
        if (userInput && currentJob.username && !userInput.value) setNativeValue(userInput, currentJob.username);
        if (passInput && currentJob.password && !passInput.value) setNativeValue(passInput, currentJob.password);
        if (captchaInput || passInput) {
          if (!notifiedCaptcha) {
            notifiedCaptcha = true;
            sendProgress('WaitingForCaptcha', 'Credentials auto-filled on GST Portal. Waiting for CAPTCHA.');
          }
          ensureBanner('Credentials filled for ' + currentJob.clientName + '. Solve the GST portal CAPTCHA and click Login — sync will resume automatically.', 'warn', false);
        }
        return;
      }

      if (!notifiedReading) {
        notifiedReading = true;
        sendProgress('ReadingEFile', 'Authenticated on GST Portal. Reading Track Return Status / Filed Returns...');
      }
      ensureBanner('Logged in on GST Portal. Open Services → Returns → Track Return Status for ' + currentJob.period + ' (or click Read Current Page Status).', 'info', true);
      scanPageForFiling(false);
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'EASYFIRMS_START_JOB' && msg.job) {
      currentJob = msg.job;
      panFilled = false;
      passFilled = false;
      notifiedCaptcha = false;
      notifiedReading = false;
      submitted = false;
      if (loopTimer) clearInterval(loopTimer);
      tick();
      loopTimer = setInterval(tick, 1500);
      sendResponse({ ok: true });
    }
  });
})();
`;

  const readmeTxt = `EASYFIRMS Portal Sync — Chrome Extension (Manifest V3)
====================================================

1. Unzip this folder onto your computer (e.g. Desktop/easyfirms-portal-sync).
2. Open Google Chrome and navigate to: chrome://extensions
3. Turn ON "Developer mode" in the top-right corner.
4. Click "Load unpacked" and select the unzipped folder.
5. Pin "EASYFIRMS Portal Sync" in Chrome, click its icon, and paste the Shared Sync Token
   from EASYFIRMS -> Account -> Integrations.
6. Keep an EASYFIRMS tab open if you are using a private preview workspace URL.
7. Mark any ITR, TDS, or GST task Completed inside EASYFIRMS (or use Sync Portal) to verify live.
`;

  return buildZipArchive([
    { name: 'manifest.json', content: JSON.stringify(manifest, null, 2) },
    { name: 'config.json', content: JSON.stringify(configJson, null, 2) },
    { name: 'popup.html', content: popupHtml },
    { name: 'popup.js', content: popupJs },
    { name: 'background.js', content: backgroundJs },
    { name: 'portal-sync.js', content: portalSyncJs },
    { name: 'workspace-bridge.js', content: workspaceBridgeJs },
    { name: 'README.txt', content: readmeTxt },
    { name: 'icons/icon16.png', content: buildBrandIconPng(16) },
    { name: 'icons/icon48.png', content: buildBrandIconPng(48) },
    { name: 'icons/icon128.png', content: buildBrandIconPng(128) },
  ]);
}
