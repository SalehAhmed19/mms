/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AppShell } from './components/layout/AppShell';
import { ToastHost, LoadingSkeleton } from './components/ui/primitives';
import { PrivacyBlurProvider } from './components/ui/SensitiveAmount';
import { AuthPage } from './features/auth/AuthPage';
import { PublicWebsitePage } from './features/website/PublicWebsitePage';
import { WebsiteAdminPage } from './features/website/WebsiteAdminPage';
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

function MmsAdministrationRoutes() {
  const { user, loading } = useAuth();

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

  const defaultRoute =
    user.role === 'ATTENDANCE_OPERATOR'
      ? '/mms-administration/attendance/scanner'
      : '/mms-administration';

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route
          index
          element={
            user.role === 'ATTENDANCE_OPERATOR' ? (
              <Navigate to="/mms-administration/attendance/scanner" replace />
            ) : (
              <DashboardPage />
            )
          }
        />

        {/* Academic */}
        <Route path="students" element={<StudentsPage />} />
        <Route path="students/:id" element={<StudentDetailsPage />} />
        <Route path="teachers" element={<TeachersStaffPage defaultTab="teachers" />} />
        <Route path="teachers/:id" element={<TeacherDetailsPage />} />
        <Route path="staff" element={<TeachersStaffPage defaultTab="staff" />} />
        <Route path="courses" element={<CoursesPage />} />
        <Route path="subjects" element={<SubjectsPage />} />
        <Route path="batches" element={<BatchesPage />} />
        <Route path="enrollments" element={<EnrollmentsPage />} />
        <Route path="academics/reports" element={<AcademicReportsGeneratorPage />} />
        <Route path="academics/routine" element={<ClassRoutinePage />} />

        {/* Finance */}
        <Route path="fees" element={<FeeManagementPage />} />
        <Route path="payments" element={<PaymentsPage />} />
        <Route path="obligations" element={<MonthlyObligationsPage />} />
        <Route path="late-fines" element={<LateFinesPage />} />
        <Route path="fee-applications" element={<FeeApplicationsPage />} />
        <Route path="fine-exemptions" element={<FineExemptionsPage />} />
        <Route path="teacher-settlements" element={<TeacherSettlementsPage />} />
        <Route path="charity-ledger" element={<CharityLedgerPage />} />
        <Route path="expenses" element={<ExpensesPage />} />
        <Route path="profit-calculator" element={<ProfitCalculatorPage />} />

        {/* Attendance */}
        <Route path="attendance/scanner" element={<QrScannerPage />} />
        <Route path="attendance/records" element={<AttendanceRecordsPage />} />
        <Route path="attendance/daily" element={<DailyAttendancePage />} />
        <Route path="attendance/reports" element={<AttendanceReportsPage />} />

        {/* Communication & Public Website Admin */}
        <Route path="website-admin" element={<WebsiteAdminPage />} />
        <Route path="communication/whatsapp" element={<WhatsAppContactsPage />} />
        <Route path="communication/reminders" element={<PaymentRemindersPage />} />

        {/* Reports & Analytics */}
        <Route path="reports/academic" element={<AcademicReportsPage />} />
        <Route path="reports/financial" element={<FinancialReportsPage />} />
        <Route path="reports/collection" element={<CollectionAnalyticsPage />} />
        <Route path="reports/attendance" element={<AttendanceAnalyticsPage />} />

        {/* System */}
        <Route path="system/users" element={<UserManagementPage />} />
        <Route path="system/roles" element={<RolesPermissionsPage />} />
        <Route path="system/audit-logs" element={<AuditLogsPage />} />
        <Route path="system/google-sheets" element={<GoogleSheetsPage />} />
        <Route path="system/settings" element={<SystemSettingsPage />} />

        <Route path="*" element={<Navigate to={defaultRoute} replace />} />
      </Route>
    </Routes>
  );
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

              {/* Complete MMS Administration & Student Portal under /mms-administration/* */}
              <Route path="/mms-administration/*" element={<MmsAdministrationRoutes />} />

              {/* Backward-compatible legacy MMS redirects & safe fallback to / */}
              <Route path="*" element={<LegacyRedirectFallback />} />
            </Routes>
            <ToastHost />
          </BrowserRouter>
        </PrivacyBlurProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
