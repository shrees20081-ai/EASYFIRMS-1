import { Router } from 'express';
import multer from 'multer';
import { db, uid } from '../db';
import { decryptSensitive, encryptSensitive, maskSecret } from '../crypto';
import { logActivity, requireAuth, requirePermission } from '../middleware';
import { buildContentDisposition, logSecurityEvent, validateUploadedFileBuffer } from '../security';
import { buildSingleSheetXlsxBuffer, parseSpreadsheetUploadToObjects } from '../xlsxBuilder';
import {
  computeDueDateFromPeriod,
  isClientApplicableForTaskType,
  runComplianceTaskGeneration,
  triggerSuccessorForTask,
} from '../complianceEngine';
import {
  analyzePortalProofText,
  broadcastTaskAndJob,
  determinePortalKind,
  enqueueBackgroundPortalVerification,
  extractClientPortalCredentials,
  extractTextFromProofBuffer,
  getExtensionConnectionSummary,
  resolveTaskVerificationRequirement,
  verifyTaskFilingOnPortal,
} from '../portalVerifier';
import {
  getFirmPlanLimits,
  sanitizeStorageProviderForUser,
  scheduleFirmDatabaseBackup,
  storeFirmDocumentWithTierRouting,
} from './pmsOperations';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

// ─── DASHBOARD ───────────────────────────────────────────────────────────────
router.get('/dashboard', requireAuth, (req, res) => {
  const firmId = req.auth!.firmId;
  const categoryFilter = String(req.query.category || 'All');
  const todayStr = new Date().toISOString().slice(0, 10);

  let tasks = db
    .prepare(
      `SELECT t.*, c.name as client_name, c.file_no, c.trade_name, tc.name as category_name,
              u.full_name as working_user_name, u.short_name as working_user_short
       FROM tasks t
       JOIN clients c ON c.id = t.client_id
       JOIN task_categories tc ON tc.id = t.category_id
       LEFT JOIN users u ON u.id = t.working_user_id
       WHERE t.firm_id = ?`
    )
    .all(firmId) as any[];

  if (categoryFilter !== 'All') {
    tasks = tasks.filter((t) => t.category_name === categoryFilter);
  }

  const openStatuses = new Set(['Pending', 'In Progress', 'Review']);
  const openTasks = tasks.filter((t) => openStatuses.has(t.status) || !['Completed', 'Ignore Tracking', 'Not Required'].includes(t.status));

  const diffDays = (dueDate: string) => {
    const d1 = new Date(todayStr + 'T00:00:00Z').getTime();
    const d2 = new Date(dueDate + 'T00:00:00Z').getTime();
    return Math.round((d2 - d1) / 86400000);
  };

  let dueToday = 0;
  let dueTomorrow = 0;
  let due2to7 = 0;
  let due8to30 = 0;
  let dueAfter30 = 0;
  let overdueUpTo7 = 0;
  let overdueMoreThan7 = 0;

  for (const t of openTasks) {
    const diff = diffDays(t.due_date);
    if (diff === 0) dueToday++;
    else if (diff === 1) dueTomorrow++;
    else if (diff >= 2 && diff <= 7) due2to7++;
    else if (diff >= 8 && diff <= 30) due8to30++;
    else if (diff > 30) dueAfter30++;
    else if (diff < 0 && diff >= -7) overdueUpTo7++;
    else if (diff < -7) overdueMoreThan7++;
  }

  const byStatusMap = new Map<string, number>();
  for (const t of tasks) {
    byStatusMap.set(t.status, (byStatusMap.get(t.status) || 0) + 1);
  }

  const byUserMap = new Map<string, { userId: string; userName: string; count: number }>();
  for (const t of openTasks) {
    const uidKey = t.working_user_id || 'unassigned';
    const uName = t.working_user_name || 'Unassigned';
    const cur = byUserMap.get(uidKey) || { userId: uidKey, userName: uName, count: 0 };
    cur.count += 1;
    byUserMap.set(uidKey, cur);
  }

  const todos = db
    .prepare(
      `SELECT td.*, c.name as client_name, c.file_no
       FROM todos td
       LEFT JOIN clients c ON c.id = td.client_id
       WHERE td.firm_id = ? AND td.is_completed = 0
       ORDER BY td.is_starred DESC, td.due_date ASC LIMIT 10`
    )
    .all(firmId);

  const activeTimers = db
    .prepare(
      `SELECT te.*, u.full_name as user_name, c.name as client_name, t.title as task_title
       FROM time_entries te
       JOIN users u ON u.id = te.user_id
       LEFT JOIN clients c ON c.id = te.client_id
       LEFT JOIN tasks t ON t.id = te.task_id
       WHERE te.firm_id = ? AND te.is_running = 1`
    )
    .all(firmId);

  return res.json({
    buckets: {
      dueThisWeek: dueToday + dueTomorrow + due2to7,
      dueToday,
      dueTomorrow,
      due2to7,
      dueAfter7: due8to30 + dueAfter30,
      due8to30,
      dueAfter30,
      overdue: overdueUpTo7 + overdueMoreThan7,
      overdueUpTo7,
      overdueMoreThan7,
      openTotal: openTasks.length,
      completedTotal: tasks.filter((t) => t.status === 'Completed').length,
      unassignedTasks: openTasks.filter((t) => !t.working_user_id).length,
      assignedTasks: openTasks.filter((t) => Boolean(t.working_user_id)).length,
    },
    byStatus: Array.from(byStatusMap.entries()).map(([status, count]) => ({ status, count })),
    byUser: Array.from(byUserMap.values()),
    todos,
    activeTimers,
  });
});

// ─── TASK CATEGORIES & TYPES ─────────────────────────────────────────────────
router.get('/tasks/categories', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT tc.*, (SELECT COUNT(*) FROM task_types tt WHERE tt.category_id = tc.id AND tt.is_active = 1) as task_types_count
       FROM task_categories tc WHERE tc.firm_id = ? ORDER BY tc.is_predefined DESC, tc.name ASC`
    )
    .all(req.auth!.firmId);
  return res.json(rows);
});

router.post('/tasks/categories', requireAuth, requirePermission('tasks', 'create'), (req, res) => {
  const { name } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Category name required' });
  const id = uid('cat');
  db.prepare('INSERT INTO task_categories (id, firm_id, name, is_predefined, is_active) VALUES (?, ?, ?, 0, 1)').run(
    id,
    req.auth!.firmId,
    String(name).trim()
  );
  return res.status(201).json({ id, name: String(name).trim(), is_predefined: 0, is_active: 1, task_types_count: 0 });
});

router.put('/tasks/categories/:id', requireAuth, requirePermission('tasks', 'edit'), (req, res) => {
  const { name, is_active } = req.body || {};
  db.prepare('UPDATE task_categories SET name = COALESCE(?, name), is_active = COALESCE(?, is_active) WHERE id = ? AND firm_id = ?').run(
    name || null,
    typeof is_active === 'number' ? is_active : null,
    req.params.id,
    req.auth!.firmId
  );
  return res.json({ ok: true });
});

router.get('/tasks/types', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT tt.*, tc.name as category_name
       FROM task_types tt
       JOIN task_categories tc ON tc.id = tt.category_id
       WHERE tt.firm_id = ? ORDER BY tt.name ASC`
    )
    .all(req.auth!.firmId);
  return res.json(rows);
});

