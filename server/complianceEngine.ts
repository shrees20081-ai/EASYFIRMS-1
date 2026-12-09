import { db, uid } from './db';

export interface ComplianceRuleResult {
  taskTypeId: string;
  taskTypeName: string;
  categoryId: string;
  dueDate: string;
  eligibleClients: Array<{ id: string; name: string; file_no: string; qrmp_preference: string }>;
}

/**
 * Computes statutory due date in YYYY-MM-DD from task type rules and a period label.
 */
export function computeDueDateFromPeriod(
  period: string,
  dueDay: number,
  dueMonthOffset: number,
  frequency: string
): string {
  const now = new Date();
  let year = now.getFullYear();
  let month = now.getMonth() + 1;

  // Match "Dec 26" or "Nov 2026"
  const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const monthMatch = period.match(/^([A-Za-z]{3})\s+(\d{2,4})$/);
  if (monthMatch) {
    const mIdx = monthNames.indexOf(monthMatch[1].toLowerCase());
    if (mIdx >= 0) {
      month = mIdx + 1;
      const yNum = Number(monthMatch[2]);
      year = yNum < 100 ? 2000 + yNum : yNum;
    }
  } else {
    // Match FY "2025-26"
    const fyMatch = period.match(/^(\d{4})-(\d{2})$/);
    if (fyMatch) {
      const startYear = Number(fyMatch[1]);
      year = startYear + 1;
      month = dueMonthOffset > 0 ? dueMonthOffset : 7;
      const clampedDay = Math.min(dueDay || 31, new Date(year, month, 0).getDate());
      return `${year}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
    }
    // Match Quarter "Oct-Dec 2026" or "Q3 2026-27"
    const qMatch = period.match(/([A-Za-z]{3})-([A-Za-z]{3})\s+(\d{4})/);
    if (qMatch) {
      const endIdx = monthNames.indexOf(qMatch[2].toLowerCase());
      if (endIdx >= 0) {
        month = endIdx + 1;
        year = Number(qMatch[3]);
      }
    }
  }

  if (frequency === 'Monthly' || frequency === 'Quarterly') {
    let targetMonth = month + (dueMonthOffset || 1);
    let targetYear = year;
    while (targetMonth > 12) {
      targetMonth -= 12;
      targetYear += 1;
    }
    const maxDay = new Date(targetYear, targetMonth, 0).getDate();
    const day = Math.min(dueDay || 20, maxDay);
    return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const maxDay = new Date(year, month, 0).getDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(dueDay || 30, maxDay)).padStart(2, '0')}`;
}

export function isClientApplicableForTaskType(
  client: {
    gst_applicable: number;
    gst_reg_type: string;
    qrmp_preference: string;
    client_type: string;
    applicable_tasks_json: string;
  },
  taskTypeName: string,
  categoryName: string
): boolean {
  try {
    const explicit = JSON.parse(client.applicable_tasks_json || '[]') as string[];
    if (explicit.includes(taskTypeName)) return true;
  } catch {
    // ignore malformed json
  }

  if (categoryName === 'GST') {
    if (!client.gst_applicable) return false;
    if (taskTypeName.includes('(Monthly)') && client.qrmp_preference === 'Quarterly') return false;
    if (taskTypeName.includes('(Quarterly)') && client.qrmp_preference !== 'Quarterly') return false;
    if (taskTypeName === 'CMP-08' || taskTypeName === 'GSTR-4') {
      return client.gst_reg_type === 'Composition';
    }
    if (taskTypeName === 'IFF' || taskTypeName === 'PMT-06') {
      return client.qrmp_preference === 'Quarterly';
    }
    return client.gst_reg_type !== 'Composition';
  }

  if (categoryName === 'MCA') {
    return (
      client.client_type.includes('Company') ||
      client.client_type.includes('LLP') ||
      client.client_type.includes('Limited Liability')
    );
  }

  return true;
}

/**
 * Generates compliance tasks for eligible clients while preventing duplicates.
 */
export function runComplianceTaskGeneration(params: {
  firmId: string;
  taskTypeId: string;
  period: string;
  userId: string;
  ruleLabel?: string;
}): { created: number; skippedDuplicates: number; dueDate: string } {
  const tt = db
    .prepare(
      `SELECT tt.*, tc.name as category_name
       FROM task_types tt
       JOIN task_categories tc ON tc.id = tt.category_id
       WHERE tt.id = ? AND tt.firm_id = ?`
    )
    .get(params.taskTypeId, params.firmId) as any;

  if (!tt) throw new Error('Task type not found');

  const dueDate = computeDueDateFromPeriod(params.period, tt.due_day, tt.due_month_offset, tt.frequency);
  const clients = db
    .prepare('SELECT * FROM clients WHERE firm_id = ? AND is_active = 1')
    .all(params.firmId) as any[];

  let created = 0;
  let skippedDuplicates = 0;

  const insertTask = db.prepare(
    `INSERT INTO tasks (id, firm_id, client_id, task_type_id, category_id, title, period, due_date, status, working_user_id, other_users_json, generated_by_rule, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, ?, ?)`
  );
  const checkDup = db.prepare(
    'SELECT id FROM tasks WHERE firm_id = ? AND client_id = ? AND title = ? AND period = ?'
  );

  const tx = db.transaction(() => {
    for (const c of clients) {
      if (!isClientApplicableForTaskType(c, tt.name, tt.category_name)) continue;
      const existing = checkDup.get(params.firmId, c.id, tt.name, params.period);
      if (existing) {
        skippedDuplicates += 1;
        continue;
      }
      let workingUser = params.userId;
      let otherUsers: string[] = [];
      try {
        const du = JSON.parse(c.default_users_json || '{}');
        if (du.workingUser) workingUser = du.workingUser;
        if (Array.isArray(du.otherUsers)) otherUsers = du.otherUsers;
      } catch {
        // ignore
      }
      const taskId = uid('tsk');
      insertTask.run(
        taskId,
        params.firmId,
        c.id,
        tt.id,
        tt.category_id,
        tt.name,
        params.period,
        dueDate,
        workingUser,
        JSON.stringify(otherUsers),
        params.ruleLabel || `Compliance Engine (${tt.frequency})`,
        params.userId
      );
      created += 1;
    }
  });

  tx();
  return { created, skippedDuplicates, dueDate };
}

/**
 * Evaluates successor rules when a task reaches Completed status.
 */
export function triggerSuccessorForTask(firmId: string, taskId: string) {
  const task = db.prepare('SELECT * FROM tasks WHERE id = ? AND firm_id = ?').get(taskId, firmId) as any;
  if (!task || !task.task_type_id) return;

  const rules = db
    .prepare(
      `SELECT sr.*, tt.name as target_name
       FROM successor_rules sr
       JOIN task_types tt ON tt.id = sr.target_task_type_id
       WHERE sr.firm_id = ? AND sr.source_task_type_id = ? AND sr.is_active = 1`
    )
    .all(firmId, task.task_type_id) as any[];

  for (const r of rules) {
    const existing = db
      .prepare('SELECT id FROM successor_queue WHERE firm_id = ? AND completed_task_id = ? AND target_task_type_id = ?')
      .get(firmId, task.id, r.target_task_type_id);
    if (existing) continue;

    const scheduledDate = new Date(Date.now() + (r.delay_days || 0) * 86400000).toISOString().slice(0, 10);
    db.prepare(
      `INSERT INTO successor_queue (id, firm_id, client_id, completed_task_id, completed_task_name, period, successor_task_name, target_task_type_id, scheduled_on, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      uid('sq'),
      firmId,
      task.client_id,
      task.id,
      task.title,
      task.period,
      r.target_name,
      r.target_task_type_id,
      scheduledDate,
      r.delay_days === 0 ? 'Created' : 'Pending'
    );

    if (r.delay_days === 0) {
      const targetTt = db.prepare('SELECT * FROM task_types WHERE id = ? AND firm_id = ?').get(r.target_task_type_id, firmId) as any;
      if (targetTt) {
        const dup = db
          .prepare('SELECT id FROM tasks WHERE firm_id = ? AND client_id = ? AND title = ? AND period = ?')
          .get(firmId, task.client_id, targetTt.name, task.period);
        if (!dup) {
          const due = computeDueDateFromPeriod(task.period, targetTt.due_day, targetTt.due_month_offset, targetTt.frequency);
          db.prepare(
            `INSERT INTO tasks (id, firm_id, client_id, task_type_id, category_id, title, period, due_date, status, working_user_id, generated_by_rule)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`
          ).run(uid('tsk'), firmId, task.client_id, targetTt.id, targetTt.category_id, targetTt.name, task.period, due, task.working_user_id, `Successor of ${task.title}`);
        }
      }
    }
  }
}
