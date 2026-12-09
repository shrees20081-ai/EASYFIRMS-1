import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Check, ExternalLink, MessageCircle, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { api } from '../../lib/api';

interface InquiryTemplate {
  id: string;
  label: string;
  badge: string;
  buildMessage: (firmName: string) => string;
}

const DEFAULT_WHATSAPP_NUMBER = '919823994723';

const INQUIRY_TEMPLATES: InquiryTemplate[] = [
  {
    id: 'demo',
    label: 'Book Live PMS Demo',
    badge: '15-min walkthrough',
    buildMessage: (firmName) =>
      `Hello EASYFIRMS Support, I would like to schedule a live demo of EASYFIRMS PMS for ${
        firmName ? `our practice (${firmName})` : 'our CA/tax practice'
      } covering GST/QRMP automation, client vault security, and invoicing.`,
  },
  {
    id: 'trial',
    label: '7-Day Trial & Excel Import',
    badge: '2 GB Vault',
    buildMessage: (firmName) =>
      `Hello EASYFIRMS Support, we want to start a 7-day free trial for ${
        firmName || 'our firm'
      } and get help importing our existing Excel client master.`,
  },
  {
    id: 'pricing',
    label: 'Annual Firm Plan Inquiry',
    badge: 'Zero GST',
    buildMessage: (firmName) =>
      `Hello EASYFIRMS Support, please share details on annual firm pricing (Starter ₹4,999 / Growth ₹10,999 / Scale ₹19,999) for ${
        firmName || 'our practice'
      }.`,
  },
];

export function WhatsAppSupportWidget() {
  const { pathname } = useLocation();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('demo');
  const [firmName, setFirmName] = useState('');
  const [customMessage, setCustomMessage] = useState(() => INQUIRY_TEMPLATES[0].buildMessage(''));
  const [whatsappNumber, setWhatsappNumber] = useState(DEFAULT_WHATSAPP_NUMBER);
  const [displayPhone, setDisplayPhone] = useState('+91 98239 94723');

  // Defense-in-depth: hide on authenticated workspace and auth/checkout routes
  const hiddenRoute =
    pathname.startsWith('/pms/') ||
    pathname.startsWith('/account') ||
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/checkout';

  useEffect(() => {
    if (hiddenRoute) return;
    let active = true;
    api
      .get('/public/support-config')
      .then((res: any) => {
        if (!active || !res) return;
        const cleanDigits = String(res.whatsappPhoneNumber || '').replace(/\D+/g, '');
        if (cleanDigits === DEFAULT_WHATSAPP_NUMBER) {
          setWhatsappNumber(cleanDigits);
        } else {
          setWhatsappNumber(DEFAULT_WHATSAPP_NUMBER);
        }
        if (res.displayPhone) {
          setDisplayPhone(String(res.displayPhone));
        }
      })
      .catch(() => {
        // fallback cleanly to confirmed 919823994723
      });
    return () => {
      active = false;
    };
  }, [hiddenRoute]);

  const applyTemplate = (templateId: string, nextFirmName = firmName) => {
    setSelectedTemplateId(templateId);
    const tpl = INQUIRY_TEMPLATES.find((t) => t.id === templateId) || INQUIRY_TEMPLATES[0];
    setCustomMessage(tpl.buildMessage(nextFirmName.trim()));
  };

  const whatsappUrl = useMemo(() => {
    const targetDigits = whatsappNumber || DEFAULT_WHATSAPP_NUMBER;
    const msg = customMessage.trim() || INQUIRY_TEMPLATES[0].buildMessage(firmName.trim());
    return `https://wa.me/${targetDigits}?text=${encodeURIComponent(msg)}`;
  }, [whatsappNumber, customMessage, firmName]);

  if (hiddenRoute) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2.5 max-w-[calc(100vw-2rem)]">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-[340px] max-w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden text-left"
          >
            {/* Header */}
            <div className="px-4 py-3 bg-teal-700 text-white flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold leading-tight">Talk to EASYFIRMS Support</div>
                <div className="text-[11px] text-teal-100 font-mono-tabular mt-0.5">
                  WhatsApp · {displayPhone}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close WhatsApp support card"
                className="p-1 rounded-lg hover:bg-teal-800/80 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Inquiry Templates + Editable Message */}
            <div className="p-4 space-y-3">
              <div>
                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Choose Inquiry Template
                </div>
                <div className="space-y-1.5">
                  {INQUIRY_TEMPLATES.map((tpl) => {
                    const active = selectedTemplateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => applyTemplate(tpl.id)}
                        className={`w-full px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                          active
                            ? 'bg-teal-50 dark:bg-teal-950/40 border-teal-600 text-teal-900 dark:text-teal-200 font-semibold'
                            : 'bg-slate-50/70 dark:bg-slate-950/50 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-teal-400'
                        }`}
                      >
                        <span className="truncate">{tpl.label}</span>
                        <span className="text-[10px] font-medium text-teal-700 dark:text-teal-400 shrink-0 inline-flex items-center gap-1">
                          {active && <Check className="w-3 h-3" />}
                          {tpl.badge}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="wa-support-firm" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Firm Name (Optional)
                </label>
                <input
                  id="wa-support-firm"
                  type="text"
                  value={firmName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFirmName(val);
                    applyTemplate(selectedTemplateId, val);
                  }}
                  placeholder="e.g. Deshmukh & Associates"
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label htmlFor="wa-support-msg" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Pre-Filled Message
                </label>
                <textarea
                  id="wa-support-msg"
                  rows={3}
                  value={customMessage}
                  onChange={(e) => setCustomMessage(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 leading-relaxed"
                />
              </div>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <MessageCircle className="w-4 h-4" />
                Chat on WhatsApp
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact Floating Trigger Button (zero pulsing dot) */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Talk to Support on WhatsApp"
        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold shadow-lg border border-teal-500/40 transition-colors whitespace-nowrap"
      >
        <MessageCircle className="w-4 h-4 shrink-0" />
        <span>Talk to Support</span>
      </button>
    </div>
  );
}
