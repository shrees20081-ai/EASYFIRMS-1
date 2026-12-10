export interface SeoRouteMeta {
  title: string;
  description: string;
  keywords: string;
  robots: string;
  ogType?: string;
  jsonLd?: Record<string, unknown>;
}

export const CANONICAL_PUBLIC_SITE_URL = 'https://easyfirm.rf.gd';

export const SITEMAP_PUBLIC_ROUTES: Array<{ path: string; changefreq: string; priority: string }> = [
  { path: '/', changefreq: 'weekly', priority: '1.0' },
  { path: '/ca-practice-management-software', changefreq: 'weekly', priority: '0.95' },
  { path: '/gst-compliance-software', changefreq: 'weekly', priority: '0.95' },
  { path: '/tax-audit-task-management', changefreq: 'weekly', priority: '0.9' },
  { path: '/ca-firm-billing-software', changefreq: 'weekly', priority: '0.9' },
  { path: '/tds-return-filing-software', changefreq: 'weekly', priority: '0.9' },
  { path: '/mca-roc-compliance-software', changefreq: 'weekly', priority: '0.9' },
  { path: '/dsc-client-vault-software', changefreq: 'weekly', priority: '0.9' },
  { path: '/cloud-accounting-for-ca-firms', changefreq: 'weekly', priority: '0.9' },
  { path: '/pms', changefreq: 'weekly', priority: '0.9' },
  { path: '/pricing', changefreq: 'weekly', priority: '0.9' },
  { path: '/tools/gst-calculators', changefreq: 'monthly', priority: '0.85' },
  { path: '/tools/gst-due-date-calendar', changefreq: 'monthly', priority: '0.85' },
  { path: '/tools/income-tax-due-date-calendar', changefreq: 'monthly', priority: '0.85' },
  { path: '/tools/tds-due-date-calendar', changefreq: 'monthly', priority: '0.85' },
  { path: '/compare/easyfirms-vs-excel', changefreq: 'monthly', priority: '0.85' },
  { path: '/compare/flat-pricing-vs-per-user-ca-software', changefreq: 'monthly', priority: '0.85' },
  { path: '/ca-software-mumbai', changefreq: 'monthly', priority: '0.8' },
  { path: '/ca-software-delhi', changefreq: 'monthly', priority: '0.8' },
  { path: '/ca-software-bengaluru', changefreq: 'monthly', priority: '0.8' },
  { path: '/ca-software-ahmedabad', changefreq: 'monthly', priority: '0.8' },
  { path: '/tools', changefreq: 'monthly', priority: '0.7' },
  { path: '/books', changefreq: 'monthly', priority: '0.65' },
  { path: '/websites', changefreq: 'monthly', priority: '0.6' },
  { path: '/about', changefreq: 'monthly', priority: '0.6' },
  { path: '/faq', changefreq: 'monthly', priority: '0.7' },
  { path: '/support', changefreq: 'monthly', priority: '0.6' },
  { path: '/contact', changefreq: 'monthly', priority: '0.7' },
  { path: '/download', changefreq: 'monthly', priority: '0.85' },
  { path: '/privacy', changefreq: 'yearly', priority: '0.4' },
  { path: '/terms', changefreq: 'yearly', priority: '0.4' },
  { path: '/refund-policy', changefreq: 'yearly', priority: '0.4' },
];

const DEFAULT_OG_IMAGE_PATH = '/src/assets/images/pms_dashboard_desktop_1796363985900.jpg';
const DEFAULT_LOGO_PATH = '/assets/aistudio/EASYFIRMS_software_logo___3_Dec_2026__11.03_am_11fccc06.png';

export function normalizePublicOrigin(raw?: string, fallback = CANONICAL_PUBLIC_SITE_URL): string {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed || trimmed.includes('MY_APP_URL')) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // fallback below
  }
  return fallback;
}

export function routePathToSeoFilename(routePath: string): string {
  const clean = (routePath || '/').split('?')[0].replace(/^\/+|\/+$/g, '');
  if (!clean) return 'home.html';
  return `${clean.replace(/\//g, '__')}.html`;
}

export const RAILWAY_CROSSHOST_SITEMAP_URL = 'https://easyfirms-production.up.railway.app/easyfirm-sitemap.xml';