router.post('/tasks/types', requireAuth, requirePermission('tasks', 'create'), (req, res) => {
  const {
    categoryId,
    name,
    frequency = 'Monthly',
    dueDay = 20,
    dueMonthOffset = 1,
    description = '',
    requirePortalVerification = false,
    portalKind,
  } = req.body || {};
  if (!categoryId || !name) return res.status(400).json({ error: 'Category and task type name required' });
  if (requirePortalVerification) {
    const fsRow = db
      .prepare('SELECT background_verification_activated FROM firm_settings WHERE firm_id = ?')
      .get(req.auth!.firmId) as { background_verification_activated?: number } | undefined;
    if (!fsRow?.background_verification_activated) {
      return res.status(403).json({
        error: 'Please contact Admin to activate background verifications from the portal.',
        code: 'ADMIN_ACTIVATION_REQUIRED',
      });
    }
  }
  const catRow = db.prepare('SELECT name FROM task_categories WHERE id = ? AND firm_id = ?').get(categoryId, req.auth!.firmId) as { name?: string } | undefined;
  const resolvedPortalKind = determinePortalKind(String(name), catRow?.name || '', portalKind);
  const id = uid('tt');
  db.prepare(
    `INSERT INTO task_types (id, firm_id, category_id, name, frequency, due_day, due_month_offset, description, require_portal_verification, portal_kind)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.auth!.firmId,
    categoryId,
    String(name).trim(),
    frequency,
    Number(dueDay),
    Number(dueMonthOffset),
    description,
    requirePortalVerification ? 1 : 0,
    resolvedPortalKind
  );
  return res.status(201).json({ id });
});

router.put('/tasks/types/:id', requireAuth, requirePermission('tasks', 'edit'), (req, res) => {
  const {
    name,
    frequency,
    dueDay,
    dueMonthOffset,
    description,
    is_recurring,
    days_before_end,
    recurring_message,
    is_active,
    require_portal_verification,
    portal_kind,
  } = req.body || {};
  if (require_portal_verification) {
    const fsRow = db
      .prepare('SELECT background_verification_activated FROM firm_settings WHERE firm_id = ?')
      .get(req.auth!.firmId) as { background_verification_activated?: number } | undefined;
    if (!fsRow?.background_verification_activated) {
      return res.status(403).json({
        error: 'Please contact Admin to activate background verifications from the portal.',
        code: 'ADMIN_ACTIVATION_REQUIRED',
      });
    }
  }
  db.prepare(
    `UPDATE task_types SET
      name = COALESCE(?, name),
      frequency = COALESCE(?, frequency),
      due_day = COALESCE(?, due_day),
      due_month_offset = COALESCE(?, due_month_offset),
      description = COALESCE(?, description),
      is_recurring = COALESCE(?, is_recurring),
      days_before_end = COALESCE(?, days_before_end),
      recurring_message = COALESCE(?, recurring_message),
      require_portal_verification = COALESCE(?, require_portal_verification),
      portal_kind = COALESCE(?, portal_kind),
      is_active = COALESCE(?, is_active)
     WHERE id = ? AND firm_id = ?`
  ).run(
    name ?? null,
    frequency ?? null,
    dueDay !== undefined ? Number(dueDay) : null,
    dueMonthOffset !== undefined ? Number(dueMonthOffset) : null,
    description ?? null,
    is_recurring !== undefined ? (is_recurring ? 1 : 0) : null,
    days_before_end !== undefined ? Number(days_before_end) : null,
    recurring_message ?? null,
    require_portal_verification !== undefined ? (require_portal_verification ? 1 : 0) : null,
    portal_kind ?? null,
    is_active !== undefined ? (is_active ? 1 : 0) : null,
    req.params.id,
    req.auth!.firmId
  );
  return res.json({ ok: true });
});

router.delete('/tasks/types/:id', requireAuth, requirePermission('tasks', 'delete'), (req, res) => {
  db.prepare('DELETE FROM task_types WHERE id = ? AND firm_id = ?').run(req.params.id, req.auth!.firmId);
  return res.json({ ok: true });
});

router.post('/tasks/preview-eligibility', requireAuth, (req, res) => {
  const { taskTypeId, period, showAll = false } = req.body || {};
  const tt = db
    .prepare(
      `SELECT tt.*, tc.name as category_name
       FROM task_types tt JOIN task_categories tc ON tc.id = tt.category_id
       WHERE tt.id = ? AND tt.firm_id = ?`
    )
    .get(taskTypeId, req.auth!.firmId) as any;

  const suggestedDueDate = tt
    ? computeDueDateFromPeriod(period || 'Nov 2026', tt.due_day, tt.due_month_offset, tt.frequency)
    : new Date().toISOString().slice(0, 10);

  const clients = db
    .prepare('SELECT id, file_no, name, trade_name, client_type, gst_applicable, gst_reg_type, qrmp_preference, applicable_tasks_json, default_users_json FROM clients WHERE firm_id = ? AND is_active = 1 ORDER BY name ASC')
    .all(req.auth!.firmId) as any[];

  const existingDupIds = new Set(
    (
      db
        .prepare('SELECT client_id FROM tasks WHERE firm_id = ? AND title = ? AND period = ?')
        .all(req.auth!.firmId, tt?.name || '', period || '') as Array<{ client_id: string }>
    ).map((r) => r.client_id)
  );

  const eligible = clients
    .filter((c) => showAll || !tt || isClientApplicableForTaskType(c, tt.name, tt.category_name))
    .map((c) => ({
      ...c,
      alreadyExists: existingDupIds.has(c.id),
      defaultUsers: JSON.parse(c.default_users_json || '{}'),
    }));

  return res.json({ suggestedDueDate, clients: eligible });
});

router.post('/tasks/generate-compliance', requireAuth, requirePermission('tasks', 'create'), (req, res) => {
  const { taskTypeId, period } = req.body || {};
  if (!taskTypeId || !period) return res.status(400).json({ error: 'Task type and period required' });
  try {
    const result = runComplianceTaskGeneration({
      firmId: req.auth!.firmId,
      taskTypeId,
      period,
      userId: req.auth!.userId,
    });
    logActivity(req.auth!.firmId, req.auth!.userId, req.auth!.fullName, 'Generated Compliance Tasks', 'Task', taskTypeId, `Created ${result.created}, skipped ${result.skippedDuplicates} duplicates`);
    return res.json(result);
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Generation failed' });
  }
});

// ─── TASKS CRUD ──────────────────────────────────────────────────────────────
router.get('/tasks', requireAuth, (req, res) => {
  const firmId = req.auth!.firmId;
  const status = String(req.query.status || 'All');
  const category = String(req.query.category || 'All');
  const search = String(req.query.search || '').trim().toLowerCase();
  const workingUser = String(req.query.workingUser || '');
  const clientId = String(req.query.clientId || '');
  const dueBucket = String(req.query.dueBucket || '');

  let rows = db
    .prepare(
      `SELECT t.*, c.name as client_name, c.file_no, c.trade_name, c.pan as client_pan, c.gstin as client_gstin,
              CASE WHEN c.encrypted_logins != '' THEN 1 ELSE 0 END as has_portal_credentials,
              tc.name as category_name,
              u.full_name as working_user_name, u.short_name as working_user_short
       FROM tasks t
       JOIN clients c ON c.id = t.client_id
       JOIN task_categories tc ON tc.id = t.category_id
       LEFT JOIN users u ON u.id = t.working_user_id
       WHERE t.firm_id = ?
       ORDER BY t.due_date ASC, t.created_at DESC`
    )
    .all(firmId) as any[];

  if (status === 'Open') {
    rows = rows.filter((r) => !['Completed', 'Ignore Tracking', 'Not Required'].includes(r.status));
  } else if (status !== 'All') {
    rows = rows.filter((r) => r.status === status);
  }
  if (category !== 'All') {
    rows = rows.filter((r) => r.category_name === category);
  }
  if (workingUser) {
    if (workingUser === 'unassigned') rows = rows.filter((r) => !r.working_user_id);
    else rows = rows.filter((r) => r.working_user_id === workingUser);
  }
  if (clientId) rows = rows.filter((r) => r.client_id === clientId);
  if (search) {
    rows = rows.filter(
      (r) =>
        r.title.toLowerCase().includes(search) ||
        r.client_name.toLowerCase().includes(search) ||
        (r.trade_name || '').toLowerCase().includes(search) ||
        r.file_no.toLowerCase().includes(search) ||
        r.period.toLowerCase().includes(search)
    );
  }
  if (dueBucket) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const d1 = new Date(todayStr + 'T00:00:00Z').getTime();
    rows = rows.filter((r) => {
      const diff = Math.round((new Date(r.due_date + 'T00:00:00Z').getTime() - d1) / 86400000);
      if (dueBucket === 'today') return diff === 0;
      if (dueBucket === 'tomorrow') return diff === 1;
      if (dueBucket === '2-7') return diff >= 2 && diff <= 7;
      if (dueBucket === '8-30') return diff >= 8 && diff <= 30;
      if (dueBucket === 'after30') return diff > 30;
      if (dueBucket === 'overdue') return diff < 0;
      if (dueBucket === 'overdue7') return diff < 0 && diff >= -7;
      if (dueBucket === 'overdueMore') return diff < -7;
      return true;
    });
  }

  const enriched = rows.map((r) => {
    const reqInfo = resolveTaskVerificationRequirement(firmId, r);
    return {
      ...r,
      requires_portal_verification: reqInfo.required ? 1 : 0,
      auto_verify_background: reqInfo.autoVerifyBackground ? 1 : 0,
      auto_revert_unverified: reqInfo.autoRevertUnverified ? 1 : 0,
      portal_kind: reqInfo.portalKind,
      portal_url: reqInfo.portalUrl,
      portal_label: reqInfo.portalLabel,
    };
  });

  return res.json(enriched);
});

router.post('/tasks', requireAuth, requirePermission('tasks', 'create'), (req, res) => {
  const {
    categoryId,
    taskTypeId,
    customTitle,
    period,
    dueDate,
    clientIds,
    workingUserId,
    otherUsers = [],
    status = 'Pending',
    description = '',
    feesStatus = 'Not Billed',
    feeAmount = 0,
    reminderDays = 3,
  } = req.body || {};

  if (!categoryId || !period || !dueDate || !Array.isArray(clientIds) || clientIds.length === 0) {
    return res.status(400).json({ error: 'Category, period, due date, and at least one client are required.' });
  }

  let title = String(customTitle || '').trim();
  if (taskTypeId) {
    const tt = db.prepare('SELECT name FROM task_types WHERE id = ? AND firm_id = ?').get(taskTypeId, req.auth!.firmId) as any;
    if (tt) title = tt.name;
  }
  if (!title) return res.status(400).json({ error: 'Task type or custom task name is required.' });

  const insertTask = db.prepare(
    `INSERT INTO tasks (id, firm_id, client_id, task_type_id, category_id, title, period, due_date, status, working_user_id, other_users_json, description, fees_status, fee_amount, reminder_days, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const checkDup = db.prepare('SELECT id FROM tasks WHERE firm_id = ? AND client_id = ? AND title = ? AND period = ?');

  let createdCount = 0;
  let skippedCount = 0;
  const createdIds: string[] = [];

  const tx = db.transaction(() => {
    for (const cid of clientIds) {
      const clientOwned = db.prepare('SELECT id FROM clients WHERE id = ? AND firm_id = ?').get(cid, req.auth!.firmId);
      if (!clientOwned) continue;
      if (checkDup.get(req.auth!.firmId, cid, title, period)) {
        skippedCount += 1;
        continue;
      }
      const id = uid('tsk');
      insertTask.run(
        id,
        req.auth!.firmId,
        cid,
        taskTypeId || null,
        categoryId,
        title,
        period,
        dueDate,
        status,
        workingUserId || '',
        JSON.stringify(otherUsers),
        description,
        feesStatus,
        Number(feeAmount) || 0,
        Number(reminderDays) || 3,
        req.auth!.userId
      );
      db.prepare(
        'INSERT INTO task_status_history (id, firm_id, task_id, old_status, new_status, changed_by, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(uid('tsh'), req.auth!.firmId, id, '', status, req.auth!.fullName, 'Task created');
      createdIds.push(id);
      createdCount += 1;
    }
  });
  tx();

  db.prepare(
    `UPDATE firms SET onboarding_json = json_set(onboarding_json, '$.taskCreated', json('true')) WHERE id = ?`
  ).run(req.auth!.firmId);

  logActivity(req.auth!.firmId, req.auth!.userId, req.auth!.fullName, 'Created Tasks', 'Task', createdIds[0] || '', `${title} (${period}) for ${createdCount} client(s)`);
  return res.status(201).json({ createdCount, skippedCount, createdIds });
});

router.get('/tasks/:id', requireAuth, (req, res) => {
  const task = db
    .prepare(
      `SELECT t.*, c.name as client_name, c.file_no, c.pan as client_pan, c.gstin as client_gstin,
              CASE WHEN c.encrypted_logins != '' THEN 1 ELSE 0 END as has_portal_credentials,
              tc.name as category_name
       FROM tasks t
       JOIN clients c ON c.id = t.client_id
       JOIN task_categories tc ON tc.id = t.category_id
       WHERE t.id = ? AND t.firm_id = ?`
    )
    .get(req.params.id, req.auth!.firmId) as any;
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const checklists = db.prepare('SELECT * FROM task_checklists WHERE task_id = ? AND firm_id = ?').all(task.id, req.auth!.firmId);
  const history = db
    .prepare('SELECT * FROM task_status_history WHERE task_id = ? AND firm_id = ? ORDER BY created_at DESC')
    .all(task.id, req.auth!.firmId);
  const files = (
    db.prepare('SELECT * FROM files_metadata WHERE task_id = ? AND firm_id = ? ORDER BY created_at DESC').all(task.id, req.auth!.firmId) as any[]
  ).map((f) => ({
    ...f,
    storage_provider: sanitizeStorageProviderForUser(f.storage_provider, req.auth!.isSuperAdmin),
  }));

  const reqInfo = resolveTaskVerificationRequirement(req.auth!.firmId, task);

  return res.json({
    ...task,
    requires_portal_verification: reqInfo.required ? 1 : 0,
    auto_verify_background: reqInfo.autoVerifyBackground ? 1 : 0,
    auto_revert_unverified: reqInfo.autoRevertUnverified ? 1 : 0,
    portal_kind: reqInfo.portalKind,
    portal_url: reqInfo.portalUrl,
    portal_label: reqInfo.portalLabel,
    checklists,
    history,
    files,
  });
});

router.post('/tasks/:id/portal-session', requireAuth, requirePermission('tasks', 'edit'), (req, res) => {
  const task = db
    .prepare(
      `SELECT t.*, c.id as cid, c.name as client_name, c.file_no, c.pan, c.tan, c.gstin, c.encrypted_logins, tc.name as category_name
       FROM tasks t
       JOIN clients c ON c.id = t.client_id
       JOIN task_categories tc ON tc.id = t.category_id
       WHERE t.id = ? AND t.firm_id = ?`
    )
    .get(req.params.id, req.auth!.firmId) as any;
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const reqInfo = resolveTaskVerificationRequirement(req.auth!.firmId, task);
  const creds = extractClientPortalCredentials(task.encrypted_logins, reqInfo.portalKind, task);
  const canReveal = Boolean(req.auth?.permissions?.clients?.revealLogins);
  const wantReveal = Boolean(req.body?.reveal);

  if (wantReveal) {
    if (!canReveal) {
      return res.status(403).json({ error: 'Permission denied: clients.revealLogins is required to reveal saved portal passwords.' });
    }
    logActivity(
      req.auth!.firmId,
      req.auth!.userId,
      req.auth!.fullName,
      'Revealed Client Portal Password',
      'Task',
      task.id,
      `Audited credential copy for ${task.client_name} (${task.title} · ${task.period})`
    );
  }

  return res.json({
    taskId: task.id,
    clientId: task.client_id,
    clientName: task.client_name,
    taskTitle: task.title,
    period: task.period,
    required: reqInfo.required,
    portalKind: reqInfo.portalKind,
    portalUrl: reqInfo.portalUrl,
    portalLabel: reqInfo.portalLabel,
    eFilePathHint: reqInfo.eFilePathHint,
    savedFiledDate: task.portal_filed_date || '',
    portalVerificationMethod: task.portal_verification_method || '',
    portalConfidence: Number(task.portal_confidence || 0),
    todayDate: new Date().toISOString().slice(0, 10),
    taxIdLabel: creds.taxIdLabel,
    taxId: creds.taxId,
    username: creds.username,
    hasPassword: Boolean(creds.password),
    passwordMasked: creds.password ? maskSecret(creds.password) : '',
    passwordPlain: wantReveal && canReveal ? creds.password : undefined,
    canRevealPassword: canReveal,
  });
});

router.post('/tasks/:id/verify-portal', requireAuth, requirePermission('tasks', 'edit'), async (req, res) => {
  const firmId = req.auth!.firmId;
  const task = db
    .prepare(
      `SELECT t.*, tc.name as category_name
       FROM tasks t
       JOIN task_categories tc ON tc.id = t.category_id
       WHERE t.id = ? AND t.firm_id = ?`
    )
    .get(req.params.id, firmId) as any;
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const client = db.prepare('SELECT * FROM clients WHERE id = ? AND firm_id = ?').get(task.client_id, firmId) as any;
  if (!client) return res.status(404).json({ error: 'Client not found' });

  const reqInfo = resolveTaskVerificationRequirement(firmId, task);
  const { ackNo = '', portalFiledDate = '', completionDate = '', markNotFiled = false } = req.body || {};

  const result = await verifyTaskFilingOnPortal({
    firmId,
    task,
    client,
    portalKind: reqInfo.portalKind,
    ackNo,
    portalFiledDate,
    completionDate,
    markNotFiled: Boolean(markNotFiled),
  });

  const nowIso = new Date().toISOString();

  if (result.verified) {
    db.prepare(
      `UPDATE tasks SET
        status = 'Completed',
        completed_at = ?,
        portal_verified = 1,
        portal_verification_state = 'Verified',
        portal_verified_at = ?,
        portal_ack_no = ?,
        portal_filed_date = ?,
        portal_verification_note = ?,
        portal_verification_method = ?,
        portal_confidence = ?
       WHERE id = ? AND firm_id = ?`
    ).run(
      result.completionDate,
      nowIso,
      result.ackNo,
      result.filedDate,
      result.message,
      result.verificationMethod,
      result.confidenceScore,
      task.id,
      firmId
    );

    db.prepare(
      'INSERT INTO task_status_history (id, firm_id, task_id, old_status, new_status, changed_by, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      uid('tsh'),
      firmId,
      task.id,
      task.status,
      'Completed',
      req.auth!.fullName,
      `Portal Verified (${result.verificationMethod} · ${result.confidenceScore}%) · e-File Date: ${result.filedDate}, Completed: ${result.completionDate}${result.ackNo ? ` · Ref: ${result.ackNo}` : ''}`
    );

    logActivity(
      firmId,
      req.auth!.userId,
      req.auth!.fullName,
      'Portal Filing Verified',
      'Task',
      task.id,
      `${client.name} · ${task.title} (${task.period}) verified via ${result.verificationMethod} (${result.confidenceScore}%)`
    );

    triggerSuccessorForTask(firmId, task.id);

    return res.json({
      verified: true,
      status: 'Completed',
      portalVerificationState: 'Verified',
      portalVerifiedAt: nowIso,
      portalFiledDate: result.filedDate,
      completionDate: result.completionDate,
      ackNo: result.ackNo,
      source: result.source,
      verificationMethod: result.verificationMethod,
      confidenceScore: result.confidenceScore,
      checks: result.checks,
      message: result.message,
      portalUrl: reqInfo.portalUrl,
      portalLabel: reqInfo.portalLabel,
    });
  }

  // Return is NOT filed / date check failed: keep Pending and mark Verification False
  db.prepare(
    `UPDATE tasks SET
      status = 'Pending',
      completed_at = '',
      portal_verified = 0,
      portal_verification_state = 'False',
      portal_verified_at = ?,
      portal_filed_date = ?,
      portal_verification_note = ?,
      portal_verification_method = ?,
      portal_confidence = ?
     WHERE id = ? AND firm_id = ?`
  ).run(
    nowIso,
    result.filedDate || '',
    result.message,
    result.verificationMethod,
    result.confidenceScore,
    task.id,
    firmId
  );

  db.prepare(
    'INSERT INTO task_status_history (id, firm_id, task_id, old_status, new_status, changed_by, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(
    uid('tsh'),
    firmId,
    task.id,
    task.status,
    'Pending',
    req.auth!.fullName,
    `Verification False (${result.verificationMethod}): ${result.message}`
  );

  logActivity(
    firmId,
    req.auth!.userId,
    req.auth!.fullName,
    'Portal Verification False',
    'Task',
    task.id,
    `${client.name} · ${task.title} (${task.period}): ${result.message}`
  );

  return res.json({
    verified: false,
    reasonCode: result.reasonCode,
    status: 'Pending',
    portalVerificationState: 'False',
    portalVerifiedAt: nowIso,
    portalFiledDate: result.filedDate || '',
    completionDate: result.completionDate,
    ackNo: '',
    source: result.source,
    verificationMethod: result.verificationMethod,
    confidenceScore: result.confidenceScore,
    checks: result.checks,
    message: result.message,
    portalUrl: reqInfo.portalUrl,
    portalLabel: reqInfo.portalLabel,
  });
});

router.post('/tasks/:id/verify-proof', requireAuth, requirePermission('tasks', 'edit'), upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Please upload a portal proof document (ITR-V PDF, GST ARN receipt, or JSON).' });
  }
  const firmId = req.auth!.firmId;
  const settings = db.prepare('SELECT max_upload_mb FROM firm_settings WHERE firm_id = ?').get(firmId) as any;
  const maxMb = settings?.max_upload_mb || 20;
  if (req.file.size > maxMb * 1024 * 1024) {
    return res.status(400).json({ error: `File exceeds firm limit of ${maxMb} MB` });
  }

  const uploadCheck = validateUploadedFileBuffer(req.file.buffer, req.file.originalname, {
    allowedExtensions: new Set(['.pdf', '.json', '.txt', '.xml', '.csv', '.png', '.jpg', '.jpeg']),
  });
  if (!uploadCheck.ok) {
    logSecurityEvent({
      eventType: 'blocked_malicious_upload',
      severity: 'warning',
      actorUserId: req.auth!.userId,
      actorEmail: req.auth!.email,
      firmId,
      req,
      targetResource: `/tasks/${req.params.id}/verify-proof`,
      details: `${req.file.originalname}: ${uploadCheck.error}`,
    });
    return res.status(400).json({ error: uploadCheck.error });
  }

  const task = db
    .prepare(
      `SELECT t.*, tc.name as category_name
       FROM tasks t
       JOIN task_categories tc ON tc.id = t.category_id
       WHERE t.id = ? AND t.firm_id = ?`
    )
    .get(req.params.id, firmId) as any;
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const client = db.prepare('SELECT * FROM clients WHERE id = ? AND firm_id = ?').get(task.client_id, firmId) as any;
  if (!client) return res.status(404).json({ error: 'Client not found' });

  const reqInfo = resolveTaskVerificationRequirement(firmId, task);
  const extractedText = extractTextFromProofBuffer(req.file.buffer, req.file.originalname, req.file.mimetype);
  const proofAnalysis = analyzePortalProofText(extractedText, reqInfo.portalKind, client, task);

  const overrideAck = String(req.body?.ackNo || '').trim();
  const overrideFiledDate = String(req.body?.portalFiledDate || '').trim();
  const completionDate = String(req.body?.completionDate || '').trim();

  const result = await verifyTaskFilingOnPortal({
    firmId,
    task,
    client,
    portalKind: reqInfo.portalKind,
    ackNo: overrideAck || proofAnalysis.ackNo,
    portalFiledDate: overrideFiledDate || proofAnalysis.filedDate,
    completionDate,
    proofAnalysis,
  });

  // Archive documentary proof via strict cloud routing (TrigisAPI -> Cloudflare R2)
  const fileId = uid('fil');
  let savedFileId = '';
  const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storageKey = `${firmId}/${fileId}-${safeName}`;
  try {
    const stored = await storeFirmDocumentWithTierRouting({
      firmId,
      clientId: client.id,
      fileName: req.file.originalname,
      mimeType: req.file.mimetype || 'application/octet-stream',
      buffer: req.file.buffer,
      storageKey,
      actorName: req.auth!.fullName,
    });
    db.prepare(
      `INSERT INTO files_metadata (id, firm_id, client_id, task_id, contact_id, file_name, mime_type, size_bytes, storage_key, storage_provider, storage_key_id, doc_category, hide_from_client, uploaded_by)
       VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, 'Verification Proof', 0, ?)`
    ).run(fileId, firmId, client.id, task.id, req.file.originalname, req.file.mimetype || 'application/octet-stream', req.file.size, storageKey, stored.provider, stored.storageKeyId || '', req.auth!.userId);
    savedFileId = fileId;
    scheduleFirmDatabaseBackup(firmId);
  } catch {
    // Allow statutory filing verification metadata to complete when storage buckets are unconfigured
  }

  const nowIso = new Date().toISOString();
  if (result.verified) {
    db.prepare(
      `UPDATE tasks SET
        status = 'Completed',
        completed_at = ?,
        portal_verified = 1,
        portal_verification_state = 'Verified',
        portal_verified_at = ?,
        portal_ack_no = ?,
        portal_filed_date = ?,
        portal_verification_note = ?,
        portal_verification_method = ?,
        portal_confidence = ?
       WHERE id = ? AND firm_id = ?`
    ).run(
      result.completionDate,
      nowIso,
      result.ackNo,
      result.filedDate,
      result.message,
      result.verificationMethod,
      result.confidenceScore,
      task.id,
      firmId
    );

    db.prepare(
      'INSERT INTO task_status_history (id, firm_id, task_id, old_status, new_status, changed_by, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      uid('tsh'),
      firmId,
      task.id,
      task.status,
      'Completed',
      req.auth!.fullName,
      `Smart Proof Verified (${result.confidenceScore}%) · File: ${req.file.originalname} · Filed: ${result.filedDate}${result.ackNo ? ` · Ref: ${result.ackNo}` : ''}`
    );

    logActivity(
      firmId,
      req.auth!.userId,
      req.auth!.fullName,
      'Smart Proof Verified',
      'Task',
      task.id,
      `${client.name} · ${task.title} (${task.period}) verified via ${req.file.originalname} (${result.confidenceScore}%)`
    );

    triggerSuccessorForTask(firmId, task.id);
    db.prepare(
      `UPDATE portal_verification_jobs
       SET status = 'Completed', step_message = ?, error_message = '', result_json = ?, updated_at = datetime('now')
       WHERE firm_id = ? AND task_id = ? AND status IN ('Queued', 'Verifying', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile')`
    ).run(result.message, JSON.stringify(result), firmId, task.id);
    broadcastTaskAndJob(firmId, task.id);

    return res.json({
      verified: true,
      status: 'Completed',
      portalVerificationState: 'Verified',
      portalVerifiedAt: nowIso,
      portalFiledDate: result.filedDate,
      completionDate: result.completionDate,
      ackNo: result.ackNo,
      source: result.source,
      verificationMethod: result.verificationMethod,
      confidenceScore: result.confidenceScore,
      checks: result.checks,
      extracted: proofAnalysis,
      savedFileId,
      message: result.message,
      portalUrl: reqInfo.portalUrl,
      portalLabel: reqInfo.portalLabel,
    });
  }

  db.prepare(
    `UPDATE tasks SET
      status = 'Pending',
      completed_at = '',
      portal_verified = 0,
      portal_verification_state = 'False',
      portal_verified_at = ?,
      portal_filed_date = ?,
      portal_verification_note = ?,
      portal_verification_method = ?,
      portal_confidence = ?
     WHERE id = ? AND firm_id = ?`
  ).run(
    nowIso,
    result.filedDate || '',
    result.message,
    result.verificationMethod,
    result.confidenceScore,
    task.id,
    firmId
  );

  db.prepare(
    'INSERT INTO task_status_history (id, firm_id, task_id, old_status, new_status, changed_by, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(
    uid('tsh'),
    firmId,
    task.id,
    task.status,
    'Pending',
    req.auth!.fullName,
    `Smart Proof Verification False (${result.reasonCode}): ${result.message}`
  );

  logActivity(
    firmId,
    req.auth!.userId,
    req.auth!.fullName,
    'Portal Verification False',
    'Task',
    task.id,
    `${client.name} · ${task.title} (${task.period}) [Proof: ${req.file.originalname}]: ${result.message}`
  );

  db.prepare(
    `UPDATE portal_verification_jobs
     SET status = 'VerificationFalse', step_message = ?, error_message = ?, result_json = ?, updated_at = datetime('now')
     WHERE firm_id = ? AND task_id = ? AND status IN ('Queued', 'Verifying', 'OpeningPortal', 'WaitingForCaptcha', 'ReadingEFile')`
  ).run(result.message, result.message, JSON.stringify(result), firmId, task.id);
  broadcastTaskAndJob(firmId, task.id);

  return res.json({
    verified: false,
    reasonCode: result.reasonCode,
    status: 'Pending',
    portalVerificationState: 'False',
    portalVerifiedAt: nowIso,
    portalFiledDate: result.filedDate || '',
    completionDate: result.completionDate,
    ackNo: '',
    source: result.source,
    verificationMethod: result.verificationMethod,
    confidenceScore: result.confidenceScore,
    checks: result.checks,
    extracted: proofAnalysis,
    savedFileId: fileId,
    message: result.message,
    portalUrl: reqInfo.portalUrl,
    portalLabel: reqInfo.portalLabel,
  });
});

router.get('/tasks/:id/verification-status', requireAuth, (req, res) => {
  const firmId = req.auth!.firmId;
  const task = db
    .prepare(
      `SELECT t.id, t.client_id, t.title, t.period, t.status, t.completed_at, t.task_type_id, t.category_id,
              t.portal_verified, t.portal_verification_state, t.portal_verified_at,
              t.portal_ack_no, t.portal_filed_date, t.portal_verification_note,
              t.portal_verification_method, t.portal_confidence,
              c.name as client_name, c.file_no, tc.name as category_name
       FROM tasks t
       JOIN clients c ON c.id = t.client_id
       JOIN task_categories tc ON tc.id = t.category_id
       WHERE t.id = ? AND t.firm_id = ?`
    )
    .get(req.params.id, firmId) as any;

  if (!task) return res.status(404).json({ error: 'Task not found' });

  const reqInfo = resolveTaskVerificationRequirement(firmId, task);
  const jobId = String(req.query.jobId || '').trim();
  const jobRow = jobId
    ? (db.prepare('SELECT * FROM portal_verification_jobs WHERE id = ? AND task_id = ? AND firm_id = ?').get(jobId, task.id, firmId) as any)
    : (db
        .prepare('SELECT * FROM portal_verification_jobs WHERE task_id = ? AND firm_id = ? ORDER BY created_at DESC LIMIT 1')
        .get(task.id, firmId) as any);

  let parsedResult: any = null;
  if (jobRow?.result_json) {
    try {
      parsedResult = JSON.parse(jobRow.result_json);
    } catch {
      parsedResult = null;
    }
  }

  const extConn = getExtensionConnectionSummary(firmId);

  return res.json({
    extensionConnected: extConn.connected,
    activeDeviceCount: extConn.activeDeviceCount,
    extensionLastSeenAt: extConn.lastSeenAt,
    extensionDevices: extConn.devices,
    task: {
      ...task,
      requires_portal_verification: reqInfo.required ? 1 : 0,
      auto_verify_background: reqInfo.autoVerifyBackground ? 1 : 0,
      auto_revert_unverified: reqInfo.autoRevertUnverified ? 1 : 0,
      portal_kind: reqInfo.portalKind,
      portal_label: reqInfo.portalLabel,
      portal_url: reqInfo.portalUrl,
    },
    job: jobRow
      ? {
          id: jobRow.id,
          batch_id: jobRow.batch_id,
          task_id: jobRow.task_id,
          portal_kind: jobRow.portal_kind,
          mode: jobRow.mode,
          status: jobRow.status,
          step_message: jobRow.step_message,
          error_message: jobRow.error_message,
          completion_date: jobRow.completion_date,
          created_at: jobRow.created_at,
          updated_at: jobRow.updated_at,
          result: parsedResult,
        }
      : null,
  });
});

router.post('/tasks/:id/verify-background', requireAuth, requirePermission('tasks', 'edit'), (req, res) => {
  const firmId = req.auth!.firmId;
  const fsRow = db
    .prepare('SELECT background_verification_activated FROM firm_settings WHERE firm_id = ?')
    .get(firmId) as { background_verification_activated?: number } | undefined;
  if (!fsRow?.background_verification_activated) {
    return res.status(403).json({
      error: 'Please contact Admin to activate background verifications from the portal.',
      code: 'ADMIN_ACTIVATION_REQUIRED',
    });
  }

  const task = db
    .prepare(
      `SELECT t.*, tc.name as category_name
       FROM tasks t JOIN task_categories tc ON tc.id = t.category_id
       WHERE t.id = ? AND t.firm_id = ?`
    )
    .get(req.params.id, firmId) as any;
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const reqInfo = resolveTaskVerificationRequirement(firmId, task);
  const completionDate = task.completed_at || new Date().toISOString().slice(0, 10);
  const jobId = enqueueBackgroundPortalVerification({
    firmId,
    taskId: task.id,
    clientId: task.client_id,
    portalKind: reqInfo.portalKind,
    completionDate,
    userId: req.auth!.userId,
    userName: req.auth!.fullName,
  });
  const extConn = getExtensionConnectionSummary(firmId);
  return res.status(202).json({
    ok: true,
    jobId,
    state: 'Verifying',
    portalKind: reqInfo.portalKind,
    portalLabel: reqInfo.portalLabel,
    portalUrl: reqInfo.portalUrl,
    extensionConnected: extConn.connected,
    activeDeviceCount: extConn.activeDeviceCount,
  });
});

router.put('/tasks/:id', requireAuth, requirePermission('tasks', 'edit'), (req, res) => {
  const firmId = req.auth!.firmId;
  const existing = db
    .prepare(
      `SELECT t.*, tc.name as category_name
       FROM tasks t JOIN task_categories tc ON tc.id = t.category_id
       WHERE t.id = ? AND t.firm_id = ?`
    )
    .get(req.params.id, firmId) as any;
  if (!existing) return res.status(404).json({ error: 'Task not found' });

  const { status, workingUserId, otherUsers, dueDate, description, feesStatus, feeAmount } = req.body || {};
  const nextStatus = status || existing.status;

  let shouldEnqueueBackground = false;
  let reqInfo = resolveTaskVerificationRequirement(firmId, existing);

  if (nextStatus === 'Completed' && existing.status !== 'Completed') {
    if (reqInfo.required && existing.portal_verified !== 1) {
      if (reqInfo.autoVerifyBackground) {
        shouldEnqueueBackground = true;
      } else {
        return res.status(409).json({
          error: `Portal filing verification is required on ${reqInfo.portalLabel} before marking this task Completed.`,
          code: 'PORTAL_VERIFICATION_REQUIRED',
          portalKind: reqInfo.portalKind,
          portalUrl: reqInfo.portalUrl,
          portalLabel: reqInfo.portalLabel,
        });
      }
    }
  }

  const completedAt =
    nextStatus === 'Completed' && existing.status !== 'Completed'
      ? new Date().toISOString().slice(0, 10)
      : nextStatus !== 'Completed'
        ? ''
        : existing.completed_at;

  db.prepare(
    `UPDATE tasks SET
      status = ?,
      working_user_id = COALESCE(?, working_user_id),
      other_users_json = COALESCE(?, other_users_json),
      due_date = COALESCE(?, due_date),
      description = COALESCE(?, description),
      fees_status = COALESCE(?, fees_status),
      fee_amount = COALESCE(?, fee_amount),
      completed_at = ?
     WHERE id = ? AND firm_id = ?`
  ).run(
    nextStatus,
    workingUserId !== undefined ? workingUserId : null,
    otherUsers !== undefined ? JSON.stringify(otherUsers) : null,
    dueDate ?? null,
    description ?? null,
    feesStatus ?? null,
    feeAmount !== undefined ? Number(feeAmount) : null,
    completedAt,
    req.params.id,
    firmId
  );

  if (nextStatus !== existing.status) {
    db.prepare(
      'INSERT INTO task_status_history (id, firm_id, task_id, old_status, new_status, changed_by, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      uid('tsh'),
      firmId,
      existing.id,
      existing.status,
      nextStatus,
      req.auth!.fullName,
      shouldEnqueueBackground ? 'Marked Completed · Background portal verification started' : 'Status updated'
    );
    logActivity(
      firmId,
      req.auth!.userId,
      req.auth!.fullName,
      'Updated Task Status',
      'Task',
      existing.id,
      `${existing.title}: ${existing.status} -> ${nextStatus}`
    );
    if (nextStatus === 'Completed' && !shouldEnqueueBackground) {
      triggerSuccessorForTask(firmId, existing.id);
    }
  }

  let backgroundJobId = '';
  if (shouldEnqueueBackground) {
    backgroundJobId = enqueueBackgroundPortalVerification({
      firmId,
      taskId: existing.id,
      clientId: existing.client_id,
      portalKind: reqInfo.portalKind,
      completionDate: completedAt,
      userId: req.auth!.userId,
      userName: req.auth!.fullName,
    });
  }

  return res.json({
    ok: true,
    backgroundVerificationQueued: shouldEnqueueBackground,
    jobId: backgroundJobId || undefined,
    portalKind: reqInfo.portalKind,
  });
});

router.post('/tasks/bulk-update', requireAuth, requirePermission('tasks', 'edit'), (req, res) => {
  const firmId = req.auth!.firmId;
  const { taskIds, status, workingUserId, feesStatus } = req.body || {};
  if (!Array.isArray(taskIds) || taskIds.length === 0) return res.status(400).json({ error: 'Select tasks first' });

  const blockedTaskIds: string[] = [];
  const bgQueueList: Array<{ taskId: string; clientId: string; portalKind: any }> = [];
  let updated = 0;
  const todayIso = new Date().toISOString().slice(0, 10);

  db.transaction(() => {
    for (const id of taskIds) {
      const existing = db
        .prepare(
          `SELECT t.*, tc.name as category_name FROM tasks t JOIN task_categories tc ON tc.id = t.category_id WHERE t.id = ? AND t.firm_id = ?`
        )
        .get(id, firmId) as any;
      if (!existing) continue;

      if (status) {
        let queuedBg = false;
        if (status === 'Completed' && existing.portal_verified !== 1) {
          const reqInfo = resolveTaskVerificationRequirement(firmId, existing);
          if (reqInfo.required) {
            if (reqInfo.autoVerifyBackground) {
              queuedBg = true;
              bgQueueList.push({ taskId: id, clientId: existing.client_id, portalKind: reqInfo.portalKind });
            } else {
              blockedTaskIds.push(id);
              continue;
            }
          }
        }
        db.prepare("UPDATE tasks SET status = ?, completed_at = CASE WHEN ? = 'Completed' THEN ? ELSE '' END WHERE id = ? AND firm_id = ?").run(
          status,
          status,
          todayIso,
          id,
          firmId
        );
        if (status === 'Completed' && !queuedBg) triggerSuccessorForTask(firmId, id);
      }
      if (workingUserId !== undefined) {
        db.prepare('UPDATE tasks SET working_user_id = ? WHERE id = ? AND firm_id = ?').run(workingUserId, id, firmId);
      }
      if (feesStatus) {
        db.prepare('UPDATE tasks SET fees_status = ? WHERE id = ? AND firm_id = ?').run(feesStatus, id, firmId);
      }
      updated++;
    }
  })();

  if (blockedTaskIds.length > 0 && updated === 0) {
    return res.status(409).json({
      error: 'Selected tasks require individual portal filing verification before marking Completed.',
      code: 'PORTAL_VERIFICATION_REQUIRED',
      blockedTaskIds,
    });
  }

  const batchId = bgQueueList.length > 0 ? uid('bgbatch') : '';
  for (const item of bgQueueList) {
    enqueueBackgroundPortalVerification({
      firmId,
      taskId: item.taskId,
      clientId: item.clientId,
      portalKind: item.portalKind,
      completionDate: todayIso,
      userId: req.auth!.userId,
      userName: req.auth!.fullName,
      batchId,
    });
  }

  return res.json({
    ok: true,
    updated,
    blockedTaskIds,
    backgroundQueuedCount: bgQueueList.length,
    batchId: batchId || undefined,
  });
});

router.delete('/tasks/:id', requireAuth, requirePermission('tasks', 'delete'), (req, res) => {
  db.prepare('DELETE FROM tasks WHERE id = ? AND firm_id = ?').run(req.params.id, req.auth!.firmId);
  return res.json({ ok: true });
});

// Task checklists & successor rules
router.get('/tasks/checklists/all', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT tc.*, t.title as task_title, t.period, c.name as client_name, u.full_name as assigned_user_name
       FROM task_checklists tc
       JOIN tasks t ON t.id = tc.task_id
       JOIN clients c ON c.id = t.client_id
       LEFT JOIN users u ON u.id = tc.assigned_user_id
       WHERE tc.firm_id = ? ORDER BY tc.created_at DESC`
    )
    .all(req.auth!.firmId);
  return res.json(rows);
});

router.post('/tasks/:id/checklists', requireAuth, (req, res) => {
  const { title, assignedUserId = '' } = req.body || {};
  if (!title) return res.status(400).json({ error: 'Checklist item title required' });
  const task = db.prepare('SELECT id FROM tasks WHERE id = ? AND firm_id = ?').get(req.params.id, req.auth!.firmId);
  if (!task) return res.status(404).json({ error: 'Task not found' });
  const id = uid('tchk');
  db.prepare('INSERT INTO task_checklists (id, firm_id, task_id, title, is_done, assigned_user_id) VALUES (?, ?, ?, ?, 0, ?)').run(
    id,
    req.auth!.firmId,
    req.params.id,
    title,
    assignedUserId
  );
  return res.status(201).json({ id });
});

router.put('/tasks/checklists/:itemId', requireAuth, (req, res) => {
  const { isDone, assignedUserId, title } = req.body || {};
  db.prepare(
    `UPDATE task_checklists SET
      is_done = COALESCE(?, is_done),
      assigned_user_id = COALESCE(?, assigned_user_id),
      title = COALESCE(?, title)
     WHERE id = ? AND firm_id = ?`
  ).run(
    isDone !== undefined ? (isDone ? 1 : 0) : null,
    assignedUserId ?? null,
    title ?? null,
    req.params.itemId,
    req.auth!.firmId
  );
  return res.json({ ok: true });
});

router.get('/tasks/successor/list', requireAuth, (req, res) => {
  const rules = db
    .prepare(
      `SELECT sr.*, s.name as source_name, t.name as target_name
       FROM successor_rules sr
       JOIN task_types s ON s.id = sr.source_task_type_id
       JOIN task_types t ON t.id = sr.target_task_type_id
       WHERE sr.firm_id = ?`
    )
    .all(req.auth!.firmId);
  const queue = db
    .prepare(
      `SELECT sq.*, c.name as client_name, c.file_no
       FROM successor_queue sq
       JOIN clients c ON c.id = sq.client_id
       WHERE sq.firm_id = ? ORDER BY sq.scheduled_on ASC`
    )
    .all(req.auth!.firmId);
  return res.json({ rules, queue });
});

router.post('/tasks/successor/rules', requireAuth, requirePermission('tasks', 'create'), (req, res) => {
  const { sourceTaskTypeId, targetTaskTypeId, delayDays = 0 } = req.body || {};
  if (!sourceTaskTypeId || !targetTaskTypeId) return res.status(400).json({ error: 'Source and target task types required' });
  const id = uid('succ');
  db.prepare('INSERT INTO successor_rules (id, firm_id, source_task_type_id, target_task_type_id, delay_days) VALUES (?, ?, ?, ?, ?)').run(
    id,
    req.auth!.firmId,
    sourceTaskTypeId,
    targetTaskTypeId,
    Number(delayDays) || 0
  );
  return res.status(201).json({ id });
});

router.put('/tasks/successor/queue/:id', requireAuth, (req, res) => {
  const { status } = req.body || {};
  const item = db.prepare('SELECT * FROM successor_queue WHERE id = ? AND firm_id = ?').get(req.params.id, req.auth!.firmId) as any;
  if (!item) return res.status(404).json({ error: 'Not found' });
  db.prepare('UPDATE successor_queue SET status = ? WHERE id = ? AND firm_id = ?').run(status, req.params.id, req.auth!.firmId);
  if (status === 'Created') {
    const tt = db.prepare('SELECT * FROM task_types WHERE id = ? AND firm_id = ?').get(item.target_task_type_id, req.auth!.firmId) as any;
    if (tt) {
      const dup = db.prepare('SELECT id FROM tasks WHERE firm_id = ? AND client_id = ? AND title = ? AND period = ?').get(req.auth!.firmId, item.client_id, tt.name, item.period);
      if (!dup) {
        const due = computeDueDateFromPeriod(item.period, tt.due_day, tt.due_month_offset, tt.frequency);
        db.prepare(
          `INSERT INTO tasks (id, firm_id, client_id, task_type_id, category_id, title, period, due_date, status, working_user_id, generated_by_rule)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`
        ).run(uid('tsk'), req.auth!.firmId, item.client_id, tt.id, tt.category_id, tt.name, item.period, due, req.auth!.userId, `Successor of ${item.completed_task_name}`);
      }
    }
  }
  return res.json({ ok: true });
});

// ─── CLIENTS ─────────────────────────────────────────────────────────────────
router.get('/clients', requireAuth, (req, res) => {
  const active = req.query.active === '0' ? 0 : 1;
  const search = String(req.query.search || '').trim().toLowerCase();
  const rows = db
    .prepare('SELECT * FROM clients WHERE firm_id = ? AND is_active = ? ORDER BY created_at DESC')
    .all(req.auth!.firmId, active) as any[];

  const mapped = rows
    .filter(
      (r) =>
        !search ||
        r.name.toLowerCase().includes(search) ||
        (r.trade_name || '').toLowerCase().includes(search) ||
        r.file_no.toLowerCase().includes(search) ||
        (r.pan || '').toLowerCase().includes(search) ||
        (r.gstin || '').toLowerCase().includes(search)
    )
    .map((r) => ({
      ...r,
      tags: JSON.parse(r.tags_json || '[]'),
      applicableTasks: JSON.parse(r.applicable_tasks_json || '[]'),
      defaultUsers: JSON.parse(r.default_users_json || '{}'),
      customValues: JSON.parse(r.custom_values_json || '{}'),
      hasLogins: Boolean(r.encrypted_logins),
      encrypted_logins: undefined,
    }));

  return res.json(mapped);
});

router.post('/clients', requireAuth, requirePermission('clients', 'create'), (req, res) => {
  const body = req.body || {};
  if (!body.name || !body.fileNo) {
    return res.status(400).json({ error: 'Client Name and File No. are required.' });
  }
  const pan = String(body.pan || '').trim().toUpperCase();
  const gstin = String(body.gstin || '').trim().toUpperCase();
  if (pan && !PAN_REGEX.test(pan)) {
    return res.status(400).json({ error: 'Invalid PAN format (expected AAAAA0000A).' });
  }
  if (body.gstApplicable && gstin && !GSTIN_REGEX.test(gstin)) {
    return res.status(400).json({ error: 'Invalid 15-character GSTIN format.' });
  }

  const firmRow = db.prepare('SELECT plan_code FROM firms WHERE id = ?').get(req.auth!.firmId) as { plan_code?: string } | undefined;
  const planLimits = getFirmPlanLimits(firmRow?.plan_code || 'free_trial');
  const clientCountRow = db
    .prepare('SELECT COUNT(*) as cnt FROM clients WHERE firm_id = ? AND is_active = 1')
    .get(req.auth!.firmId) as { cnt: number };
  if (planLimits.maxClients && clientCountRow.cnt >= planLimits.maxClients) {
    return res.status(403).json({
      error: `Client setup limit (${planLimits.maxClients} clients) reached for your ${planLimits.name} plan.`,
    });
  }

  const id = uid('cli');
  const encryptedLogins = body.logins ? encryptSensitive(JSON.stringify(body.logins)) : '';

  db.prepare(
    `INSERT INTO clients (
      id, firm_id, file_no, client_type, name, trade_name, dob_inc, pan, tan,
      gst_applicable, gstin, gst_reg_type, gst_reg_date, qrmp_preference,
      email, mobile, registered_address, notes, tags_json, applicable_tasks_json,
      default_users_json, custom_values_json, encrypted_logins, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  ).run(
    id,
    req.auth!.firmId,
    String(body.fileNo).trim(),
    body.clientType || 'Private Limited Company',
    String(body.name).trim(),
    body.tradeName || '',
    body.dobInc || '',
    pan,
    String(body.tan || '').toUpperCase(),
    body.gstApplicable ? 1 : 0,
    gstin,
    body.gstRegType || 'Regular',
    body.gstRegDate || '',
    body.qrmpPreference || 'Monthly',
    body.email || '',
    body.mobile || '',
    body.registeredAddress || '',
    body.notes || '',
    JSON.stringify(body.tags || []),
    JSON.stringify(body.applicableTasks || []),
    JSON.stringify(body.defaultUsers || {}),
    JSON.stringify(body.customValues || {}),
    encryptedLogins
  );

  if (Array.isArray(body.groupIds)) {
    for (const gid of body.groupIds) {
      db.prepare('INSERT OR IGNORE INTO client_group_members (firm_id, client_id, group_id) VALUES (?, ?, ?)').run(
        req.auth!.firmId,
        id,
        gid
      );
    }
  }
  if (Array.isArray(body.contacts)) {
    for (const ct of body.contacts) {
      if (ct.contactId) {
        db.prepare('INSERT OR IGNORE INTO client_contacts (id, firm_id, client_id, contact_id, designation, is_primary) VALUES (?, ?, ?, ?, ?, ?)').run(
          uid('cc'),
          req.auth!.firmId,
          id,
          ct.contactId,
          ct.designation || '',
          ct.isPrimary ? 1 : 0
        );
      }
    }
  }

  db.prepare(
    `UPDATE firms SET onboarding_json = json_set(onboarding_json, '$.clientAdded', json('true'), '$.gstConfigured', json('true')) WHERE id = ?`
  ).run(req.auth!.firmId);
  logActivity(req.auth!.firmId, req.auth!.userId, req.auth!.fullName, 'Created Client', 'Client', id, body.name);
  scheduleFirmDatabaseBackup(req.auth!.firmId);
  return res.status(201).json({ id });
});

