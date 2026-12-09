import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { api, downloadAuthenticatedFile } from '../../lib/api';
import { LoadingSpinner, useToast } from '../../components/ui/SharedUI';
import { useBooks } from './BooksContext';
import { AccountsBalancesPage } from './BooksLedgersAndStockModule';
import { VOUCHER_BY_SLUG, fmtAmt, getFyDefaultDate } from './booksTypes';

function getFyRange(fy: string) {
  const m = String(fy || '2025-26').match(/^(\d{4})-(\d{2})$/);
  if (!m) return { start: '2025-04-01', end: '2026-03-31' };
  const startYr = Number(m[1]);
  return { start: `${startYr}-04-01`, end: `${startYr + 1}-03-31` };
}

export function BalanceSheetPage() {
  const { notify } = useToast();
  const { activeOrgId, fy } = useBooks();

  const [asOnDate, setAsOnDate] = useState(getFyDefaultDate(fy));
  const [expandAll, setExpandAll] = useState(true);
  const [showZero, setShowZero] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    setAsOnDate(getFyDefaultDate(fy));
  }, [fy]);

  useEffect(() => {
    if (!activeOrgId) return;
    setLoading(true);
    api
      .get(`/books/${activeOrgId}/reports/balance-sheet?fy=${encodeURIComponent(fy)}&asOnDate=${encodeURIComponent(asOnDate)}`)
      .then(setData)
      .catch((err) => notify(err.message || 'Unable to compute Balance Sheet', 'error'))
      .finally(() => setLoading(false));
  }, [activeOrgId, fy, asOnDate, notify]);

  const filterGroups = (groups: any[]) =>
    (groups || []).filter((g) => showZero || Math.abs(Number(g.total || 0)) > 0.009);

  const renderColumn = (title: string, groups: any[], total: number, sidePrefix: string) => {
    const visible = filterGroups(groups);
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between">
        <div>
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
            <span>{title}</span>
            <span>AMOUNT (Rs.)</span>
          </div>
          {visible.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">No entries on this side</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {visible.map((g: any) => {
                const key = `${sidePrefix}:${g.nature}`;
                const isExpanded = collapsedGroups[key] !== undefined ? !collapsedGroups[key] : expandAll;
                return (
                  <div key={key}>
                    <button
                      type="button"
                      onClick={() => setCollapsedGroups((prev) => ({ ...prev, [key]: isExpanded }))}
                      className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/40 font-semibold text-slate-800 dark:text-slate-100"
                    >
                      <span className="flex items-center gap-1.5">
                        {isExpanded ? <ChevronDown className="w-3.5 h-3.5 text-slate-400" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                        <span>{g.nature}</span>
                      </span>
                      <span className="font-mono-tabular">{fmtAmt(g.total)}</span>
                    </button>
                    {isExpanded && (
                      <div className="bg-slate-50/60 dark:bg-slate-950/30 px-8 py-1.5 space-y-1">
                        {(g.items || [])
                          .filter((it: any) => showZero || Math.abs(Number(it.amount || 0)) > 0.009)
                          .map((it: any) => (
                            <div key={it.id} className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
                              <span>{it.name}</span>
                              <span className="font-mono-tabular">{fmtAmt(it.amount)}</span>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-bold">
          <span>Total</span>
          <span className="font-mono-tabular">{fmtAmt(total)}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Balance Sheet</h1>
          <div className="flex items-center gap-2 mt-1 text-xs text-slate-500">
            <span>As on Date:</span>
            <input
              type="date"
              value={asOnDate}
              onChange={(e) => setAsOnDate(e.target.value)}
              className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 font-mono-tabular text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCollapsedGroups({});
              setExpandAll((v) => !v);
            }}
            className="px-3.5 py-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg text-xs font-medium hover:border-blue-500"
          >
            {expandAll ? 'Collapse All' : 'Expand All'}
          </button>
          <button
            type="button"
            onClick={() => setShowZero((v) => !v)}
            className={`px-3.5 py-2 border rounded-lg text-xs font-medium ${
              showZero
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
            }`}
          >
            {showZero ? 'Hide Zero Values Rows' : 'Show Zero Values Rows'}
          </button>
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile(
                `/books/${activeOrgId}/reports/balance-sheet/pdf?fy=${encodeURIComponent(fy)}&asOnDate=${encodeURIComponent(asOnDate)}`,
                `balance-sheet-${asOnDate}.pdf`
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Download PDF
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <LoadingSpinner label="Preparing Balance Sheet..." />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {renderColumn('LIABILITIES', data?.liabilities || [], Number(data?.totalLiabilities || 0), 'L')}
          {renderColumn('ASSETS', data?.assets || [], Number(data?.totalAssets || 0), 'A')}
        </div>
      )}
    </div>
  );
}

export function ProfitLossPage() {
  const { notify } = useToast();
  const { activeOrgId, fy } = useBooks();

  const bounds = getFyRange(fy);
  const [fromDate, setFromDate] = useState(bounds.start);
  const [toDate, setToDate] = useState(bounds.end);
  const [showZero, setShowZero] = useState(false);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    const b = getFyRange(fy);
    setFromDate(b.start);
    setToDate(b.end);
  }, [fy]);

  useEffect(() => {
    if (!activeOrgId) return;
    setLoading(true);
    api
      .get(`/books/${activeOrgId}/reports/profit-loss?fy=${encodeURIComponent(fy)}&fromDate=${encodeURIComponent(fromDate)}&toDate=${encodeURIComponent(toDate)}`)
      .then(setData)
      .catch((err) => notify(err.message || 'Unable to compute Profit & Loss', 'error'))
      .finally(() => setLoading(false));
  }, [activeOrgId, fy, fromDate, toDate, notify]);

  const filterRows = (list: any[]) => (list || []).filter((r) => showZero || Math.abs(Number(r.amount || 0)) > 0.009);

  const grossProfit = Number(data?.grossProfit || 0);
  const netProfit = Number(data?.netProfit || 0);

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Profit or Loss A/c</h1>
          <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500">
            <span>Period: From</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 font-mono-tabular text-xs"
            />
            <span>to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 font-mono-tabular text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowZero((v) => !v)}
            className={`px-3.5 py-2 border rounded-lg text-xs font-medium ${
              showZero
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
            }`}
          >
            {showZero ? 'Hide Zero Values Rows' : 'Show Zero Values Rows'}
          </button>
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile(
                `/books/${activeOrgId}/reports/profit-loss/pdf?fy=${encodeURIComponent(fy)}&fromDate=${encodeURIComponent(fromDate)}&toDate=${encodeURIComponent(toDate)}`,
                `profit-loss-${fy}.pdf`
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Download PDF
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <LoadingSpinner label="Preparing Profit & Loss A/c..." />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Trading Section */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between">
              <div>
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                  <span>PARTICULARS (TRADING DR)</span>
                  <span>AMOUNT (Rs.)</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {filterRows(data?.tradingDebit || []).map((r: any, i: number) => (
                    <div key={i} className="px-4 py-2.5 flex justify-between">
                      <span>{r.name}</span>
                      <span className="font-mono-tabular font-semibold">{fmtAmt(r.amount)}</span>
                    </div>
                  ))}
                  {grossProfit > 0 && (
                    <div className="px-4 py-2.5 flex justify-between font-bold text-emerald-700 dark:text-emerald-400">
                      <span>Gross Profit c/d</span>
                      <span className="font-mono-tabular">{fmtAmt(grossProfit)}</span>
                    </div>
                  )}
                </div>
              </div>
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-800 flex justify-between text-xs font-bold">
                <span>Total</span>
                <span className="font-mono-tabular">
                  {fmtAmt(Math.max(Number(data?.totalTradingDr || 0), Number(data?.totalTradingCr || 0)))}
                </span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between">
              <div>
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                  <span>PARTICULARS (TRADING CR)</span>
                  <span>AMOUNT (Rs.)</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {filterRows(data?.tradingCredit || []).map((r: any, i: number) => (
                    <div key={i} className="px-4 py-2.5 flex justify-between">
                      <span>{r.name}</span>
                      <span className="font-mono-tabular font-semibold">{fmtAmt(r.amount)}</span>
                    </div>
                  ))}
                  {grossProfit < 0 && (
                    <div className="px-4 py-2.5 flex justify-between font-bold text-red-600">
                      <span>Gross Loss c/d</span>
                      <span className="font-mono-tabular">{fmtAmt(Math.abs(grossProfit))}</span>
                    </div>
                  )}
                </div>
              </div>
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-800 flex justify-between text-xs font-bold">
                <span>Total</span>
                <span className="font-mono-tabular">
                  {fmtAmt(Math.max(Number(data?.totalTradingDr || 0), Number(data?.totalTradingCr || 0)))}
                </span>
              </div>
            </div>
          </div>

          {/* Net P&L Section */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between">
              <div>
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                  <span>PARTICULARS (P&amp;L EXPENSES)</span>
                  <span>AMOUNT (Rs.)</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {grossProfit < 0 && (
                    <div className="px-4 py-2.5 flex justify-between font-semibold text-red-600">
                      <span>Gross Loss b/d</span>
                      <span className="font-mono-tabular">{fmtAmt(Math.abs(grossProfit))}</span>
                    </div>
                  )}
                  {filterRows(data?.plDebit || []).map((r: any, i: number) => (
                    <div key={i} className="px-4 py-2.5 flex justify-between">
                      <span>{r.name}</span>
                      <span className="font-mono-tabular font-semibold">{fmtAmt(r.amount)}</span>
                    </div>
                  ))}
                  {netProfit >= 0 && (
                    <div className="px-4 py-2.5 flex justify-between font-bold text-emerald-700 dark:text-emerald-400">
                      <span>Net Profit</span>
                      <span className="font-mono-tabular">{fmtAmt(netProfit)}</span>
                    </div>
                  )}
                </div>
              </div>
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-800 flex justify-between text-xs font-bold">
                <span>Total</span>
                <span className="font-mono-tabular">
                  {fmtAmt(Math.max(0, grossProfit) + Number(data?.totalPlIncomes || 0))}
                </span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between">
              <div>
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                  <span>PARTICULARS (P&amp;L INCOMES)</span>
                  <span>AMOUNT (Rs.)</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {grossProfit >= 0 && (
                    <div className="px-4 py-2.5 flex justify-between font-semibold text-emerald-700 dark:text-emerald-400">
                      <span>Gross Profit b/d</span>
                      <span className="font-mono-tabular">{fmtAmt(grossProfit)}</span>
                    </div>
                  )}
                  {filterRows(data?.plCredit || []).map((r: any, i: number) => (
                    <div key={i} className="px-4 py-2.5 flex justify-between">
                      <span>{r.name}</span>
                      <span className="font-mono-tabular font-semibold">{fmtAmt(r.amount)}</span>
                    </div>
                  ))}
                  {netProfit < 0 && (
                    <div className="px-4 py-2.5 flex justify-between font-bold text-red-600">
                      <span>Net Loss</span>
                      <span className="font-mono-tabular">{fmtAmt(Math.abs(netProfit))}</span>
                    </div>
                  )}
                </div>
              </div>
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-800 flex justify-between text-xs font-bold">
                <span>Total</span>
                <span className="font-mono-tabular">
                  {fmtAmt(Math.max(0, grossProfit) + Number(data?.totalPlIncomes || 0) + (netProfit < 0 ? Math.abs(netProfit) : 0))}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const OTHER_REPORTS_SECTIONS = [
  {
    group: 'Sales',
    cards: [
      { kind: 'sales-by-month', title: 'Sales By Month/Quarter', desc: 'View your sales for each month or quarter of the year.' },
      { kind: 'sales-by-item', title: 'Sales By Item', desc: 'View your sales for each items.' },
      { kind: 'sales-by-day', title: 'Sales By Day Of Week', desc: 'View your sales for each day of the week.' },
      { kind: 'sales-by-state', title: 'Sales By State', desc: 'View your sales for each state of India.' },
      { kind: 'sales-by-customer', title: 'Sales By Customer', desc: 'View your sales for each Customer.' },
      { kind: 'sales-by-gst-rate', title: 'Sales By GST Rate', desc: 'View your sales for each GST Rate.' },
    ],
  },
  {
    group: 'Purchases',
    cards: [
      { kind: 'purchases-by-month', title: 'Purchases By Month/Quarter', desc: 'View your purchases for each month or quarter of the year.' },
      { kind: 'purchases-by-item', title: 'Purchases By Item', desc: 'View your purchases for each items.' },
      { kind: 'purchases-by-day', title: 'Purchases By Day Of Week', desc: 'View your purchases for each day of the week.' },
      { kind: 'purchases-by-state', title: 'Purchases By State', desc: 'View your purchases for each state of India.' },
      { kind: 'purchases-by-customer', title: 'Purchases By Customer', desc: 'View your purchases for each Supplier / Vendor.' },
      { kind: 'purchases-by-gst-rate', title: 'Purchases By GST Rate', desc: 'View your purchases for each GST Rate.' },
    ],
  },
  {
    group: 'Logs',
    cards: [
      { kind: 'logs', title: 'Audit & Activity Logs', desc: 'Inspect every Books create, edit, delete, restore, and setting change.' },
    ],
  },
];

export function OtherReportsHubPage() {
  const navigate = useNavigate();
  const { activeOrgId, fy } = useBooks();

  return (
    <div className="space-y-6 max-w-6xl">
      <h1 className="text-xl font-bold text-slate-900 dark:text-white">Reports</h1>

      {OTHER_REPORTS_SECTIONS.map((sec) => (
        <div key={sec.group} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
            {sec.group}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {sec.cards.map((c) => (
              <div
                key={c.kind}
                className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-3 hover:border-blue-400 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">{c.title}</div>
                  <p className="text-xs text-slate-500">{c.desc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/pms/books/${activeOrgId}/${fy}/reports/${c.kind}`)}
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shrink-0 whitespace-nowrap"
                >
                  View
                </button>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function AnalyticalReportPage() {
  const { reportKind } = useParams<{ reportKind: string }>();
  const { notify } = useToast();
  const { activeOrgId, fy } = useBooks();

  const kind = reportKind || 'sales-by-month';
  const [periodMode, setPeriodMode] = useState<'monthly' | 'quarterly'>('monthly');
  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<any>(null);

  useEffect(() => {
    if (!activeOrgId) return;
    setLoading(true);
    api
      .get(`/books/${activeOrgId}/reports/${encodeURIComponent(kind)}?fy=${encodeURIComponent(fy)}&period=${periodMode}`)
      .then(setReport)
      .catch((err) => notify(err.message || `Could not load ${kind}`, 'error'))
      .finally(() => setLoading(false));
  }, [activeOrgId, fy, kind, periodMode, notify]);

  const showPeriodToggle = kind === 'sales-by-month' || kind === 'purchases-by-month';

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">{report?.title || 'Analytical Report'}</h1>
          {showPeriodToggle && (
            <div className="flex items-center gap-4 text-xs pt-1">
              <span className="text-slate-500 font-medium">Period:</span>
              {(['monthly', 'quarterly'] as const).map((m) => (
                <label key={m} className="inline-flex items-center gap-1.5 cursor-pointer capitalize">
                  <input
                    type="radio"
                    name="periodMode"
                    checked={periodMode === m}
                    onChange={() => setPeriodMode(m)}
                    className="accent-blue-600"
                  />
                  <span>{m}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() =>
            downloadAuthenticatedFile(
              `/books/${activeOrgId}/reports/${encodeURIComponent(kind)}/pdf?fy=${encodeURIComponent(fy)}&period=${periodMode}`,
              `${kind}-${fy}.pdf`
            )
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" /> Download PDF
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center">
            <LoadingSpinner label="Generating report..." />
          </div>
        ) : report?.isMonthGrid ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th rowSpan={2} className="py-2 px-3 text-left font-semibold border-r border-slate-200 dark:border-slate-800">
                    {periodMode === 'quarterly' ? 'QUARTER' : 'MONTH'}
                  </th>
                  <th colSpan={4} className="py-1.5 px-2 text-center font-semibold border-r border-slate-200 dark:border-slate-800">
                    {report.isPurchase ? 'PURCHASES' : 'SALES'}
                  </th>
                  <th colSpan={4} className="py-1.5 px-2 text-center font-semibold border-r border-slate-200 dark:border-slate-800">
                    {report.isPurchase ? 'PURCHASE RETURN' : 'SALES RETURN'}
                  </th>
                  <th colSpan={4} className="py-1.5 px-2 text-center font-semibold">
                    {report.isPurchase ? 'NET PURCHASES' : 'NET SALES'}
                  </th>
                </tr>
                <tr className="border-t border-slate-200 dark:border-slate-800">
                  {['TAXABLE', 'IGST', 'CGST', 'SGST', 'TAXABLE', 'IGST', 'CGST', 'SGST', 'TAXABLE', 'IGST', 'CGST', 'SGST'].map(
                    (sub, idx) => (
                      <th key={idx} className="py-1.5 px-2 text-right font-semibold">
                        {sub}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono-tabular">
                {(report.rows || []).map((r: any) => (
                  <tr key={r.label} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 font-sans font-medium border-r border-slate-100 dark:border-slate-800">{r.label}</td>
                    {[
                      r.sTaxable,
                      r.sIgst,
                      r.sCgst,
                      r.sSgst,
                      r.rTaxable,
                      r.rIgst,
                      r.rCgst,
                      r.rSgst,
                      r.nTaxable,
                      r.nIgst,
                      r.nCgst,
                      r.nSgst,
                    ].map((val, idx) => (
                      <td key={idx} className="py-2 px-2 text-right">
                        {Math.abs(val) > 0.005 ? fmtAmt(val) : '-'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (report?.rows || []).length === 0 ? (
          <div className="py-16 px-4 text-center space-y-2">
            <div className="text-sm font-bold text-slate-900 dark:text-white">No Data Found</div>
            <p className="text-xs text-slate-500">There is no data for the selected period or filters.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  {(report.columns || []).map((col: string, i: number) => (
                    <th key={i} className={`py-2.5 px-4 font-semibold ${i === 0 ? 'text-left' : 'text-right'}`}>
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(report.rows || []).map((r: any, idx: number) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    {r.cells ? (
                      r.cells.map((cell: string, ci: number) => (
                        <td key={ci} className="py-2.5 px-4">
                          {cell}
                        </td>
                      ))
                    ) : (
                      <>
                        <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">{r.label}</td>
                        {(r.numeric || []).map((val: number, ni: number) => (
                          <td key={ni} className="py-2.5 px-4 text-right font-mono-tabular">
                            {fmtAmt(val)}
                          </td>
                        ))}
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function BooksSettingsPage() {
  const { section } = useParams<{ section: string }>();
  const { notify } = useToast();
  const { activeOrg, activeOrgId, fy, meta, settings, refreshWorkspace, refreshOrgs } = useBooks();

  const sec = section || 'accounts';

  const [lockPeriodDate, setLockPeriodDate] = useState(settings?.lockPeriodDate || '');
  const [voucherCfg, setVoucherCfg] = useState<any>({});
  const [tplCfg, setTplCfg] = useState<any>({});
  const [emailTpl, setEmailTpl] = useState<any>({});
  const [customFields, setCustomFields] = useState<any[]>([]);
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldReq, setNewFieldReq] = useState(false);
  const [apiKeys, setApiKeys] = useState<any[]>([]);
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [newlyIssuedKey, setNewlyIssuedKey] = useState<{ label: string; plaintextKey: string } | null>(null);
  const [copiedNewKey, setCopiedNewKey] = useState(false);
  const [users, setUsers] = useState<any[]>([]);
  const [orgForm, setOrgForm] = useState({
    name: activeOrg?.name || '',
    gstRegistered: activeOrg?.gstRegistered || false,
    gstin: activeOrg?.gstin || '',
    gstRegType: activeOrg?.gstRegType || 'Regular',
    address: activeOrg?.address || '',
    stateName: activeOrg?.stateName || 'Maharashtra',
    dealsIn: activeOrg?.dealsIn || 'Both',
    pmsClientId: activeOrg?.pmsClientId || '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLockPeriodDate(settings?.lockPeriodDate || '');
    setVoucherCfg(settings?.voucherSettings || {});
    setTplCfg(
      settings?.templateSettings || {
        themeColor: '#1D4ED8',
        paperSize: 'A4',
        showLogo: true,
        showGstSummary: true,
        footerText: 'Authorised Signatory',
      }
    );
    setEmailTpl(
      settings?.emailTemplate || {
        subject: 'Account Statement & Pending Vouchers - {{organisation}}',
        body: 'Dear {{party_name}},\n\nPlease find attached your statement from {{organisation}}.\n\nRegards,\nAccounting Desk',
      }
    );
    setCustomFields(Array.isArray(settings?.customFields) ? settings.customFields : []);
    setApiKeys(Array.isArray(settings?.apiKeys) ? settings.apiKeys : []);
  }, [settings]);

  useEffect(() => {
    if (activeOrg) {
      setOrgForm({
        name: activeOrg.name || '',
        gstRegistered: activeOrg.gstRegistered,
        gstin: activeOrg.gstin || '',
        gstRegType: activeOrg.gstRegType || 'Regular',
        address: activeOrg.address || '',
        stateName: activeOrg.stateName || 'Maharashtra',
        dealsIn: activeOrg.dealsIn || 'Both',
        pmsClientId: activeOrg.pmsClientId || '',
      });
    }
  }, [activeOrg]);

  useEffect(() => {
    if (sec === 'users' && activeOrgId) {
      api.get(`/books/${activeOrgId}/users`).then(setUsers).catch(() => {});
    }
  }, [sec, activeOrgId]);

  if (sec === 'accounts') {
    return <AccountsBalancesPage title="Accounts Opening Balance" />;
  }

  const saveSettingsPatch = async (patch: Record<string, any>, msg: string) => {
    setSaving(true);
    try {
      await api.put(`/books/${activeOrgId}/settings`, patch);
      await refreshWorkspace();
      notify(msg);
    } catch (err: any) {
      notify(err.message || 'Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (['sales', 'purchases', 'credit-note', 'debit-note', 'quotation', 'sales-order', 'delivery-challan', 'purchase-order'].includes(sec)) {
    const cur = voucherCfg[sec] || { prefix: '', startNumber: 1, showHsn: true, defaultTerms: 'Thank you for your business.' };
    const titleLabel = sec.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    return (
      <div className="max-w-2xl space-y-5">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">{titleLabel} Settings</h1>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Number Series Prefix</label>
              <input
                value={cur.prefix || ''}
                onChange={(e) => setVoucherCfg({ ...voucherCfg, [sec]: { ...cur, prefix: e.target.value } })}
                placeholder="e.g. INV-25-"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Starting Voucher Number</label>
              <input
                type="number"
                value={cur.startNumber ?? 1}
                onChange={(e) => setVoucherCfg({ ...voucherCfg, [sec]: { ...cur, startNumber: Number(e.target.value || 1) } })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Default PDF Terms / Notes</label>
            <textarea
              rows={2}
              value={cur.defaultTerms || ''}
              onChange={(e) => setVoucherCfg({ ...voucherCfg, [sec]: { ...cur, defaultTerms: e.target.value } })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            />
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={cur.showHsn !== false}
              onChange={(e) => setVoucherCfg({ ...voucherCfg, [sec]: { ...cur, showHsn: e.target.checked } })}
              className="accent-blue-600"
            />
            <span>Display HSN/SAC &amp; GST summary column in voucher PDFs</span>
          </label>
          <div className="pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => saveSettingsPatch({ voucherSettings: voucherCfg }, `${titleLabel} settings saved.`)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold"
            >
              <Save className="w-3.5 h-3.5" /> Save Settings
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (sec === 'templates') {
    return (
      <div className="max-w-2xl space-y-5">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">PDF Templates</h1>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium mb-1">Accent Color</label>
              <input
                type="color"
                value={tplCfg.themeColor || '#1D4ED8'}
                onChange={(e) => setTplCfg({ ...tplCfg, themeColor: e.target.value })}
                className="w-16 h-9 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Paper Size</label>
              <select
                value={tplCfg.paperSize || 'A4'}
                onChange={(e) => setTplCfg({ ...tplCfg, paperSize: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              >
                <option value="A4">A4 (210 x 297 mm)</option>
                <option value="A5">A5 (Thermal / Half Page)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Signatory Footer Label</label>
            <input
              value={tplCfg.footerText || ''}
              onChange={(e) => setTplCfg({ ...tplCfg, footerText: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            />
          </div>
          <div className="flex items-center gap-6">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={tplCfg.showLogo !== false}
                onChange={(e) => setTplCfg({ ...tplCfg, showLogo: e.target.checked })}
                className="accent-blue-600"
              />
              <span>Show Organisation Header</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={tplCfg.showGstSummary !== false}
                onChange={(e) => setTplCfg({ ...tplCfg, showGstSummary: e.target.checked })}
                className="accent-blue-600"
              />
              <span>Show Tax Summary</span>
            </label>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => saveSettingsPatch({ templateSettings: tplCfg }, 'PDF template settings saved.')}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold"
          >
            <Save className="w-3.5 h-3.5" /> Save Template
          </button>
        </div>
      </div>
    );
  }

  if (sec === 'organisation') {
    const saveOrg = async (e: React.FormEvent) => {
      e.preventDefault();
      setSaving(true);
      try {
        await api.put(`/books/organisations/${activeOrgId}`, orgForm);
        await refreshOrgs();
        await refreshWorkspace();
        notify('Organisation profile updated.');
      } catch (err: any) {
        notify(err.message || 'Unable to update organisation', 'error');
      } finally {
        setSaving(false);
      }
    };
    return (
      <div className="max-w-2xl space-y-5">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Organisation Settings</h1>
        <form onSubmit={saveOrg} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Organisation Name*</label>
            <input
              value={orgForm.name}
              onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            />
          </div>
          {meta.pmsClients.length > 0 && (
            <div>
              <label className="block font-medium mb-1">Linked PMS Client (Optional)</label>
              <select
                value={orgForm.pmsClientId}
                onChange={(e) => setOrgForm({ ...orgForm, pmsClientId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              >
                <option value="">Standalone Organisation</option>
                {meta.pmsClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.file_no})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex items-center gap-4">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={orgForm.gstRegistered}
                onChange={(e) => setOrgForm({ ...orgForm, gstRegistered: e.target.checked })}
                className="accent-blue-600"
              />
              <span>Registered in GST</span>
            </label>
          </div>
          {orgForm.gstRegistered && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium mb-1">GSTIN</label>
                <input
                  maxLength={15}
                  value={orgForm.gstin}
                  onChange={(e) => setOrgForm({ ...orgForm, gstin: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">GST Type</label>
                <select
                  value={orgForm.gstRegType}
                  onChange={(e) => setOrgForm({ ...orgForm, gstRegType: e.target.value as any })}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                >
                  <option value="Regular">Regular</option>
                  <option value="Composition">Composition</option>
                </select>
              </div>
            </div>
          )}
          <div>
            <label className="block font-medium mb-1">Address</label>
            <textarea
              rows={2}
              value={orgForm.address}
              onChange={(e) => setOrgForm({ ...orgForm, address: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold"
          >
            <Save className="w-3.5 h-3.5" /> Save Organisation
          </button>
        </form>
      </div>
    );
  }

  if (sec === 'lock-period') {
    return (
      <div className="max-w-xl space-y-5">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Lock className="w-5 h-5 text-blue-600" /> Lock Period
        </h1>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 text-xs">
          <p className="text-slate-600 dark:text-slate-300">
            Prevent creation, editing, deletion, or restoration of vouchers dated on or before the Lock Date. Leave blank to unlock all periods.
          </p>
          <div>
            <label className="block font-medium mb-1">Lock Entries Up To Date</label>
            <input
              type="date"
              value={lockPeriodDate}
              onChange={(e) => setLockPeriodDate(e.target.value)}
              className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono-tabular"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => saveSettingsPatch({ lockPeriodDate }, lockPeriodDate ? `Period locked up to ${lockPeriodDate}.` : 'Lock Period cleared.')}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold"
            >
              <Save className="w-3.5 h-3.5" /> Save Lock Date
            </button>
            {lockPeriodDate && (
              <button
                type="button"
                onClick={() => {
                  setLockPeriodDate('');
                  saveSettingsPatch({ lockPeriodDate: '' }, 'Lock Period unlocked.');
                }}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg font-medium"
              >
                Unlock All Dates
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (sec === 'custom-fields') {
    const addField = async () => {
      if (!newFieldLabel.trim()) return;
      const next = [...customFields, { id: Date.now().toString(36), label: newFieldLabel.trim(), required: newFieldReq }];
      setCustomFields(next);
      setNewFieldLabel('');
      setNewFieldReq(false);
      await saveSettingsPatch({ customFields: next }, 'Custom field added.');
    };
    return (
      <div className="max-w-2xl space-y-5">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Custom Fields</h1>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <input
              value={newFieldLabel}
              onChange={(e) => setNewFieldLabel(e.target.value)}
              placeholder="Field label (e.g. PO Reference, Vehicle No)"
              className="flex-1 min-w-[200px] px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            />
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={newFieldReq} onChange={(e) => setNewFieldReq(e.target.checked)} className="accent-blue-600" />
              <span>Required</span>
            </label>
            <button
              type="button"
              onClick={addField}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold"
            >
              Add Field
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {customFields.length === 0 ? (
              <div className="py-6 text-center text-slate-400">No custom fields defined yet.</div>
            ) : (
              customFields.map((cf) => (
                <div key={cf.id || cf.label} className="py-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-semibold">{cf.label}</span>
                    {cf.required && <span className="text-slate-400 ml-2">Required</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = customFields.filter((x) => (x.id || x.label) !== (cf.id || cf.label));
                      setCustomFields(next);
                      saveSettingsPatch({ customFields: next }, 'Custom field removed.');
                    }}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  if (sec === 'api-keys') {
    const createKey = async () => {
      const label = newKeyLabel.trim() || `Books Integration ${apiKeys.length + 1}`;
      setSaving(true);
      try {
        const res = await api.post(`/books/${activeOrgId}/api-keys`, { label });
        setApiKeys(Array.isArray(res?.apiKeys) ? res.apiKeys : []);
        setNewKeyLabel('');
        if (res?.plaintextKey) {
          setNewlyIssuedKey({ label: res.label || label, plaintextKey: res.plaintextKey });
          setCopiedNewKey(false);
        }
        notify('API Key generated securely. Copy it now—it will not be shown again.');
      } catch (err: any) {
        notify(err?.message || 'Unable to issue API key', 'error');
      } finally {
        setSaving(false);
      }
    };

    const revokeKey = async (keyId: string) => {
      setSaving(true);
      try {
        const res = await api.del(`/books/${activeOrgId}/api-keys/${encodeURIComponent(keyId)}`);
        setApiKeys(Array.isArray(res?.apiKeys) ? res.apiKeys : apiKeys.filter((x) => x.id !== keyId));
        notify('API key revoked.');
      } catch (err: any) {
        notify(err?.message || 'Unable to revoke API key', 'error');
      } finally {
        setSaving(false);
      }
    };

    return (
      <div className="max-w-2xl space-y-5">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-blue-600" /> API Keys
        </h1>

        {newlyIssuedKey && (
          <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-xl p-4 space-y-2 text-xs">
            <div className="font-semibold text-emerald-900 dark:text-emerald-200">
              One-Time Secret Key Issued ({newlyIssuedKey.label})
            </div>
            <p className="text-emerald-800 dark:text-emerald-300">
              Copy this API key now. Only a masked prefix and one-way cryptographic hash are retained on the server.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="flex-1 min-w-0 truncate px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-emerald-200 dark:border-emerald-800 font-mono text-[11px] select-all">
                {newlyIssuedKey.plaintextKey}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(newlyIssuedKey.plaintextKey).catch(() => {});
                  setCopiedNewKey(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-semibold whitespace-nowrap shrink-0"
              >
                {copiedNewKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedNewKey ? 'Copied' : 'Copy Key'}
              </button>
              <button
                type="button"
                onClick={() => setNewlyIssuedKey(null)}
                className="px-3 py-2 border border-emerald-300 dark:border-emerald-800 rounded-lg font-medium whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
          <div className="flex gap-2">
            <input
              value={newKeyLabel}
              onChange={(e) => setNewKeyLabel(e.target.value)}
              placeholder="Integration key label (e.g. Tally Bridge)"
              className="flex-1 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            />
            <button
              type="button"
              disabled={saving}
              onClick={createKey}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold whitespace-nowrap shrink-0"
            >
              Generate API Key
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {apiKeys.length === 0 ? (
              <div className="py-6 text-center text-slate-400">No Books API keys issued yet.</div>
            ) : (
              apiKeys.map((k) => (
                <div key={k.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <div className="font-semibold">{k.label}</div>
                    <div className="text-[11px] font-mono-tabular text-slate-400">
                      {k.maskedPreview || k.preview} · Created {k.createdAt}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => revokeKey(k.id)}
                    className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded"
                    aria-label="Revoke API key"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  if (sec === 'users') {
    return (
      <div className="max-w-3xl space-y-5">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <UserCheck className="w-5 h-5 text-blue-600" /> Organisation Users
        </h1>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2.5 px-4 text-left font-semibold">USER</th>
                <th className="py-2.5 px-4 text-left font-semibold">EMAIL</th>
                <th className="py-2.5 px-4 text-left font-semibold">DESIGNATION</th>
                <th className="py-2.5 px-4 text-left font-semibold">ROLE</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 px-4 font-semibold">{u.full_name}</td>
                  <td className="py-2.5 px-4 text-slate-500">{u.email}</td>
                  <td className="py-2.5 px-4">{u.designation || '-'}</td>
                  <td className="py-2.5 px-4 font-medium">{u.role}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Default: email-template
  return (
    <div className="max-w-2xl space-y-5">
      <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
        <Mail className="w-5 h-5 text-blue-600" /> Email Template
      </h1>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 text-xs">
        <div>
          <label className="block font-medium mb-1">Email Subject</label>
          <input
            value={emailTpl.subject || ''}
            onChange={(e) => setEmailTpl({ ...emailTpl, subject: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Email Body</label>
          <textarea
            rows={5}
            value={emailTpl.body || ''}
            onChange={(e) => setEmailTpl({ ...emailTpl, body: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
          />
          <p className="text-[11px] text-slate-400 mt-1">Supported placeholders: {'{{organisation}}'}, {'{{party_name}}'}</p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => saveSettingsPatch({ emailTemplate: emailTpl }, 'Email template saved.')}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold"
        >
          <Save className="w-3.5 h-3.5" /> Save Template
        </button>
      </div>
    </div>
  );
}

export function SendMultipleDocsPage() {
  const { notify } = useToast();
  const { activeOrgId, fy } = useBooks();

  const [search, setSearch] = useState('');
  const [parties, setParties] = useState<any[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedId, setExpandedId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    try {
      const res = await api.get<any[]>(`/books/${activeOrgId}/tools/multiple-docs?fy=${encodeURIComponent(fy)}&search=${encodeURIComponent(search)}`);
      setParties(res);
    } catch (err: any) {
      notify(err.message || 'Unable to load parties', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, fy, search, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const sendBulk = async () => {
    if (selectedIds.length === 0) {
      notify('Select at least one party account.', 'error');
      return;
    }
    setSending(true);
    try {
      const res = await api.post(`/books/${activeOrgId}/tools/send-multiple-docs`, { accountIds: selectedIds });
      const okCount = (res.results || []).filter((r: any) => r.ok).length;
      notify(`Processed ${res.results?.length || 0} party statements (${okCount} dispatched).`);
    } catch (err: any) {
      notify(err.message || 'Send failed', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Multiple Documents Tool</h1>
        <p className="text-xs text-slate-500 mt-0.5">Send multiple invoices and documents to creditors/debtors in bulk</p>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Select Creditor/Debtor Account</h2>
            <p className="text-xs text-slate-500">Click on an account below to view their documents and send bulk emails</p>
          </div>
          {parties.length > 0 && (
            <button
              type="button"
              disabled={sending || selectedIds.length === 0}
              onClick={sendBulk}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              {sending ? 'Sending...' : `Send Statements (${selectedIds.length})`}
            </button>
          )}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search accounts..."
            className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
          />
        </div>

        {loading ? (
          <div className="py-12 flex justify-center">
            <LoadingSpinner label="Scanning receivables & payables..." />
          </div>
        ) : parties.length === 0 ? (
          <div className="py-14 text-center space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">No Creditors/Debtors Found</h3>
            <p className="text-xs text-slate-500">There are no creditor or debtor accounts with outstanding balances.</p>
            <button
              type="button"
              onClick={load}
              className="inline-flex items-center gap-1.5 px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium hover:border-blue-500"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {parties.map((p) => {
              const checked = selectedIds.includes(p.accountId);
              const expanded = expandedId === p.accountId;
              return (
                <div key={p.accountId} className="py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            prev.includes(p.accountId) ? prev.filter((x) => x !== p.accountId) : [...prev, p.accountId]
                          )
                        }
                        className="accent-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? '' : p.accountId)}
                        className="text-left min-w-0"
                      >
                        <div className="font-semibold text-slate-900 dark:text-white">{p.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {p.nature} · {p.email || 'No email saved'}
                        </div>
                      </button>
                    </div>
                    <div className="font-mono-tabular font-bold shrink-0">
                      {fmtAmt(p.balance)} {p.balanceType}
                    </div>
                  </div>
                  {expanded && (p.vouchers || []).length > 0 && (
                    <div className="mt-2 ml-7 bg-slate-50 dark:bg-slate-800/50 rounded-lg p-3 space-y-1">
                      {p.vouchers.map((v: any) => (
                        <div key={v.id} className="flex items-center justify-between text-[11px]">
                          <span>
                            {v.voucher_date} · #{v.voucher_number || '-'}
                          </span>
                          <span className="font-mono-tabular font-semibold">{fmtAmt(v.total_amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function DeletedEntriesPage() {
  const { slug } = useParams<{ slug: string }>();
  const { notify } = useToast();
  const { activeOrgId, fy, refreshWorkspace } = useBooks();

  const cfg = VOUCHER_BY_SLUG[slug || 'sales'] || VOUCHER_BY_SLUG.sales;
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    try {
      const data = await api.get<any[]>(
        `/books/${activeOrgId}/vouchers?type=${encodeURIComponent(cfg.type)}&fy=${encodeURIComponent(fy)}&includeDeleted=1`
      );
      setRows(data);
    } catch (err: any) {
      notify(err.message || 'Unable to load deleted entries', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, cfg.type, fy, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const restoreVoucher = async (id: string) => {
    try {
      await api.post(`/books/${activeOrgId}/vouchers/${id}/restore`, {});
      notify(`${cfg.label} restored to active ledger.`);
      await load();
      await refreshWorkspace();
    } catch (err: any) {
      notify(err.message || 'Restore failed', 'error');
    }
  };

  const permanentDelete = async (id: string) => {
    try {
      await api.del(`/books/${activeOrgId}/vouchers/${id}/permanent`);
      notify(`${cfg.label} permanently deleted.`);
      await load();
    } catch (err: any) {
      notify(err.message || 'Permanent delete failed', 'error');
    }
  };

  return (
    <div className="space-y-4 max-w-6xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Deleted Entries · {cfg.pluralLabel}</h1>
        <p className="text-xs text-slate-500 mt-0.5">Restore soft-deleted vouchers back into accounts or remove them permanently.</p>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center">
            <LoadingSpinner label="Loading deleted vouchers..." />
          </div>
        ) : rows.length === 0 ? (
          <div className="py-16 text-center text-xs text-slate-400">No deleted {cfg.pluralLabel.toLowerCase()} in FY {fy}.</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2.5 px-4 text-left font-semibold">DATE</th>
                <th className="py-2.5 px-4 text-left font-semibold">NUMBER</th>
                <th className="py-2.5 px-4 text-left font-semibold">PARTY / ACCOUNT</th>
                <th className="py-2.5 px-4 text-right font-semibold">AMOUNT</th>
                <th className="py-2.5 px-4 text-left font-semibold">DELETED BY</th>
                <th className="py-2.5 px-4 text-right font-semibold">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-mono-tabular">{v.voucher_date}</td>
                  <td className="py-2.5 px-4 font-mono-tabular">{v.voucher_number || '-'}</td>
                  <td className="py-2.5 px-4 font-medium">{v.party_name || v.sourceAccountName || '-'}</td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold">{fmtAmt(v.total_amount)}</td>
                  <td className="py-2.5 px-4 text-slate-500">{v.deleted_by || '-'}</td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => restoreVoucher(v.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded font-semibold"
                      >
                        <RotateCcw className="w-3 h-3" /> Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => permanentDelete(v.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-red-200 text-red-600 hover:bg-red-50 rounded font-medium"
                      >
                        <Trash2 className="w-3 h-3" /> Delete Forever
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
