import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  IndianRupee,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { api, formatINR } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { BrandLogo } from '../components/ui/BrandLogo';
import { LoadingSpinner, useToast } from '../components/ui/SharedUI';

interface PlanCatalogItem {
  code: string;
  name: string;
  subtitle: string;
  priceInr: number;
  storageMb: number;
}

const FALLBACK_PLANS: PlanCatalogItem[] = [
  {
    code: 'starter_annual',
    name: 'Starter Practice',
    subtitle: 'Up to 5 Users · 500 Clients · 3 GB Storage',
    priceInr: 4999,
    storageMb: 3072,
  },
  {
    code: 'growth_annual',
    name: 'Growth Firm',
    subtitle: 'Up to 15 Users · 1,000 Clients · 10 GB Storage',
    priceInr: 10999,
    storageMb: 10240,
  },
  {
    code: 'enterprise_annual',
    name: 'Scale Practice',
    subtitle: 'Unlimited Users · 3,000 Clients · 30 GB Storage',
    priceInr: 19999,
    storageMb: 30720,
  },
];

interface FamGatewayOrder {
  orderId: string;
  gatewayOrderId: string;
  amountInr: number;
  baseAmountInr?: number;
  amountPaise: number;
  currency: string;
  planCode: string;
  planName: string;
  extraStorageGb: number;
  checkoutUrl: string;
  qrImageUrl?: string;
  upiIntentUrl: string;
  merchantVpa?: string;
  directVpaMode?: boolean;
  sandbox: boolean;
}

