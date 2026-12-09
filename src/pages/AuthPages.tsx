import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/SharedUI';
import { BrandLogo } from '../components/ui/BrandLogo';

function getSafeInternalRedirect(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('://')) return null;
  return trimmed;
}

export function LoginPage() {
  const { login, claimSuperAdmin } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTarget = getSafeInternalRedirect(searchParams.get('redirect'));
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [superAdminMode, setSuperAdminMode] = useState(false);
  const [superAdminConfigured, setSuperAdminConfigured] = useState<boolean>(true);
  const [claimPassword, setClaimPassword] = useState('');
  const [claimConfirm, setClaimConfirm] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [resetOtp, setResetOtp] = useState('');
  const [sandboxResetCode, setSandboxResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');

  React.useEffect(() => {
    api
      .get('/auth/superadmin-status')
      .then((res) => {
        if (typeof res?.configured === 'boolean') {
          setSuperAdminConfigured(res.configured);
        }
      })
      .catch(() => {});
  }, []);

  const isTypingSuperAdmin = identifier.trim().toLowerCase() === 'admin@easyfirms.in';
  const showSuperAdminClaim = (superAdminMode || isTypingSuperAdmin) && !superAdminConfigured;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termsAccepted) {
      notify("Please agree to EasyFirms' Terms & Conditions and Privacy Policy to continue.", 'error');
      return;
    }
    setLoading(true);
    try {
      const targetId = superAdminMode ? 'admin@easyfirms.in' : identifier;
      const result = await login(targetId, password, termsAccepted);
      notify(result.isSuperAdmin ? 'Signed in as Platform Super Admin' : 'Signed in successfully');
      navigate(redirectTarget || (result.isSuperAdmin ? '/account/integrations' : '/pms/dashboard'));
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : 'Sign in failed';
      if (msg.toLowerCase().includes('not yet configured') || err?.code === 'SUPERADMIN_NOT_CLAIMED') {
        setSuperAdminConfigured(false);
        setSuperAdminMode(true);
        notify('Set your initial Super Admin password below to continue.');
      } else {
        notify(msg, 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleClaimSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termsAccepted) {
      notify("Please agree to EasyFirms' Terms & Conditions and Privacy Policy to continue.", 'error');
      return;
    }
    if (claimPassword.length < 8) {
      notify('Super Admin password must be at least 8 characters.', 'error');
      return;
    }
    if (claimPassword !== claimConfirm) {
      notify('Passwords do not match.', 'error');
      return;
    }
    setLoading(true);
    try {
      await claimSuperAdmin(claimPassword);
      setSuperAdminConfigured(true);
      notify('Super Admin password saved and signed in.');
      navigate('/account/integrations');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Super Admin setup failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post('/auth/forgot-password', { email: resetEmail });
      setResetSent(true);
      setSandboxResetCode(res.sandboxResetCode || '');
      notify(res.message);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post('/auth/reset-password', { email: resetEmail, otp: resetOtp.trim(), newPassword });
      notify('Password updated. You can now sign in.');
      setForgotMode(false);
      setResetSent(false);
      setResetOtp('');
      setSandboxResetCode('');
      setNewPassword('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reset failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6FA] dark:bg-slate-950 flex flex-col justify-center items-center px-4 py-12">
      <Link to="/" className="mb-6">
        <BrandLogo variant="auth" />
      </Link>

      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 shadow-sm">
        {!forgotMode ? (
          <>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg mb-5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSuperAdminMode(false)}
                className={`py-1.5 rounded-md transition-colors ${
                  !superAdminMode
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Practice Login
              </button>
              <button
                type="button"
                onClick={() => setSuperAdminMode(true)}
                className={`py-1.5 rounded-md transition-colors inline-flex items-center justify-center gap-1.5 ${
                  superAdminMode
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" /> Super Admin
              </button>
            </div>

            {showSuperAdminClaim ? (
              <>
                <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Set Up Super Admin Password
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  First-time setup for <strong className="font-mono text-slate-800 dark:text-slate-200">admin@easyfirms.in</strong>. This password unlocks Account Settings, Cloud Database &amp; Storage, API Keys, and Billing.
                </p>

                <form onSubmit={handleClaimSuperAdmin} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Super Admin Email</label>
                    <input
                      readOnly
                      value="admin@easyfirms.in"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800/50 font-mono text-slate-700 dark:text-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Choose Password (min 8 chars) *</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={claimPassword}
                      onChange={(e) => setClaimPassword(e.target.value)}
                      placeholder="Set your Super Admin password"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Confirm Password *</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={claimConfirm}
                      onChange={(e) => setClaimConfirm(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                    />
                  </div>
                  <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      required
                      checked={termsAccepted}
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-blue-700 shrink-0"
                    />
                    <span className="leading-snug">
                      I agree to EasyFirms&apos;{' '}
                      <Link to="/terms" target="_blank" rel="noopener noreferrer" className="text-blue-700 dark:text-blue-400 font-semibold hover:underline">
                        Terms &amp; Conditions
                      </Link>{' '}
                      and{' '}
                      <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="text-blue-700 dark:text-blue-400 font-semibold hover:underline">
                        Privacy Policy
                      </Link>
                      .
                    </span>
                  </label>
                  <button
                    disabled={loading}
                    className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors"
                  >
                    {loading ? 'Securing Super Admin...' : 'Save Password & Open Super Admin'}
                  </button>
                </form>
              </>
            ) : (
              <>
                <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {superAdminMode ? 'Platform Super Admin Sign In' : 'Sign in to your firm workspace'}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {superAdminMode
                    ? 'Sign in with admin@easyfirms.in to manage cloud storage, multi-key integrations, and firm billing.'
                    : 'Enter your registered email or mobile number and password.'}
                </p>

                <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {superAdminMode ? 'Super Admin Email' : 'Email or Mobile'}
                    </label>
                    <input
                      required
                      readOnly={superAdminMode}
                      value={superAdminMode ? 'admin@easyfirms.in' : identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="partner@firm.in or 9822409887"
                      className={`w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-lg ${
                        superAdminMode ? 'bg-slate-50 dark:bg-slate-800/50 font-mono' : 'bg-transparent'
                      }`}
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Password</label>
                      {!superAdminMode && (
                        <button type="button" onClick={() => setForgotMode(true)} className="text-xs text-blue-600 hover:underline">
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                    />
                  </div>
                  <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      required
                      checked={termsAccepted}
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-blue-700 shrink-0"
                    />
                    <span className="leading-snug">
                      I agree to EasyFirms&apos;{' '}
                      <Link to="/terms" target="_blank" rel="noopener noreferrer" className="text-blue-700 dark:text-blue-400 font-semibold hover:underline">
                        Terms &amp; Conditions
                      </Link>{' '}
                      and{' '}
                      <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="text-blue-700 dark:text-blue-400 font-semibold hover:underline">
                        Privacy Policy
                      </Link>
                      .
                    </span>
                  </label>

                  <button
                    disabled={loading}
                    className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors"
                  >
                    {loading ? 'Signing in...' : superAdminMode ? 'Sign In as Super Admin' : 'Sign In'}
                  </button>
                </form>

                {!superAdminMode && (
                  <p className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                    New practice?{' '}
                    <Link
                      to={redirectTarget ? `/register?redirect=${encodeURIComponent(redirectTarget)}` : '/register'}
                      className="text-blue-700 dark:text-blue-400 font-semibold hover:underline"
                    >
                      Create firm workspace
                    </Link>
                  </p>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <h2 className="font-display text-lg font-bold">Reset Password via Email OTP</h2>
            <p className="text-xs text-slate-500 mt-1">Request a 6-digit verification code sent to your registered email via Brevo.</p>
            <form onSubmit={resetSent ? handleReset : handleForgot} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Registered Email</label>
                <input
                  type="email"
                  required
                  readOnly={resetSent}
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                />
              </div>
              {resetSent && (
                <>
                  {sandboxResetCode && (
                    <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-900 text-xs text-blue-800 dark:text-blue-200">
                      Preview Mode OTP (configure Brevo API or SMTP credentials for live emails):{' '}
                      <strong className="font-mono-tabular tracking-widest">{sandboxResetCode}</strong>
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-medium mb-1">6-Digit OTP Code</label>
                    <input
                      required
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      value={resetOtp}
                      onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="w-full px-3 py-2.5 text-center text-base font-mono-tabular tracking-[0.35em] border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">New Password</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                    />
                  </div>
                </>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setForgotMode(false);
                    setResetSent(false);
                    setResetOtp('');
                    setSandboxResetCode('');
                  }}
                  className="px-4 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg whitespace-nowrap shrink-0"
                >
                  Back
                </button>
                <button disabled={loading} className="flex-1 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg disabled:opacity-60">
                  {loading ? 'Please wait...' : resetSent ? 'Verify OTP & Update Password' : 'Send OTP Code'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { requestRegisterOtp, resendRegisterOtp, verifyRegisterOtp } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTarget = getSafeInternalRedirect(searchParams.get('redirect'));
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [step, setStep] = useState<'details' | 'otp'>('details');
  const [verificationId, setVerificationId] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [deliveryMode, setDeliveryMode] = useState<'brevo' | 'sandbox'>('brevo');
  const [deliveryProvider, setDeliveryProvider] = useState<string>('Brevo');
  const [sandboxOtp, setSandboxOtp] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    mobile: '',
    password: '',
    firmName: '',
    firmType: 'Chartered Accountants',
    city: '',
    gstin: '',
    pan: '',
  });
  const [dpdpCoreAccepted, setDpdpCoreAccepted] = useState(false);
  const [dpdpMarketingAccepted, setDpdpMarketingAccepted] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dpdpCoreAccepted) {
      notify("Please agree to EasyFirms' Terms & Conditions and Privacy Policy to continue.", 'error');
      return;
    }
    setLoading(true);
    try {
      const res = await requestRegisterOtp({
        ...form,
        dpdpConsents: {
          coreWorkspace: true,
          marketingUpdates: dpdpMarketingAccepted,
          noticeVersion: '2025.1',
        },
      });
      setVerificationId(res.verificationId);
      setMaskedEmail(res.maskedEmail);
      setDeliveryMode(res.deliveryMode);
      setDeliveryProvider(res.deliveryProvider || 'Brevo');
      setSandboxOtp(res.sandboxOtp || '');
      setOtpInput('');
      setCooldown(res.resendAfterSeconds || 45);
      setStep('otp');
      notify(res.message);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to send verification OTP', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otpInput.trim())) {
      notify('Enter the 6-digit OTP code from your email.', 'error');
      return;
    }
    setLoading(true);
    try {
      await verifyRegisterOtp({
        verificationId,
        email: form.email,
        otp: otpInput.trim(),
      });
      notify('Email verified & firm workspace created! Add your employees or skip to open your dashboard.');
      navigate(
        redirectTarget
          ? `/onboarding/employees?redirect=${encodeURIComponent(redirectTarget)}`
          : '/onboarding/employees'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'OTP verification failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setResending(true);
    try {
      const res = await resendRegisterOtp({ verificationId, email: form.email });
      setVerificationId(res.verificationId);
      setMaskedEmail(res.maskedEmail);
      setDeliveryMode(res.deliveryMode);
      setDeliveryProvider(res.deliveryProvider || 'Brevo');
      setSandboxOtp(res.sandboxOtp || '');
      setCooldown(res.resendAfterSeconds || 45);
      notify(res.message);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to resend OTP', 'error');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6FA] dark:bg-slate-950 flex flex-col justify-center items-center px-4 py-10">
      <Link to="/" className="mb-6">
        <BrandLogo variant="auth" />
      </Link>

      <div className={`w-full ${step === 'otp' ? 'max-w-md' : 'max-w-2xl'} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 shadow-sm transition-all`}>
        {step === 'details' ? (
          <>
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">Create your firm workspace</h1>
                <p className="text-xs text-slate-500 mt-1">Includes a 7-day full-feature trial with 2 GB free storage and Brevo email OTP security.</p>
              </div>
              <div className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1.5 shrink-0">
                <ShieldCheck className="w-4 h-4" /> 2 GB Free Trial
              </div>
            </div>

            <form onSubmit={handleRequestOtp} className="mt-6 grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">Owner Full Name *</label>
                <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="CA Rajesh Kulkarni" className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Work Email *</label>
                <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="rajesh@kulkarnica.in" className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Mobile Number *</label>
                <input required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} placeholder="9820011223" className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Password *</label>
                <input type="password" required minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Min 6 characters" className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Firm Name *</label>
                <input required value={form.firmName} onChange={(e) => setForm({ ...form, firmName: e.target.value })} placeholder="Kulkarni & Associates" className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Practice Type</label>
                <select value={form.firmType} onChange={(e) => setForm({ ...form, firmType: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900">
                  <option>Chartered Accountants</option>
                  <option>Company Secretaries</option>
                  <option>Tax Practitioners / Advocates</option>
                  <option>Cost Accountants (CMA)</option>
                  <option>Accounting & Advisory Firm</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">City</label>
                <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Mumbai" className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Firm GSTIN (Optional)</label>
                <input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} placeholder="27AABCK1234A1Z5" className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent font-mono-tabular" />
              </div>

              <div className="sm:col-span-2 space-y-2.5 pt-1 text-xs text-slate-600 dark:text-slate-300">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={dpdpCoreAccepted}
                    onChange={(e) => setDpdpCoreAccepted(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-blue-700 shrink-0"
                  />
                  <span className="leading-snug">
                    I agree to EasyFirms&apos;{' '}
                    <Link to="/terms" target="_blank" rel="noopener noreferrer" className="text-blue-700 dark:text-blue-400 font-semibold hover:underline">
                      Terms &amp; Conditions
                    </Link>{' '}
                    and{' '}
                    <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="text-blue-700 dark:text-blue-400 font-semibold hover:underline">
                      Privacy Policy
                    </Link>
                    .
                  </span>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dpdpMarketingAccepted}
                    onChange={(e) => setDpdpMarketingAccepted(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-blue-700 shrink-0"
                  />
                  <span>
                    <strong>Optional Compliance Alerts:</strong> Send me GST/Income Tax deadline circulars and release updates (withdrawable anytime in Privacy Center).
                  </span>
                </label>
              </div>

              <div className="sm:col-span-2 pt-2">
                <button
                  disabled={loading}
                  className="w-full py-3 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {loading ? 'Sending Verification OTP...' : 'Send Email OTP & Continue'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          </>
        ) : (
          <>
            <div className="flex items-start gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">Verify your work email</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Enter the 6-digit OTP sent {deliveryMode === 'brevo' ? `via ${deliveryProvider} ` : ''}to{' '}
                  <strong className="font-mono-tabular text-slate-800 dark:text-slate-200">{maskedEmail || form.email}</strong> before activating{' '}
                  <strong>{form.firmName}</strong>.
                </p>
              </div>
            </div>

            {sandboxOtp && (
              <div className="mt-4 p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 text-xs text-blue-900 dark:text-blue-200 space-y-1">
                <div className="font-semibold">Preview Sandbox OTP (No Brevo API or SMTP Credentials Configured Yet)</div>
                <div>
                  Use verification code:{' '}
                  <strong className="font-mono-tabular text-sm tracking-[0.2em] select-all">{sandboxOtp}</strong>
                </div>
              </div>
            )}

            <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  6-Digit Verification Code *
                </label>
                <input
                  autoFocus
                  required
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full px-4 py-3 text-center text-2xl font-bold font-mono-tabular tracking-[0.4em] border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
                <p className="text-[11px] text-slate-500 mt-1.5 text-center">
                  Code expires in 10 minutes · Maximum 5 verification attempts
                </p>
              </div>

              <button
                disabled={loading || otpInput.length !== 6}
                className="w-full py-3 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading ? 'Activating Workspace...' : 'Verify Email & Activate Workspace'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
              <button
                type="button"
                onClick={() => setStep('details')}
                className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-blue-700 font-medium whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Edit Email / Details
              </button>
              <button
                type="button"
                disabled={cooldown > 0 || resending}
                onClick={handleResend}
                className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-400 font-semibold disabled:text-slate-400 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                {cooldown > 0 ? `Resend in ${cooldown}s` : resending ? 'Sending...' : 'Resend OTP'}
              </button>
            </div>
          </>
        )}

        <p className="mt-5 text-center text-xs text-slate-500">
          Already registered?{' '}
          <Link
            to={redirectTarget ? `/login?redirect=${encodeURIComponent(redirectTarget)}` : '/login'}
            className="text-blue-700 dark:text-blue-400 font-semibold hover:underline"
          >
            Sign in to workspace
          </Link>
        </p>
      </div>
    </div>
  );
}
