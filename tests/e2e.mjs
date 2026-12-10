import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';

async function api(method, path, body, token) {
  const headers = {
    'X-Requested-With': 'EASYFIRMS-TEST',
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== undefined && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

async function run() {
  console.log('Running EASYFIRMS E2E + Multi-Tenant Isolation Tests against', BASE);

  // 1. Health check
  const health = await api('GET', '/api/health');
  assert.equal(health.status, 200, 'Health check failed');

  // 2. Demo login (Partner - Shree AMS & Associates)
  const demo = await api('POST', '/api/v1/auth/demo-login', { persona: 'owner' });
  assert.equal(demo.status, 200, 'Demo login failed');
  const tokenA = demo.json.token;
  assert.ok(tokenA, 'Missing demo auth token');

  // 3. Dashboard & Search
  const dash = await api('GET', '/api/v1/dashboard', undefined, tokenA);
  assert.equal(dash.status, 200);
  assert.ok(dash.json.buckets, 'Dashboard buckets missing');

  // 4. Create Client with encrypted portal logins + reveal
  const clientRes = await api(
    'POST',
    '/api/v1/clients',
    {
      fileNo: `T-${Date.now().toString().slice(-4)}`,
      clientType: 'Private Limited Company',
      name: 'Apex Precision Controls Pvt Ltd',
      pan: 'AABCA9988K',
      gstApplicable: true,
      gstin: '27AABCA9988K1Z2',
      qrmpPreference: 'Monthly',
      email: 'tax@apexpc.in',
      mobile: '9820012345',
      logins: { gstUser: 'apex_gst', gstPass: 'SecretGST#99', itPassword: 'SecretITR#2026' },
    },
    tokenA
  );
  assert.equal(clientRes.status, 201, `Create client failed: ${JSON.stringify(clientRes.json)}`);
  const clientId = clientRes.json.id;

  const reveal = await api('POST', `/api/v1/clients/${clientId}/reveal-logins`, {}, tokenA);
  assert.equal(reveal.status, 200);
  assert.equal(reveal.json.gstPass, 'SecretGST#99', 'Encrypted credential decryption failed');

  // 5. Compliance Task Generation + Duplicate Prevention
  const typesRes = await api('GET', '/api/v1/tasks/types', undefined, tokenA);
  assert.equal(typesRes.status, 200);
  const gstr1 = typesRes.json.find((t) => t.name === 'GSTR-1 (Monthly)');
  assert.ok(gstr1, 'GSTR-1 (Monthly) seeded task type not found');
  const itrAudit = typesRes.json.find((t) => t.name === 'ITR - Income Tax Audit');
  assert.ok(itrAudit, 'ITR - Income Tax Audit seeded task type not found');

  const gen1 = await api(
    'POST',
    '/api/v1/tasks/generate-compliance',
    { taskTypeId: gstr1.id, period: 'Mar 2027' },
    tokenA
  );
  assert.equal(gen1.status, 200);
  assert.ok(gen1.json.created >= 1, 'Expected at least 1 generated GSTR-1 task');

  const genDup = await api(
    'POST',
    '/api/v1/tasks/generate-compliance',
    { taskTypeId: gstr1.id, period: 'Mar 2027' },
    tokenA
  );
  assert.equal(genDup.status, 200);
  assert.equal(genDup.json.created, 0, 'Duplicate period generation was not prevented');
  assert.ok(genDup.json.skippedDuplicates >= 1, 'Expected duplicate periods to be skipped');

  // 5b. Default-Off Background Verification + Admin Activation Guardrail + Manual Portal Proof Verification
  const createdTasksRes = await api('GET', `/api/v1/tasks?clientId=${clientId}`, undefined, tokenA);
  assert.equal(createdTasksRes.status, 200);
  const gstr1Task = createdTasksRes.json.find((t) => t.title === 'GSTR-1 (Monthly)' && t.period === 'Mar 2027');
  assert.ok(gstr1Task, 'Generated GSTR-1 task missing for client');

  const defaultSettingsRes = await api('GET', '/api/v1/settings', undefined, tokenA);
  assert.equal(defaultSettingsRes.status, 200);
  const ds = defaultSettingsRes.json.settings;
  assert.equal(ds.background_verification_activated, 0, 'Background verification must be unactivated by default');
  assert.equal(ds.auto_verify_background, 0, 'auto_verify_background must be unchecked by default');
  assert.equal(ds.auto_revert_unverified, 0, 'auto_revert_unverified must be unchecked by default');
  assert.equal(ds.verify_gst, 0, 'verify_gst must be unchecked by default');
  assert.equal(ds.verify_itr, 0, 'verify_itr must be unchecked by default');
  assert.equal(ds.verify_tds, 0, 'verify_tds must be unchecked by default');

  const blockedSettingsEnable = await api('PUT', '/api/v1/settings', { auto_verify_background: true }, tokenA);
  assert.equal(blockedSettingsEnable.status, 403, 'Enabling background verification before admin activation must be rejected');
  assert.equal(blockedSettingsEnable.json.code, 'ADMIN_ACTIVATION_REQUIRED');

  const blockedTaskTypeEnable = await api('PUT', `/api/v1/tasks/types/${gstr1.id}`, { require_portal_verification: true }, tokenA);
  assert.equal(blockedTaskTypeEnable.status, 403, 'Enabling per-task-type portal verification before admin activation must be rejected');
  assert.equal(blockedTaskTypeEnable.json.code, 'ADMIN_ACTIVATION_REQUIRED');

  // With background verification disabled by default, marking a task Completed succeeds immediately without queueing
  const directComplete = await api('PUT', `/api/v1/tasks/${gstr1Task.id}`, { status: 'Completed' }, tokenA);
  assert.equal(directComplete.status, 200, `Direct completion should succeed when background verification is disabled: ${JSON.stringify(directComplete.json)}`);
  assert.equal(directComplete.json.backgroundVerificationQueued, false);
  await api('PUT', `/api/v1/tasks/${gstr1Task.id}`, { status: 'Pending' }, tokenA);

  const portalSession = await api('POST', `/api/v1/tasks/${gstr1Task.id}/portal-session`, { reveal: true }, tokenA);
  assert.equal(portalSession.status, 200);
  assert.ok(portalSession.json.portalUrl.includes('gst.gov.in'), 'Expected GST portal redirect URL');
  assert.equal(portalSession.json.username, 'apex_gst');
  assert.equal(portalSession.json.passwordPlain, 'SecretGST#99');

  const unfiledCheck = await api('POST', `/api/v1/tasks/${gstr1Task.id}/verify-portal`, { markNotFiled: true }, tokenA);
  assert.equal(unfiledCheck.status, 200);
  assert.equal(unfiledCheck.json.verified, false);
  assert.equal(unfiledCheck.json.status, 'Pending', 'Unfiled task must stay Pending');
  assert.equal(unfiledCheck.json.portalVerificationState, 'False');

  // Verify GST task using e-File filing date <= completion date without requiring ackNo
  const filedGstCheck = await api(
    'POST',
    `/api/v1/tasks/${gstr1Task.id}/verify-portal`,
    { portalFiledDate: '2027-04-10', completionDate: '2027-04-11' },
    tokenA
  );
  assert.equal(filedGstCheck.status, 200);
  assert.equal(filedGstCheck.json.verified, true);
  assert.equal(filedGstCheck.json.status, 'Completed', 'Verified GST task must be marked Completed');
  assert.equal(filedGstCheck.json.portalVerificationState, 'Verified');
  assert.equal(filedGstCheck.json.portalFiledDate, '2027-04-10');

  // Verify ITR task using PAN = username, saved IT password, and e-File latest date rule

  const itrCreateRes = await api(
    'POST',
    '/api/v1/tasks',
    {
      categoryId: itrAudit.category_id,
      taskTypeId: itrAudit.id,
      period: 'AY 2026-27',
      dueDate: '2026-10-31',
      clientIds: [clientId],
    },
    tokenA
  );
  assert.equal(itrCreateRes.status, 201);
  const itrTaskId = itrCreateRes.json.createdIds[0];
  assert.ok(itrTaskId, 'ITR task ID missing');

  const itrSession = await api('POST', `/api/v1/tasks/${itrTaskId}/portal-session`, { reveal: true }, tokenA);
  assert.equal(itrSession.status, 200);
  assert.ok(itrSession.json.portalUrl.includes('incometax.gov.in'), 'Expected Income Tax portal URL');
  assert.equal(itrSession.json.username, 'AABCA9988K', 'ITR login username must default to client PAN');
  assert.equal(itrSession.json.passwordPlain, 'SecretITR#2026');

  // Before filing date -> must fail with Verification False
  const itrMismatch = await api(
    'POST',
    `/api/v1/tasks/${itrTaskId}/verify-portal`,
    { portalFiledDate: '2026-08-29', completionDate: '2026-08-28' },
    tokenA
  );
  assert.equal(itrMismatch.status, 200);
  assert.equal(itrMismatch.json.verified, false);
  assert.equal(itrMismatch.json.reasonCode, 'DATE_MISMATCH');
  assert.equal(itrMismatch.json.status, 'Pending');
  assert.equal(itrMismatch.json.portalVerificationState, 'False');

  // Same date (2026-08-29 === 2026-08-29) -> must mark Completed without requiring Ack No
  const itrSameDay = await api(
    'POST',
    `/api/v1/tasks/${itrTaskId}/verify-portal`,
    { portalFiledDate: '2026-08-29', completionDate: '2026-08-29' },
    tokenA
  );
  assert.equal(itrSameDay.status, 200);
  assert.equal(itrSameDay.json.verified, true);
  assert.equal(itrSameDay.json.status, 'Completed');
  assert.equal(itrSameDay.json.portalVerificationState, 'Verified');
  assert.equal(itrSameDay.json.portalFiledDate, '2026-08-29');

  // 5c. Smart Portal Proof Auto-Parser & Vault Verification (ITR-V receipt cross-check)
  const itrProofCreateRes = await api(
    'POST',
    '/api/v1/tasks',
    {
      categoryId: itrAudit.category_id,
      taskTypeId: itrAudit.id,
      period: 'AY 2025-26',
      dueDate: '2026-10-31',
      clientIds: [clientId],
    },
    tokenA
  );
  assert.equal(itrProofCreateRes.status, 201);
  const itrProofTaskId = itrProofCreateRes.json.createdIds[0];
  assert.ok(itrProofTaskId, 'Second ITR task ID missing for proof test');

  const wrongPanFd = new FormData();
  wrongPanFd.append(
    'file',
    new Blob(['ITR-V ACKNOWLEDGEMENT\nPAN: ZZZZZ9999Z\nAck No: 884920114501234\nDate of Filing: 29-Aug-2026\n'], { type: 'text/plain' }),
    'wrong-pan-itrv.txt'
  );
  wrongPanFd.append('completionDate', '2026-08-30');
  const wrongPanProof = await api('POST', `/api/v1/tasks/${itrProofTaskId}/verify-proof`, wrongPanFd, tokenA);
  assert.equal(wrongPanProof.status, 200);
  assert.equal(wrongPanProof.json.verified, false);
  assert.equal(wrongPanProof.json.reasonCode, 'IDENTITY_MISMATCH');
  assert.equal(wrongPanProof.json.status, 'Pending');
  assert.equal(wrongPanProof.json.portalVerificationState, 'False');

  const stalePeriodFd = new FormData();
  stalePeriodFd.append(
    'file',
    new Blob(['ITR-V ACKNOWLEDGEMENT\nPAN: AABCA9988K\nAck No: 884920114501234\nDate of Filing: 2024-05-01\n'], { type: 'text/plain' }),
    'stale-period-itrv.txt'
  );
  stalePeriodFd.append('completionDate', '2026-08-30');
  const stalePeriodProof = await api('POST', `/api/v1/tasks/${itrProofTaskId}/verify-proof`, stalePeriodFd, tokenA);
  assert.equal(stalePeriodProof.status, 200);
  assert.equal(stalePeriodProof.json.verified, false);
  assert.equal(stalePeriodProof.json.reasonCode, 'PERIOD_MISMATCH');
  assert.equal(stalePeriodProof.json.status, 'Pending');
  assert.equal(stalePeriodProof.json.portalVerificationState, 'False');

  const validItrvFd = new FormData();
  validItrvFd.append(
    'file',
    new Blob(['INCOME TAX RETURN ACKNOWLEDGEMENT ITR-6\nPAN: AABCA9988K\nAck No: 884920114501234\nDate of Filing: 29-Aug-2026\nAY 2025-26\n'], { type: 'text/plain' }),
    'valid-itrv-ay25-26.txt'
  );
  validItrvFd.append('completionDate', '2026-08-30');
  const validProof = await api('POST', `/api/v1/tasks/${itrProofTaskId}/verify-proof`, validItrvFd, tokenA);
  assert.equal(validProof.status, 200);
  assert.equal(validProof.json.verified, true, `Expected valid ITR-V proof verification, got: ${JSON.stringify(validProof.json)}`);
  assert.equal(validProof.json.status, 'Completed');
  assert.equal(validProof.json.portalVerificationState, 'Verified');
  assert.equal(validProof.json.portalFiledDate, '2026-08-29');
  assert.equal(validProof.json.verificationMethod, 'Receipt Proof');
  assert.ok(validProof.json.confidenceScore >= 95, `Expected confidenceScore >= 95, got ${validProof.json.confidenceScore}`);
  // Without TrigisAPI/R2 configured, zero local .sqlite3 file should be written on proof archive
  assert.equal(fs.existsSync('data/easyfirms-free-storage.sqlite3'), false, 'Local .sqlite3 vault file must never be created');
  assert.equal(fs.existsSync('data/easyfirms.db'), false, 'Local easyfirms.db file must never be created');

  // Verify bare "2025-26" ITR period accepts July 2025 AY filing date cleanly
  const barePeriodItrRes = await api(
    'POST',
    '/api/v1/tasks',
    {
      categoryId: itrAudit.category_id,
      taskTypeId: itrAudit.id,
      period: '2025-26',
      dueDate: '2025-10-31',
      clientIds: [clientId],
    },
    tokenA
  );
  assert.equal(barePeriodItrRes.status, 201);
  const bareItrTaskId = barePeriodItrRes.json.createdIds[0];
  const bareItrCheck = await api(
    'POST',
    `/api/v1/tasks/${bareItrTaskId}/verify-portal`,
    { portalFiledDate: '2025-07-31', completionDate: '2025-08-01' },
    tokenA
  );
  assert.equal(bareItrCheck.status, 200);
  assert.equal(bareItrCheck.json.verified, true, `Bare 2025-26 ITR verification failed: ${JSON.stringify(bareItrCheck.json)}`);
  assert.equal(bareItrCheck.json.status, 'Completed');

  // 6. Strict Zero-Local Document Vault check (rejects cleanly with 503 CLOUD_STORAGE_REQUIRED when no cloud bucket key is configured)
  const fd = new FormData();
  fd.append('file', new Blob(['GST Return Working File'], { type: 'text/plain' }), 'gstr1-working.txt');
  fd.append('clientId', clientId);
  fd.append('docCategory', 'GST');
  const up = await api('POST', '/api/v1/files/upload', fd, tokenA);
  assert.equal(up.status, 503, `Expected strict 503 CLOUD_STORAGE_REQUIRED when no cloud bucket connected, got ${up.status}`);
  assert.equal(up.json.code, 'CLOUD_STORAGE_REQUIRED');
  assert.ok(!JSON.stringify(up.json).toLowerCase().includes('trigis'), 'Non-Super-Admin error must not expose Trigis branding');

  const summaryA = await api('GET', '/api/v1/files/summary', undefined, tokenA);
  assert.equal(summaryA.status, 200);
  assert.ok(!JSON.stringify(summaryA.json).toLowerCase().includes('trigis'), 'Non-Super-Admin /files/summary must not expose Trigis branding');
  assert.ok(!JSON.stringify(summaryA.json).toLowerCase().includes('sqlite'), 'File summary must not expose local sqlite format');

  const filesListA = await api('GET', `/api/v1/files?clientId=${clientId}&category=GST`, undefined, tokenA);
  assert.equal(filesListA.status, 200);
  assert.ok(!JSON.stringify(filesListA.json).toLowerCase().includes('trigis'), 'Non-Super-Admin /files must not expose Trigis branding');

  // 7. Receipts & Payments, Register, To-Do, Chat, Fees Invoice
  const pay = await api(
    'POST',
    '/api/v1/payments',
    { type: 'Received', amount: 15000, txDate: '2026-12-01', clientId, notes: 'Retainer' },
    tokenA
  );
  assert.equal(pay.status, 201);

  const inv = await api(
    'POST',
    '/api/v1/fees/invoices',
    {
      clientId,
      issueDate: '2026-12-01',
      dueDate: '2026-12-15',
      gstRate: 18,
      items: [{ description: 'GST Filing', amount: 10000 }],
    },
    tokenA
  );
  assert.equal(inv.status, 201);
  assert.equal(inv.json.totalAmount, 11800);

  // 8. MULTI-TENANT ISOLATION CHECK: Verify OTP-gated registration & zero cross-firm leakage
  const firmBPayload = {
    firmName: 'Isolated Tax Advisors LLP',
    firmType: 'Company Secretaries',
    fullName: 'CA Neha Kapoor',
    email: `neha.${Date.now()}@isolatedtax.in`,
    mobile: '9811022334',
    password: 'StrongPassword123!',
    city: 'Delhi',
    gstin: '07AABCI1234K1Z9',
  };
  const unverifiedReg = await api('POST', '/api/v1/auth/register', firmBPayload);
  assert.equal(unverifiedReg.status, 400, 'Direct registration without email OTP must be rejected');
  assert.equal(unverifiedReg.json.code, 'EMAIL_OTP_REQUIRED');

  const reqOtpB = await api('POST', '/api/v1/auth/register/request-otp', firmBPayload);
  assert.equal(reqOtpB.status, 200, `Request OTP failed: ${JSON.stringify(reqOtpB.json)}`);
  assert.ok(reqOtpB.json.verificationId, 'Expected verificationId from request-otp');
  assert.ok(reqOtpB.json.sandboxOtp && reqOtpB.json.sandboxOtp.length === 6, 'Expected 6-digit sandboxOtp when Brevo credentials are absent');

  const wrongOtpB = await api('POST', '/api/v1/auth/register/verify-otp', {
    verificationId: reqOtpB.json.verificationId,
    otp: '000000',
  });
  assert.equal(wrongOtpB.status, 400, 'Wrong OTP must be rejected');

  const regB = await api('POST', '/api/v1/auth/register/verify-otp', {
    verificationId: reqOtpB.json.verificationId,
    otp: reqOtpB.json.sandboxOtp,
  });
  assert.equal(regB.status, 201, `Second firm OTP activation failed: ${JSON.stringify(regB.json)}`);
  const tokenB = regB.json.token;
  assert.equal(regB.json.isSuperAdmin, false, 'Regular signup must not be Super Admin');
  assert.equal(regB.json.role, 'Admin', 'Regular firm creator role must be Admin');
  assert.equal(regB.json.firm.storage_quota_mb, 2048, '7-day trial must receive 2 GB (2048 MB) free storage');
  assert.equal(regB.json.firm.onboarding.staffSetupCompleted, false, 'New firm must require employee onboarding before dashboard');
  assert.equal(regB.json.firm.onboarding.staffAdded, false);

  const emptyOnb = await api('POST', '/api/v1/onboarding/employees', { employees: [] }, tokenB);
  assert.equal(emptyOnb.status, 400, 'Empty employee submission without skip must be rejected');

  const addOnb = await api(
    'POST',
    '/api/v1/onboarding/employees',
    {
      employees: [
        { name: 'Karan Joshi', designation: 'Article Assistant' },
        { name: 'Meera Nair', designation: 'Audit Manager' },
      ],
    },
    tokenB
  );
  assert.equal(addOnb.status, 201, `Employee onboarding failed: ${JSON.stringify(addOnb.json)}`);
  assert.equal(addOnb.json.createdCount, 2);
  assert.equal(addOnb.json.onboarding.staffAdded, true);
  assert.equal(addOnb.json.onboarding.staffSetupCompleted, true);

  const firmBUsers = await api('GET', '/api/v1/users', undefined, tokenB);
  assert.equal(firmBUsers.status, 200);
  const karanRow = firmBUsers.json.find((u) => u.full_name === 'Karan Joshi');
  const meeraRow = firmBUsers.json.find((u) => u.full_name === 'Meera Nair');
  assert.equal(karanRow?.designation, 'Article Assistant');
  assert.equal(meeraRow?.designation, 'Audit Manager');
  assert.equal(meeraRow?.role, 'Manager');

  // Verify Skip for now onboarding flow on a newly registered firm
  const skipFirmPayload = {
    firmName: 'Skip Flow Tax LLP',
    firmType: 'Chartered Accountants',
    fullName: 'CA Vikram Rao',
    email: `vikram.${Date.now()}@skipflow.in`,
    mobile: '9811099887',
    password: 'StrongPassword123!',
  };
  const reqOtpSkip = await api('POST', '/api/v1/auth/register/request-otp', skipFirmPayload);
  assert.equal(reqOtpSkip.status, 200);
  const regSkip = await api('POST', '/api/v1/auth/register/verify-otp', {
    verificationId: reqOtpSkip.json.verificationId,
    otp: reqOtpSkip.json.sandboxOtp,
  });
  assert.equal(regSkip.status, 201);
  assert.equal(regSkip.json.firm.onboarding.staffSetupCompleted, false);
  const skipRes = await api('POST', '/api/v1/onboarding/employees', { skip: true }, regSkip.json.token);
  assert.equal(skipRes.status, 200);
  assert.equal(skipRes.json.skipped, true);
  assert.equal(skipRes.json.onboarding.staffSetupCompleted, true);
  assert.equal(skipRes.json.onboarding.staffSkipped, true);

  // Verify Firm A Brevo email automation endpoints (sandbox preview mode when no Brevo credentials configured)
  const receiptEmailRes = await api('POST', `/api/v1/payments/${pay.json.id}/send-receipt-email`, {}, tokenA);
  assert.equal(receiptEmailRes.status, 200, `Receipt email failed: ${JSON.stringify(receiptEmailRes.json)}`);
  const portalNoticeRes = await api('POST', `/api/v1/clients/${clientId}/send-portal-notice`, {}, tokenA);
  assert.equal(portalNoticeRes.status, 200, `Portal notice email failed: ${JSON.stringify(portalNoticeRes.json)}`);
  const bulkEmailRes = await api(
    'POST',
    '/api/v1/bulk-messages/send',
    {
      channel: 'Email',
      templateName: 'GST Intake',
      subject: 'Pending GST Documents',
      messageBody: 'Dear {{ClientName}}, kindly share your GST documents.',
      recipients: [{ clientId, clientName: 'Acme Imports', recipient: 'acme@example.com' }],
    },
    tokenA
  );
  assert.equal(bulkEmailRes.status, 201, `Bulk email dispatch failed: ${JSON.stringify(bulkEmailRes.json)}`);
  assert.equal(bulkEmailRes.json.sentCount, 1);

  // Verify Forgot Password & Reset Password Brevo OTP flow on Firm B user
  const forgotRes = await api('POST', '/api/v1/auth/forgot-password', { email: firmBPayload.email });
  assert.equal(forgotRes.status, 200, `Forgot password failed: ${JSON.stringify(forgotRes.json)}`);
  assert.ok(forgotRes.json.sandboxResetCode && forgotRes.json.sandboxResetCode.length === 6, 'Expected 6-digit forgot-password sandboxResetCode');
  const resetRes = await api('POST', '/api/v1/auth/reset-password', {
    email: firmBPayload.email,
    otp: forgotRes.json.sandboxResetCode,
    newPassword: 'UpdatedPassword#2026',
  });
  assert.equal(resetRes.status, 200, `Reset password failed: ${JSON.stringify(resetRes.json)}`);
  const reloginB = await api('POST', '/api/v1/auth/login', {
    identifier: firmBPayload.email,
    password: 'UpdatedPassword#2026',
  });
  assert.equal(reloginB.status, 200, 'Login with reset password failed');
  let tokenBActive = reloginB.json.token;

  const crossClient = await api('GET', `/api/v1/clients/${clientId}`, undefined, tokenBActive);
  assert.equal(crossClient.status, 404, 'SECURITY FAILURE: Firm B accessed Firm A client!');

  const crossReveal = await api('POST', `/api/v1/clients/${clientId}/reveal-logins`, {}, tokenBActive);
  assert.equal(crossReveal.status, 404, 'SECURITY FAILURE: Firm B revealed Firm A client logins!');

  // 8a. Free-tier firm also enforces strict cloud routing (no local .sqlite3 vault fallback)
  const freeFd = new FormData();
  freeFd.append('file', new Blob(['Free Tier Cloud Only Doc'], { type: 'text/plain' }), 'free-tier-kyc.txt');
  freeFd.append('docCategory', 'KYC');
  const freeUp = await api('POST', '/api/v1/files/upload', freeFd, tokenBActive);
  assert.equal(freeUp.status, 503, `Expected 503 CLOUD_STORAGE_REQUIRED on unconfigured free firm upload, got ${freeUp.status}`);
  assert.equal(freeUp.json.code, 'CLOUD_STORAGE_REQUIRED');
  assert.equal(fs.existsSync('data/easyfirms-free-storage.sqlite3'), false, 'No local .sqlite3 file may be created');

  const freeSummary = await api('GET', '/api/v1/files/summary', undefined, tokenBActive);
  assert.equal(freeSummary.status, 200);
  assert.equal(freeSummary.json.isFreeTier, true);
  assert.ok(!String(freeSummary.json.storageFormatLabel || '').toLowerCase().includes('sqlite'), 'Free-tier summary must not expose .sqlite3 format');

  // 8b. Verify Super-Admin-only Account & Integration endpoints are strictly blocked for regular users (403)
  // while Firm Admin can access FamGateway /billing
  const firmAdminBilling = await api('GET', '/api/v1/billing', undefined, tokenA);
  assert.equal(firmAdminBilling.status, 200, 'Expected 200 on /api/v1/billing for Firm Admin');

  for (const restrictedCall of [
    ['GET', '/api/v1/integrations'],
    ['GET', '/api/v1/extension/tokens'],
    ['POST', '/api/v1/extension/tokens', { label: 'Blocked' }],
    ['POST', '/api/v1/firms', { name: 'Blocked Branch' }],
    ['PUT', '/api/v1/auth/profile', { fullName: 'Blocked' }],
    ['GET', '/api/v1/superadmin/users-data'],
    ['GET', '/api/v1/superadmin/clients'],
    ['GET', '/api/v1/superadmin/documents'],
    ['POST', '/api/v1/superadmin/sync-all-storage', {}],
  ]) {
    const r = await api(restrictedCall[0], restrictedCall[1], restrictedCall[2], tokenA);
    assert.equal(r.status, 403, `Expected 403 on ${restrictedCall[0]} ${restrictedCall[1]} for non-Super-Admin`);
  }

  // Regular staff can still poll extension connection status via /extension/status
  const staffExtStatus = await api('GET', '/api/v1/extension/status', undefined, tokenA);
  assert.equal(staffExtStatus.status, 200, 'Expected 200 on /extension/status for firm staff');

  // 9. Super Admin Authentication (admin@easyfirms.in), Multi-Key Firebase & Integrations, Billing & Extension
  const saStatus = await api('GET', '/api/v1/auth/superadmin-status');
  assert.equal(saStatus.status, 200);
  assert.equal(saStatus.json.email, 'admin@easyfirms.in');

  let tokenSA = '';
  let initialSaExpiryMs = 0;
  if (!saStatus.json.configured) {
    const claimRes = await api('POST', '/api/v1/auth/superadmin-claim', {
      email: 'admin@easyfirms.in',
      password: 'TestSuperAdmin#2026',
    });
    assert.equal(claimRes.status, 201, `Super Admin claim failed: ${JSON.stringify(claimRes.json)}`);
    tokenSA = claimRes.json.token;
    assert.equal(claimRes.json.isSuperAdmin, true);
    assert.equal(claimRes.json.sessionTimeoutMinutes, 15, 'Super Admin session timeout must be 15 minutes');
    initialSaExpiryMs = Date.parse(claimRes.json.sessionExpiresAt);
  } else {
    const saPass = process.env.SUPERADMIN_PASSWORD || 'TestSuperAdmin#2026';
    const saLogin = await api('POST', '/api/v1/auth/login', {
      identifier: 'admin@easyfirms.in',
      password: saPass,
    });
    if (saLogin.status === 200) {
      tokenSA = saLogin.json.token;
      assert.equal(saLogin.json.isSuperAdmin, true);
      assert.equal(saLogin.json.sessionTimeoutMinutes, 15, 'Super Admin session timeout must be 15 minutes');
      initialSaExpiryMs = Date.parse(saLogin.json.sessionExpiresAt);
    }
  }

  try {
    if (tokenSA) {
      assert.equal(regB.json.sessionTimeoutMinutes, null, 'Regular user session must not have 15-min admin timeout');
      if (initialSaExpiryMs) {
        const deltaMs = initialSaExpiryMs - Date.now();
        assert.ok(deltaMs > 14 * 60 * 1000 && deltaMs <= 15 * 60 * 1000 + 5000, `Expected ~15 min Super Admin TTL, got ${deltaMs}ms`);
        await new Promise((r) => setTimeout(r, 50));
        const keepaliveRes = await api('POST', '/api/v1/auth/session-keepalive', {}, tokenSA);
        assert.equal(keepaliveRes.status, 200);
        assert.ok(Date.parse(keepaliveRes.json.sessionExpiresAt) > initialSaExpiryMs, 'Sliding keepalive must advance Super Admin session expiry');
      }

      await api('POST', '/api/v1/auth/switch-firm', { firmId: 'firm_demo_shree' }, tokenSA);

      // Verify Pricing Plans (No GST)
      const billingRes = await api('GET', '/api/v1/billing', undefined, tokenSA);
      assert.equal(billingRes.status, 200);
      const starter = billingRes.json.plans.find((p) => p.code === 'starter_annual');
      const growth = billingRes.json.plans.find((p) => p.code === 'growth_annual');
      const scale = billingRes.json.plans.find((p) => p.code === 'enterprise_annual');
      assert.equal(starter.priceInr, 4999);
      assert.equal(starter.maxUsers, 5);
      assert.equal(starter.maxClients, 500);
      assert.equal(starter.storageMb, 3072);
      assert.equal(starter.noGst, true);
      assert.equal(growth.priceInr, 10999);
      assert.equal(growth.maxClients, 1000);
      assert.equal(growth.noGst, true);
      assert.equal(scale.priceInr, 19999);
      assert.equal(scale.maxClients, 3000);
      assert.equal(scale.storageMb, 30720);
      assert.equal(scale.noGst, true);

      // Verify TrigisAPI + Cloudflare R2 + Cloudflare D1 + Brevo Email providers
      const integRes = await api('GET', '/api/v1/integrations', undefined, tokenSA);
      assert.equal(integRes.status, 200);
      assert.ok(integRes.json.some((p) => p.provider === 'Brevo Email'), 'Expected Brevo Email integration provider');
      assert.ok(!integRes.json.some((p) => p.provider === 'Resend Email'), 'Resend Email provider must be removed');
      assert.ok(integRes.json.some((p) => p.provider === 'TrigisAPI'), 'Expected TrigisAPI integration provider');
      assert.ok(integRes.json.some((p) => p.provider === 'Cloudflare R2'), 'Expected Cloudflare R2 fallback storage provider');
      assert.ok(integRes.json.some((p) => p.provider === 'Cloudflare D1'), 'Expected Cloudflare D1 database failover provider');
      assert.ok(!integRes.json.some((p) => p.provider === 'Firebase'), 'Firebase storage option must be removed');

      // Verify Brevo live check fails cleanly when saving invalid API+SMTP credentials with verifyLive: true, and saves Unverified when verifyLive: false
      const brevoFailRes = await api(
        'POST',
        '/api/v1/integrations/Brevo%20Email/keys',
        {
          label: 'E2E Brevo Invalid Probe',
          mode: 'both',
          apiKey: ['xkeysib', 'invalid', 'e2e', 'probe', '123456'].join('-'),
          smtpHost: 'smtp-relay.brevo.com',
          smtpPort: 587,
          smtpUser: 'e2e@smtp-brevo.com',
          smtpPass: ['xsmtpsib', 'invalid', 'e2e', 'probe', '123456'].join('-'),
          senderEmail: 'noreply@easyfirms.in',
          senderName: 'EASYFIRMS',
          verifyLive: true,
        },
        tokenSA
      );
      assert.equal(brevoFailRes.status, 400, `Expected 400 for invalid Brevo live probe, got ${brevoFailRes.status}`);
      const brevoUnverified = await api(
        'POST',
        '/api/v1/integrations/Brevo%20Email/keys',
        {
          label: 'E2E Brevo Unverified Save',
          mode: 'both',
          apiKey: ['xkeysib', 'unverified', 'e2e', 'key', '123456'].join('-'),
          smtpHost: 'smtp-relay.brevo.com',
          smtpPort: 587,
          smtpUser: 'e2e@smtp-brevo.com',
          smtpPass: ['xsmtpsib', 'unverified', 'e2e', 'pass', '123456'].join('-'),
          senderEmail: 'noreply@easyfirms.in',
          senderName: 'EASYFIRMS',
          verifyLive: false,
          setActive: false,
        },
        tokenSA
      );
      assert.equal(brevoUnverified.status, 201);
      assert.equal(brevoUnverified.json.status, 'Unverified');
      assert.equal(brevoUnverified.json.endpoint_or_target, 'BOTH · noreply@easyfirms.in');
      await api('DELETE', `/api/v1/integrations/Brevo%20Email/keys/${brevoUnverified.json.id}`, undefined, tokenSA);

      // Verify TrigisAPI live failure returns S3_VERIFICATION_FAILED + canSaveUnverified: true
      const trigisFailRes = await api(
        'POST',
        '/api/v1/integrations/TrigisAPI/keys',
        {
          label: 'E2E Live Fail Probe',
          accessKeyId: 'tid_e2e_invalid_123456',
          secretAccessKey: 'tsec_e2e_invalid_secret_abcdef',
          bucket: 'easyfirms-e2e-fail-probe',
          endpoint: 'https://easyfirms-e2e-fail-probe.t3.storage.dev',
          region: 'auto',
          capacityMb: 1,
          verifyLive: true,
        },
        tokenSA
      );
      assert.equal(trigisFailRes.status, 400, `Expected 400 for failed live probe, got ${trigisFailRes.status}`);
      assert.equal(trigisFailRes.json.code, 'S3_VERIFICATION_FAILED');
      assert.equal(trigisFailRes.json.canSaveUnverified, true);

      // Verify bucket-prefixed endpoint normalization when saved unverified
      const trigisNormRes = await api(
        'POST',
        '/api/v1/integrations/TrigisAPI/keys',
        {
          label: 'E2E Normalized Endpoint',
          accessKeyId: 'tid_e2e_norm_123456',
          secretAccessKey: 'tsec_e2e_norm_secret_abcdef',
          bucket: 'easyfirms-e2e-norm',
          endpoint: 'https://easyfirms-e2e-norm.t3.storage.dev',
          region: 'auto',
          capacityMb: 1,
          verifyLive: false,
          setActive: false,
        },
        tokenSA
      );
      assert.equal(trigisNormRes.status, 201);
      assert.equal(trigisNormRes.json.status, 'Unverified');
      assert.equal(trigisNormRes.json.endpoint_or_target, 'easyfirms-e2e-norm · https://t3.storage.dev');
      await api('DELETE', `/api/v1/integrations/TrigisAPI/keys/${trigisNormRes.json.id}`, undefined, tokenSA);

      const trigisKey1 = await api(
        'POST',
        '/api/v1/integrations/TrigisAPI/keys',
        {
          label: 'E2E Primary TrigisAPI',
          accessKeyId: 'tid_e2e_primary_123456',
          secretAccessKey: 'tsec_e2e_primary_secret_abcdef',
          bucket: 'easyfirms-e2e-1',
          endpoint: 'https://t3.storage.dev',
          region: 'auto',
          capacityMb: 1,
          verifyLive: false,
          setActive: true,
        },
        tokenSA
      );
      assert.equal(trigisKey1.status, 201, `TrigisAPI key 1 add failed: ${JSON.stringify(trigisKey1.json)}`);
      assert.equal(trigisKey1.json.status, 'Unverified');

      const r2Key = await api(
        'POST',
        '/api/v1/integrations/Cloudflare%20R2/keys',
        {
          label: 'E2E Cloudflare R2 Fallback',
          accountId: '0123456789abcdef0123456789abcdef',
          accessKeyId: 'r2_e2e_access_key_123456',
          secretAccessKey: 'r2_e2e_secret_key_abcdef',
          bucket: 'easyfirms-r2-e2e',
          region: 'auto',
          capacityMb: 10,
          verifyLive: false,
          setActive: true,
        },
        tokenSA
      );
      assert.equal(r2Key.status, 201, `Cloudflare R2 key add failed: ${JSON.stringify(r2Key.json)}`);

      const d1Key = await api(
        'POST',
        '/api/v1/integrations/Cloudflare%20D1/keys',
        {
          label: 'E2E Cloudflare D1 Failover',
          accountId: '0123456789abcdef0123456789abcdef',
          databaseId: '11111111-2222-3333-4444-555555555555',
          apiToken: ['cfut', 'e2e', 'test', 'd1', 'token', '123456'].join('_'),
          capacityMb: 500,
          verifyLive: false,
          setActive: true,
        },
        tokenSA
      );
      assert.equal(d1Key.status, 201, `Cloudflare D1 key add failed: ${JSON.stringify(d1Key.json)}`);

      const cloudStatus = await api('GET', '/api/v1/integrations/cloud-status', undefined, tokenSA);
      assert.equal(cloudStatus.status, 200);
      assert.equal(cloudStatus.json.zeroLocalPersistence, true);
      assert.ok(cloudStatus.json.providers.trigis.totalKeys >= 1);
      assert.ok(cloudStatus.json.providers.cloudflareR2.totalKeys >= 1);
      assert.ok(cloudStatus.json.providers.cloudflareD1.totalKeys >= 1);

      // SSRF protection check on TrigisAPI endpoint
      const ssrfProbe = await api(
        'POST',
        '/api/v1/integrations/TrigisAPI/keys',
        {
          label: 'SSRF Blocked',
          accessKeyId: 'tid_ssrf_123456',
          secretAccessKey: 'tsec_ssrf_secret',
          bucket: 'blocked-bucket',
          endpoint: 'https://127.0.0.1:9000',
          verifyLive: false,
        },
        tokenSA
      );
      assert.equal(ssrfProbe.status, 400, 'SSRF loopback endpoint must be rejected');

      // Clean up test unverified storage/D1 keys and confirm strict 503 when syncing without live endpoints
      await api('DELETE', `/api/v1/integrations/TrigisAPI/keys/${trigisKey1.json.id}`, undefined, tokenSA);
      await api('DELETE', `/api/v1/integrations/Cloudflare%20R2/keys/${r2Key.json.id}`, undefined, tokenSA);
      await api('DELETE', `/api/v1/integrations/Cloudflare%20D1/keys/${d1Key.json.id}`, undefined, tokenSA);

      const syncDbNoKeys = await api('POST', '/api/v1/integrations/TrigisAPI/sync-db', {}, tokenSA);
      assert.equal(syncDbNoKeys.status, 503, `Expected strict 503 when syncing DB without cloud keys, got ${syncDbNoKeys.status}`);
      assert.equal(syncDbNoKeys.json.code, 'CLOUD_STORAGE_REQUIRED');

      // Verify Super Admin cross-tenant users, dedicated registrations directory, client form data, documents, and cross-firm /view
      const nonSaReg = await api('GET', '/api/v1/superadmin/registrations', undefined, tokenA);
      assert.equal(nonSaReg.status, 403, 'Non-Super-Admin must not access Super Admin registrations directory');

      const saRegs = await api('GET', '/api/v1/superadmin/registrations', undefined, tokenSA);
      assert.equal(saRegs.status, 200);
      assert.ok(saRegs.json.summary.totalRegistrations >= 2, 'Expected registered firms in registrations ledger');
      const firmBRegRow = saRegs.json.registrations.find((r) => r.firm_id === regB.json.firm.id);
      assert.ok(firmBRegRow, 'Expected Firm B in Super Admin registrations directory');
      assert.equal(firmBRegRow.owner_name, firmBPayload.fullName);
      assert.equal(firmBRegRow.owner_email, firmBPayload.email.toLowerCase());
      assert.equal(firmBRegRow.owner_mobile, firmBPayload.mobile);
      assert.equal(firmBRegRow.password_status, 'Protected (scrypt)');
      assert.equal(firmBRegRow.firm_name, firmBPayload.firmName);
      assert.equal(firmBRegRow.firm_type, firmBPayload.firmType);
      assert.equal(firmBRegRow.city, firmBPayload.city);
      assert.equal(firmBRegRow.gstin, firmBPayload.gstin);
      assert.equal(firmBRegRow.is_paid, false);
      assert.equal(firmBRegRow.billing_status, 'Free Trial');
      assert.equal(firmBRegRow.plan_name, '7-Day Free Trial');
      assert.equal(firmBRegRow.amount_inr, 0);
      assert.equal(firmBRegRow.background_verification_activated, false, 'New registrations must start with background verification off');

      // New user workspace settings must have all background verification checkboxes unchecked
      const firmBSettings = await api('GET', '/api/v1/settings', undefined, tokenBActive);
      assert.equal(firmBSettings.status, 200);
      assert.equal(firmBSettings.json.settings.background_verification_activated, 0);
      assert.equal(firmBSettings.json.settings.auto_verify_background, 0);
      assert.equal(firmBSettings.json.settings.auto_revert_unverified, 0);
      assert.equal(firmBSettings.json.settings.verify_gst, 0);
      assert.equal(firmBSettings.json.settings.verify_itr, 0);
      assert.equal(firmBSettings.json.settings.verify_tds, 0);

      const firmBBlockedToggle = await api('PUT', '/api/v1/settings', { verify_itr: true }, tokenBActive);
      assert.equal(firmBBlockedToggle.status, 403, 'New user enabling verification checkbox without admin activation must receive 403');
      assert.equal(firmBBlockedToggle.json.code, 'ADMIN_ACTIVATION_REQUIRED');

      const nonSaActivateBg = await api(
        'PUT',
        '/api/v1/superadmin/firms/firm_demo_shree/background-verification',
        { activated: true },
        tokenA
      );
      assert.equal(nonSaActivateBg.status, 403, 'Only Super Admin can activate firm background verification');

      const saActivateBg = await api(
        'PUT',
        '/api/v1/superadmin/firms/firm_demo_shree/background-verification',
        { activated: true, enableDefaults: true },
        tokenSA
      );
      assert.equal(saActivateBg.status, 200, `Super Admin activation failed: ${JSON.stringify(saActivateBg.json)}`);
      assert.equal(saActivateBg.json.activated, true);
      assert.equal(saActivateBg.json.settings.background_verification_activated, 1);
      assert.equal(saActivateBg.json.settings.auto_verify_background, 1);

      const saRegsPaid = await api('GET', '/api/v1/superadmin/registrations?plan=paid', undefined, tokenSA);
      assert.equal(saRegsPaid.status, 200);
      assert.ok(!saRegsPaid.json.registrations.some((r) => r.firm_id === regB.json.firm.id), 'Paid filter must exclude Free Trial firm');

      const saUsers = await api('GET', '/api/v1/superadmin/users-data', undefined, tokenSA);
      assert.equal(saUsers.status, 200);
      assert.ok(saUsers.json.summary.totalUsers >= 2, 'Expected multiple users across firms');
      assert.ok(saUsers.json.users.some((u) => u.firm_id === regB.json.firm.id && u.isFreeTier === true && u.email), 'Expected free-tier user email visible to Super Admin');

      const saClients = await api('GET', '/api/v1/superadmin/clients', undefined, tokenSA);
      assert.equal(saClients.status, 200);
      const firmAClientRow = saClients.json.clients.find((c) => c.id === clientId);
      assert.ok(firmAClientRow, 'Expected Firm A client visible in Super Admin cross-tenant directory');
      assert.ok(firmAClientRow.owner_email, 'Expected owner email on Super Admin client record');

      const saDocs = await api('GET', '/api/v1/superadmin/documents', undefined, tokenSA);
      assert.equal(saDocs.status, 200);
      assert.ok(Array.isArray(saDocs.json), 'Expected documents array for Super Admin');

      // 5d. Chrome Extension Sync Token (Super Admin), MV3 ZIP Download, Background Job Queue & Worker Verification (while activated)
      const toggleItrPostActivation = await api('PUT', `/api/v1/tasks/types/${itrAudit.id}`, { require_portal_verification: true }, tokenA);
      assert.equal(toggleItrPostActivation.status, 200, 'Task type portal toggle must succeed once Super Admin activates firm');
      const tokCreate = await api('POST', '/api/v1/extension/tokens', { label: 'E2E Chrome Desk' }, tokenSA);
      assert.equal(tokCreate.status, 201, `Create extension token failed: ${JSON.stringify(tokCreate.json)}`);
      assert.ok(tokCreate.json.rawToken.startsWith('ef_ext_'), 'Expected ef_ext_ sync token prefix');
      const rawExtToken = tokCreate.json.rawToken;

      const testOrigin = 'https://ais-dev-e2e.run.app';
      const zipRes = await fetch(`${BASE}/api/v1/extension/download?origin=${encodeURIComponent(testOrigin)}`, {
        headers: { Authorization: `Bearer ${tokenSA}` },
      });
      assert.equal(zipRes.status, 200, 'Extension ZIP download failed');
      const zipBytes = Buffer.from(await zipRes.arrayBuffer());
      assert.equal(zipBytes[0], 0x50, 'Expected PK ZIP signature');
      assert.equal(zipBytes[1], 0x4b, 'Expected PK ZIP signature');
      const zipLatin = zipBytes.toString('latin1');
      assert.ok(zipLatin.includes('workspace-bridge.js'), 'Expected workspace-bridge.js in Chrome Extension bundle');
      // Inflate ZIP entries to verify config.json & manifest.json exact contents
      const zipEntries = new Map();
      let zOff = 0;
      while (zOff + 30 < zipBytes.length && zipBytes.readUInt32LE(zOff) === 0x04034b50) {
        const zMethod = zipBytes.readUInt16LE(zOff + 8);
        const zCompSize = zipBytes.readUInt32LE(zOff + 18);
        const zNameLen = zipBytes.readUInt16LE(zOff + 26);
        const zExtraLen = zipBytes.readUInt16LE(zOff + 28);
        const zName = zipBytes.subarray(zOff + 30, zOff + 30 + zNameLen).toString('utf8');
        const zStart = zOff + 30 + zNameLen + zExtraLen;
        const zRaw = zipBytes.subarray(zStart, zStart + zCompSize);
        const zOut = zMethod === 8 ? zlib.inflateRawSync(zRaw) : zRaw;
        zipEntries.set(zName, zOut.toString('utf8'));
        zOff = zStart + zCompSize;
      }
      assert.ok(zipEntries.has('workspace-bridge.js'), 'Missing workspace-bridge.js entry in ZIP');
      assert.equal(JSON.parse(zipEntries.get('config.json')).workspaceUrl, testOrigin, 'Expected ?origin= workspace URL in config.json');

      const extTaskCreate = await api(
        'POST',
        '/api/v1/tasks',
        {
          categoryId: itrAudit.category_id,
          taskTypeId: itrAudit.id,
          period: 'AY 2024-25',
          dueDate: '2024-10-31',
          clientIds: [clientId],
        },
        tokenA
      );
      assert.equal(extTaskCreate.status, 201);
      const extTaskId = extTaskCreate.json.createdIds[0];

      const queueRes = await api(
        'POST',
        '/api/v1/extension/jobs',
        { taskIds: [extTaskId], completionDate: '2026-09-01', mode: 'extension' },
        tokenA
      );
      assert.equal(queueRes.status, 201, `Queue job failed: ${JSON.stringify(queueRes.json)}`);
      assert.equal(queueRes.json.queuedJobs.length, 1, 'Expected 1 queued extension job');
      const jobId = queueRes.json.queuedJobs[0].id;

      // Worker ping & claim-next using Firm Sync Token (both Authorization Bearer and X-Easyfirms-Sync-Token headers)
      const workerPingRes = await fetch(`${BASE}/api/v1/extension/worker/ping`, {
        headers: {
          'X-Easyfirms-Sync-Token': rawExtToken,
          'X-Device-Id': 'dev_e2e_desktop',
          'X-Device-Label': 'Chrome (E2E)',
        },
      });
      const workerPing = { status: workerPingRes.status, json: await workerPingRes.json() };
      assert.equal(workerPing.status, 200);
      assert.equal(workerPing.json.ok, true);
      assert.equal(workerPing.json.queuedCount, 1);

      const liveExtStatus = await api('GET', '/api/v1/extension/tokens', undefined, tokenSA);
      assert.equal(liveExtStatus.status, 200);
      assert.equal(liveExtStatus.json.connected, true, 'Expected live extension connected state after worker ping');

      const workerClaim = await api('POST', '/api/v1/extension/worker/claim-next', {}, rawExtToken);
      assert.equal(workerClaim.status, 200);
      assert.equal(workerClaim.json.job.id, jobId);
      assert.equal(workerClaim.json.job.username, 'AABCA9988K');
      assert.equal(workerClaim.json.job.password, 'SecretITR#2026');

      const workerCaptcha = await api(
        'POST',
        `/api/v1/extension/worker/jobs/${jobId}/progress`,
        { status: 'WaitingForCaptcha', stepMessage: 'Waiting for portal CAPTCHA' },
        rawExtToken
      );
      assert.equal(workerCaptcha.status, 200);

      const workerComplete = await api(
        'POST',
        `/api/v1/extension/worker/jobs/${jobId}/complete`,
        {
          filed: true,
          portalFiledDate: '2026-08-15',
          ackNo: '998877665544332',
          extractedTaxId: 'AABCA9988K',
          rawSummary: 'ITR-6 Filed on 15-Aug-2026',
        },
        rawExtToken
      );
      assert.equal(workerComplete.status, 200, `Worker complete failed: ${JSON.stringify(workerComplete.json)}`);
      assert.equal(workerComplete.json.verification.verified, true);
      assert.equal(workerComplete.json.verification.verificationMethod, 'Chrome Extension Sync');

      const verifiedTaskCheck = await api('GET', `/api/v1/tasks/${extTaskId}`, undefined, tokenA);
      assert.equal(verifiedTaskCheck.status, 200);
      assert.equal(verifiedTaskCheck.json.status, 'Completed');
      assert.equal(verifiedTaskCheck.json.portal_verified, 1);
      assert.equal(verifiedTaskCheck.json.portal_verification_method, 'Chrome Extension Sync');

      // Revoke token and verify worker access is immediately rejected
      const tokRevoke = await api('POST', `/api/v1/extension/tokens/${tokCreate.json.id}/revoke`, {}, tokenSA);
      assert.equal(tokRevoke.status, 200);
      const revokedPing = await api('GET', '/api/v1/extension/worker/ping', undefined, rawExtToken);
      assert.equal(revokedPing.status, 401, 'Revoked Sync Token must be rejected');

      // Deactivate background verification back to default-off and verify settings reset cleanly
      const saDeactivateBg = await api(
        'PUT',
        '/api/v1/superadmin/firms/firm_demo_shree/background-verification',
        { activated: false },
        tokenSA
      );
      assert.equal(saDeactivateBg.status, 200);
      assert.equal(saDeactivateBg.json.activated, false);
      assert.equal(saDeactivateBg.json.settings.background_verification_activated, 0);
      assert.equal(saDeactivateBg.json.settings.auto_verify_background, 0);
      assert.equal(saDeactivateBg.json.settings.verify_gst, 0);
      assert.equal(saDeactivateBg.json.settings.verify_itr, 0);

      // Cross-firm check: Firm B cannot cancel Firm A job (and old pre-reset tokenB must be invalidated)
      const oldTokenCheck = await api('GET', '/api/v1/clients', undefined, tokenB);
      assert.equal(oldTokenCheck.status, 401, 'Old session token must be invalidated after password reset');
      const crossCancel = await api('POST', `/api/v1/extension/jobs/${jobId}/cancel`, {}, tokenBActive);
      assert.equal(crossCancel.status, 404, 'SECURITY FAILURE: Firm B accessed Firm A extension job!');

      // Verify Super Admin Password Reset (OTP dispatch mode + direct hash update & session invalidation)
      const saOtpReset = await api('POST', `/api/v1/superadmin/users/${regB.json.user.id}/reset-password`, { mode: 'otp' }, tokenSA);
      assert.equal(saOtpReset.status, 200, `Admin OTP reset failed: ${JSON.stringify(saOtpReset.json)}`);
      assert.ok(saOtpReset.json.sandboxResetCode && saOtpReset.json.sandboxResetCode.length === 6);

      const saDirectReset = await api(
        'POST',
        `/api/v1/superadmin/users/${regB.json.user.id}/reset-password`,
        { mode: 'direct', newPassword: 'AdminReset#2026' },
        tokenSA
      );
      assert.equal(saDirectReset.status, 200, `Admin direct password reset failed: ${JSON.stringify(saDirectReset.json)}`);
      const postAdminResetCheck = await api('GET', '/api/v1/clients', undefined, tokenBActive);
      assert.equal(postAdminResetCheck.status, 401, 'Existing session must be revoked after Super Admin password reset');
      const loginAfterAdminReset = await api('POST', '/api/v1/auth/login', {
        identifier: firmBPayload.email,
        password: 'AdminReset#2026',
      });
      assert.equal(loginAfterAdminReset.status, 200, 'Owner must be able to sign in with admin-reset password');
      tokenBActive = loginAfterAdminReset.json.token;
    }
  } finally {
    // Ephemeral runtime database leaves zero local SQLite files on disk
    assert.equal(fs.existsSync('data/easyfirms.db'), false);
    assert.equal(fs.existsSync('data/easyfirms-free-storage.sqlite3'), false);
  }

  // 10. Server-Injected Per-Route SEO, Sitemap & Robots.txt Verification across CA Landing Pages
  const robotsRes = await fetch(`${BASE}/robots.txt`);
  assert.equal(robotsRes.status, 200);
  const robotsTxt = await robotsRes.text();
  assert.ok(robotsTxt.includes('Disallow: /pms/'), 'robots.txt must disallow internal /pms/ workspace');
  assert.ok(robotsTxt.includes('Sitemap:'), 'robots.txt must declare Sitemap URL');

  const sitemapRes = await fetch(`${BASE}/sitemap.xml`);
  assert.equal(sitemapRes.status, 200);
  const sitemapXml = await sitemapRes.text();
  for (const pubRoute of [
    '/ca-practice-management-software',
    '/gst-compliance-software',
    '/tax-audit-task-management',
    '/ca-firm-billing-software',
    '/pricing',
    '/pms',
  ]) {
    assert.ok(sitemapXml.includes(pubRoute), `sitemap.xml missing route: ${pubRoute}`);
  }
  assert.ok(!sitemapXml.includes('/pms/'), 'sitemap.xml must exclude authenticated /pms/ routes');

  const seoRouteChecks = [
    { path: '/', titleFragment: 'Practice Management Software for Indian CAs', expectRobots: 'index, follow', expectSchema: 'FAQPage' },
    { path: '/ca-practice-management-software', titleFragment: 'CA Practice Management Software', expectRobots: 'index, follow', expectSchema: 'BreadcrumbList' },
    { path: '/gst-compliance-software', titleFragment: 'GST Compliance', expectRobots: 'index, follow', expectSchema: 'BreadcrumbList' },
    { path: '/tax-audit-task-management', titleFragment: 'Tax Audit', expectRobots: 'index, follow', expectSchema: 'BreadcrumbList' },
    { path: '/ca-firm-billing-software', titleFragment: 'CA Firm Billing', expectRobots: 'index, follow', expectSchema: 'BreadcrumbList' },
    { path: '/pricing', titleFragment: 'Pricing', expectRobots: 'index, follow', expectSchema: 'Product' },
    { path: '/pms/dashboard', titleFragment: 'EASYFIRMS', expectRobots: 'noindex, nofollow', expectSchema: '' },
  ];

  for (const chk of seoRouteChecks) {
    const htmlRes = await fetch(`${BASE}${chk.path}`);
    assert.equal(htmlRes.status, 200, `Expected HTTP 200 for ${chk.path}`);
    const html = await htmlRes.text();
    assert.ok(html.includes(chk.titleFragment), `Expected server-injected title fragment "${chk.titleFragment}" on ${chk.path}`);
    assert.ok(html.includes(`<meta name="robots" content="${chk.expectRobots}`), `Expected robots "${chk.expectRobots}" on ${chk.path}`);
    assert.ok(html.includes(`<link rel="canonical"`), `Expected canonical tag on ${chk.path}`);
    assert.ok(html.includes('property="og:title"'), `Expected og:title on ${chk.path}`);
    if (chk.expectSchema) {
      assert.ok(html.includes('application/ld+json'), `Expected JSON-LD structured data on ${chk.path}`);
      assert.ok(html.includes(chk.expectSchema), `Expected ${chk.expectSchema} JSON-LD schema on ${chk.path}`);
    }
  }

  // 11. EASYFIRMS Books Double-Entry Accounting Suite + Multi-Tenant Isolation
  const orgName = `Shree Books E2E ${Date.now().toString().slice(-4)}`;
  const bkOrgRes = await api(
    'POST',
    '/api/v1/books/organisations',
    {
      name: orgName,
      gstRegistered: false,
      address: 'Beed, Maharashtra',
      stateName: 'Maharashtra',
      firstFinancialYear: '2025-26',
      dealsIn: 'Both',
      pmsClientId: clientId,
    },
    tokenA
  );
  assert.equal(bkOrgRes.status, 201, `Books org creation failed: ${JSON.stringify(bkOrgRes.json)}`);
  const bkOrgId = bkOrgRes.json.id;

  const bkDupRes = await api(
    'POST',
    '/api/v1/books/organisations',
    { name: orgName, gstRegistered: false, firstFinancialYear: '2025-26', dealsIn: 'Services' },
    tokenA
  );
  assert.equal(bkDupRes.status, 409, 'Duplicate Books organisation name must return 409');

  // Create Debtor & Bank accounts + Item
  const debtorRes = await api(
    'POST',
    `/api/v1/books/${bkOrgId}/accounts`,
    { name: 'Acme Distributors', nature: 'Debtors', openingBalance: 0, openingBalanceType: 'Debit', email: 'ar@acme.in', stateName: 'Maharashtra' },
    tokenA
  );
  assert.equal(debtorRes.status, 201);
  const cgstAccRes = await api(
    'POST',
    `/api/v1/books/${bkOrgId}/accounts`,
    { name: 'Output CGST 9%', nature: 'GST', openingBalance: 0, openingBalanceType: 'Credit' },
    tokenA
  );
  assert.equal(cgstAccRes.status, 201);
  const sgstAccRes = await api(
    'POST',
    `/api/v1/books/${bkOrgId}/accounts`,
    { name: 'Output SGST 9%', nature: 'GST', openingBalance: 0, openingBalanceType: 'Credit' },
    tokenA
  );
  assert.equal(sgstAccRes.status, 201);
  const bkItemRes = await api(
    'POST',
    `/api/v1/books/${bkOrgId}/items`,
    {
      name: 'Audit Retainer Unit',
      itemType: 'Goods',
      uom: 'UNITS (UNT)',
      openingQty: 10,
      openingAmount: 5000,
      salePrice: 1000,
      purchasePrice: 500,
      gstRate: 18,
      hsnSac: '998314',
    },
    tokenA
  );
  assert.equal(bkItemRes.status, 201);

  // Create Sales Invoice: 2 units @ 1000 = 2000 + CGST 180 + SGST 180 = 2360
  const salesInvRes = await api(
    'POST',
    `/api/v1/books/${bkOrgId}/vouchers`,
    {
      voucherType: 'sales_invoice',
      financialYear: '2025-26',
      voucherDate: '2025-07-15',
      voucherNumber: 'INV-101',
      partyAccountId: debtorRes.json.id,
      partyName: 'Acme Distributors',
      itemLines: [
        { itemId: bkItemRes.json.id, itemName: 'Audit Retainer Unit', qty: 2, price: 1000, gstRate: 18, amount: 2000 },
      ],
      accountLines: [
        { accountId: cgstAccRes.json.id, accountName: 'Output CGST 9%', description: 'CGST 9%', amount: 180 },
        { accountId: sgstAccRes.json.id, accountName: 'Output SGST 9%', description: 'SGST 9%', amount: 180 },
      ],
    },
    tokenA
  );
  assert.equal(salesInvRes.status, 201, `Books sales invoice failed: ${JSON.stringify(salesInvRes.json)}`);
  assert.equal(salesInvRes.json.total_amount, 2360);

  // Verify Closing Stock decremented from 10 to 8
  const stockRes = await api('GET', `/api/v1/books/${bkOrgId}/closing-stock?fy=2025-26`, undefined, tokenA);
  assert.equal(stockRes.status, 200);
  const stockRow = stockRes.json.rows.find((r) => r.itemId === bkItemRes.json.id);
  assert.equal(stockRow?.closingQty, 8, 'Expected Closing Stock qty to reduce from 10 to 8 after Sales Invoice');

  // Verify Balance Sheet balances (totalAssets === totalLiabilities)
  const bsRes = await api('GET', `/api/v1/books/${bkOrgId}/reports/balance-sheet?fy=2025-26`, undefined, tokenA);
  assert.equal(bsRes.status, 200);
  assert.ok(Math.abs(bsRes.json.totalAssets - bsRes.json.totalLiabilities) < 0.02, 'Balance Sheet must reconcile');

  // Verify Sales By Month report & Voucher PDF download
  const sbmRes = await api('GET', `/api/v1/books/${bkOrgId}/reports/sales-by-month?fy=2025-26&period=monthly`, undefined, tokenA);
  assert.equal(sbmRes.status, 200);
  const julRow = sbmRes.json.rows.find((r) => r.label === 'Jul 25');
  assert.equal(julRow?.sTaxable, 2000);
  assert.equal(julRow?.sCgst, 180);
  assert.equal(julRow?.sSgst, 180);

  const pdfRes = await fetch(`${BASE}/api/v1/books/${bkOrgId}/vouchers/${salesInvRes.json.id}/pdf`, {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(pdfRes.status, 200);
  const pdfHead = Buffer.from(await pdfRes.arrayBuffer()).subarray(0, 4).toString('utf8');
  assert.equal(pdfHead, '%PDF', 'Books Voucher PDF must start with %PDF signature');

  // Soft delete & Restore check
  const delV = await api('DELETE', `/api/v1/books/${bkOrgId}/vouchers/${salesInvRes.json.id}`, undefined, tokenA);
  assert.equal(delV.status, 200);
  const restV = await api('POST', `/api/v1/books/${bkOrgId}/vouchers/${salesInvRes.json.id}/restore`, {}, tokenA);
  assert.equal(restV.status, 200);

  // Lock Period enforcement check
  const setLock = await api('PUT', `/api/v1/books/${bkOrgId}/settings`, { lockPeriodDate: '2025-07-01' }, tokenA);
  assert.equal(setLock.status, 200);
  const lockedCreate = await api(
    'POST',
    `/api/v1/books/${bkOrgId}/vouchers`,
    {
      voucherType: 'sales_invoice',
      voucherDate: '2025-06-15',
      partyAccountId: debtorRes.json.id,
      itemLines: [{ itemId: bkItemRes.json.id, itemName: 'Audit Retainer Unit', qty: 1, price: 1000, amount: 1000 }],
    },
    tokenA
  );
  assert.equal(lockedCreate.status, 400, 'Voucher inside Lock Period must be rejected');

  // Cross-firm Books isolation check
  const crossBooksOrg = await api('GET', `/api/v1/books/${bkOrgId}/dashboard?fy=2025-26`, undefined, tokenBActive);
  assert.equal(crossBooksOrg.status, 404, 'SECURITY FAILURE: Firm B accessed Firm A Books organisation!');

  // Verify ProductRail removes Websites tab
  const productRailSrc = fs.readFileSync('src/components/layout/ProductRail.tsx', 'utf8');
  assert.ok(!productRailSrc.includes('Websites'), 'ProductRail must not include removed Websites tab');
  assert.equal(fs.existsSync('data/easyfirms-books.db'), false, 'Books SQLite must stay zero-local-disk');

  // 12. Split-Origin CORS Security & InfinityFree / Render Artifacts
  const evilPreflight = await fetch(`${BASE}/api/v1/auth/me`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://untrusted-domain.example', 'Access-Control-Request-Method': 'GET' },
  });
  assert.equal(evilPreflight.status, 403, 'Untrusted origin preflight must be blocked with 403');
  assert.equal(evilPreflight.headers.get('access-control-allow-origin'), null, 'Must never reflect or wildcard untrusted origin');

  const allowedPreflight = await fetch(`${BASE}/api/v1/auth/me`, {
    method: 'OPTIONS',
    headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST' },
  });
  assert.equal(allowedPreflight.status, 204, 'Permitted origin preflight must succeed with 204');
  assert.equal(allowedPreflight.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  assert.equal(allowedPreflight.headers.get('access-control-allow-credentials'), 'true');
  const exposedHdrs = (allowedPreflight.headers.get('access-control-expose-headers') || '').toLowerCase();
  assert.ok(exposedHdrs.includes('x-session-expires-at') && exposedHdrs.includes('content-disposition'));

  const htaccessSrc = fs.readFileSync('public/.htaccess', 'utf8');
  assert.ok(htaccessSrc.includes('RewriteRule ^ index.html [L]'), 'public/.htaccess must route SPA paths to index.html');
  const renderYamlSrc = fs.readFileSync('render.yaml', 'utf8');
  assert.ok(renderYamlSrc.includes('https://easyfirm.rf.gd') && renderYamlSrc.includes('/api/health'));
  const railwayJsonSrc = JSON.parse(fs.readFileSync('railway.json', 'utf8'));
  assert.equal(railwayJsonSrc.deploy.healthcheckPath, '/api/health');
  const ghWorkflowSrc = fs.readFileSync('.github/workflows/build-infinityfree.yml', 'utf8');
  assert.ok(ghWorkflowSrc.includes('https://easyfirms-production.up.railway.app'));

  console.log('ALL E2E + ZERO-LOCAL CLOUD + MULTI-TENANT + SEO + BOOKS + SPLIT DEPLOY ASSERTIONS PASSED!');
}

run().catch((err) => {
  console.error('E2E TEST FAILED:', err);
  process.exit(1);
});