router.get('/clients/:id', requireAuth, (req, res) => {
  const client = db.prepare('SELECT * FROM clients WHERE id = ? AND firm_id = ?').get(req.params.id, req.auth!.firmId) as any;
  if (!client) return res.status(404).json({ error: 'Client not found' });

  let maskedLogins: Record<string, string> = {};
  if (client.encrypted_logins) {
    try {
      const dec = JSON.parse(decryptSensitive(client.encrypted_logins) || '{}');
      for (const [k, v] of Object.entries(dec)) {
        maskedLogins[k] = k.toLowerCase().includes('pass') ? maskSecret(String(v)) : String(v);
      }
    } catch {
      maskedLogins = {};
    }
  }

  const tasks = db.prepare('SELECT * FROM tasks WHERE client_id = ? AND firm_id = ? ORDER BY due_date ASC').all(client.id, req.auth!.firmId);
  const payments = db.prepare('SELECT * FROM receipts_payments WHERE client_id = ? AND firm_id = ? ORDER BY tx_date DESC').all(client.id, req.auth!.firmId);
  const files = (
    db.prepare('SELECT * FROM files_metadata WHERE client_id = ? AND firm_id = ? ORDER BY created_at DESC').all(client.id, req.auth!.firmId) as any[]
  ).map((f) => ({
    ...f,
    storage_provider: sanitizeStorageProviderForUser(f.storage_provider, req.auth!.isSuperAdmin),
  }));
  const contacts = db
    .prepare(
      `SELECT cp.*, cc.designation as link_designation, cc.is_primary
       FROM client_contacts cc
       JOIN contact_persons cp ON cp.id = cc.contact_id
       WHERE cc.client_id = ? AND cc.firm_id = ?`
    )
    .all(client.id, req.auth!.firmId);
  const groups = db
    .prepare(
      `SELECT cg.* FROM client_group_members cgm JOIN client_groups cg ON cg.id = cgm.group_id
       WHERE cgm.client_id = ? AND cgm.firm_id = ?`
    )
    .all(client.id, req.auth!.firmId);

  return res.json({
    ...client,
    tags: JSON.parse(client.tags_json || '[]'),
    applicableTasks: JSON.parse(client.applicable_tasks_json || '[]'),
    defaultUsers: JSON.parse(client.default_users_json || '{}'),
    customValues: JSON.parse(client.custom_values_json || '{}'),
    maskedLogins,
    encrypted_logins: undefined,
    tasks,
    payments,
    files,
    contacts,
    groups,
  });
});

