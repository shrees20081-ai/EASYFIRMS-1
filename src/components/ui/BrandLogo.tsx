import React from 'react';

export const EASYFIRMS_LOGO_URL = '/assets/aistudio/EASYFIRMS_software_logo___3_Dec_2026__11.03_am_11fccc06.png';

function LogoMark({ className = 'w-full h-full object-contain' }: { className?: string }) {
  const [failed, setFailed] = React.useState(false);
  if (failed) {
    return (
      <span className="w-full h-full rounded-md bg-indigo-800 text-white font-display text-xs font-extrabold flex items-center justify-center select-none">
        EF
      </span>
    );
  }
  return (
    <img
      src={EASYFIRMS_LOGO_URL}
      alt="EASYFIRMS"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function BrandLogo({
  variant = 'navbar',
  badge,
  tone = 'default',
}: {
  variant?: 'navbar' | 'footer' | 'auth' | 'rail' | 'sidebar';
  badge?: string;
  tone?: 'default' | 'indigo' | 'navy';
}) {
  if (variant === 'rail') {
    return (
      <span className="w-10 h-10 rounded-xl bg-white p-0.5 shadow-sm overflow-hidden flex items-center justify-center shrink-0">
        <LogoMark />
      </span>
    );
  }

  if (variant === 'auth') {
    return (
      <span className="inline-flex items-center gap-3">
        <span className="w-14 h-14 rounded-2xl bg-white p-1 border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden flex items-center justify-center shrink-0">
          <LogoMark />
        </span>
        <span className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
          EASYFIRMS
        </span>
      </span>
    );
  }

  if (variant === 'footer') {
    return (
      <div className="inline-flex items-center gap-2.5">
        <span className="w-10 h-10 rounded-xl bg-white p-0.5 shadow-sm overflow-hidden flex items-center justify-center shrink-0">
          <LogoMark />
        </span>
        <span className="font-display text-xl font-bold text-white tracking-tight whitespace-nowrap">
          EASYFIRMS
        </span>
      </div>
    );
  }

  if (variant === 'sidebar') {
    return (
      <div className="flex items-center gap-2 min-w-0">
        <span className="w-7 h-7 rounded-lg bg-white p-0.5 border border-slate-200 dark:border-slate-700 overflow-hidden flex items-center justify-center shrink-0">
          <LogoMark />
        </span>
        <span className="font-display font-extrabold text-base tracking-tight text-blue-700 dark:text-blue-400 truncate">
          EASYFIRMS
        </span>
        {badge && (
          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 shrink-0">
            {badge}
          </span>
        )}
      </div>
    );
  }

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <span className="w-9 h-9 rounded-lg bg-white p-0.5 border border-slate-200 dark:border-slate-700 overflow-hidden flex items-center justify-center shrink-0">
        <LogoMark />
      </span>
      <span
        className={`font-display text-xl font-extrabold tracking-tight whitespace-nowrap ${
          tone === 'navy'
            ? 'text-[#0F172A] dark:text-white'
            : tone === 'indigo'
              ? 'text-indigo-900 dark:text-indigo-300'
              : 'text-[#2563EB] dark:text-blue-400'
        }`}
      >
        EASYFIRMS
      </span>
    </span>
  );
}