export function generateRobotsTxt(origin: string, disallowAll = false): string {
  const cleanOrigin = normalizePublicOrigin(origin);
  if (disallowAll) {
    return [
      'User-agent: *',
      'Disallow: /',
      '',
    ].join('\n');
  }
  return [
    'User-agent: *',
    'Allow: /',
    'Allow: /ca-practice-management-software',
    'Allow: /gst-compliance-software',
    'Allow: /tax-audit-task-management',
    'Allow: /ca-firm-billing-software',
    'Allow: /tds-return-filing-software',
    'Allow: /mca-roc-compliance-software',
    'Allow: /dsc-client-vault-software',
    'Allow: /cloud-accounting-for-ca-firms',
    'Allow: /pricing',
    'Allow: /tools/',
    'Allow: /compare/',
    'Allow: /ca-software-mumbai',
    'Allow: /ca-software-delhi',
    'Allow: /ca-software-bengaluru',
    'Allow: /ca-software-ahmedabad',
    'Allow: /privacy',
    'Allow: /terms',
    'Allow: /refund-policy',
    'Disallow: /dashboard',
    'Disallow: /dashboard/',
    'Disallow: /pms/',
    'Disallow: /account/',
    'Disallow: /api/',
    'Disallow: /login',
    'Disallow: /register',
    'Disallow: /checkout',
    'Disallow: /onboarding/',
    `Sitemap: ${cleanOrigin}/sitemap.xml`,
    '',
  ].join('\n');
}