router.post('/clients/:id/reveal-logins', requireAuth, requirePermission('clients', 'revealLogins'), (req, res) => {
  const client = db.prepare('SELECT id, name, encrypted_logins FROM clients WHERE id = ? AND firm_id = ?').get(req.params.id, req.auth!.firmId) as any;
  if (!client) return res.status(404).json({ error: 'Client not found' });
  logActivity(req.auth!.firmId, req.auth!.userId, req.auth!.fullName, 'Revealed Client Logins', 'Client', client.id, `Audited credential access for ${client.name}`);
  try {
    return res.json(JSON.parse(decryptSensitive(client.encrypted_logins) || '{}'));
  } catch {
    return res.json({});
  }
});

router.put('/clients/:id', requireAuth, requirePermission('clients', 'edit'), (req, res) => {
  const existing = db.prepare('SELECT * FROM clients WHERE id = ? AND firm_id = ?').get(req.params.id, req.auth!.firmId) as any;
  if (!existing) return res.status(404).json({ error: 'Client not found' });

  const b = req.body || {};
  let encryptedLogins = existing.encrypted_logins;
  if (b.logins && Object.keys(b.logins).length > 0) {
    const prev = existing.encrypted_logins ? JSON.parse(decryptSensitive(existing.encrypted_logins) || '{}') : {};
    encryptedLogins = encryptSensitive(JSON.stringify({ ...prev, ...b.logins }));
  }

  db.prepare(
    `UPDATE clients SET
      file_no = COALESCE(?, file_no),
      client_type = COALESCE(?, client_type),
      name = COALESCE(?, name),
      trade_name = COALESCE(?, trade_name),
      dob_inc = COALESCE(?, dob_inc),
      pan = COALESCE(?, pan),
      tan = COALESCE(?, tan),
      gst_applicable = COALESCE(?, gst_applicable),
      gstin = COALESCE(?, gstin),
      gst_reg_type = COALESCE(?, gst_reg_type),
      qrmp_preference = COALESCE(?, qrmp_preference),
      email = COALESCE(?, email),
      mobile = COALESCE(?, mobile),
      registered_address = COALESCE(?, registered_address),
      notes = COALESCE(?, notes),
      tags_json = COALESCE(?, tags_json),
      applicable_tasks_json = COALESCE(?, applicable_tasks_json),
      default_users_json = COALESCE(?, default_users_json),
      custom_values_json = COALESCE(?, custom_values_json),
      encrypted_logins = ?,
      is_active = COALESCE(?, is_active)
     WHERE id = ? AND firm_id = ?`
  ).run(
    b.fileNo ?? null,
    b.clientType ?? null,
    b.name ?? null,
    b.tradeName ?? null,
    b.dobInc ?? null,
    b.pan ? String(b.pan).toUpperCase() : null,
    b.tan ? String(b.tan).toUpperCase() : null,
    b.gstApplicable !== undefined ? (b.gstApplicable ? 1 : 0) : null,
    b.gstin ? String(b.gstin).toUpperCase() : null,
    b.gstRegType ?? null,
    b.qrmpPreference ?? null,
    b.email ?? null,
    b.mobile ?? null,
    b.registeredAddress ?? null,
    b.notes ?? null,
    b.tags ? JSON.stringify(b.tags) : null,
    b.applicableTasks ? JSON.stringify(b.applicableTasks) : null,
    b.defaultUsers ? JSON.stringify(b.defaultUsers) : null,
    b.customValues ? JSON.stringify(b.customValues) : null,
    encryptedLogins,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : null,
    req.params.id,
    req.auth!.firmId
  );

  if (Array.isArray(b.groupIds)) {
    db.prepare('DELETE FROM client_group_members WHERE client_id = ? AND firm_id = ?').run(req.params.id, req.auth!.firmId);
    for (const gid of b.groupIds) {
      db.prepare('INSERT OR IGNORE INTO client_group_members (firm_id, client_id, group_id) VALUES (?, ?, ?)').run(req.auth!.firmId, req.params.id, gid);
    }
  }
  scheduleFirmDatabaseBackup(req.auth!.firmId);
  return res.json({ ok: true });
});

