/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AppShell } from './components/layout/AppShell';
import { AccessRestrictedPanel, ToastHost, LoadingSkeleton } from './components/ui/primitives';
import { PrivacyBlurProvider } from './components/ui/SensitiveAmount';
import { PlayfulCursor } from './components/cursor/PlayfulCursor';
import { getDefaultMmsRoute } from './lib/tabAccess';
import { AuthPage } from './features/auth/AuthPage';
import { PublicWebsitePage } from './features/website/PublicWebsitePage';
import { WebsiteAdminPage } from './features/website/WebsiteAdminPage';
import { ExamHubPage } from './features/exam-hub/ExamHubPage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { StudentsPage } from './features/students/StudentsPage';
import { StudentDetailsPage } from './features/students/StudentDetailsPage';
import { TeachersStaffPage } from './features/teachers/TeachersStaffPage';
import { TeacherDetailsPage } from './features/teachers/TeacherDetailsPage';
import {
  BatchesPage,
  CoursesPage,
  EnrollmentsPage,
  SubjectsPage,
} from './features/academics/AcademicsPages';
import { AcademicReportsGeneratorPage } from './features/academics/AcademicReportsGeneratorPage';
import { ClassRoutinePage } from './features/academics/ClassRoutinePage';
import { StudentPortalPage } from './features/student-portal/StudentPortalPage';
import {
  FeeManagementPage,
  MonthlyObligationsPage,
  PaymentsPage,
} from './features/finance/FeeManagementPages';
import {
  FeeApplicationsPage,
  FineExemptionsPage,
  LateFinesPage,
} from './features/finance/FinesExemptionsPages';
import {
  CharityLedgerPage,
  TeacherSettlementsPage,
} from './features/finance/SettlementsCharityPages';
import { ExpensesPage } from './features/finance/ExpensesPage';
import { ProfitCalculatorPage } from './features/finance/ProfitCalculatorPage';
import {
  AttendanceRecordsPage,
  AttendanceReportsPage,
  DailyAttendancePage,
  QrScannerPage,
} from './features/attendance/AttendancePages';
import { MobileNfcCompanionPage } from './features/attendance/MobileNfcCompanionPage';
import {
  PaymentRemindersPage,
  WhatsAppContactsPage,
} from './features/communication/CommunicationPages';
import {
  AcademicReportsPage,
  AttendanceAnalyticsPage,
  CollectionAnalyticsPage,
  FinancialReportsPage,
} from './features/reports/ReportsPages';
import {
  AuditLogsPage,
  GoogleSheetsPage,
  RolesPermissionsPage,
  SystemSettingsPage,
  UserManagementPage,
} from './features/system/SystemPages';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const LEGACY_MMS_PREFIXES = [
  '/students',
  '/teachers',
  '/staff',
  '/courses',
  '/subjects',
  '/batches',
  '/enrollments',
  '/academics',
  '/fees',
  '/payments',
  '/obligations',
  '/late-fines',
  '/fee-applications',
  '/fine-exemptions',
  '/teacher-settlements',
  '/charity-ledger',
  '/expenses',
  '/profit-calculator',
  '/attendance',
  '/communication',
  '/reports',
  '/system',
  '/portal',
  '/student-login',
  '/website-admin',
];

function LegacyRedirectFallback() {
  const location = useLocation();
  const isLegacyMmsPath = LEGACY_MMS_PREFIXES.some(
    (prefix) => location.pathname === prefix || location.pathname.startsWith(`${prefix}/`)
  );
  if (isLegacyMmsPath) {
    return (
      <Navigate
        to={`/mms-administration${location.pathname}${location.search}${location.hash}`}
        replace
      />
    );
  }
  return <Navigate to="/" replace />;
}

function TabRouteGuard({
  tabId,
  children,
}: {
  tabId: string;
  children: React.ReactNode;
}) {
  const { canTab } = useAuth();
  if (!canTab(tabId)) {
    return <AccessRestrictedPanel />;
  }
  return <>{children}</>;
}

