import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider, LoadingSpinner, ErrorBoundary } from './components/ui/SharedUI';
import { ContactPage, GstCalculatorsPage, HomePage, PricingPage, StaticPublicInfoPage } from './pages/PublicWebsite';
import DesktopDownloadPage from './pages/DesktopDownloadPage';
import { PrivacyPolicyPage, RefundPolicyPage, TermsConditionsPage } from './pages/LegalPages';
import {
  CaFirmBillingSoftwarePage,
  CaPracticeManagementPage,
  CloudAccountingCaPage,
  DscVaultSoftwarePage,
  GstComplianceSoftwarePage,
  McaRocCompliancePage,
  TaxAuditTaskManagementPage,
  TdsComplianceSoftwarePage,
} from './pages/SeoLandingPages';
import {
  CityCaSoftwarePage,
  CompareFlatPricingPage,
  CompareVsExcelPage,
  StatutoryDueDateCalendarPage,
} from './pages/SeoExpandedPages';
import { SeoManager } from './lib/seo';
import { LoginPage, RegisterPage } from './pages/AuthPages';
import CheckoutPage from './pages/CheckoutPage';
import PmsShell from './components/layout/PmsShell';
import DashboardPage from './pages/pms/DashboardPage';
import {
  SuccessorTasksPage,
  TaskAddPage,
  TaskCategoryPage,
  TaskChecklistPage,
  TaskFilesPage,
  TaskListPage,
  TaskTypesPage,
} from './pages/pms/TasksModule';
import {
  ClientBulkEditPage,
  ClientFormPage,
  ClientImportPage,
  ClientListPage,
  ClientPortalLogPage,
  ClientProfilePage,
  ClientQrmpPage,
} from './pages/pms/ClientsModule';
import { ClientDocumentsPage } from './pages/pms/DocumentsModule';
import {
  ContactBulkEditPage,
  ContactDscStatusPage,
  ContactImportPage,
  ContactListPage,
} from './pages/pms/ContactsModule';
import TodosPage from './pages/pms/TodosModule';
import {
  ReceiptCategoriesPage,
  ReceiptsListPage,
  ReceiptSourcesPage,
  RegisterDocTypesPage,
  RegisterEntriesPage,
  RegisterKeptAtPage,
} from './pages/pms/FinanceAndRegistersModule';
import {
  AutomationReportsPage,
  AutomationRulesPage,
  BulkMessageLogsPage,
  BulkMessageSendPage,
  ChatPage,
  MessageTemplatesPage,
} from './pages/pms/MessagingModule';
import {
  AttendanceReportPage,
  AttendanceSettingsPage,
  AttendanceTrackingPage,
  TimeActiveReportPage,
  TimeAddPage,
  TimeYourReportPage,
} from './pages/pms/WorkforceModule';
import {
  AccountBillingPage,
  AccountFirmsPage,
  AccountIntegrationsPage,
  AccountProfilePage,
  SettingsChecklistsPage,
  SettingsCustomFieldsPage,
  SettingsGroupsPage,
  SettingsPolicyPage,
  SettingsRecurringTasksPage,
  SettingsStatusesPage,
  SettingsTagsPage,
  SettingsTasksPage,
  SettingsUsersPage,
} from './pages/pms/SettingsAndAccountModule';
import { AccountUsersDataPage } from './pages/pms/SuperAdminDataModule';
import { AccountRegistrationsPage } from './pages/pms/SuperAdminRegistrationsPage';
import SuperAdminPromotionsPage from './pages/pms/SuperAdminPromotionsPage';
import {
  FeesBillingPage,
  FeesClientSettingsPage,
  FeesExpensesPage,
  FeesInvoicesPage,
  FeesPackagesPage,
  FeesQuotationsPage,
  FeesSubPage,
  ReportsDashboardPage,
} from './pages/pms/ReportsAndFeesModule';
import BrandVisualStudioPage from './pages/pms/BrandVisualStudioPage';
import OnboardingEmployeesPage from './pages/pms/OnboardingEmployeesPage';
import PrivacyCenterPage from './pages/pms/PrivacyCenterPage';
import SuperAdminDpdpPage from './pages/pms/SuperAdminDpdpPage';
import BooksShell from './pages/books/BooksShell';
import {
  BooksDashboardPage,
  BooksEntryRedirect,
  BooksStartPage,
  CreateOrganisationPage,
} from './pages/books/BooksOrgAndStartPages';
import { BooksVoucherFormPage, BooksVoucherListPage } from './pages/books/BooksVouchersModule';
import { AccountsBalancesPage, ClosingStockPage, ItemListPage } from './pages/books/BooksLedgersAndStockModule';
import {
  AnalyticalReportPage,
  BalanceSheetPage,
  BooksSettingsPage,
  DeletedEntriesPage,
  OtherReportsHubPage,
  ProfitLossPage,
  SendMultipleDocsPage,
} from './pages/books/BooksReportsAndSettingsModule';