router.post('/clients/bulk-edit', requireAuth, requirePermission('clients', 'edit'), (req, res) => {
  const { updates } = req.body || {};
  if (!Array.isArray(updates)) return res.status(400).json({ error: 'Updates array required' });
  db.transaction(() => {
    for (const u of updates) {
      db.prepare(
        `UPDATE clients SET
          file_no = COALESCE(?, file_no),
          pan = COALESCE(?, pan),
          gstin = COALESCE(?, gstin),
          qrmp_preference = COALESCE(?, qrmp_preference),
          email = COALESCE(?, email),
          mobile = COALESCE(?, mobile)
         WHERE id = ? AND firm_id = ?`
      ).run(u.file_no ?? null, u.pan ?? null, u.gstin ?? null, u.qrmp_preference ?? null, u.email ?? null, u.mobile ?? null, u.id, req.auth!.firmId);
    }
  })();
  scheduleFirmDatabaseBackup(req.auth!.firmId);
  return res.json({ ok: true, count: updates.length });
});

router.delete('/clients/:id', requireAuth, requirePermission('clients', 'delete'), (req, res) => {
  db.prepare('DELETE FROM clients WHERE id = ? AND firm_id = ?').run(req.params.id, req.auth!.firmId);
  scheduleFirmDatabaseBackup(req.auth!.firmId);
  return res.json({ ok: true });
});