export function generateSitemapXml(origin: string): string {
  const cleanOrigin = normalizePublicOrigin(origin);
  const lastMod = new Date().toISOString().slice(0, 10);
  const urlNodes = SITEMAP_PUBLIC_ROUTES.map(
    (r) =>
      `  <url>\n    <loc>${cleanOrigin}${r.path}</loc>\n    <lastmod>${lastMod}</lastmod>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`
  ).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes}\n</urlset>\n`;
}

const HOME_FAQ_ENTITIES = [
  {
    '@type': 'Question',
    name: 'How is EASYFIRMS priced compared to per-user CA practice management software?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'EASYFIRMS uses flat annual pricing per firm starting at ₹4,999/year (Starter: 5 users, 500 clients), ₹10,999/year (Growth: 15 users, 1,000 clients), and ₹19,999/year (Scale: unlimited users, 3,000 clients) with zero GST surcharge. Unlike per-seat tools that charge ₹4,000–₹7,000 per user every year, you never pay extra penalties when articles or tax managers join within your tier.',
    },
  },
  {
    '@type': 'Question',
    name: 'How does EASYFIRMS automate monthly GST, QRMP (IFF, PMT-06, GSTR-3B), and annual returns?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'Each client master profile stores GST applicability, registration type (Regular or Composition), and QRMP filing frequency. EASYFIRMS automatically generates GSTR-1, GSTR-3B, QRMP IFF (13th), PMT-06 challan (25th), Composition CMP-08, GSTR-4, and annual GSTR-9/9C tasks with built-in duplicate-period guards so monthly and quarterly deadlines never collide.',
    },
  },
  {
    '@type': 'Question',
    name: 'How secure is the AES-256 client portal vault for GST, Income Tax, TRACES, and MCA passwords?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'All client GST, Income Tax, TRACES, MCA V3, and DSC passwords are encrypted at rest on the server using AES-256-GCM encryption. Passwords remain masked by default across the workspace, role permissions restrict who can reveal secrets, and every reveal click is recorded in the firm audit log with user name and timestamp.',
    },
  },
  {
    '@type': 'Question',
    name: 'Can we migrate our existing client master and compliance data from Excel without manual re-entry?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'Yes. Download our structured XLSX template from Clients -> Import, paste your existing Excel client register with PAN, GSTIN, File No, and QRMP status, preview column validation errors before committing, and import hundreds of clients in minutes—or call +91 98239 94723 for guided migration.',
    },
  },
  {
    '@type': 'Question',
    name: 'Does EASYFIRMS track Digital Signature Certificate (DSC) expiry dates and physical token in/out logs?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'Yes. Every client and contact person record tracks Class-3 DSC expiry dates with automated renewal alerts alongside our Register In/Out module, which logs physical USB DSC tokens, signed balance sheets, and client files by cupboard shelf and recipient signature.',
    },
  },
  {
    '@type': 'Question',
    name: 'How do Role-Based Access Control (RBAC) and article assistant timesheets work?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'Partners configure Admin, Manager, and Employee (Article Assistant) roles with granular rights for viewing client logins, deleting tasks, exporting lists, and approving fee invoices. Staff log live task timers and daily attendance directly in the workspace, feeding partner capacity and client profitability reports.',
    },
  },
  {
    '@type': 'Question',
    name: 'Can partners manage multiple CA firms or branches from a single login?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'Yes. Multi-partner and multi-branch practices can manage multiple practicing entities (CA firm, CS firm, or tax consultancy) under one authenticated partner login using the Account -> Firms switcher, while keeping each entity’s clients, tasks, vaults, and billing strictly isolated.',
    },
  },
  {
    '@type': 'Question',
    name: 'Does EASYFIRMS send automated WhatsApp and email reminders to clients for pending documents and fees?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'Yes. Trigger single-click or bulk WhatsApp and email reminders using pre-approved templates for GST purchase registers, TDS challan approvals, DSC renewals, and pending fee invoices—cutting manual WhatsApp follow-up calls by over 65% during peak filing weeks.',
    },
  },
  {
    '@type': 'Question',
    name: 'Where is our firm’s client data hosted, and what backup/export options do we have?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'Your practice records and client documents persist directly in encrypted cloud infrastructure backed by TrigisAPI and automated Cloudflare R2/D1 failover, with strict firm-level tenant isolation and permission-checked downloads. You can export client masters, task registers, and fee reports to XLSX/CSV anytime.',
    },
  },
  {
    '@type': 'Question',
    name: 'Is there a lock-in period, and what happens after the 7-day free trial ends?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'There is zero long-term lock-in. Every new firm receives a full-featured 7-day free trial with a 2 GB encrypted document vault and no credit card required upfront. After 7 days, your data stays safely preserved and you can activate any flat annual plan instantly via UPI.',
    },
  },
  {
    '@type': 'Question',
    name: 'Does EASYFIRMS cover Income Tax 44AB tax audits, TDS 24Q/26Q, and MCA/ROC AOC-4 deadlines?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'Yes. Beyond GST, EASYFIRMS includes pre-mapped recurring schedules and checklists for ITR-1 to ITR-7, Section 44AB Form 3CA/3CB/3CD Tax Audits, Section 211 Advance Tax instalments, quarterly TDS/TCS (24Q/26Q/27Q/27EQ), and MCA/ROC filings including AOC-4, MGT-7, DPT-3, and DIR-3 KYC.',
    },
  },
  {
    '@type': 'Question',
    name: 'Can we track live filing status and avoid duplicate tasks during peak GST due dates?',
    acceptedAnswer: {
      '@type': 'Answer',
      text: 'Yes. Duplicate-period guards block accidental double task creation for the same client, task type, and financial period, while successor task automation triggers follow-up steps (such as GSTR-3B or fee invoicing) automatically as soon as preparation or filing completes.',
    },
  },
];

export function resolveSeoRouteMeta(rawPath: string, origin: string): SeoRouteMeta {
  const cleanOrigin = normalizePublicOrigin(origin);
  const pathname = (rawPath || '/').split('?')[0].replace(/\/+$/, '') || '/';
  const canonicalUrl = `${cleanOrigin}${pathname === '/' ? '/' : pathname}`;
  const ogImage = `${cleanOrigin}${DEFAULT_OG_IMAGE_PATH}`;
  const logoUrl = `${cleanOrigin}${DEFAULT_LOGO_PATH}`;

  if ((pathname.startsWith('/pms') && pathname !== '/pms') || pathname.startsWith('/account') || pathname.startsWith('/onboarding')) {
    return {
      title: 'Protected Workspace | EASYFIRMS CA Software',
      description: 'Authenticated CA practice management workspace for GST, ITR, MCA tasks, encrypted vaults, and firm billing.',
      keywords: 'EASYFIRMS PMS workspace, CA office login',
      robots: 'noindex, nofollow',
    };
  }

  if (pathname === '/login' || pathname === '/register' || pathname === '/checkout') {
    const authTitles: Record<string, { title: string; description: string }> = {
      '/login': {
        title: 'Sign In to EASYFIRMS – CA Practice Workspace',
        description: 'Sign in to your EASYFIRMS Chartered Accountancy workspace to manage GST, ITR, TDS, and MCA tasks.',
      },
      '/register': {
        title: 'Start 7-Day Free Trial | EASYFIRMS CA Software',
        description: 'Create your EASYFIRMS CA firm workspace with 2 GB encrypted cloud vault storage and zero GST.',
      },
      '/checkout': {
        title: 'FamGateway UPI Checkout | EASYFIRMS Subscription',
        description: 'Complete your EASYFIRMS flat annual CA firm subscription via FamGateway UPI.',
      },
    };
    return {
      ...authTitles[pathname],
      keywords: 'EASYFIRMS CA software login, start trial, CA practice management software',
      robots: 'noindex, nofollow',
    };
  }

  const orgNode = {
    '@type': 'Organization',
    name: 'EASYFIRMS Software Pvt. Ltd.',
    url: cleanOrigin,
    logo: logoUrl,
    email: 'support@easyfirms.in',
    telephone: '+91-98239-94723',
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Mumbai & Pune',
      addressRegion: 'Maharashtra',
      addressCountry: 'IN',
    },
    areaServed: 'IN',
  };

  const baseAppNode = {
    '@type': 'SoftwareApplication',
    name: 'EASYFIRMS PMS',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web Browser',
    url: canonicalUrl,
    image: ogImage,
    description:
      'All-in-one Practice Management Software for Indian Chartered Accountants, Tax Practitioners, and CS firms.',
    offers: {
      '@type': 'AggregateOffer',
      priceCurrency: 'INR',
      lowPrice: '4999',
      highPrice: '19999',
      offerCount: '3',
    },
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: '4.9',
      ratingCount: '1500',
      bestRating: '5',
      worstRating: '1',
    },
  };

  const routeCatalog: Record<string, Omit<SeoRouteMeta, 'robots'>> = {
    '/': {
      title: 'EASYFIRMS – CA Practice Management Software India',
      description:
        'CA Practice Management Software for Indian CA firms. Automate GST QRMP, ITR, TDS & MCA tasks, encrypt vaults & bill from ₹4,999/yr. Start 7-day free trial.',
      keywords:
        'CA Practice Management Software India, Chartered Accountant Office Management Software, GST & Income Tax Compliance Tracker, CA Firm Task Management Software, Client Password Vault for CAs, DSC Expiry Management Software, QRMP & GSTR-3B Tracking Tool, Tally & Excel Alternative for CA Firms',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          orgNode,
          { '@type': 'WebSite', name: 'EASYFIRMS', url: cleanOrigin },
          baseAppNode,
          { '@type': 'FAQPage', mainEntity: HOME_FAQ_ENTITIES },
        ],
      },
    },
    '/ca-practice-management-software': {
      title: 'CA Practice Management Software India | EASYFIRMS',
      description:
        'Built for Indian CA firms. Replace spreadsheets with automated GST/ITR/MCA calendars, AES-256 client vaults, DSC alerts & flat ₹4,999/yr billing.',
      keywords:
        'CA practice management software, Chartered Accountant office software, CA client management system, CA workflow automation India, multi-firm CA software',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          orgNode,
          baseAppNode,
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanOrigin}/` },
              { '@type': 'ListItem', position: 2, name: 'CA Practice Management Software', item: canonicalUrl },
            ],
          },
        ],
      },
    },
    '/gst-compliance-software': {
      title: 'GST Compliance & QRMP Automation Software | EASYFIRMS',
      description:
        'Automate GSTR-1, GSTR-3B, QRMP IFF, PMT-06, CMP-08, GSTR-9 & 9C return tracking with zero duplicate periods and portal verification.',
      keywords:
        'GST compliance software for CAs, QRMP return tracker, GSTR-1 GSTR-3B task management software, GST automation software India, GSTR-9 checklist software',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          orgNode,
          baseAppNode,
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanOrigin}/` },
              { '@type': 'ListItem', position: 2, name: 'GST Compliance Software', item: canonicalUrl },
            ],
          },
        ],
      },
    },
    '/tax-audit-task-management': {
      title: 'Income Tax, TDS & 44AB Audit Tracker | EASYFIRMS',
      description:
        'Track Form 3CA/3CB/3CD Tax Audits, ITR-1 to ITR-7, 24Q/26Q TDS returns, Advance Tax instalments, ROC AOC-4 & DSC expiry alerts in one dashboard.',
      keywords:
        'tax audit task management software, Income Tax compliance software for CA, 44AB audit checklist tool, TDS 26Q tracker software, DSC expiry reminder CA firm',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          orgNode,
          baseAppNode,
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanOrigin}/` },
              { '@type': 'ListItem', position: 2, name: 'Tax & Audit Task Management', item: canonicalUrl },
            ],
          },
        ],
      },
    },
    '/ca-firm-billing-software': {
      title: 'CA Firm Billing & Staff Timesheet Software | EASYFIRMS',
      description:
        'Convert completed GST/ITR tasks into fee invoices automatically, track client expenses, manage receipts, and measure staff profitability.',
      keywords:
        'CA firm billing software, Chartered Accountant invoice software, CA retainer fee management, staff timesheet software for CA firms',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          orgNode,
          baseAppNode,
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanOrigin}/` },
              { '@type': 'ListItem', position: 2, name: 'CA Firm Billing Software', item: canonicalUrl },
            ],
          },
        ],
      },
    },
    '/tds-return-filing-software': {
      title: 'TDS Return & 24Q/26Q Compliance Software | EASYFIRMS',
      description:
        'Automate Form 24Q, 26Q, 27Q & 27EQ TDS tasks, challan due dates, Form 16/16A follow-ups & TRACES credential vaults for Indian CA firms.',
      keywords:
        'TDS return software for CAs, 24Q 26Q tracker software, TRACES compliance software India, Form 16 tracking tool CA firms',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          orgNode,
          baseAppNode,
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanOrigin}/` },
              { '@type': 'ListItem', position: 2, name: 'TDS Return Filing Software', item: canonicalUrl },
            ],
          },
        ],
      },
    },
    '/mca-roc-compliance-software': {
      title: 'MCA & ROC Annual Compliance Software | EASYFIRMS',
      description:
        'Track ROC AOC-4, MGT-7, ADT-1, DPT-3, DIR-3 KYC & LLP Form 8/11 filings alongside DIN & Class-3 DSC expiry alerts in one workspace.',
      keywords:
        'MCA ROC compliance software, CS firm practice management software, AOC-4 MGT-7 tracker, LLP Form 11 compliance software India',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          orgNode,
          baseAppNode,
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanOrigin}/` },
              { '@type': 'ListItem', position: 2, name: 'MCA & ROC Compliance Software', item: canonicalUrl },
            ],
          },
        ],
      },
    },
    '/dsc-client-vault-software': {
      title: 'Encrypted Client Password & DSC Vault | EASYFIRMS',
      description:
        'Store client GST, Income Tax, TRACES, MCA logins & DSC token expiry dates with AES-256-GCM encryption, RBAC controls & full audit logs.',
      keywords:
        'CA client password manager, encrypted DSC tracker software, GST ITR login vault for CA firms, AES-256 client portal vault',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          orgNode,
          baseAppNode,
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanOrigin}/` },
              { '@type': 'ListItem', position: 2, name: 'DSC & Client Vault Software', item: canonicalUrl },
            ],
          },
        ],
      },
    },
    '/cloud-accounting-for-ca-firms': {
      title: 'Cloud Accounting & GST Books for CA Firms | EASYFIRMS',
      description:
        'Run multi-client GST invoicing, purchase vouchers, balance sheets, P&L & stock reports inside EASYFIRMS Books alongside your PMS workspace.',
      keywords:
        'cloud accounting software for CA firms, GST voucher software India, multi-company CA accounting, EASYFIRMS Books',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          orgNode,
          baseAppNode,
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanOrigin}/` },
              { '@type': 'ListItem', position: 2, name: 'Cloud Accounting for CA Firms', item: canonicalUrl },
            ],
          },
        ],
      },
    },
    '/pms': {
      title: 'EASYFIRMS PMS – CA Task & Client Vault Software',
      description:
        'Automate GSTR-1, QRMP, ITR, TDS, and MCA deadlines with AES-256 encrypted client portal vaults, staff attendance, live timers, and firm billing.',
      keywords: 'EASYFIRMS PMS, CA practice workspace, client portal vault, CA staff attendance software',
      jsonLd: { '@context': 'https://schema.org', '@graph': [orgNode, baseAppNode] },
    },
    '/pricing': {
      title: 'CA Software Pricing from ₹4,999/yr (Zero GST) | EASYFIRMS',
      description:
        'Transparent flat annual pricing per CA firm starting at ₹4,999/year with zero GST and no per-user surcharges. Start your 7-day free trial today.',
      keywords: 'CA practice management software pricing, affordable CA office software India, ₹4999 CA software',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: 'EASYFIRMS Practice Management Software',
        image: ogImage,
        description: 'Flat annual subscription plans for Indian CA, CS, and tax firms with zero GST.',
        brand: { '@type': 'Brand', name: 'EASYFIRMS' },
        offers: [
          { '@type': 'Offer', name: 'Starter Practice', price: '4999', priceCurrency: 'INR', availability: 'https://schema.org/InStock', url: canonicalUrl },
          { '@type': 'Offer', name: 'Growth Firm', price: '10999', priceCurrency: 'INR', availability: 'https://schema.org/InStock', url: canonicalUrl },
          { '@type': 'Offer', name: 'Scale Practice', price: '19999', priceCurrency: 'INR', availability: 'https://schema.org/InStock', url: canonicalUrl },
        ],
      },
    },
    '/tools/gst-calculators': {
      title: 'Free GST, Late Fee & Advance Tax Calculators | EASYFIRMS',
      description:
        'Calculate CGST/SGST/IGST splits, GSTR-3B daily late fees, and Section 211 advance tax instalments instantly with zero login required.',
      keywords: 'free GST calculator, GSTR-3B late fee calculator, Section 211 advance tax calculator, CA online tools',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'EASYFIRMS GST & Tax Calculators',
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'All',
        url: canonicalUrl,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
      },
    },
    '/tools/gst-due-date-calendar': {
      title: 'GST Due Date Calendar FY 2025-26 & 2026-27 | EASYFIRMS',
      description:
        'Complete interactive GST due-date calendar covering GSTR-1, GSTR-3B, QRMP IFF, PMT-06, Composition CMP-08, GSTR-4 & annual GSTR-9/9C deadlines.',
      keywords:
        'GST due date calendar India, GSTR-1 GSTR-3B due dates, QRMP IFF PMT-06 schedule, CMP-08 due dates FY 2025-26',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'EASYFIRMS Interactive GST Due-Date Calendar',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'All',
        url: canonicalUrl,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
      },
    },
    '/tools/income-tax-due-date-calendar': {
      title: 'Income Tax & 44AB Audit Due Date Calendar | EASYFIRMS',
      description:
        'Track Section 211 Advance Tax dates, Form 3CA/3CB/3CD Tax Audit deadlines, ITR-1 to ITR-7 due dates & transfer pricing cutoffs cleanly.',
      keywords:
        'Income Tax due date calendar India, Section 44AB tax audit due date, Advance Tax due dates, ITR filing calendar',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'EASYFIRMS Income Tax & Audit Due-Date Calendar',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'All',
        url: canonicalUrl,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
      },
    },
    '/tools/tds-due-date-calendar': {
      title: 'TDS & TCS Due Date Calendar (24Q/26Q/27Q) | EASYFIRMS',
      description:
        'Interactive TDS compliance calendar for monthly challan 281 payments, quarterly 24Q/26Q/27Q/27EQ returns & Form 16/16A certificate cutoffs.',
      keywords:
        'TDS due date calendar, 24Q 26Q return due dates, TDS challan payment due date, Form 16 16A deadline India',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'EASYFIRMS Interactive TDS & TCS Due-Date Calendar',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'All',
        url: canonicalUrl,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
      },
    },
    '/compare/easyfirms-vs-excel': {
      title: 'EASYFIRMS PMS vs Excel Spreadsheets for CAs | EASYFIRMS',
      description:
        'Compare automated GST/ITR period creation, AES-256 encrypted client vaults & live staff timers against fragile Excel sheets and WhatsApp trackers.',
      keywords:
        'CA office Excel replacement, EASYFIRMS vs Excel spreadsheets, CA task tracker vs spreadsheet, compliance management vs Excel',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          orgNode,
          baseAppNode,
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanOrigin}/` },
              { '@type': 'ListItem', position: 2, name: 'EASYFIRMS vs Excel', item: canonicalUrl },
            ],
          },
        ],
      },
    },
    '/compare/flat-pricing-vs-per-user-ca-software': {
      title: 'Flat ₹4,999 CA Software vs Per-User Pricing | EASYFIRMS',
      description:
        'See how EASYFIRMS flat annual firm pricing saves Indian CA practices 60-75% every year compared to per-seat software as articles and teams grow.',
      keywords:
        'flat pricing CA software, CA practice software without per user fees, affordable CA firm software vs per seat pricing',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          orgNode,
          baseAppNode,
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanOrigin}/` },
              { '@type': 'ListItem', position: 2, name: 'Flat Pricing vs Per-User CA Software', item: canonicalUrl },
            ],
          },
        ],
      },
    },
    '/ca-software-mumbai': {
      title: 'CA Practice Management Software in Mumbai | EASYFIRMS',
      description:
        'Built for Mumbai, Navi Mumbai & Thane CA firms handling high-volume GST, corporate audits, MCA filings & multi-partner practices from ₹4,999/yr.',
      keywords:
        'CA practice management software Mumbai, GST compliance software Navi Mumbai, CA firm billing software Mumbai',
    },
    '/ca-software-delhi': {
      title: 'CA Practice Management Software in Delhi NCR | EASYFIRMS',
      description:
        'Powering Delhi, Gurugram & Noida Chartered Accountants with automated GST QRMP, Section 44AB tax audits, TRACES vaults & firm billing.',
      keywords:
        'CA practice management software Delhi NCR, CA office software Gurugram Noida, GST task software Delhi',
    },
    '/ca-software-bengaluru': {
      title: 'CA Software in Bengaluru for Startup & Tax CAs | EASYFIRMS',
      description:
        'Designed for Bengaluru & Karnataka CA firms managing startup ROC compliance, ESOP/FEMA checklists, monthly GST & recurring retainers.',
      keywords:
        'CA practice management software Bengaluru, ROC compliance software Bangalore, startup CA firm software India',
    },
    '/ca-software-ahmedabad': {
      title: 'CA Software in Ahmedabad & Gujarat for GST CAs | EASYFIRMS',
      description:
        'Trusted by Ahmedabad, Surat & Vadodara CA & tax practitioners for QRMP GST automation, textile/manufacturing audits & zero-GST pricing.',
      keywords:
        'CA practice management software Ahmedabad, GST software Surat Vadodara, Gujarat CA office management software',
    },
    '/tools': {
      title: 'Free Indian CA & Tax Calculators | EASYFIRMS Tools',
      description: 'Free GST amount split, late fee, Section 211 advance tax utilities & live statutory calendars for Indian CAs.',
      keywords: 'CA tax tools India, free GST calculator, GST due date calendar',
    },
    '/books': {
      title: 'EASYFIRMS Books – GST Cloud Accounting for CA Firms',
      description: 'GST accounting, sales invoicing, and GSTR-2B reconciliation tightly integrated with your EASYFIRMS CA practice workspace.',
      keywords: 'EASYFIRMS Books, CA accounting software, GSTR-2B reconciliation',
    },
    '/websites': {
      title: 'ICAI-Compliant CA Firm Websites & Portals | EASYFIRMS',
      description: 'Launch a clean, ICAI-compliant Chartered Accountancy website with built-in tax calculators and encrypted client portal login.',
      keywords: 'ICAI compliant CA website, Chartered Accountant firm website builder India',
    },
    '/about': {
      title: 'About EASYFIRMS – Built for Indian CA & Tax Firms',
      description: 'Learn how EASYFIRMS helps Chartered Accountants, Company Secretaries, and tax practitioners replace spreadsheet chaos.',
      keywords: 'About EASYFIRMS, Indian CA software company',
    },
    '/faq': {
      title: 'EASYFIRMS FAQ – QRMP Rules, Pricing & Vault Security',
      description: 'Answers on Excel client migration, multi-firm switching, AES-256 portal encryption, and flat annual CA firm pricing.',
      keywords: 'EASYFIRMS FAQ, CA software questions, GST QRMP automation help',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: HOME_FAQ_ENTITIES,
      },
    },
    '/support': {
      title: 'EASYFIRMS Help Center & CA Onboarding Guides',
      description: 'Step-by-step guides for QRMP automation, encrypted cloud vaults, Chrome Portal Sync extension, and staff permissions.',
      keywords: 'EASYFIRMS support, CA PMS onboarding guide',
    },
    '/contact': {
      title: 'Contact EASYFIRMS (+91 98239 94723) – Demo & Support',
      description: 'Call or WhatsApp +91 98239 94723 to book a 15-minute EASYFIRMS demo or migrate your CA practice Excel client master.',
      keywords: 'contact EASYFIRMS, book CA software demo, +91 98239 94723',
    },
    '/download': {
      title: 'Download EASYFIRMS Desktop App for Windows & macOS',
      description:
        'Install EASYFIRMS Desktop (.exe for Windows and .dmg for macOS) with live cloud workspace sync, system tray, startup auto-launch, and native PDF downloads.',
      keywords:
        'EASYFIRMS desktop app, EASYFIRMS Windows installer, EASYFIRMS macOS dmg, CA desktop software India',
    },
    '/privacy': {
      title: 'Privacy Policy | EasyFirms (EASYFIRM Softwares)',
      description:
        'How EasyFirms (EASYFIRM Softwares) collects, processes, and safeguards personal data under India’s DPDP Act, 2023 and DPDP Rules.',
      keywords: 'EasyFirms privacy policy, EASYFIRM Softwares DPDP Act 2023, CA client data security',
    },
    '/terms': {
      title: 'Terms & Conditions | EasyFirms (EASYFIRM Softwares)',
      description:
        'Terms and Conditions for EasyFirms Practice Management Software, zero-credential extension, DPDP compliance, and subscription billing.',
      keywords: 'EasyFirms terms and conditions, EASYFIRM Softwares terms',
    },
    '/refund-policy': {
      title: 'Refund & Cancellation Policy | EasyFirms (EASYFIRM Softwares)',
      description:
        'EasyFirms Free Trial evaluation, strict no-refund policy, subscription cancellation procedure, and duplicate charge exception.',
      keywords: 'EasyFirms refund policy, EasyFirms cancellation policy, EASYFIRM Softwares billing policy',
    },
  };

  const match = routeCatalog[pathname] || routeCatalog['/'];
  const defaultJsonLd = match.jsonLd || {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanOrigin}/` },
      { '@type': 'ListItem', position: 2, name: match.title, item: canonicalUrl },
    ],
  };

  return {
    title: match.title,
    description: match.description,
    keywords: match.keywords,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    ogType: match.ogType || 'website',
    jsonLd: defaultJsonLd,
  };
}

