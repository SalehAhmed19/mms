import {
  Activity,
  AlertCircle,
  BarChart3,
  BookOpen,
  Calculator,
  CalendarCheck,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  CreditCard,
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HeartHandshake,
  History,
  Layers,
  LayoutDashboard,
  MessageSquare,
  PieChart,
  QrCode,
  Receipt,
  Scale,
  Send,
  Settings,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Trophy,
  UserCheck,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { Permission } from '../../types/mms';

export interface NavItemConfig {
  id: string;
  labelKey: string;
  path: string;
  icon: LucideIcon;
  permission?: Permission;
}

export interface NavGroupConfig {
  id: string;
  labelKey: string;
  items: NavItemConfig[];
}

export const NAVIGATION_GROUPS: NavGroupConfig[] = [
  {
    id: 'overview',
    labelKey: 'nav.groups.overview',
    items: [
      { id: 'dashboard', labelKey: 'nav.items.dashboard', path: '/', icon: LayoutDashboard, permission: 'dashboard.view' },
    ],
  },
  {
    id: 'academic',
    labelKey: 'nav.groups.academic',
    items: [
      { id: 'students', labelKey: 'nav.items.students', path: '/students', icon: GraduationCap, permission: 'students.read' },
      { id: 'teachers', labelKey: 'nav.items.teachers', path: '/teachers', icon: Users, permission: 'teachers.read' },
      { id: 'courses', labelKey: 'nav.items.courses', path: '/courses', icon: BookOpen, permission: 'academics.read' },
      { id: 'subjects', labelKey: 'nav.items.subjects', path: '/subjects', icon: Layers, permission: 'academics.read' },
      { id: 'batches', labelKey: 'nav.items.batches', path: '/batches', icon: ClipboardList, permission: 'academics.read' },
      { id: 'enrollments', labelKey: 'nav.items.enrollments', path: '/enrollments', icon: UserCheck, permission: 'academics.read' },
      { id: 'academic-report-generator', labelKey: 'nav.items.academicReportGenerator', path: '/academics/reports', icon: Trophy, permission: 'academics.read' },
      { id: 'class-routine', labelKey: 'nav.items.classRoutine', path: '/academics/routine', icon: CalendarClock, permission: 'academics.read' },
    ],
  },
  {
    id: 'finance',
    labelKey: 'nav.groups.finance',
    items: [
      { id: 'fee-management', labelKey: 'nav.items.feeManagement', path: '/fees', icon: Wallet, permission: 'finance.read' },
      { id: 'payments', labelKey: 'nav.items.payments', path: '/payments', icon: CreditCard, permission: 'finance.read' },
      { id: 'obligations', labelKey: 'nav.items.obligations', path: '/obligations', icon: Receipt, permission: 'finance.read' },
      { id: 'late-fines', labelKey: 'nav.items.lateFines', path: '/late-fines', icon: AlertCircle, permission: 'finance.read' },
      { id: 'fee-applications', labelKey: 'nav.items.feeApplications', path: '/fee-applications', icon: FileText, permission: 'finance.read' },
      { id: 'fine-exemptions', labelKey: 'nav.items.fineExemptions', path: '/fine-exemptions', icon: Scale, permission: 'finance.read' },
      { id: 'teacher-settlements', labelKey: 'nav.items.teacherSettlements', path: '/teacher-settlements', icon: CheckSquare, permission: 'finance.read' },
      { id: 'charity-ledger', labelKey: 'nav.items.charityLedger', path: '/charity-ledger', icon: HeartHandshake, permission: 'finance.read' },
      { id: 'expenses', labelKey: 'nav.items.expenses', path: '/expenses', icon: TrendingDown, permission: 'finance.read' },
      { id: 'profit-calculator', labelKey: 'nav.items.profitCalculator', path: '/profit-calculator', icon: Calculator, permission: 'finance.read' },
    ],
  },
  {
    id: 'attendance',
    labelKey: 'nav.groups.attendance',
    items: [
      { id: 'qr-scanner', labelKey: 'nav.items.qrScanner', path: '/attendance/scanner', icon: QrCode, permission: 'attendance.scan' },
      { id: 'attendance-records', labelKey: 'nav.items.attendanceRecords', path: '/attendance/records', icon: History, permission: 'attendance.read' },
      { id: 'daily-attendance', labelKey: 'nav.items.dailyAttendance', path: '/attendance/daily', icon: CalendarCheck, permission: 'attendance.read' },
      { id: 'attendance-reports', labelKey: 'nav.items.attendanceReports', path: '/attendance/reports', icon: FileBarChart2, permission: 'reports.attendance' },
    ],
  },
  {
    id: 'communication',
    labelKey: 'nav.groups.communication',
    items: [
      { id: 'whatsapp-contacts', labelKey: 'nav.items.whatsappContacts', path: '/communication/whatsapp', icon: MessageSquare, permission: 'communication.manage' },
      { id: 'payment-reminders', labelKey: 'nav.items.paymentReminders', path: '/communication/reminders', icon: Send, permission: 'communication.manage' },
    ],
  },
  {
    id: 'analytics',
    labelKey: 'nav.groups.analytics',
    items: [
      { id: 'academic-reports', labelKey: 'nav.items.academicReports', path: '/reports/academic', icon: BarChart3, permission: 'reports.academic' },
      { id: 'financial-reports', labelKey: 'nav.items.financialReports', path: '/reports/financial', icon: PieChart, permission: 'reports.financial' },
      { id: 'collection-analytics', labelKey: 'nav.items.collectionAnalytics', path: '/reports/collection', icon: TrendingUp, permission: 'reports.financial' },
      { id: 'attendance-analytics', labelKey: 'nav.items.attendanceAnalytics', path: '/reports/attendance', icon: Activity, permission: 'reports.attendance' },
    ],
  },
  {
    id: 'system',
    labelKey: 'nav.groups.system',
    items: [
      { id: 'user-management', labelKey: 'nav.items.userManagement', path: '/system/users', icon: UserCog, permission: 'users.manage' },
      { id: 'roles-permissions', labelKey: 'nav.items.rolesPermissions', path: '/system/roles', icon: ShieldCheck, permission: 'roles.view' },
      { id: 'audit-logs', labelKey: 'nav.items.auditLogs', path: '/system/audit-logs', icon: ClipboardList, permission: 'audit.read' },
      { id: 'google-sheets', labelKey: 'nav.items.googleSheets', path: '/system/google-sheets', icon: FileSpreadsheet, permission: 'sheets.manage' },
      { id: 'system-settings', labelKey: 'nav.items.systemSettings', path: '/system/settings', icon: Settings, permission: 'settings.manage' },
    ],
  },
];