// Downloadable XLSX template & Bulk Import Preview/Commit
router.get('/clients/import/template', requireAuth, (_req, res) => {
  const buf = buildSingleSheetXlsxBuffer('Clients', [
    {
      FileNo: '101',
      ClientName: 'Sample Traders Pvt Ltd',
      TradeName: 'Sample Traders',
      ClientType: 'Private Limited Company',
      PAN: 'AABCS1234D',
      GSTApplicable: 'Yes',
      GSTIN: '27AABCS1234D1Z5',
      QRMPPreference: 'Monthly',
      Email: 'accounts@sampletraders.in',
      Mobile: '9820000001',
      Address: 'Mumbai, Maharashtra',
    },
  ]);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', buildContentDisposition('attachment', 'easyfirms-clients-template.xlsx'));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.send(buf);
});

router.post('/clients/import/preview', requireAuth, requirePermission('clients', 'create'), upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Please upload a CSV or XLSX file.' });
  const check = validateUploadedFileBuffer(req.file.buffer, req.file.originalname, {
    allowedExtensions: new Set(['.xlsx', '.csv']),
  });
  if (!check.ok) {
    return res.status(400).json({ error: check.error });
  }
  let rows: Record<string, any>[] = [];
  try {
    rows = await parseSpreadsheetUploadToObjects(req.file.buffer, req.file.originalname);
  } catch {
    return res.status(400).json({ error: 'Unable to parse spreadsheet. Upload a valid .xlsx or .csv file.' });
  }

  const existingFiles = new Set(
    (db.prepare('SELECT file_no FROM clients WHERE firm_id = ?').all(req.auth!.firmId) as Array<{ file_no: string }>).map((r) => r.file_no.toLowerCase())
  );

  const parsed = rows.map((r, idx) => {
    const fileNo = String(r.FileNo || r['File No'] || '').trim();
    const name = String(r.ClientName || r['Client Name'] || r.Name || '').trim();
    const pan = String(r.PAN || '').trim().toUpperCase();
    const gstin = String(r.GSTIN || '').trim().toUpperCase();
    const gstApp = String(r.GSTApplicable || 'Yes').toLowerCase() === 'yes';
    const errors: string[] = [];
    if (!fileNo) errors.push('Missing FileNo');
    if (!name) errors.push('Missing ClientName');
    if (fileNo && existingFiles.has(fileNo.toLowerCase())) errors.push('Duplicate FileNo in firm');
    if (pan && !PAN_REGEX.test(pan)) errors.push('Invalid PAN');
    if (gstApp && gstin && !GSTIN_REGEX.test(gstin)) errors.push('Invalid GSTIN');

    return {
      rowIndex: idx + 2,
      fileNo,
      name,
      tradeName: String(r.TradeName || '').trim(),
      clientType: String(r.ClientType || 'Private Limited Company').trim(),
      pan,
      gstApplicable: gstApp,
      gstin,
      qrmpPreference: String(r.QRMPPreference || 'Monthly').trim() === 'Quarterly' ? 'Quarterly' : 'Monthly',
      email: String(r.Email || '').trim(),
      mobile: String(r.Mobile || '').trim(),
      address: String(r.Address || '').trim(),
      valid: errors.length === 0,
      errors,
    };
  });

  return res.json({ total: parsed.length, validCount: parsed.filter((p) => p.valid).length, rows: parsed });
});