function escapeHtmlAttr(val: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeJsonLd(obj: Record<string, unknown>): string {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

export function injectSeoIntoHtml(
  html: string,
  rawPath: string,
  origin: string,
  options?: { noindexOverride?: boolean }
): string {
  const cleanOrigin = normalizePublicOrigin(origin);
  const pathname = (rawPath || '/').split('?')[0].replace(/\/+$/, '') || '/';
  const canonicalUrl = `${cleanOrigin}${pathname === '/' ? '/' : pathname}`;
  const ogImage = `${cleanOrigin}${DEFAULT_OG_IMAGE_PATH}`;
  const seo = resolveSeoRouteMeta(pathname, cleanOrigin);
  const effectiveRobots = options?.noindexOverride ? 'noindex, nofollow' : seo.robots;

  const seoHeadBlock = [
    `<title>${escapeHtmlAttr(seo.title)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(seo.description)}" />`,
    `<meta name="keywords" content="${escapeHtmlAttr(seo.keywords)}" />`,
    `<meta name="author" content="EASYFIRMS Software Pvt. Ltd." />`,
    `<meta name="robots" content="${escapeHtmlAttr(effectiveRobots)}" />`,
    `<meta name="theme-color" content="#0F172A" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<link rel="alternate" hreflang="en-IN" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<link rel="alternate" hreflang="x-default" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:type" content="${escapeHtmlAttr(seo.ogType || 'website')}" />`,
    `<meta property="og:site_name" content="EASYFIRMS" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(seo.title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(seo.description)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />`,
    `<meta property="og:image:width" content="1376" />`,
    `<meta property="og:image:height" content="768" />`,
    `<meta property="og:image:alt" content="EASYFIRMS Practice Management Software dashboard for Indian Chartered Accountants" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(seo.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(seo.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />`,
    seo.jsonLd
      ? `<script id="easyfirms-route-jsonld" type="application/ld+json">${escapeJsonLd(seo.jsonLd)}</script>`
      : '',
  ]
    .filter(Boolean)
    .join('\n    ');

  // Strip base index.html SEO tags cleanly so SSR + CSR + pre-rendered static HTML share one authoritative tag set
  const out = html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+name="(?:description|keywords|author|robots|theme-color|twitter:[^"]+)"[^>]*\/?>/gi, '')
    .replace(/<meta\s+property="og:[^"]+"[^>]*\/?>/gi, '')
    .replace(/<link\s+rel="(?:canonical|alternate)"[^>]*\/?>/gi, '')
    .replace(/<script[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi, '');

  return out.replace(/<head[^>]*>/i, (headOpen) => `${headOpen}\n    ${seoHeadBlock}`);
}