function ProtectedRoute({ children, allowDuringOnboarding = false }: { children: React.ReactNode; allowDuringOnboarding?: boolean }) {
  const { user, firm, isSuperAdmin, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6FA] dark:bg-slate-950">
        <LoadingSpinner label="Loading EASYFIRMS workspace..." />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  const needsEmployeeOnboarding =
    !allowDuringOnboarding &&
    !isSuperAdmin &&
    Boolean(firm) &&
    firm?.onboarding?.staffSetupCompleted === false &&
    !firm?.onboarding?.staffAdded;
  if (needsEmployeeOnboarding) {
    return <Navigate to="/onboarding/employees" replace />;
  }
  return <>{children}</>;
}

function SuperAdminRoute({ children }: { children: React.ReactNode }) {
  const { user, isSuperAdmin, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6FA] dark:bg-slate-950">
        <LoadingSpinner label="Verifying Super Admin access..." />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (!isSuperAdmin) return <Navigate to="/pms/dashboard" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <SeoManager />
          <ErrorBoundary>
          <Routes>
            {/* Public Marketing & Dedicated CA SEO Website (30 Indexable Pages) */}
            <Route path="/" element={<HomePage />} />
            <Route path="/ca-practice-management-software" element={<CaPracticeManagementPage />} />
            <Route path="/gst-compliance-software" element={<GstComplianceSoftwarePage />} />
            <Route path="/tax-audit-task-management" element={<TaxAuditTaskManagementPage />} />
            <Route path="/ca-firm-billing-software" element={<CaFirmBillingSoftwarePage />} />
            <Route path="/tds-return-filing-software" element={<TdsComplianceSoftwarePage />} />
            <Route path="/mca-roc-compliance-software" element={<McaRocCompliancePage />} />
            <Route path="/dsc-client-vault-software" element={<DscVaultSoftwarePage />} />
            <Route path="/cloud-accounting-for-ca-firms" element={<CloudAccountingCaPage />} />
            <Route path="/pricing" element={<PricingPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/tools/gst-calculators" element={<GstCalculatorsPage />} />
            <Route path="/tools/gst-due-date-calendar" element={<StatutoryDueDateCalendarPage kind="gst" />} />
            <Route path="/tools/income-tax-due-date-calendar" element={<StatutoryDueDateCalendarPage kind="income-tax" />} />
            <Route path="/tools/tds-due-date-calendar" element={<StatutoryDueDateCalendarPage kind="tds" />} />
            <Route path="/compare/easyfirms-vs-excel" element={<CompareVsExcelPage />} />
            <Route path="/compare/flat-pricing-vs-per-user-ca-software" element={<CompareFlatPricingPage />} />
            <Route path="/ca-software-mumbai" element={<CityCaSoftwarePage city="mumbai" />} />
            <Route path="/ca-software-delhi" element={<CityCaSoftwarePage city="delhi" />} />
            <Route path="/ca-software-bengaluru" element={<CityCaSoftwarePage city="bengaluru" />} />
            <Route path="/ca-software-ahmedabad" element={<CityCaSoftwarePage city="ahmedabad" />} />
            <Route path="/about" element={<StaticPublicInfoPage />} />
            <Route path="/pms" element={<StaticPublicInfoPage />} />
            <Route path="/books" element={<StaticPublicInfoPage />} />
            <Route path="/websites" element={<StaticPublicInfoPage />} />
            <Route path="/tools" element={<StaticPublicInfoPage />} />
            <Route path="/faq" element={<StaticPublicInfoPage />} />
            <Route path="/support" element={<StaticPublicInfoPage />} />
            <Route path="/download" element={<DesktopDownloadPage />} />
            <Route path="/desktop-app" element={<Navigate to="/download" replace />} />
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsConditionsPage />} />
            <Route path="/refund-policy" element={<RefundPolicyPage />} />
            <Route path="/refund_policy" element={<RefundPolicyPage />} />

            {/* Auth Pages & FamGateway Checkout */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route
              path="/onboarding/employees"
              element={
                <ProtectedRoute allowDuringOnboarding>
                  <OnboardingEmployeesPage />
                </ProtectedRoute>
              }
            />
            <Route path="/checkout" element={<CheckoutPage />} />

            {/* Protected PMS & Account Workspace */}
            <Route
              path="/pms"
              element={
                <ProtectedRoute>
                  <PmsShell />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="/pms/dashboard" replace />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="books-preview" element={<Navigate to="/pms/books" replace />} />
              <Route path="brand-studio" element={<BrandVisualStudioPage />} />

              {/* Tasks */}
              <Route path="tasks/add" element={<TaskAddPage />} />
              <Route path="tasks/list" element={<TaskListPage />} />
              <Route path="tasks/checklist" element={<TaskChecklistPage />} />
              <Route path="tasks/files" element={<TaskFilesPage />} />
              <Route path="tasks/category" element={<TaskCategoryPage />} />
              <Route path="tasks/types" element={<TaskTypesPage />} />
              <Route path="tasks/successor" element={<SuccessorTasksPage />} />

              {/* Clients */}
              <Route path="clients/add" element={<ClientFormPage />} />
              <Route path="clients/edit/:id" element={<ClientFormPage />} />
              <Route path="clients/:id/edit" element={<ClientFormPage />} />
              <Route path="clients/list" element={<ClientListPage />} />
              <Route path="clients/import-sheets" element={<ClientImportPage sheetsMode />} />
              <Route path="clients/import" element={<ClientImportPage />} />
              <Route path="clients/bulk-edit" element={<ClientBulkEditPage />} />
              <Route path="clients/qrmp" element={<ClientQrmpPage />} />
              <Route path="clients/files" element={<TaskFilesPage />} />
              <Route path="clients/portal-log" element={<ClientPortalLogPage />} />
              <Route path="clients/:id" element={<ClientProfilePage />} />

              {/* Documents */}
              <Route path="documents" element={<ClientDocumentsPage />} />

              {/* Contact Persons */}
              <Route path="contact-person/list" element={<ContactListPage />} />
              <Route path="contact-person/import-sheets" element={<ContactImportPage sheetsMode />} />
              <Route path="contact-person/import" element={<ContactImportPage />} />
              <Route path="contact-person/bulk-edit" element={<ContactBulkEditPage />} />
              <Route path="contact-person/dsc-status" element={<ContactDscStatusPage />} />

              {/* To-Do */}
              <Route path="todos" element={<TodosPage />} />

              {/* Receipts & Payments */}
              <Route path="receipts-payments/list" element={<ReceiptsListPage />} />
              <Route path="receipts-payments/sources" element={<ReceiptSourcesPage />} />
              <Route path="receipts-payments/categories" element={<ReceiptCategoriesPage />} />

              {/* Register In / Out */}
              <Route path="register/entries" element={<RegisterEntriesPage />} />
              <Route path="register/doc-types" element={<RegisterDocTypesPage />} />
              <Route path="register/kept-at" element={<RegisterKeptAtPage />} />

              {/* Chat & Bulk Messages */}
              <Route path="chat" element={<ChatPage />} />
              <Route path="bulk-messages/send" element={<BulkMessageSendPage />} />
              <Route path="bulk-messages/logs" element={<BulkMessageLogsPage />} />
              <Route path="bulk-messages/templates" element={<MessageTemplatesPage />} />
              <Route path="bulk-messages/automation" element={<AutomationRulesPage />} />
              <Route path="bulk-messages/automation-reports" element={<AutomationReportsPage />} />

              {/* Attendance & Time Tracking */}
              <Route path="attendance/tracking" element={<AttendanceTrackingPage />} />
              <Route path="attendance/settings" element={<AttendanceSettingsPage />} />
              <Route path="attendance/report" element={<AttendanceReportPage />} />
              <Route path="time-tracking/add" element={<TimeAddPage />} />
              <Route path="time-tracking/active" element={<TimeActiveReportPage />} />
              <Route path="time-tracking/report" element={<TimeYourReportPage />} />

              {/* Settings */}
              <Route path="settings/custom-fields" element={<SettingsCustomFieldsPage />} />
              <Route path="settings/groups" element={<SettingsGroupsPage />} />
              <Route path="settings/recurring-tasks" element={<SettingsRecurringTasksPage />} />
              <Route path="settings/statuses" element={<SettingsStatusesPage />} />
              <Route path="settings/tasks" element={<SettingsTasksPage />} />
              <Route path="settings/tags" element={<SettingsTagsPage />} />
              <Route path="settings/checklists" element={<SettingsChecklistsPage />} />
              <Route path="settings/users" element={<SettingsUsersPage />} />
              <Route path="settings/notifications" element={<SettingsPolicyPage section="notifications" />} />
              <Route path="settings/time-tracking" element={<SettingsPolicyPage section="time-tracking" />} />
              <Route path="settings/bulk-messages" element={<SettingsPolicyPage section="bulk-messages" />} />
              <Route path="settings/client-portal" element={<SettingsPolicyPage section="client-portal" />} />
              <Route path="settings/attachments" element={<SettingsPolicyPage section="attachments" />} />

              {/* Reports */}
              <Route path="reports" element={<ReportsDashboardPage />} />

              {/* Fees Tracking */}
              <Route path="fees/billing" element={<FeesBillingPage />} />
              <Route path="fees/connections" element={<FeesSubPage view="connections" />} />
              <Route path="fees/invoices" element={<FeesInvoicesPage />} />
              <Route path="fees/quotations" element={<FeesQuotationsPage />} />
              <Route path="fees/expenses" element={<FeesExpensesPage />} />
              <Route path="fees/packages" element={<FeesPackagesPage />} />
              <Route path="fees/client-settings" element={<FeesClientSettingsPage />} />
              <Route path="fees/reports" element={<FeesSubPage view="reports" />} />
              <Route path="fees/settings" element={<FeesSubPage view="settings" />} />
              <Route path="billing" element={<AccountBillingPage />} />
              <Route path="account/privacy" element={<PrivacyCenterPage />} />
            </Route>

            {/* Protected EASYFIRMS Books Cloud Accounting Suite */}
            <Route
              path="/pms/books"
              element={
                <ProtectedRoute>
                  <BooksShell />
                </ProtectedRoute>
              }
            >
              <Route index element={<BooksEntryRedirect />} />
              <Route path="add-organisation" element={<CreateOrganisationPage />} />
              <Route path=":orgId/:fy/start" element={<BooksStartPage />} />
              <Route path=":orgId/:fy/dashboard" element={<BooksDashboardPage />} />
              <Route path=":orgId/:fy/account/list" element={<AccountsBalancesPage />} />
              <Route path=":orgId/:fy/items/list" element={<ItemListPage />} />
              <Route path=":orgId/:fy/items/closing-stock" element={<ClosingStockPage />} />
              <Route path=":orgId/:fy/reports" element={<OtherReportsHubPage />} />
              <Route path=":orgId/:fy/reports/balance-sheet" element={<BalanceSheetPage />} />
              <Route path=":orgId/:fy/reports/profit-or-loss" element={<ProfitLossPage />} />
              <Route path=":orgId/:fy/reports/:reportKind" element={<AnalyticalReportPage />} />
              <Route path=":orgId/:fy/settings/:section" element={<BooksSettingsPage />} />
              <Route path=":orgId/:fy/tools/multiple-docs" element={<SendMultipleDocsPage />} />
              <Route path=":orgId/:fy/deleted/:slug" element={<DeletedEntriesPage />} />
              <Route path=":orgId/:fy/:slug/list" element={<BooksVoucherListPage />} />
              <Route path=":orgId/:fy/:slug/add" element={<BooksVoucherFormPage />} />
              <Route path=":orgId/:fy/:slug/edit/:voucherId" element={<BooksVoucherFormPage />} />
            </Route>

            {/* Super Admin Account Hub (Exclusive to admin@easyfirms.in) */}
            <Route
              path="/account"
              element={
                <SuperAdminRoute>
                  <PmsShell />
                </SuperAdminRoute>
              }
            >
              <Route index element={<Navigate to="/account/integrations" replace />} />
              <Route path="firms" element={<AccountFirmsPage />} />
              <Route path="registrations" element={<AccountRegistrationsPage />} />
              <Route path="promotions" element={<SuperAdminPromotionsPage />} />
              <Route path="users-data" element={<AccountUsersDataPage />} />
              <Route path="profile" element={<AccountProfilePage />} />
              <Route path="integrations" element={<AccountIntegrationsPage />} />
              <Route path="billing" element={<AccountBillingPage />} />
              <Route path="dpdp" element={<SuperAdminDpdpPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </ErrorBoundary>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
