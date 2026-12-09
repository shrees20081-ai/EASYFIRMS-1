-- EASYFIRMS Multi-Tenant Relational Schema (Compatible with SQLite & Cloudflare D1)

CREATE TABLE IF NOT EXISTS firms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  firm_type TEXT NOT NULL DEFAULT 'Chartered Accountants',
  gstin TEXT DEFAULT '',
  pan TEXT DEFAULT '',
  city TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  plan_code TEXT NOT NULL DEFAULT 'free_trial',
  trial_ends_at TEXT,
  storage_quota_mb INTEGER NOT NULL DEFAULT 2048,
  onboarding_json TEXT NOT NULL DEFAULT '{"staffAdded":false,"staffSetupCompleted":false,"clientAdded":false,"gstConfigured":false,"taskCreated":false}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  mobile TEXT DEFAULT '',
  password_hash TEXT NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 1,
  mobile_verified INTEGER NOT NULL DEFAULT 0,
  two_factor_method TEXT DEFAULT 'none',
  avatar_url TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS firm_memberships (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Employee',
  designation TEXT DEFAULT '',
  user_color TEXT NOT NULL DEFAULT '#2563EB',
  permissions_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'Active',
  invited_by TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(firm_id, user_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  firm_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  file_no TEXT NOT NULL,
  client_type TEXT NOT NULL DEFAULT 'Private Limited Company',
  name TEXT NOT NULL,
  trade_name TEXT DEFAULT '',
  dob_inc TEXT DEFAULT '',
  pan TEXT DEFAULT '',
  tan TEXT DEFAULT '',
  gst_applicable INTEGER NOT NULL DEFAULT 0,
  gstin TEXT DEFAULT '',
  gst_reg_type TEXT DEFAULT 'Regular',
  gst_reg_date TEXT DEFAULT '',
  qrmp_preference TEXT NOT NULL DEFAULT 'Monthly',
  email TEXT DEFAULT '',
  mobile TEXT DEFAULT '',
  registered_address TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  applicable_tasks_json TEXT NOT NULL DEFAULT '[]',
  default_users_json TEXT NOT NULL DEFAULT '{}',
  custom_values_json TEXT NOT NULL DEFAULT '{}',
  encrypted_logins TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_clients_firm ON clients(firm_id, is_active);

CREATE TABLE IF NOT EXISTS contact_persons (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  name TEXT NOT NULL,
  primary_email TEXT DEFAULT '',
  emails_json TEXT NOT NULL DEFAULT '[]',
  primary_mobile TEXT DEFAULT '',
  mobiles_json TEXT NOT NULL DEFAULT '[]',
  whatsapp TEXT DEFAULT '',
  pan TEXT DEFAULT '',
  din TEXT DEFAULT '',
  designation TEXT DEFAULT '',
  address TEXT DEFAULT '',
  dob TEXT DEFAULT '',
  anniversary TEXT DEFAULT '',
  dsc_expiry TEXT DEFAULT '',
  dsc_password_enc TEXT DEFAULT '',
  custom_values_json TEXT NOT NULL DEFAULT '{}',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_contacts_firm ON contact_persons(firm_id, is_active);

CREATE TABLE IF NOT EXISTS client_contacts (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  contact_id TEXT NOT NULL,
  designation TEXT DEFAULT '',
  is_primary INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE,
  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  FOREIGN KEY (contact_id) REFERENCES contact_persons(id) ON DELETE CASCADE,
  UNIQUE(client_id, contact_id)
);

CREATE TABLE IF NOT EXISTS client_groups (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS client_group_members (
  firm_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  group_id TEXT NOT NULL,
  PRIMARY KEY (client_id, group_id),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE,
  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  FOREIGN KEY (group_id) REFERENCES client_groups(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS custom_fields (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  name TEXT NOT NULL,
  used_on TEXT NOT NULL DEFAULT 'Clients',
  field_type TEXT NOT NULL DEFAULT 'Short text',
  description TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_categories (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  name TEXT NOT NULL,
  is_predefined INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_types (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  name TEXT NOT NULL,
  frequency TEXT NOT NULL DEFAULT 'Monthly',
  due_day INTEGER NOT NULL DEFAULT 20,
  due_month_offset INTEGER NOT NULL DEFAULT 1,
  description TEXT DEFAULT '',
  is_recurring INTEGER NOT NULL DEFAULT 0,
  days_before_end INTEGER NOT NULL DEFAULT 5,
  recurring_message TEXT DEFAULT '',
  require_portal_verification INTEGER NOT NULL DEFAULT 0,
  portal_kind TEXT NOT NULL DEFAULT 'none',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES task_categories(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_statuses (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#2563EB',
  description TEXT DEFAULT '',
  applies_to TEXT NOT NULL DEFAULT 'All tasks',
  is_system INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  task_type_id TEXT,
  category_id TEXT NOT NULL,
  title TEXT NOT NULL,
  period TEXT NOT NULL,
  due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending',
  working_user_id TEXT DEFAULT '',
  other_users_json TEXT NOT NULL DEFAULT '[]',
  description TEXT DEFAULT '',
  fees_status TEXT NOT NULL DEFAULT 'Not Billed',
  fee_amount REAL NOT NULL DEFAULT 0,
  reminder_days INTEGER NOT NULL DEFAULT 3,
  generated_by_rule TEXT DEFAULT 'Manual',
  completed_at TEXT DEFAULT '',
  portal_verified INTEGER NOT NULL DEFAULT 0,
  portal_verification_state TEXT NOT NULL DEFAULT 'Unchecked',
  portal_verified_at TEXT DEFAULT '',
  portal_ack_no TEXT DEFAULT '',
  portal_filed_date TEXT DEFAULT '',
  portal_verification_method TEXT DEFAULT '',
  portal_confidence INTEGER NOT NULL DEFAULT 0,
  portal_verification_note TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE,
  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tasks_firm_status ON tasks(firm_id, status, due_date);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_unique_period ON tasks(firm_id, client_id, title, period);

CREATE TABLE IF NOT EXISTS task_status_history (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  old_status TEXT DEFAULT '',
  new_status TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  note TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS checklist_templates (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  name TEXT NOT NULL,
  task_type_id TEXT DEFAULT '',
  items_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_checklists (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  title TEXT NOT NULL,
  is_done INTEGER NOT NULL DEFAULT 0,
  assigned_user_id TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS successor_rules (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  source_task_type_id TEXT NOT NULL,
  target_task_type_id TEXT NOT NULL,
  delay_days INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS successor_queue (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  completed_task_id TEXT NOT NULL,
  completed_task_name TEXT NOT NULL,
  period TEXT NOT NULL,
  successor_task_name TEXT NOT NULL,
  target_task_type_id TEXT NOT NULL,
  scheduled_on TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS todos (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  due_date TEXT DEFAULT '',
  is_starred INTEGER NOT NULL DEFAULT 0,
  remind_me INTEGER NOT NULL DEFAULT 0,
  repeat_freq TEXT DEFAULT 'None',
  client_id TEXT DEFAULT '',
  assigned_user_id TEXT DEFAULT '',
  category TEXT DEFAULT 'No category',
  is_completed INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS payment_sources (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS payment_categories (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS receipts_payments (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  type TEXT NOT NULL,
  amount REAL NOT NULL,
  tx_date TEXT NOT NULL,
  source_id TEXT DEFAULT '',
  category_id TEXT DEFAULT '',
  client_id TEXT DEFAULT '',
  task_id TEXT DEFAULT '',
  reference_no TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  is_verified INTEGER NOT NULL DEFAULT 0,
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS register_doc_types (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  name TEXT NOT NULL,
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS register_kept_places (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  name TEXT NOT NULL,
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS register_entries (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'In',
  client_id TEXT NOT NULL,
  doc_type_id TEXT NOT NULL,
  kept_at_id TEXT DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'Hard Copy',
  manner TEXT DEFAULT '',
  further_action INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Received',
  description TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'Group',
  title TEXT NOT NULL,
  linked_entity_id TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  content TEXT NOT NULL,
  attachment_file_id TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS message_templates (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'WhatsApp',
  name TEXT NOT NULL,
  subject TEXT DEFAULT '',
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bulk_campaigns (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  template_name TEXT DEFAULT '',
  message_body TEXT NOT NULL,
  total_recipients INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Completed',
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bulk_campaign_logs (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  client_name TEXT NOT NULL,
  recipient TEXT NOT NULL,
  channel TEXT NOT NULL,
  status TEXT NOT NULL,
  error_message TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS automation_rules (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  channel TEXT NOT NULL DEFAULT 'WhatsApp',
  task_type_id TEXT DEFAULT '',
  template_id TEXT DEFAULT '',
  trigger_type TEXT NOT NULL DEFAULT 'Before Due Date',
  send_days INTEGER NOT NULL DEFAULT 3,
  send_time TEXT NOT NULL DEFAULT '10:00',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS automation_logs (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  rule_name TEXT NOT NULL,
  task_name TEXT DEFAULT '',
  task_period TEXT DEFAULT '',
  template_name TEXT DEFAULT '',
  channel TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0,
  sent INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  run_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS attendance_records (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  att_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Present',
  check_in TEXT DEFAULT '09:30',
  check_out TEXT DEFAULT '18:30',
  notes TEXT DEFAULT '',
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE,
  UNIQUE(firm_id, user_id, att_date)
);

CREATE TABLE IF NOT EXISTS holidays (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  holiday_date TEXT NOT NULL,
  description TEXT NOT NULL,
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS time_entries (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  client_id TEXT DEFAULT '',
  task_id TEXT DEFAULT '',
  entry_type TEXT NOT NULL DEFAULT 'Task',
  entry_date TEXT NOT NULL,
  start_time TEXT DEFAULT '',
  end_time TEXT DEFAULT '',
  minutes INTEGER NOT NULL DEFAULT 0,
  is_running INTEGER NOT NULL DEFAULT 0,
  started_at TEXT DEFAULT '',
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS fee_packages (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  name TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  period_type TEXT NOT NULL DEFAULT 'Yearly',
  task_type_ids_json TEXT NOT NULL DEFAULT '[]',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS client_fee_packages (
  firm_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  package_id TEXT NOT NULL,
  starting_period TEXT DEFAULT '',
  ending_period TEXT DEFAULT '',
  PRIMARY KEY (firm_id, client_id),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  invoice_no TEXT NOT NULL,
  client_id TEXT NOT NULL,
  issue_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  subtotal REAL NOT NULL DEFAULT 0,
  gst_amount REAL NOT NULL DEFAULT 0,
  total_amount REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Unpaid',
  items_json TEXT NOT NULL DEFAULT '[]',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS quotations (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  quotation_no TEXT NOT NULL,
  client_id TEXT NOT NULL,
  quote_date TEXT NOT NULL,
  total_amount REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Draft',
  items_json TEXT NOT NULL DEFAULT '[]',
  linked_invoice_id TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  exp_date TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  client_id TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Unbilled',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS files_metadata (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  client_id TEXT DEFAULT '',
  task_id TEXT DEFAULT '',
  contact_id TEXT DEFAULT '',
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  storage_key TEXT NOT NULL,
  storage_provider TEXT NOT NULL DEFAULT 'TrigisAPI Local Vault',
  hide_from_client INTEGER NOT NULL DEFAULT 0,
  uploaded_by TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS integrations (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Not connected',
  config_enc TEXT NOT NULL DEFAULT '',
  connected_by TEXT DEFAULT '',
  last_tested_at TEXT DEFAULT '',
  last_error TEXT DEFAULT '',
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE,
  UNIQUE(firm_id, provider)
);

CREATE TABLE IF NOT EXISTS integration_keys (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT 'Primary Key',
  key_preview TEXT NOT NULL DEFAULT '',
  endpoint_or_target TEXT NOT NULL DEFAULT '',
  config_enc TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Configured',
  last_tested_at TEXT DEFAULT '',
  last_error TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_integration_keys_firm_provider ON integration_keys(firm_id, provider, is_active);

CREATE TABLE IF NOT EXISTS firm_settings (
  firm_id TEXT PRIMARY KEY,
  use_subcategory INTEGER NOT NULL DEFAULT 0,
  verify_itr INTEGER NOT NULL DEFAULT 0,
  verify_tds INTEGER NOT NULL DEFAULT 0,
  verify_gst INTEGER NOT NULL DEFAULT 0,
  auto_verify_background INTEGER NOT NULL DEFAULT 0,
  auto_revert_unverified INTEGER NOT NULL DEFAULT 0,
  auto_recheck_interval_mins INTEGER NOT NULL DEFAULT 30,
  background_verification_activated INTEGER NOT NULL DEFAULT 0,
  portal_rules_v2_initialized INTEGER NOT NULL DEFAULT 0,
  portal_rules_v3_disabled INTEGER NOT NULL DEFAULT 0,
  last_portal_recheck_at TEXT DEFAULT '',
  default_task_users_json TEXT NOT NULL DEFAULT '[]',
  weekly_holidays_json TEXT NOT NULL DEFAULT '["Sun"]',
  default_present INTEGER NOT NULL DEFAULT 0,
  time_allow_other INTEGER NOT NULL DEFAULT 1,
  time_allow_client INTEGER NOT NULL DEFAULT 1,
  time_today_only INTEGER NOT NULL DEFAULT 0,
  time_edit_window_hrs INTEGER NOT NULL DEFAULT 0,
  bulk_channel TEXT NOT NULL DEFAULT 'Extension',
  client_portal_enabled INTEGER NOT NULL DEFAULT 1,
  client_portal_whatsapp TEXT NOT NULL DEFAULT '8619927322',
  max_upload_mb INTEGER NOT NULL DEFAULT 20,
  fees_tracking_enabled INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  user_id TEXT DEFAULT '',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT DEFAULT '',
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  user_id TEXT DEFAULT '',
  user_name TEXT DEFAULT '',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT DEFAULT '',
  details TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  payment_id TEXT DEFAULT '',
  plan_code TEXT NOT NULL,
  amount_inr REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'Created',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS contact_leads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT DEFAULT '',
  firm_name TEXT DEFAULT '',
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS extension_tokens (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT 'Chrome Extension',
  token_hash TEXT NOT NULL UNIQUE,
  token_prefix TEXT NOT NULL DEFAULT '',
  created_by_user_id TEXT DEFAULT '',
  created_by_name TEXT DEFAULT '',
  last_seen_at TEXT DEFAULT '',
  revoked_at TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_extension_tokens_firm ON extension_tokens(firm_id, revoked_at);

CREATE TABLE IF NOT EXISTS portal_verification_jobs (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL,
  batch_id TEXT DEFAULT '',
  task_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  requested_by_user_id TEXT DEFAULT '',
  requested_by_name TEXT DEFAULT '',
  portal_kind TEXT NOT NULL DEFAULT 'income_tax',
  status TEXT NOT NULL DEFAULT 'Queued',
  completion_date TEXT NOT NULL DEFAULT '',
  step_message TEXT DEFAULT '',
  error_message TEXT DEFAULT '',
  result_json TEXT DEFAULT '{}',
  claimed_by_token_id TEXT DEFAULT '',
  claimed_at TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_portal_jobs_firm_status ON portal_verification_jobs(firm_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_portal_jobs_batch ON portal_verification_jobs(firm_id, batch_id);

CREATE TABLE IF NOT EXISTS dpdp_consents (
  id TEXT PRIMARY KEY,
  firm_id TEXT DEFAULT '',
  user_id TEXT DEFAULT '',
  subject_email TEXT DEFAULT '',
  subject_name TEXT DEFAULT '',
  visitor_id TEXT DEFAULT '',
  purpose TEXT NOT NULL,
  granted INTEGER NOT NULL DEFAULT 1,
  notice_version TEXT NOT NULL DEFAULT '2025.1',
  source TEXT NOT NULL DEFAULT 'web',
  ip_address TEXT DEFAULT '',
  user_agent TEXT DEFAULT '',
  withdrawn_at TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_dpdp_consents_subject ON dpdp_consents(user_id, subject_email, purpose);

CREATE TABLE IF NOT EXISTS dpdp_requests (
  id TEXT PRIMARY KEY,
  firm_id TEXT NOT NULL DEFAULT '',
  user_id TEXT NOT NULL,
  requester_name TEXT NOT NULL DEFAULT '',
  requester_email TEXT NOT NULL DEFAULT '',
  request_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Submitted',
  details TEXT DEFAULT '',
  statutory_hold_reason TEXT DEFAULT '',
  statutory_hold_until TEXT DEFAULT '',
  resolution_note TEXT DEFAULT '',
  resolved_by TEXT DEFAULT '',
  resolved_at TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_dpdp_requests_user ON dpdp_requests(user_id, firm_id, status);

CREATE TABLE IF NOT EXISTS dpdp_nominees (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  firm_id TEXT DEFAULT '',
  nominee_name TEXT NOT NULL,
  relationship TEXT NOT NULL DEFAULT '',
  nominee_email TEXT NOT NULL DEFAULT '',
  nominee_phone TEXT DEFAULT '',
  identity_note TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS dpdp_security_logs (
  id TEXT PRIMARY KEY,
  firm_id TEXT DEFAULT '',
  actor_user_id TEXT DEFAULT '',
  actor_email TEXT DEFAULT '',
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  ip_address TEXT DEFAULT '',
  user_agent TEXT DEFAULT '',
  target_resource TEXT DEFAULT '',
  details TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_dpdp_sec_logs_time ON dpdp_security_logs(created_at, event_type);

CREATE TABLE IF NOT EXISTS dpdp_breach_incidents (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'Medium',
  affected_firms_count INTEGER NOT NULL DEFAULT 0,
  affected_principals_count INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL DEFAULT '',
  containment_actions TEXT DEFAULT '',
  discovered_at TEXT NOT NULL DEFAULT (datetime('now')),
  board_notified_at TEXT DEFAULT '',
  principals_notified_at TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Investigating',
  reported_by TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);


