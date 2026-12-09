import React from 'react';
import { Link } from 'react-router-dom';
import { FileCheck2, Lock, Mail, MapPin, ShieldAlert, ShieldCheck } from 'lucide-react';
import { PublicFooter, PublicNavbar } from './PublicWebsite';

function LegalPageShell({
  kicker,
  title,
  lastUpdated,
  operatedBy,
  intro,
  activeTab,
  children,
}: {
  kicker: string;
  title: string;
  lastUpdated: string;
  operatedBy: string;
  intro: React.ReactNode;
  activeTab: 'terms' | 'privacy' | 'refund';
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-slate-950">
      <PublicNavbar />
      <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-12 sm:py-14">
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <Link
            to="/terms"
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              activeTab === 'terms'
                ? 'bg-[#2563EB] text-white border-[#2563EB]'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-[#2563EB]'
            }`}
          >
            Terms &amp; Conditions
          </Link>
          <Link
            to="/privacy"
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              activeTab === 'privacy'
                ? 'bg-[#2563EB] text-white border-[#2563EB]'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-[#2563EB]'
            }`}
          >
            Privacy Policy
          </Link>
          <Link
            to="/refund-policy"
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              activeTab === 'refund'
                ? 'bg-[#2563EB] text-white border-[#2563EB]'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-[#2563EB]'
            }`}
          >
            Refund &amp; Cancellation Policy
          </Link>
        </div>

        <header className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-xs">
          <p className="text-xs font-bold tracking-wider uppercase text-[#2563EB] dark:text-blue-400">
            {kicker}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-white mt-2">
            {title}
          </h1>
          <div className="mt-2.5 pb-4 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              <strong>Last Updated:</strong> {lastUpdated}
            </span>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <span>
              <strong>Operated By:</strong> {operatedBy}
            </span>
          </div>
          <p className="mt-4 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{intro}</p>
        </header>

        <div className="mt-6 space-y-5">{children}</div>

        <div className="mt-8 flex flex-wrap gap-3">
          {activeTab === 'privacy' && (
            <Link
              to="/pms/account/privacy"
              className="px-5 py-2.5 bg-[#0F172A] dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-4 h-4" />
              Open Privacy &amp; DPDP Rights Center
            </Link>
          )}
          <Link
            to="/register"
            className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            Start 7-Day Free Trial
          </Link>
          <Link
            to="/pricing"
            className="px-5 py-2.5 border border-slate-300 dark:border-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 text-slate-700 dark:text-slate-200 hover:border-[#2563EB]"
          >
            View Pricing
          </Link>
          <Link
            to="/contact"
            className="px-5 py-2.5 border border-slate-300 dark:border-slate-700 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 text-slate-700 dark:text-slate-200 hover:border-[#2563EB]"
          >
            Contact Support
          </Link>
        </div>

        <p className="mt-8 pt-4 border-t border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
          EasyFirms — Operated by EASYFIRM Softwares (Pune, Maharashtra, India)
        </p>
      </main>
      <PublicFooter />
    </div>
  );
}

export function TermsConditionsPage() {
  return (
    <LegalPageShell
      kicker="EASYFIRMS PRACTICE MANAGEMENT SOFTWARE"
      title="Terms and Conditions"
      lastUpdated="December 6, 2026"
      operatedBy="EASYFIRM Softwares (Pune, Maharashtra, India)"
      activeTab="terms"
      intro={
        <>
          Welcome to <strong>EasyFirms</strong> (&ldquo;Platform&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;, or
          &ldquo;our&rdquo;), a Practice Management Software (PMS) and workflow automation tool owned and operated by{' '}
          <strong>EASYFIRM Softwares</strong>, based in <strong>Pune, Maharashtra, India</strong>. By creating an
          account (Free Trial or Paid) or installing our browser extension, you (&ldquo;User&rdquo;, &ldquo;CA&rdquo;,
          &ldquo;Firm&rdquo;, or &ldquo;you&rdquo;) agree to these Terms and Conditions.
        </>
      }
    >
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white flex items-center gap-2">
          <FileCheck2 className="w-4 h-4 text-[#2563EB]" />
          1. Scope of Service &amp; Zero-Credential Browser Extension Disclaimer
        </h2>
        <ul className="list-disc pl-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <li>
            <strong>Software Only:</strong> EasyFirms provides practice management, client communication, and workflow
            automation tools. We are not a Chartered Accountancy firm and do not provide tax, audit, or legal advice.
          </li>
          <li>
            <strong>Zero-Credential Browser Extension Architecture:</strong> The EasyFirms fetching extension operates
            exclusively within your active, authenticated local browser session.{' '}
            <strong>
              EasyFirms does not ask for, collect, transmit, or store your government/tax portal usernames, passwords,
              or two-factor authentication (2FA) credentials on our servers.
            </strong>{' '}
            The extension only reads and syncs the specific status records visible on your active session when
            explicitly triggered by you, and all synced data is transmitted over encrypted HTTPS/TLS channels. You
            represent that you hold valid authorization to access the respective portals, and EasyFirms is not
            responsible for portal downtime, account restrictions, or government portal changes resulting from your use
            of the extension.
          </li>
        </ul>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
          2. Data Access &amp; DPDP Act, 2023 Compliance (Free Trial &amp; Paid Users)
        </h2>
        <ul className="list-disc pl-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <li>
            <strong>Data Fiduciary vs. Data Processor:</strong> When you upload, sync, or fetch client records
            (&ldquo;Client Data&rdquo;) on EasyFirms—whether on a <strong>Free Trial</strong> or a{' '}
            <strong>Paid Plan</strong>—<strong>you (the CA/Firm) act as the Data Fiduciary</strong>, and{' '}
            <strong>EasyFirms acts strictly as a Data Processor</strong> under India&apos;s Digital Personal Data
            Protection Act, 2023 (DPDPA).
          </li>
          <li>
            <strong>Client Consent Warranty:</strong> You represent and warrant that you have obtained valid, informed,
            and explicit consent from your clients (Data Principals) to store and process their personal and tax data
            using third-party cloud tools and messaging APIs. You agree to indemnify and hold EASYFIRM Softwares
            harmless against any claims, penalties, or disputes arising from missing or invalid client consent.
          </li>
          <li>
            <strong>Authorization to Access Free Trial &amp; Paid Data:</strong> EasyFirms does not sell, rent, or
            independently monetize Client Data. By using either our Free Trial or Paid Plans, you explicitly instruct
            and authorize EasyFirms to access, process, and analyze Client Data strictly for:
            <ul className="list-[circle] pl-5 mt-2 space-y-1.5 text-slate-600 dark:text-slate-300">
              <li>Executing automated workflows, dashboard metrics, and reminders triggered by you.</li>
              <li>Routing automated notifications through integrated APIs (such as WhatsApp APIs) as configured by you.</li>
              <li>Providing technical support, debugging, error monitoring, and verifying fair usage on Free Trial and Paid accounts.</li>
              <li>Maintaining system backups, security safeguards, and preventing platform abuse.</li>
            </ul>
          </li>
        </ul>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
          3. Third-Party APIs &amp; Integrations
        </h2>
        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          EasyFirms integrates with third-party service providers to deliver core functionality, including{' '}
          <strong>Cloud Infrastructure APIs</strong>, <strong>WhatsApp Business APIs</strong>, and{' '}
          <strong>Famgateway Payment APIs</strong>.
        </p>
        <ul className="list-disc pl-5 space-y-2 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <li>
            You agree to comply with the acceptable use policies of these third-party providers (including strict
            anti-spam and opt-in rules for WhatsApp API messaging).
          </li>
          <li>
            EasyFirms is not liable for message delivery failures, API rate limits, account bans caused by user misuse,
            or payment gateway delays originating from third-party providers.
          </li>
        </ul>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
          4. Free Trial, Paid Plans &amp; Strict No-Refund Policy
        </h2>
        <ul className="list-disc pl-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <li>
            <strong>Free Trial:</strong> We may offer a limited-time or feature-restricted Free Trial. We reserve the
            right to modify, limit, or terminate Free Trial access at any time without prior notice.
          </li>
          <li>
            <strong>Paid Subscriptions:</strong> Paid plans are billed in advance on a monthly or annual basis.
          </li>
          <li>
            <strong>Cancellation:</strong> You may cancel your subscription at any time from your dashboard or by
            emailing{' '}
            <a href="mailto:webpro.devolopers@gmail.com" className="font-semibold text-[#2563EB] dark:text-blue-400 hover:underline">
              webpro.devolopers@gmail.com
            </a>
            . Cancellation stops future recurring billing, and you will retain access until the end of your current paid
            billing cycle.
          </li>
          <li>
            <strong>Strict No-Refund Policy:</strong>{' '}
            <strong>All payments made to EasyFirms are final and strictly non-refundable.</strong> Because we offer a
            Free Trial for you to evaluate the software before paying, we do not offer full or partial refunds, credits,
            or prorated reimbursements for mid-cycle cancellations, unused subscription days, accidental renewals, or
            dissatisfaction after upgrading from a Free Trial. Please review our{' '}
            <Link to="/refund-policy" className="font-semibold text-[#2563EB] dark:text-blue-400 hover:underline">
              Refund and Cancellation Policy
            </Link>
            .
          </li>
          <li>
            <strong>Data Deletion After Trial or Cancellation:</strong> If you do not upgrade after your Free Trial ends,
            or if you cancel a Paid Plan, you must export your Client Data within <strong>15 days</strong>. After 15
            days, EasyFirms reserves the right to permanently delete your account and all associated Client Data.
          </li>
        </ul>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
          5. Limitation of Liability &amp; Governing Law
        </h2>
        <ul className="list-disc pl-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <li>
            <strong>Liability Cap:</strong> To the fullest extent permitted under Indian law, EasyFirms and EASYFIRM
            Softwares shall not be liable for any indirect, incidental, or consequential damages, data loss, or
            regulatory penalties. Total aggregate liability for any claim shall not exceed the amount paid by you to
            EasyFirms in the <strong>three (3) months</strong> immediately preceding the claim (or ₹1,000 if you are on
            a Free Trial).
          </li>
          <li>
            <strong>Jurisdiction:</strong> These Terms are governed by the laws of India. Any disputes shall be subject
            to the exclusive jurisdiction of the courts in <strong>Pune, Maharashtra, India</strong>.
          </li>
        </ul>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
          6. Contact Information
        </h2>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950 p-4 space-y-1.5 text-sm text-slate-700 dark:text-slate-200">
          <div>
            <strong>Business Entity:</strong> EASYFIRM Softwares (Platform: EasyFirms)
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
            <strong>Support &amp; Legal Email:</strong>{' '}
            <a href="mailto:webpro.devolopers@gmail.com" className="text-[#2563EB] dark:text-blue-400 font-semibold hover:underline">
              webpro.devolopers@gmail.com
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
            <strong>Location:</strong> Pune, Maharashtra, India
          </div>
        </div>
      </section>
    </LegalPageShell>
  );
}

export function PrivacyPolicyPage() {
  return (
    <LegalPageShell
      kicker="EASYFIRMS PRACTICE MANAGEMENT SOFTWARE"
      title="Privacy Policy"
      lastUpdated="December 6, 2026"
      operatedBy="EASYFIRM Softwares (Pune, Maharashtra, India)"
      activeTab="privacy"
      intro={
        <>
          This Privacy Policy describes how <strong>EasyFirms</strong> (owned and operated by{' '}
          <strong>EASYFIRM Softwares</strong>, &ldquo;we&rdquo;, &ldquo;us&rdquo;, or &ldquo;our&rdquo;) collects,
          processes, and safeguards personal data in compliance with India&apos;s{' '}
          <strong>Digital Personal Data Protection Act, 2023 (DPDPA)</strong> and applicable DPDP Rules.
        </>
      }
    >
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
          1. Role of EasyFirms Under the DPDP Act
        </h2>
        <ul className="list-disc pl-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <li>
            <strong>For Registered Users (CAs &amp; Firms):</strong> EasyFirms acts as the{' '}
            <strong>Data Fiduciary</strong> for your direct account, authentication, and subscription billing details.
          </li>
          <li>
            <strong>For Client Data (Free Trial &amp; Paid Plans):</strong> EasyFirms acts strictly as a{' '}
            <strong>Data Processor</strong>. We process your clients&apos; records solely on your documented
            instructions to deliver practice management and workflow automation features.
          </li>
        </ul>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
          2. Information We Collect &amp; Third-Party Sub-Processors
        </h2>
        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          To operate EasyFirms across both Free Trial and Paid accounts, we collect and transmit specific data through
          vetted third-party sub-processors:
        </p>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800/80 text-[#0F172A] dark:text-white text-xs uppercase tracking-wide">
                <th className="py-3 px-4 font-bold border-b border-slate-200 dark:border-slate-700">Data Category</th>
                <th className="py-3 px-4 font-bold border-b border-slate-200 dark:border-slate-700">
                  Examples of Data Collected
                </th>
                <th className="py-3 px-4 font-bold border-b border-slate-200 dark:border-slate-700">
                  Purpose &amp; API / Sub-Processor Used
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
              <tr>
                <td className="py-3 px-4 font-semibold text-[#0F172A] dark:text-white">User Account Info</td>
                <td className="py-3 px-4">Name, email address, phone number, firm name</td>
                <td className="py-3 px-4">
                  Account creation, authentication, trial tracking, and hosting via{' '}
                  <strong>Cloud Infrastructure APIs</strong>
                </td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-[#0F172A] dark:text-white">Billing &amp; Transaction Data</td>
                <td className="py-3 px-4">Payment status, transaction IDs, billing details</td>
                <td className="py-3 px-4">
                  Processing subscription payments and issuing receipts via <strong>Famgateway API</strong>
                </td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-[#0F172A] dark:text-white">Client &amp; Workflow Data</td>
                <td className="py-3 px-4">Client names, phone numbers, compliance statuses</td>
                <td className="py-3 px-4">
                  Workflow tracking, extension syncing, and automated client reminders via{' '}
                  <strong>WhatsApp Business API</strong>
                </td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-[#0F172A] dark:text-white">Technical &amp; Audit Logs</td>
                <td className="py-3 px-4">IP address, browser extension logs, access timestamps</td>
                <td className="py-3 px-4">
                  Debugging, abuse prevention, and security monitoring under DPDP Rules
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#2563EB]" />
          3. How We Access and Protect Data
        </h2>
        <ul className="list-disc pl-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <li>
            <strong>Purpose-Limited Internal Access:</strong> Access to production databases (for both Free Trial and
            Paid accounts) is strictly restricted to authorized system administrators solely for customer support
            requests, troubleshooting, abuse prevention, and system maintenance. We never sell or rent user or client
            data.
          </li>
          <li>
            <strong>Zero-Credential Browser Extension Architecture:</strong> The EasyFirms fetching extension operates
            exclusively within your active, authenticated local browser session.{' '}
            <strong>
              EasyFirms does not ask for, collect, transmit, or store your government/tax portal usernames, passwords,
              or two-factor authentication (2FA) credentials on our servers.
            </strong>{' '}
            The extension only reads and syncs the specific status records visible on your active session when
            explicitly triggered by you, and all synced data is transmitted over encrypted HTTPS/TLS channels.
          </li>
          <li>
            <strong>Security &amp; Retention:</strong> All data is encrypted in transit (HTTPS/TLS) and at rest. System
            access logs are retained for at least <strong>one (1) year</strong> to comply with Indian cybersecurity and
            DPDP rules. Free Trial client data is permanently deleted 15 days after trial expiration if the account is
            not upgraded.
          </li>
        </ul>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
          4. Your Rights Under the DPDP Act
        </h2>
        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          As a registered user (Data Principal for your own account data), you have the right to:
        </p>
        <ol className="list-decimal pl-5 space-y-2 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <li>
            <strong>Access:</strong> Request a summary of your personal account data processed by us.
          </li>
          <li>
            <strong>Correction &amp; Erasure:</strong> Request updates to inaccurate account details or deletion of your
            account data.
          </li>
          <li>
            <strong>Withdraw Consent:</strong> Withdraw your consent at any time (withdrawing consent for essential
            account data requires closing your account).
          </li>
          <li>
            <strong>Nominate:</strong> Nominate another individual to exercise your DPDP rights in the event of death or
            incapacity.
          </li>
        </ol>
        <div className="mt-3 rounded-xl border-l-4 border-[#2563EB] bg-blue-50/70 dark:bg-blue-950/30 p-4 text-sm text-slate-800 dark:text-slate-200">
          <strong>Note for Clients of CAs:</strong> If you are an end-client of a Chartered Accountant or firm using
          EasyFirms and wish to access, correct, or erase your tax or compliance records, please contact your Chartered
          Accountant directly, as they act as the Data Fiduciary for your records.
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
          5. Grievance Officer &amp; Contact Details
        </h2>
        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          For privacy questions, data deletion requests, or DPDP grievances, please contact our Grievance Officer:
        </p>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950 p-4 space-y-1.5 text-sm text-slate-700 dark:text-slate-200">
          <div>
            <strong>Grievance Officer / Proprietor:</strong> EASYFIRM Softwares
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
            <strong>Privacy &amp; Support Email:</strong>{' '}
            <a href="mailto:webpro.devolopers@gmail.com" className="text-[#2563EB] dark:text-blue-400 font-semibold hover:underline">
              webpro.devolopers@gmail.com
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
            <strong>Location:</strong> Pune, Maharashtra, India
          </div>
        </div>
        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          We acknowledge and respond to all grievances within 30 days. If you are unsatisfied with our resolution, you
          have the right to escalate the complaint to the <strong>Data Protection Board of India</strong>.
        </p>
      </section>
    </LegalPageShell>
  );
}

export function RefundPolicyPage() {
  return (
    <LegalPageShell
      kicker="EASYFIRMS PRACTICE MANAGEMENT SOFTWARE"
      title="Refund and Cancellation Policy"
      lastUpdated="December 6, 2026"
      operatedBy="EASYFIRM Softwares (Pune, Maharashtra, India)"
      activeTab="refund"
      intro={
        <>
          Thank you for choosing <strong>EasyFirms</strong> (owned and operated by{' '}
          <strong>EASYFIRM Softwares</strong>). Please read this Refund and Cancellation Policy carefully before
          purchasing any paid subscription plan.
        </>
      }
    >
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
          1. Evaluation via Free Trial
        </h2>
        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          We provide a <strong>Free Trial</strong> plan so that Chartered Accountants, tax practitioners, and firms can
          thoroughly test EasyFirms—including our practice management dashboard, active-session browser fetching
          extension, and API integrations—before making a financial commitment. We strongly encourage all users to
          complete their evaluation during the Free Trial period.
        </p>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-amber-600" />
          2. Strict No-Refund Policy
        </h2>
        <div className="rounded-xl border-l-4 border-[#2563EB] bg-blue-50/70 dark:bg-blue-950/30 p-4 text-sm font-semibold text-[#0F172A] dark:text-white">
          All subscription fees, add-on charges, and payments made to EasyFirms are final and strictly non-refundable.
        </div>
        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          Once a payment is processed through our payment gateway (<strong>Famgateway</strong> or any other authorized
          processor), we do <strong>not</strong> offer full or partial refunds, credits, or prorated reimbursements
          under any circumstances, including but not limited to:
        </p>
        <ul className="list-disc pl-5 space-y-2 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <li>Dissatisfaction with the software, user interface, or features after upgrading from a Free Trial.</li>
          <li>Failure to cancel a subscription before an automatic or manual renewal date.</li>
          <li>Unused subscription days, months, or underutilization of the platform.</li>
          <li>Changes in your firm&apos;s workflow, staff size, or business requirements.</li>
          <li>
            Temporary interruptions, rate limits, or policy changes in third-party APIs (such as WhatsApp Business APIs)
            or external government/tax portals.
          </li>
        </ul>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
          3. Subscription Cancellation
        </h2>
        <ul className="list-disc pl-5 space-y-2.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <li>
            <strong>How to Cancel:</strong> You may cancel your paid subscription at any time from your EasyFirms
            account billing dashboard or by sending an email request to{' '}
            <a href="mailto:webpro.devolopers@gmail.com" className="font-semibold text-[#2563EB] dark:text-blue-400 hover:underline">
              webpro.devolopers@gmail.com
            </a>{' '}
            at least 24 hours before your next billing cycle.
          </li>
          <li>
            <strong>Effect of Cancellation:</strong> Canceling your subscription stops future recurring billing. You
            will continue to have full access to your paid plan features until the end of your current active billing
            period. No refund will be issued for the remaining days of that billing cycle.
          </li>
        </ul>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
          4. Duplicate Payments or Technical Billing Errors
        </h2>
        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          The <strong>only</strong> exception to our Strict No-Refund Policy is a verified duplicate charge caused by a
          technical error on our billing system or payment gateway (for example, being charged twice for the exact same
          invoice).
        </p>
        <ul className="list-disc pl-5 space-y-2 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <li>
            If a verified duplicate transaction occurs, please email{' '}
            <a href="mailto:webpro.devolopers@gmail.com" className="font-semibold text-[#2563EB] dark:text-blue-400 hover:underline">
              webpro.devolopers@gmail.com
            </a>{' '}
            within <strong>7 days</strong> of the transaction with your payment receipt and transaction ID.
          </li>
          <li>
            Upon verification, the duplicate amount will be refunded to your original payment method within{' '}
            <strong>7 to 10 business days</strong>.
          </li>
        </ul>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
          5. Chargebacks &amp; Payment Disputes
        </h2>
        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          By purchasing a subscription on EasyFirms, you acknowledge and accept this Strict No-Refund Policy and agree
          not to file unjustified chargebacks or payment disputes with your bank or payment provider for valid
          subscription charges. We reserve the right to immediately suspend or terminate accounts involved in fraudulent
          chargebacks.
        </p>
      </section>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
          6. Contact Us
        </h2>
        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          If you have any questions regarding billing or this policy before purchasing a plan, please contact us at:
        </p>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950 p-4 space-y-1.5 text-sm text-slate-700 dark:text-slate-200">
          <div>
            <strong>Business Entity:</strong> EASYFIRM Softwares (Platform: EasyFirms)
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
            <strong>Billing &amp; Support Email:</strong>{' '}
            <a href="mailto:webpro.devolopers@gmail.com" className="text-[#2563EB] dark:text-blue-400 font-semibold hover:underline">
              webpro.devolopers@gmail.com
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
            <strong>Location:</strong> Pune, Maharashtra, India
          </div>
        </div>
      </section>
    </LegalPageShell>
  );
}