export default function CheckoutPage() {
  const { user, firm, role, isSuperAdmin, loading: authLoading, refreshMe } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const planParam = searchParams.get('plan') || '';
  const extraGbParam = Math.max(0, Math.floor(Number(searchParams.get('extraStorageGb') || 0) || 0));
  const selectedPlanCode = useMemo(() => {
    if (extraGbParam > 0 && !planParam) return '';
    if (FALLBACK_PLANS.some((p) => p.code === planParam)) return planParam;
    return 'growth_annual';
  }, [planParam, extraGbParam]);

  const [plans, setPlans] = useState<PlanCatalogItem[]>(FALLBACK_PLANS);
  const [order, setOrder] = useState<FamGatewayOrder | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrImageFailed, setQrImageFailed] = useState(false);
  const [copiedVpa, setCopiedVpa] = useState(false);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [utrInput, setUtrInput] = useState('');
  const [paidInfo, setPaidInfo] = useState<{ orderId: string; paymentId: string } | null>(null);
  const [pendingInfo, setPendingInfo] = useState<{ orderId: string; paymentId: string; message: string } | null>(null);
  const [rejectedMsg, setRejectedMsg] = useState('');
  const redirectTimerRef = useRef<number | null>(null);

  const canManageBilling = Boolean(isSuperAdmin || role === 'Admin');

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  // Load canonical plan catalog when authorized
  useEffect(() => {
    if (!user || !canManageBilling) return;
    api
      .get('/billing')
      .then((res) => {
        if (Array.isArray(res?.plans) && res.plans.length > 0) {
          setPlans(res.plans);
        }
      })
      .catch(() => {});
  }, [user?.id, canManageBilling]);

  // Create FamGateway order whenever selected plan / extra storage changes
  const createOrder = async (targetPlanCode: string, targetExtraGb: number) => {
    setCreatingOrder(true);
    setOrderError('');
    setPaidInfo(null);
    setPendingInfo(null);
    setRejectedMsg('');
    setQrImageFailed(false);
    setCopiedVpa(false);
    try {
      const res = (await api.post('/billing/famgateway/create-order', {
        planCode: targetPlanCode || undefined,
        extraStorageGb: targetExtraGb,
      })) as FamGatewayOrder;
      setOrder(res);
      if (res.upiIntentUrl) {
        const dataUrl = await QRCode.toDataURL(res.upiIntentUrl, {
          width: 256,
          margin: 3,
          errorCorrectionLevel: 'M',
          color: { dark: '#0F172A', light: '#FFFFFF' },
        });
        setQrDataUrl(dataUrl);
      } else {
        setQrDataUrl('');
      }
    } catch (err) {
      setOrderError(err instanceof Error ? err.message : 'Unable to initialize FamGateway order');
      setOrder(null);
      setQrDataUrl('');
    } finally {
      setCreatingOrder(false);
    }
  };

  const copyMerchantVpa = async (vpa: string) => {
    if (!vpa) return;
    try {
      await navigator.clipboard.writeText(vpa);
      setCopiedVpa(true);
      notify(`Copied UPI ID: ${vpa}`);
      window.setTimeout(() => setCopiedVpa(false), 2000);
      return;
    } catch {
      // Fallback for restricted iframe environments
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = vpa;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) {
        setCopiedVpa(true);
        notify(`Copied UPI ID: ${vpa}`);
        window.setTimeout(() => setCopiedVpa(false), 2000);
        return;
      }
    } catch {
      // fall through
    }
    notify(`UPI ID: ${vpa}`);
  };

  useEffect(() => {
    if (!user || !canManageBilling) return;
    createOrder(selectedPlanCode, extraGbParam);
  }, [user?.id, canManageBilling, selectedPlanCode, extraGbParam]);

  const handlePaymentSuccess = async (orderId: string, paymentId: string) => {
    setPaidInfo({ orderId, paymentId });
    await refreshMe();
    notify('FamGateway payment confirmed! Redirecting to your PMS Dashboard...');
    redirectTimerRef.current = window.setTimeout(() => {
      navigate('/pms/dashboard', { replace: true });
    }, 1400);
  };

  // Poll FamGateway payment status every 4 seconds while awaiting UPI confirmation
  useEffect(() => {
    if (!order || paidInfo || !canManageBilling) return;
    const interval = window.setInterval(async () => {
      try {
        const st = await api.get(`/billing/famgateway/status/${encodeURIComponent(order.orderId)}`);
        if (st?.status === 'Paid') {
          window.clearInterval(interval);
          setPendingInfo(null);
          handlePaymentSuccess(st.orderId, st.paymentId || 'fg_confirmed');
        } else if (st?.status === 'Pending Verification') {
          setPendingInfo({
            orderId: st.orderId,
            paymentId: st.utr || st.paymentId || utrInput.trim(),
            message: 'UTR recorded and awaiting Super Admin bank reconciliation.',
          });
        } else if (st?.status === 'Rejected') {
          window.clearInterval(interval);
          setPendingInfo(null);
          setRejectedMsg(st.verificationNote || 'The submitted UTR could not be matched to a bank credit.');
        }
      } catch {
        // ignore transient poll failure
      }
    }, 4000);
    return () => window.clearInterval(interval);
  }, [order?.orderId, paidInfo, canManageBilling]);

  const handleVerifyOrComplete = async () => {
    if (!order) return;
    setVerifying(true);
    setRejectedMsg('');
    try {
      const res = await api.post('/billing/famgateway/verify', {
        orderId: order.orderId,
        utr: utrInput.trim() || undefined,
      });
      if (res?.status === 'Paid') {
        setPendingInfo(null);
        await handlePaymentSuccess(res.orderId || order.orderId, res.paymentId || 'fg_paid');
      } else if (res?.status === 'Pending Verification') {
        setPendingInfo({
          orderId: res.orderId || order.orderId,
          paymentId: res.paymentId || utrInput.trim(),
          message:
            res.message ||
            'UTR submitted securely and queued for Super Admin bank verification before plan activation.',
        });
        notify('UTR submitted! Pending Super Admin bank verification.');
      } else if (res?.status === 'Rejected') {
        setRejectedMsg(res.message || 'UTR verification was rejected.');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Payment confirmation failed', 'error');
    } finally {
      setVerifying(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6FA] dark:bg-slate-950">
        <LoadingSpinner label="Preparing FamGateway checkout..." />
      </div>
    );
  }

  if (!user) {
    const target = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(target)}`} replace />;
  }

  if (!canManageBilling) {
    return (
      <div className="min-h-screen bg-[#F4F6FA] dark:bg-slate-950 flex flex-col items-center justify-center px-6 py-12">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 text-center space-y-4">
          <ShieldCheck className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Firm Admin Access Required
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Only the Practice Owner (Firm Admin) or Super Admin can complete FamGateway subscription purchases for{' '}
            <strong>{firm?.name}</strong>.
          </p>
          <Link
            to="/pms/dashboard"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
          >
            Return to PMS Dashboard <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  const activePlanObj = plans.find((p) => p.code === selectedPlanCode);
  const payableAmount = (activePlanObj ? activePlanObj.priceInr : 0) + extraGbParam * 59;

  return (
    <div className="min-h-screen bg-[#F4F6FA] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="shrink-0">
            <BrandLogo variant="navbar" />
          </Link>
          <div className="flex items-center gap-4 text-xs">
            <span className="hidden sm:inline text-slate-500 dark:text-slate-400">
              Practice: <strong className="text-slate-800 dark:text-slate-200">{firm?.name}</strong>
            </span>
            <Link
              to="/pricing"
              className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300 hover:text-blue-700 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Pricing
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-10">
        <div className="mb-6">
          <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
            FAMGATEWAY SECURE UPI CHECKOUT
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1">
            Complete your EASYFIRMS subscription
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
            Instant UPI activation with zero GST surcharge. You will be redirected automatically to your PMS Dashboard after payment.
          </p>
        </div>

        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left: Plan Selector & Order Summary */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
            <div>
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
                Select Annual Plan
              </div>
              <div className="space-y-2">
                {plans.map((p) => {
                  const selected = selectedPlanCode === p.code && extraGbParam === 0;
                  return (
                    <button
                      key={p.code}
                      type="button"
                      disabled={Boolean(paidInfo)}
                      onClick={() => setSearchParams({ plan: p.code })}
                      className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                        selected
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">{p.name}</span>
                        <span className="font-mono-tabular text-sm font-bold text-blue-700 dark:text-blue-400">
                          {formatINR(p.priceInr)}/yr
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{p.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                <span>
                  {activePlanObj
                    ? `${activePlanObj.name} (12 Months)`
                    : `+${extraGbParam} GB Encrypted Cloud Vault`}
                </span>
                <span className="font-mono-tabular font-semibold">{formatINR(payableAmount)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                <span>GST / Platform Surcharge</span>
                <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">₹0 (Zero GST)</span>
              </div>
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-sm font-bold text-slate-900 dark:text-white">
                <span>Total Payable</span>
                <span className="font-mono-tabular text-lg text-blue-700 dark:text-blue-400">
                  {formatINR(order?.amountInr ?? payableAmount)}
                </span>
              </div>
            </div>

            <div className="pt-2 text-[11px] text-slate-500 dark:text-slate-400 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Zero-fee UPI checkout powered by FamGateway. By proceeding, you agree to EasyFirms&apos;{' '}
                <Link to="/terms" className="text-blue-700 dark:text-blue-400 font-semibold hover:underline">
                  Terms &amp; Conditions
                </Link>
                ,{' '}
                <Link to="/privacy" className="text-blue-700 dark:text-blue-400 font-semibold hover:underline">
                  Privacy Policy
                </Link>
                , and{' '}
                <Link to="/refund-policy" className="text-blue-700 dark:text-blue-400 font-semibold hover:underline">
                  Refund &amp; Cancellation Policy
                </Link>
                .
              </span>
            </div>
          </div>

          {/* Right: FamGateway UPI QR & Hosted Redirect Panel */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
            {paidInfo ? (
              <div className="py-10 text-center space-y-4">
                <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    Payment Successful · Plan Activated
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-tabular">
                    Order: {paidInfo.orderId} · Payment Ref: {paidInfo.paymentId}
                  </p>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Redirecting you to your PMS Dashboard now...
                </p>
                <Link
                  to="/pms/dashboard"
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
                >
                  Open PMS Dashboard <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            ) : pendingInfo ? (
              <div className="py-8 text-center space-y-4">
                <Clock className="w-11 h-11 text-amber-600 mx-auto" />
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    UTR Recorded · Pending Verification
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-tabular">
                    Order: {pendingInfo.orderId} · UTR: {pendingInfo.paymentId || 'Recorded'}
                  </p>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                  {pendingInfo.message} Your plan and storage quota will activate automatically as soon as reconciliation is approved.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={handleVerifyOrComplete}
                    disabled={verifying}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold rounded-lg"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} /> Check Approval Status
                  </button>
                  <Link
                    to="/pms/dashboard"
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
                  >
                    Return to PMS Dashboard <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            ) : creatingOrder ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-7 h-7 animate-spin text-blue-700" />
                <p className="text-xs text-slate-500">Generating FamGateway UPI checkout order...</p>
              </div>
            ) : orderError ? (
              <div className="py-10 text-center space-y-3">
                <div className="text-sm font-semibold text-red-600 dark:text-red-400">{orderError}</div>
                <button
                  type="button"
                  onClick={() => createOrder(selectedPlanCode, extraGbParam)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Retry FamGateway Order
                </button>
              </div>
            ) : order ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {order.sandbox
                        ? 'FamGateway Checkout Preview (Sandbox)'
                        : order.directVpaMode
                          ? 'Scan & Pay via Merchant UPI QR'
                          : 'Scan & Pay via FamGateway UPI'}
                    </div>
                    <div className="font-mono-tabular text-[11px] text-slate-500 mt-0.5">
                      Order ID: {order.orderId} ·{' '}
                      {order.sandbox
                        ? 'Sandbox Preview Mode'
                        : order.directVpaMode
                          ? 'Direct Merchant UPI QR'
                          : 'Live UPI Gateway'}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Awaiting Payment
                  </span>
                </div>

                <div className="grid sm:grid-cols-12 gap-5 items-center">
                  {/* QR Code Box */}
                  <div className="sm:col-span-5 flex flex-col items-center justify-center p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                    {order.qrImageUrl && !qrImageFailed ? (
                      <img
                        src={order.qrImageUrl}
                        alt="FamGateway UPI QR Code"
                        onError={() => setQrImageFailed(true)}
                        className="w-44 h-44 rounded-lg bg-white p-1.5 border border-slate-200 object-contain"
                      />
                    ) : qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt="UPI Payment QR Code"
                        onError={() => setQrDataUrl('')}
                        className="w-44 h-44 rounded-lg bg-white p-1.5 border border-slate-200 object-contain"
                      />
                    ) : (
                      <div className="w-44 h-44 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 flex flex-col items-center justify-center text-center p-3 gap-2">
                        <QrCode className="w-8 h-8 text-amber-500" />
                        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          Sandbox Preview Active
                        </div>
                        <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                          Live UPI QR is disabled until a FamGateway API Key or Merchant UPI VPA is configured in Super Admin → Integrations.
                        </p>
                      </div>
                    )}
                    <span className="text-[11px] text-slate-500 mt-2 text-center">
                      {order.sandbox
                        ? 'Use Test Payment button to simulate activation'
                        : 'GPay · PhonePe · Paytm · BHIM · FamApp'}
                    </span>
                    {order.merchantVpa && (
                      <button
                        type="button"
                        onClick={() => copyMerchantVpa(order.merchantVpa || '')}
                        className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono-tabular text-slate-700 dark:text-slate-200 hover:border-blue-500 transition-colors"
                      >
                        <span>{order.merchantVpa}</span>
                        {copiedVpa ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3 text-slate-400" />
                        )}
                      </button>
                    )}
                  </div>

                  {/* Checkout Actions */}
                  <div className="sm:col-span-7 space-y-3">
                    {order.checkoutUrl && (
                      <a
                        href={order.checkoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                      >
                        Open FamGateway Hosted Checkout <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}

                    {order.upiIntentUrl && (
                      <a
                        href={order.upiIntentUrl}
                        className="w-full py-2.5 px-4 border border-slate-200 dark:border-slate-700 hover:border-blue-500 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <Smartphone className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                        Pay Directly in UPI App ({formatINR(order.amountInr)})
                      </a>
                    )}

                    {order.sandbox ? (
                      <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 text-[11px] text-amber-900 dark:text-amber-200">
                        Live FamGateway API credentials are not saved yet, so no real UPI QR is generated (preventing GPay scan errors). Click below to test plan activation, or add your FamGateway key / Merchant UPI VPA in Super Admin → Integrations.
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 text-[11px] text-slate-600 dark:text-slate-400">
                        Scan live with camera (note: GPay limits gallery QR uploads above ₹2,000). If a P2P/FamPay handle shows a scanner issue in GPay, use <strong className="text-slate-800 dark:text-slate-200">Pay Directly in UPI App</strong>, try PhonePe/Paytm/FamApp, or copy the UPI ID.
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {order.directVpaMode
                          ? 'UPI Reference / 12-Digit UTR *'
                          : 'UPI Reference / UTR (Optional)'}
                      </label>
                      <input
                        value={utrInput}
                        onChange={(e) => setUtrInput(e.target.value)}
                        placeholder="e.g. 634819204112"
                        className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-200 dark:border-slate-700 rounded-lg bg-transparent"
                      />
                      {rejectedMsg && (
                        <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-[11px] text-red-700 dark:text-red-300 flex items-center gap-2">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                          <span>{rejectedMsg}</span>
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={verifying}
                        onClick={handleVerifyOrComplete}
                        className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
                      >
                        {verifying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <IndianRupee className="w-3.5 h-3.5" />}
                        {order.sandbox
                          ? 'Complete Test UPI Payment (Sandbox)'
                          : order.directVpaMode
                            ? 'Submit UTR for Verification'
                            : "I've Paid — Verify FamGateway Status"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
