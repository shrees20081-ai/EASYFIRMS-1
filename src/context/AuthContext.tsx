import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { api, setAuthToken } from '../lib/api';

const SUPERADMIN_SLIDING_MS = 15 * 60 * 1000;
const SESSION_HINT_KEY = 'ef_has_session';

function readSessionHint(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSessionHint(active: boolean) {
  try {
    if (typeof window === 'undefined') return;
    if (active) {
      window.localStorage.setItem(SESSION_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function isProtectedOrAuthRoute(pathname: string): boolean {
  const p = (pathname || '/').toLowerCase();
  return (
    p === '/pms' ||
    p.startsWith('/pms/') ||
    p === '/account' ||
    p.startsWith('/account/') ||
    p === '/onboarding' ||
    p.startsWith('/onboarding/') ||
    p === '/login' ||
    p === '/register' ||
    p === '/checkout'
  );
}

export interface AuthUser {
  id: string;
  full_name: string;
  short_name: string;
  email: string;
  mobile: string;
  two_factor_method: string;
  avatar_url?: string;
}

export interface FirmInfo {
  id: string;
  name: string;
  firm_type: string;
  gstin: string;
  pan: string;
  city: string;
  phone: string;
  email: string;
  plan_code: string;
  trial_ends_at: string;
  storage_quota_mb: number;
  onboarding: {
    staffAdded?: boolean;
    staffSetupCompleted?: boolean;
    staffSkipped?: boolean;
    clientAdded?: boolean;
    gstConfigured?: boolean;
    taskCreated?: boolean;
  };
}

interface AuthContextValue {
  user: AuthUser | null;
  isSuperAdmin: boolean;
  firm: FirmInfo | null;
  firms: Array<{ id: string; name: string; firm_type: string; role: string; plan_code?: string }>;
  role: string;
  permissions: Record<string, Record<string, boolean>>;
  settings: any;
  loading: boolean;
  theme: 'light' | 'dark' | 'system';
  setTheme: (t: 'light' | 'dark' | 'system') => void;
  login: (identifier: string, password: string, acceptedTerms?: boolean) => Promise<{ isSuperAdmin: boolean }>;
  claimSuperAdmin: (password: string) => Promise<void>;
  requestRegisterOtp: (payload: Record<string, any>) => Promise<{
    ok: boolean;
    verificationId: string;
    maskedEmail: string;
    expiresInSeconds: number;
    resendAfterSeconds: number;
    deliveryMode: 'brevo' | 'sandbox';
    deliveryProvider?: string;
    sandboxOtp?: string;
    message: string;
  }>;
  resendRegisterOtp: (payload: { verificationId: string; email: string }) => Promise<{
    ok: boolean;
    verificationId: string;
    maskedEmail: string;
    resendAfterSeconds: number;
    deliveryMode: 'brevo' | 'sandbox';
    deliveryProvider?: string;
    sandboxOtp?: string;
    message: string;
  }>;
  verifyRegisterOtp: (payload: { verificationId: string; email: string; otp: string }) => Promise<void>;
  register: (payload: Record<string, any>) => Promise<void>;
  logout: () => Promise<void>;
  switchFirm: (firmId: string) => Promise<void>;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [firm, setFirm] = useState<FirmInfo | null>(null);
  const [firms, setFirms] = useState<Array<{ id: string; name: string; firm_type: string; role: string }>>([]);
  const [role, setRole] = useState<string>('Employee');
  const [permissions, setPermissions] = useState<Record<string, Record<string, boolean>>>({});
  const [settings, setSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [theme, setThemeState] = useState<'light' | 'dark' | 'system'>('light');

  const sessionExpiresAtMsRef = useRef<number | null>(null);
  const lastActivityAtRef = useRef<number>(Date.now());
  const lastKeepaliveAtRef = useRef<number>(0);

  const applyTheme = (t: 'light' | 'dark' | 'system') => {
    setThemeState(t);
    const root = document.documentElement;
    if (t === 'dark') {
      root.classList.add('dark');
    } else if (t === 'light') {
      root.classList.remove('dark');
    } else {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      root.classList.toggle('dark', prefersDark);
    }
  };

  const hydratePayload = (data: any) => {
    if (data.token) setAuthToken(data.token);
    writeSessionHint(Boolean(data?.user));
    const superAdminFlag = Boolean(data.isSuperAdmin || data.user?.email?.toLowerCase() === 'admin@easyfirms.in');
    setUser(data.user || null);
    setIsSuperAdmin(superAdminFlag);
    setFirm(data.firm || null);
    setFirms(data.firms || []);
    setRole(data.role || 'Employee');
    setPermissions(data.permissions || {});
    setSettings(data.settings || null);
    if (superAdminFlag) {
      const parsedExp = data.sessionExpiresAt ? Date.parse(data.sessionExpiresAt) : NaN;
      sessionExpiresAtMsRef.current = Number.isFinite(parsedExp) ? parsedExp : Date.now() + SUPERADMIN_SLIDING_MS;
      lastActivityAtRef.current = Date.now();
      lastKeepaliveAtRef.current = Date.now();
    } else {
      sessionExpiresAtMsRef.current = null;
    }
    return superAdminFlag;
  };

  const refreshMe = async () => {
    try {
      const data = await api.get('/auth/me');
      hydratePayload(data);
    } catch {
      writeSessionHint(false);
      setAuthToken(null);
      setUser(null);
      setIsSuperAdmin(false);
      setFirm(null);
      sessionExpiresAtMsRef.current = null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
    if (readSessionHint() || isProtectedOrAuthRoute(pathname)) {
      refreshMe();
    } else {
      setLoading(false);
    }
    const onUnauthorized = () => {
      writeSessionHint(false);
      setAuthToken(null);
      setUser(null);
      setIsSuperAdmin(false);
      setFirm(null);
      setFirms([]);
      sessionExpiresAtMsRef.current = null;
    };
    const onSessionExtended = (evt: Event) => {
      const detail = (evt as CustomEvent<string>).detail;
      const parsed = detail ? Date.parse(detail) : NaN;
      if (Number.isFinite(parsed)) {
        sessionExpiresAtMsRef.current = parsed;
        lastKeepaliveAtRef.current = Date.now();
      }
    };
    window.addEventListener('easyfirms:unauthorized', onUnauthorized);
    window.addEventListener('easyfirms:session-extended', onSessionExtended);
    return () => {
      window.removeEventListener('easyfirms:unauthorized', onUnauthorized);
      window.removeEventListener('easyfirms:session-extended', onSessionExtended);
    };
  }, []);

  // Sliding 15-minute session timer exclusively for Super Admin
  useEffect(() => {
    if (!user || !isSuperAdmin) return;

    const sendKeepalive = () => {
      const now = Date.now();
      if (now - lastKeepaliveAtRef.current < 60_000) return;
      lastKeepaliveAtRef.current = now;
      api
        .post('/auth/session-keepalive')
        .then((res) => {
          if (res?.sessionExpiresAt) {
            const parsed = Date.parse(res.sessionExpiresAt);
            if (Number.isFinite(parsed)) sessionExpiresAtMsRef.current = parsed;
          }
        })
        .catch(() => undefined);
    };

    const onActivity = () => {
      lastActivityAtRef.current = Date.now();
      sendKeepalive();
    };

    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity, { passive: true });
    window.addEventListener('focus', onActivity, { passive: true });

    const interval = window.setInterval(() => {
      const now = Date.now();
      const exp = sessionExpiresAtMsRef.current;
      if (!exp) return;

      // Keep server session alive if user interacted within the last 14 minutes
      if (now - lastActivityAtRef.current < 14 * 60 * 1000 && exp - now < 5 * 60 * 1000) {
        sendKeepalive();
        return;
      }

      if (now >= exp) {
        api.post('/auth/logout').catch(() => undefined);
        setAuthToken(null);
        setUser(null);
        setIsSuperAdmin(false);
        setFirm(null);
        setFirms([]);
        sessionExpiresAtMsRef.current = null;
      }
    }, 15_000);

    return () => {
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.removeEventListener('focus', onActivity);
      window.clearInterval(interval);
    };
  }, [user?.id, isSuperAdmin]);

  const login = async (identifier: string, password: string, acceptedTerms = true) => {
    const data = await api.post('/auth/login', { identifier, password, acceptedTerms });
    const superAdminFlag = hydratePayload(data);
    return { isSuperAdmin: superAdminFlag };
  };

  const claimSuperAdmin = async (password: string) => {
    const data = await api.post('/auth/superadmin-claim', { email: 'admin@easyfirms.in', password, acceptedTerms: true });
    hydratePayload(data);
  };

  const requestRegisterOtp = async (payload: Record<string, any>) => {
    return api.post('/auth/register/request-otp', payload);
  };

  const resendRegisterOtp = async (payload: { verificationId: string; email: string }) => {
    return api.post('/auth/register/resend-otp', payload);
  };

  const verifyRegisterOtp = async (payload: { verificationId: string; email: string; otp: string }) => {
    const data = await api.post('/auth/register/verify-otp', payload);
    hydratePayload(data);
  };

  const register = async (payload: Record<string, any>) => {
    const data = await api.post('/auth/register', payload);
    hydratePayload(data);
  };

  const logout = async () => {
    await api.post('/auth/logout').catch(() => undefined);
    writeSessionHint(false);
    setAuthToken(null);
    setUser(null);
    setIsSuperAdmin(false);
    setFirm(null);
    sessionExpiresAtMsRef.current = null;
  };

  const switchFirm = async (firmId: string) => {
    const data = await api.post('/auth/switch-firm', { firmId });
    hydratePayload(data);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isSuperAdmin,
        firm,
        firms,
        role,
        permissions,
        settings,
        loading,
        theme,
        setTheme: applyTheme,
        login,
        claimSuperAdmin,
        requestRegisterOtp,
        resendRegisterOtp,
        verifyRegisterOtp,
        register,
        logout,
        switchFirm,
        refreshMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