function MmsAdministrationRoutes() {
  const { user, loading, canTab } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-[#E7EBF2] rounded-[16px] p-6">
          <LoadingSkeleton rows={4} />
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  // Strictly isolate Student Portal accounts from the Admin AppShell & routes
  if (user.role === 'STUDENT') {
    return (
      <Routes>
        <Route path="portal" element={<StudentPortalPage />} />
        <Route path="*" element={<Navigate to="/mms-administration/portal" replace />} />
      </Routes>
    );
  }

  const defaultRoute = getDefaultMmsRoute(user);

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route
          index
          element={
            canTab('dashboard') ? (
              <DashboardPage />
            ) : (
              <Navigate to={defaultRoute} replace />
            )
          }
        />

        {/* Academic */}
        <Route path="students" element={<TabRouteGuard tabId="students"><StudentsPage /></TabRouteGuard>} />
        <Route path="students/:id" element={<TabRouteGuard tabId="students"><StudentDetailsPage /></TabRouteGuard>} />
        <Route path="teachers" element={<TabRouteGuard tabId="teachers"><TeachersStaffPage defaultTab="teachers" /></TabRouteGuard>} />
        <Route path="teachers/:id" element={<TabRouteGuard tabId="teachers"><TeacherDetailsPage /></TabRouteGuard>} />
        <Route path="staff" element={<TabRouteGuard tabId="teachers"><TeachersStaffPage defaultTab="staff" /></TabRouteGuard>} />
        <Route path="courses" element={<TabRouteGuard tabId="courses"><CoursesPage /></TabRouteGuard>} />
        <Route path="subjects" element={<TabRouteGuard tabId="subjects"><SubjectsPage /></TabRouteGuard>} />
        <Route path="batches" element={<TabRouteGuard tabId="batches"><BatchesPage /></TabRouteGuard>} />
        <Route path="enrollments" element={<TabRouteGuard tabId="enrollments"><EnrollmentsPage /></TabRouteGuard>} />
        <Route path="academics/reports" element={<TabRouteGuard tabId="academic-report-generator"><AcademicReportsGeneratorPage /></TabRouteGuard>} />
        <Route path="academics/routine" element={<TabRouteGuard tabId="class-routine"><ClassRoutinePage /></TabRouteGuard>} />

        {/* Finance */}
        <Route path="fees" element={<TabRouteGuard tabId="fee-management"><FeeManagementPage /></TabRouteGuard>} />
        <Route path="payments" element={<TabRouteGuard tabId="payments"><PaymentsPage /></TabRouteGuard>} />
        <Route path="obligations" element={<TabRouteGuard tabId="obligations"><MonthlyObligationsPage /></TabRouteGuard>} />
        <Route path="late-fines" element={<TabRouteGuard tabId="late-fines"><LateFinesPage /></TabRouteGuard>} />
        <Route path="fee-applications" element={<TabRouteGuard tabId="fee-applications"><FeeApplicationsPage /></TabRouteGuard>} />
        <Route path="fine-exemptions" element={<TabRouteGuard tabId="fine-exemptions"><FineExemptionsPage /></TabRouteGuard>} />
        <Route path="teacher-settlements" element={<TabRouteGuard tabId="teacher-settlements"><TeacherSettlementsPage /></TabRouteGuard>} />
        <Route path="charity-ledger" element={<TabRouteGuard tabId="charity-ledger"><CharityLedgerPage /></TabRouteGuard>} />
        <Route path="expenses" element={<TabRouteGuard tabId="expenses"><ExpensesPage /></TabRouteGuard>} />
        <Route path="profit-calculator" element={<TabRouteGuard tabId="profit-calculator"><ProfitCalculatorPage /></TabRouteGuard>} />

        {/* Attendance */}
        <Route path="attendance/scanner" element={<TabRouteGuard tabId="qr-scanner"><QrScannerPage /></TabRouteGuard>} />
        <Route path="attendance/nfc-companion" element={<TabRouteGuard tabId="qr-scanner"><MobileNfcCompanionPage /></TabRouteGuard>} />
        <Route path="attendance/records" element={<TabRouteGuard tabId="attendance-records"><AttendanceRecordsPage /></TabRouteGuard>} />
        <Route path="attendance/daily" element={<TabRouteGuard tabId="daily-attendance"><DailyAttendancePage /></TabRouteGuard>} />
        <Route path="attendance/reports" element={<TabRouteGuard tabId="attendance-reports"><AttendanceReportsPage /></TabRouteGuard>} />

        {/* Communication & Public Website Admin */}
        <Route path="website-admin" element={<TabRouteGuard tabId="website-admin"><WebsiteAdminPage /></TabRouteGuard>} />
        <Route path="communication/whatsapp" element={<TabRouteGuard tabId="whatsapp-contacts"><WhatsAppContactsPage /></TabRouteGuard>} />
        <Route path="communication/reminders" element={<TabRouteGuard tabId="payment-reminders"><PaymentRemindersPage /></TabRouteGuard>} />

        {/* Reports & Analytics */}
        <Route path="reports/academic" element={<TabRouteGuard tabId="academic-reports"><AcademicReportsPage /></TabRouteGuard>} />
        <Route path="reports/financial" element={<TabRouteGuard tabId="financial-reports"><FinancialReportsPage /></TabRouteGuard>} />
        <Route path="reports/collection" element={<TabRouteGuard tabId="collection-analytics"><CollectionAnalyticsPage /></TabRouteGuard>} />
        <Route path="reports/attendance" element={<TabRouteGuard tabId="attendance-analytics"><AttendanceAnalyticsPage /></TabRouteGuard>} />

        {/* System */}
        <Route path="system/users" element={<TabRouteGuard tabId="user-management"><UserManagementPage /></TabRouteGuard>} />
        <Route path="system/roles" element={<TabRouteGuard tabId="roles-permissions"><RolesPermissionsPage /></TabRouteGuard>} />
        <Route path="system/audit-logs" element={<TabRouteGuard tabId="audit-logs"><AuditLogsPage /></TabRouteGuard>} />
        <Route path="system/google-sheets" element={<TabRouteGuard tabId="google-sheets"><GoogleSheetsPage /></TabRouteGuard>} />
        <Route path="system/settings" element={<TabRouteGuard tabId="system-settings"><SystemSettingsPage /></TabRouteGuard>} />

        <Route path="*" element={<Navigate to={defaultRoute} replace />} />
      </Route>
    </Routes>
  );
}

function RouteAwarePlayfulCursor() {
  const location = useLocation();
  if (location.pathname.startsWith('/exam')) {
    return null;
  }
  return <PlayfulCursor />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <PrivacyBlurProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Institutional Website at root (/) — accessible without authentication */}
              <Route path="/" element={<PublicWebsitePage />} />

              {/* Mentorium Serious Exam & Preparation Hub (/exam) */}
              <Route path="/exam" element={<ExamHubPage />} />

              {/* Mobile NFC Companion Bridge (authenticates via scoped #bridge token or MMS session) */}
              <Route path="/nfc-companion" element={<MobileNfcCompanionPage />} />

              {/* Complete MMS Administration & Student Portal under /mms-administration/* */}
              <Route path="/mms-administration/*" element={<MmsAdministrationRoutes />} />

              {/* Backward-compatible legacy MMS redirects & safe fallback to / */}
              <Route path="*" element={<LegacyRedirectFallback />} />
            </Routes>
            <ToastHost />
            <RouteAwarePlayfulCursor />
          </BrowserRouter>
        </PrivacyBlurProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