router.post('/clients/import/commit', requireAuth, requirePermission('clients', 'create'), (req, res) => {
  const { rows } = req.body || {};
  if (!Array.isArray(rows)) return res.status(400).json({ error: 'Rows required' });
  const insert = db.prepare(
    `INSERT INTO clients (id, firm_id, file_no, client_type, name, trade_name, pan, gst_applicable, gstin, qrmp_preference, email, mobile, registered_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  let imported = 0;
  db.transaction(() => {
    for (const r of rows) {
      if (!r.valid || !r.name || !r.fileNo) continue;
      insert.run(
        uid('cli'),
        req.auth!.firmId,
        r.fileNo,
        r.clientType || 'Private Limited Company',
        r.name,
        r.tradeName || '',
        r.pan || '',
        r.gstApplicable ? 1 : 0,
        r.gstin || '',
        r.qrmpPreference || 'Monthly',
        r.email || '',
        r.mobile || '',
        r.address || ''
      );
      imported++;
    }
  })();
  scheduleFirmDatabaseBackup(req.auth!.firmId);
  return res.json({ imported });
});

// ─── CONTACT PERSONS & DSC STATUS ────────────────────────────────────────────
router.get('/contacts', requireAuth, (req, res) => {
  const active = req.query.active === '0' ? 0 : 1;
  const search = String(req.query.search || '').trim().toLowerCase();
  const rows = db
    .prepare(
      `SELECT cp.*, (SELECT COUNT(*) FROM client_contacts cc WHERE cc.contact_id = cp.id) as clients_count
       FROM contact_persons cp WHERE cp.firm_id = ? AND cp.is_active = ? ORDER BY cp.name ASC`
    )
    .all(req.auth!.firmId, active) as any[];

  const mapped = rows
    .filter(
      (r) =>
        !search ||
        r.name.toLowerCase().includes(search) ||
        (r.primary_email || '').toLowerCase().includes(search) ||
        (r.primary_mobile || '').includes(search)
    )
    .map((r) => ({
      ...r,
      emails: JSON.parse(r.emails_json || '[]'),
      mobiles: JSON.parse(r.mobiles_json || '[]'),
      hasDscPassword: Boolean(r.dsc_password_enc),
      dsc_password_enc: undefined,
    }));
  return res.json(mapped);
});

router.post('/contacts', requireAuth, requirePermission('clients', 'create'), (req, res) => {
  const b = req.body || {};
  if (!b.name) return res.status(400).json({ error: 'Contact name is required' });
  const id = uid('cp');
  const emails = Array.isArray(b.emails) ? b.emails : b.primaryEmail ? [b.primaryEmail] : [];
  const mobiles = Array.isArray(b.mobiles) ? b.mobiles : b.primaryMobile ? [b.primaryMobile] : [];
  db.prepare(
    `INSERT INTO contact_persons (
      id, firm_id, name, primary_email, emails_json, primary_mobile, mobiles_json,
      whatsapp, pan, din, designation, address, dob, anniversary, dsc_expiry, dsc_password_enc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.auth!.firmId,
    String(b.name).trim(),
    b.primaryEmail || emails[0] || '',
    JSON.stringify(emails),
    b.primaryMobile || mobiles[0] || '',
    JSON.stringify(mobiles),
    b.whatsapp || b.primaryMobile || '',
    (b.pan || '').toUpperCase(),
    b.din || '',
    b.designation || '',
    b.address || '',
    b.dob || '',
    b.anniversary || '',
    b.dscExpiry || '',
    b.dscPassword ? encryptSensitive(b.dscPassword) : ''
  );
  return res.status(201).json({ id });
});

router.put('/contacts/:id', requireAuth, requirePermission('clients', 'edit'), (req, res) => {
  const b = req.body || {};
  db.prepare(
    `UPDATE contact_persons SET
      name = COALESCE(?, name),
      primary_email = COALESCE(?, primary_email),
      primary_mobile = COALESCE(?, primary_mobile),
      whatsapp = COALESCE(?, whatsapp),
      pan = COALESCE(?, pan),
      din = COALESCE(?, din),
      designation = COALESCE(?, designation),
      dsc_expiry = COALESCE(?, dsc_expiry),
      is_active = COALESCE(?, is_active)
     WHERE id = ? AND firm_id = ?`
  ).run(
    b.name ?? null,
    b.primaryEmail ?? null,
    b.primaryMobile ?? null,
    b.whatsapp ?? null,
    b.pan ?? null,
    b.din ?? null,
    b.designation ?? null,
    b.dscExpiry ?? null,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : null,
    req.params.id,
    req.auth!.firmId
  );
  return res.json({ ok: true });
});

router.delete('/contacts/:id', requireAuth, requirePermission('clients', 'delete'), (req, res) => {
  db.prepare('DELETE FROM contact_persons WHERE id = ? AND firm_id = ?').run(req.params.id, req.auth!.firmId);
  return res.json({ ok: true });
});

// ─── TO-DOs ──────────────────────────────────────────────────────────────────
router.get('/todos', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT td.*, c.name as client_name, c.file_no, u.full_name as assigned_user_name
       FROM todos td
       LEFT JOIN clients c ON c.id = td.client_id
       LEFT JOIN users u ON u.id = td.assigned_user_id
       WHERE td.firm_id = ?
       ORDER BY td.is_completed ASC, td.is_starred DESC, td.due_date ASC`
    )
    .all(req.auth!.firmId);
  return res.json(rows);
});

router.post('/todos', requireAuth, (req, res) => {
  const b = req.body || {};
  if (!b.title) return res.status(400).json({ error: 'To-do title required' });
  const id = uid('td');
  db.prepare(
    `INSERT INTO todos (id, firm_id, title, description, due_date, is_starred, remind_me, repeat_freq, client_id, assigned_user_id, category, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.auth!.firmId,
    String(b.title).trim(),
    b.description || '',
    b.dueDate || '',
    b.isStarred ? 1 : 0,
    b.remindMe ? 1 : 0,
    b.repeatFreq || 'None',
    b.clientId || '',
    b.assignedUserId || req.auth!.userId,
    b.category || 'No category',
    req.auth!.userId
  );
  return res.status(201).json({ id });
});

router.put('/todos/:id', requireAuth, (req, res) => {
  const b = req.body || {};
  db.prepare(
    `UPDATE todos SET
      title = COALESCE(?, title),
      description = COALESCE(?, description),
      due_date = COALESCE(?, due_date),
      is_starred = COALESCE(?, is_starred),
      is_completed = COALESCE(?, is_completed),
      completed_at = CASE WHEN ? = 1 THEN datetime('now') ELSE completed_at END
     WHERE id = ? AND firm_id = ?`
  ).run(
    b.title ?? null,
    b.description ?? null,
    b.dueDate ?? null,
    b.isStarred !== undefined ? (b.isStarred ? 1 : 0) : null,
    b.isCompleted !== undefined ? (b.isCompleted ? 1 : 0) : null,
    b.isCompleted !== undefined ? (b.isCompleted ? 1 : 0) : 0,
    req.params.id,
    req.auth!.firmId
  );
  return res.json({ ok: true });
});

router.delete('/todos/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM todos WHERE id = ? AND firm_id = ?').run(req.params.id, req.auth!.firmId);
  return res.json({ ok: true });
});

export default router;
