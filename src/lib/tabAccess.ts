import type { Permission, PublicUser, UserRecord, UserRole } from '../types/mms';
import { ROLE_PERMISSIONS } from './businessRules';

export interface MmsTabDefinition {
  id: string;
  groupId: 'overview' | 'academic' | 'finance' | 'attendance' | 'communication' | 'analytics' | 'system';
  groupLabelEn: string;
  groupLabelBn: string;
  labelEn: string;
  labelBn: string;
  path: string;
  /** Default role permission required when user has no custom allowedTabs override */
  defaultPermission: Permission;
  /** Minimal least-privilege permissions granted when Super Admin explicitly assigns this tab */
  grantedPermissions: Permission[];
}

export const MMS_TAB_DEFINITIONS: MmsTabDefinition[] = [
  // Overview
  {
    id: 'dashboard',
    groupId: 'overview',
    groupLabelEn: 'Overview',
    groupLabelBn: 'ওভারভিউ',
    labelEn: 'Dashboard',
    labelBn: 'ড্যাশবোর্ড',
    path: '/mms-administration',
    defaultPermission: 'dashboard.view',
    grantedPermissions: ['dashboard.view'],
  },

  // Academic Management
  {
    id: 'students',
    groupId: 'academic',
    groupLabelEn: 'Academic Management',
    groupLabelBn: 'একাডেমিক ব্যবস্থাপনা',
    labelEn: 'Students',
    labelBn: 'শিক্ষার্থী',
    path: '/mms-administration/students',
    defaultPermission: 'students.read',
    grantedPermissions: ['students.read', 'students.write', 'academics.read'],
  },
  {
    id: 'teachers',
    groupId: 'academic',
    groupLabelEn: 'Academic Management',
    groupLabelBn: 'একাডেমিক ব্যবস্থাপনা',
    labelEn: 'Teachers & Staff',
    labelBn: 'শিক্ষক ও স্টাফ',
    path: '/mms-administration/teachers',
    defaultPermission: 'teachers.read',
    grantedPermissions: ['teachers.read', 'teachers.write', 'staff.read', 'staff.write', 'academics.read'],
  },
  {
    id: 'courses',
    groupId: 'academic',
    groupLabelEn: 'Academic Management',
    groupLabelBn: 'একাডেমিক ব্যবস্থাপনা',
    labelEn: 'Courses',
    labelBn: 'কোর্সসমূহ',
    path: '/mms-administration/courses',
    defaultPermission: 'academics.read',
    grantedPermissions: ['academics.read', 'academics.write', 'teachers.read'],
  },
  {
    id: 'subjects',
    groupId: 'academic',
    groupLabelEn: 'Academic Management',
    groupLabelBn: 'একাডেমিক ব্যবস্থাপনা',
    labelEn: 'Subjects',
    labelBn: 'বিষয়সমূহ',
    path: '/mms-administration/subjects',
    defaultPermission: 'academics.read',
    grantedPermissions: ['academics.read', 'academics.write'],
  },
  {
    id: 'batches',
    groupId: 'academic',
    groupLabelEn: 'Academic Management',
    groupLabelBn: 'একাডেমিক ব্যবস্থাপনা',
    labelEn: 'Batches',
    labelBn: 'ব্যাচসমূহ',
    path: '/mms-administration/batches',
    defaultPermission: 'academics.read',
    grantedPermissions: ['academics.read', 'academics.write', 'teachers.read'],
  },
  {
    id: 'enrollments',
    groupId: 'academic',
    groupLabelEn: 'Academic Management',
    groupLabelBn: 'একাডেমিক ব্যবস্থাপনা',
    labelEn: 'Enrollments',
    labelBn: 'ভর্তি ও এনরোলমেন্ট',
    path: '/mms-administration/enrollments',
    defaultPermission: 'academics.read',
    grantedPermissions: ['academics.read', 'academics.write', 'students.read', 'students.write'],
  },
  {
    id: 'academic-report-generator',
    groupId: 'academic',
    groupLabelEn: 'Academic Management',
    groupLabelBn: 'একাডেমিক ব্যবস্থাপনা',
    labelEn: 'Exams & Academic Reports',
    labelBn: 'পরীক্ষা ও একাডেমিক রিপোর্ট',
    path: '/mms-administration/academics/reports',
    defaultPermission: 'academics.read',
    grantedPermissions: ['academics.read', 'academics.write', 'students.read'],
  },
  {
    id: 'class-routine',
    groupId: 'academic',
    groupLabelEn: 'Academic Management',
    groupLabelBn: 'একাডেমিক ব্যবস্থাপনা',
    labelEn: 'Class Routine',
    labelBn: 'ক্লাস রুটিন',
    path: '/mms-administration/academics/routine',
    defaultPermission: 'academics.read',
    grantedPermissions: ['academics.read', 'academics.write', 'teachers.read'],
  },

  // Financial Management
  {
    id: 'fee-management',
    groupId: 'finance',
    groupLabelEn: 'Financial Management',
    groupLabelBn: 'আর্থিক ব্যবস্থাপনা',
    labelEn: 'Fee Management',
    labelBn: 'ফি ব্যবস্থাপনা',
    path: '/mms-administration/fees',
    defaultPermission: 'finance.read',
    grantedPermissions: ['finance.read', 'finance.write', 'academics.read'],
  },
  {
    id: 'payments',
    groupId: 'finance',
    groupLabelEn: 'Financial Management',
    groupLabelBn: 'আর্থিক ব্যবস্থাপনা',
    labelEn: 'Payments & Receipts',
    labelBn: 'পেমেন্ট ও রসিদ',
    path: '/mms-administration/payments',
    defaultPermission: 'finance.read',
    grantedPermissions: ['finance.read', 'payments.collect'],
  },
  {
    id: 'obligations',
    groupId: 'finance',
    groupLabelEn: 'Financial Management',
    groupLabelBn: 'আর্থিক ব্যবস্থাপনা',
    labelEn: 'Monthly Billing & Obligations',
    labelBn: 'মাসিক বিল ও বকেয়া',
    path: '/mms-administration/obligations',
    defaultPermission: 'finance.read',
    grantedPermissions: ['finance.read', 'finance.write', 'payments.collect'],
  },
  {
    id: 'late-fines',
    groupId: 'finance',
    groupLabelEn: 'Financial Management',
    groupLabelBn: 'আর্থিক ব্যবস্থাপনা',
    labelEn: 'Late Fines',
    labelBn: 'বিলম্ব জরিমানা',
    path: '/mms-administration/late-fines',
    defaultPermission: 'finance.read',
    grantedPermissions: ['finance.read', 'fines.manage'],
  },
  {
    id: 'fee-applications',
    groupId: 'finance',
    groupLabelEn: 'Financial Management',
    groupLabelBn: 'আর্থিক ব্যবস্থাপনা',
    labelEn: 'Payment Applications',
    labelBn: 'পেমেন্ট আবেদন',
    path: '/mms-administration/fee-applications',
    defaultPermission: 'finance.read',
    grantedPermissions: ['finance.read', 'applications.review'],
  },
  {
    id: 'fine-exemptions',
    groupId: 'finance',
    groupLabelEn: 'Financial Management',
    groupLabelBn: 'আর্থিক ব্যবস্থাপনা',
    labelEn: 'Fine Exemptions',
    labelBn: 'জরিমানা মওকুফ',
    path: '/mms-administration/fine-exemptions',
    defaultPermission: 'finance.read',
    grantedPermissions: ['finance.read', 'exemptions.approve'],
  },
  {
    id: 'teacher-settlements',
    groupId: 'finance',
    groupLabelEn: 'Financial Management',
    groupLabelBn: 'আর্থিক ব্যবস্থাপনা',
    labelEn: 'Teacher Payroll & Settlements',
    labelBn: 'শিক্ষক বেতন ও হিসাব',
    path: '/mms-administration/teacher-settlements',
    defaultPermission: 'finance.read',
    grantedPermissions: ['finance.read', 'revenue.manage', 'settlements.manage'],
  },
  {
    id: 'charity-ledger',
    groupId: 'finance',
    groupLabelEn: 'Financial Management',
    groupLabelBn: 'আর্থিক ব্যবস্থাপনা',
    labelEn: 'Charity & Welfare Fund',
    labelBn: 'চ্যারিটি ও কল্যাণ তহবিল',
    path: '/mms-administration/charity-ledger',
    defaultPermission: 'finance.read',
    grantedPermissions: ['finance.read', 'charity.manage'],
  },
  {
    id: 'expenses',
    groupId: 'finance',
    groupLabelEn: 'Financial Management',
    groupLabelBn: 'আর্থিক ব্যবস্থাপনা',
    labelEn: 'Institutional Expenses',
    labelBn: 'প্রতিষ্ঠানের খরচ',
    path: '/mms-administration/expenses',
    defaultPermission: 'expenses.read',
    grantedPermissions: ['expenses.read', 'expenses.write'],
  },
  {
    id: 'profit-calculator',
    groupId: 'finance',
    groupLabelEn: 'Financial Management',
    groupLabelBn: 'আর্থিক ব্যবস্থাপনা',
    labelEn: 'Profit & Pre-Payout Calculator',
    labelBn: 'লাভ ও পে-আউট ক্যালকুলেটর',
    path: '/mms-administration/profit-calculator',
    defaultPermission: 'finance.read',
    grantedPermissions: ['finance.read', 'expenses.read'],
  },

  // Attendance & QR Operations
  {
    id: 'qr-scanner',
    groupId: 'attendance',
    groupLabelEn: 'Attendance & QR Operations',
    groupLabelBn: 'উপস্থিতি ও কিউআর অপারেশন',
    labelEn: 'QR Attendance Scanner',
    labelBn: 'কিউআর স্ক্যানার',
    path: '/mms-administration/attendance/scanner',
    defaultPermission: 'attendance.scan',
    grantedPermissions: ['attendance.scan', 'attendance.read'],
  },
  {
    id: 'attendance-records',
    groupId: 'attendance',
    groupLabelEn: 'Attendance & QR Operations',
    groupLabelBn: 'উপস্থিতি ও কিউআর অপারেশন',
    labelEn: 'Attendance Records',
    labelBn: 'উপস্থিতি রেকর্ড',
    path: '/mms-administration/attendance/records',
    defaultPermission: 'attendance.read',
    grantedPermissions: ['attendance.read', 'attendance.correct'],
  },
  {
    id: 'daily-attendance',
    groupId: 'attendance',
    groupLabelEn: 'Attendance & QR Operations',
    groupLabelBn: 'উপস্থিতি ও কিউআর অপারেশন',
    labelEn: 'Daily Attendance',
    labelBn: 'দৈনিক উপস্থিতি',
    path: '/mms-administration/attendance/daily',
    defaultPermission: 'attendance.read',
    grantedPermissions: ['attendance.read'],
  },
  {
    id: 'attendance-reports',
    groupId: 'attendance',
    groupLabelEn: 'Attendance & QR Operations',
    groupLabelBn: 'উপস্থিতি ও কিউআর অপারেশন',
    labelEn: 'Attendance Reports',
    labelBn: 'উপস্থিতি রিপোর্ট',
    path: '/mms-administration/attendance/reports',
    defaultPermission: 'reports.attendance',
    grantedPermissions: ['attendance.read', 'reports.attendance'],
  },

  // Communication
  {
    id: 'website-admin',
    groupId: 'communication',
    groupLabelEn: 'Communication',
    groupLabelBn: 'যোগাযোগ ও ওয়েবসাইট',
    labelEn: 'Website & Admission Leads',
    labelBn: 'ওয়েবসাইট ও ভর্তি অনুসন্ধান',
    path: '/mms-administration/website-admin',
    defaultPermission: 'communication.manage',
    grantedPermissions: ['communication.manage', 'academics.read'],
  },
  {
    id: 'whatsapp-contacts',
    groupId: 'communication',
    groupLabelEn: 'Communication',
    groupLabelBn: 'যোগাযোগ ও ওয়েবসাইট',
    labelEn: 'WhatsApp Contacts',
    labelBn: 'হোয়াটসঅ্যাপ যোগাযোগ',
    path: '/mms-administration/communication/whatsapp',
    defaultPermission: 'communication.manage',
    grantedPermissions: ['communication.manage', 'students.read'],
  },
  {
    id: 'payment-reminders',
    groupId: 'communication',
    groupLabelEn: 'Communication',
    groupLabelBn: 'যোগাযোগ ও ওয়েবসাইট',
    labelEn: 'Payment Reminders',
    labelBn: 'পেমেন্ট রিমাইন্ডার',
    path: '/mms-administration/communication/reminders',
    defaultPermission: 'communication.manage',
    grantedPermissions: ['communication.manage', 'finance.read'],
  },

  // Analytics & Reports
  {
    id: 'academic-reports',
    groupId: 'analytics',
    groupLabelEn: 'Analytics & Reports',
    groupLabelBn: 'রিপোর্ট ও বিশ্লেষণ',
    labelEn: 'Academic Reports',
    labelBn: 'একাডেমিক রিপোর্ট',
    path: '/mms-administration/reports/academic',
    defaultPermission: 'reports.academic',
    grantedPermissions: ['reports.academic', 'students.read', 'academics.read'],
  },
  {
    id: 'financial-reports',
    groupId: 'analytics',
    groupLabelEn: 'Analytics & Reports',
    groupLabelBn: 'রিপোর্ট ও বিশ্লেষণ',
    labelEn: 'Financial Reports',
    labelBn: 'আর্থিক রিপোর্ট',
    path: '/mms-administration/reports/financial',
    defaultPermission: 'reports.financial',
    grantedPermissions: ['reports.financial', 'finance.read', 'expenses.read'],
  },
  {
    id: 'collection-analytics',
    groupId: 'analytics',
    groupLabelEn: 'Analytics & Reports',
    groupLabelBn: 'রিপোর্ট ও বিশ্লেষণ',
    labelEn: 'Collection Analytics',
    labelBn: 'কালেকশন বিশ্লেষণ',
    path: '/mms-administration/reports/collection',
    defaultPermission: 'reports.financial',
    grantedPermissions: ['reports.financial', 'finance.read'],
  },
  {
    id: 'attendance-analytics',
    groupId: 'analytics',
    groupLabelEn: 'Analytics & Reports',
    groupLabelBn: 'রিপোর্ট ও বিশ্লেষণ',
    labelEn: 'Attendance Analytics',
    labelBn: 'উপস্থিতি বিশ্লেষণ',
    path: '/mms-administration/reports/attendance',
    defaultPermission: 'reports.attendance',
    grantedPermissions: ['reports.attendance', 'attendance.read'],
  },

  // System Administration
  {
    id: 'user-management',
    groupId: 'system',
    groupLabelEn: 'System Administration',
    groupLabelBn: 'সিস্টেম অ্যাডমিনিস্ট্রেশন',
    labelEn: 'User Management',
    labelBn: 'ইউজার ম্যানেজমেন্ট',
    path: '/mms-administration/system/users',
    defaultPermission: 'users.manage',
    grantedPermissions: ['users.manage'],
  },
  {
    id: 'roles-permissions',
    groupId: 'system',
    groupLabelEn: 'System Administration',
    groupLabelBn: 'সিস্টেম অ্যাডমিনিস্ট্রেশন',
    labelEn: 'Roles & Permissions',
    labelBn: 'রোল ও পারমিশন',
    path: '/mms-administration/system/roles',
    defaultPermission: 'roles.view',
    grantedPermissions: ['roles.view'],
  },
  {
    id: 'audit-logs',
    groupId: 'system',
    groupLabelEn: 'System Administration',
    groupLabelBn: 'সিস্টেম অ্যাডমিনিস্ট্রেশন',
    labelEn: 'Audit Logs',
    labelBn: 'অডিট লগ',
    path: '/mms-administration/system/audit-logs',
    defaultPermission: 'audit.read',
    grantedPermissions: ['audit.read'],
  },
  {
    id: 'google-sheets',
    groupId: 'system',
    groupLabelEn: 'System Administration',
    groupLabelBn: 'সিস্টেম অ্যাডমিনিস্ট্রেশন',
    labelEn: 'Google Sheets Sync',
    labelBn: 'গুগল শিট সিঙ্ক',
    path: '/mms-administration/system/google-sheets',
    defaultPermission: 'sheets.manage',
    grantedPermissions: ['sheets.manage'],
  },
  {
    id: 'system-settings',
    groupId: 'system',
    groupLabelEn: 'System Administration',
    groupLabelBn: 'সিস্টেম অ্যাডমিনিস্ট্রেশন',
    labelEn: 'System Settings',
    labelBn: 'সিস্টেম সেটিংস',
    path: '/mms-administration/system/settings',
    defaultPermission: 'settings.manage',
    grantedPermissions: ['settings.manage', 'backups.manage'],
  },
];

export const TAB_DEFINITION_BY_ID = new Map<string, MmsTabDefinition>(
  MMS_TAB_DEFINITIONS.map((def) => [def.id, def])
);

export const VALID_TAB_IDS: string[] = MMS_TAB_DEFINITIONS.map((def) => def.id);

export function isValidTabId(tabId: string): boolean {
  return TAB_DEFINITION_BY_ID.has(tabId);
}

/**
 * Validates and deduplicates an array of tab IDs against the authoritative allowlist.
 * Returns undefined when no custom tabs are configured (meaning standard role defaults apply),
 * or for SUPER_ADMIN who always retains full administrative access.
 */
export function sanitizeAllowedTabs(
  role: UserRole,
  tabs: unknown
): string[] | undefined {
  if (role === 'SUPER_ADMIN' || role === 'STUDENT') return undefined;
  if (!Array.isArray(tabs)) return undefined;

  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of tabs) {
    if (typeof item === 'string' && TAB_DEFINITION_BY_ID.has(item) && !seen.has(item)) {
      seen.add(item);
      clean.push(item);
    }
  }
  return clean.length > 0 ? clean : undefined;
}

/**
 * Resolves the authoritative server-side & client-side permission list for a user.
 * - SUPER_ADMIN: full SUPER_ADMIN permission set
 * - Non-SUPER_ADMIN with non-empty allowedTabs: strictly the least-privilege union of
 *   permissions required by those exact assigned tabs
 * - Otherwise: standard ROLE_PERMISSIONS[role]
 */
export function resolveEffectivePermissions(
  user: Pick<UserRecord | PublicUser, 'role' | 'allowedTabs'>
): Permission[] {
  if (user.role === 'SUPER_ADMIN') {
    return [...(ROLE_PERMISSIONS.SUPER_ADMIN ?? [])];
  }
  if (user.role === 'STUDENT') {
    return [...(ROLE_PERMISSIONS.STUDENT ?? [])];
  }
  const cleanTabs = sanitizeAllowedTabs(user.role, user.allowedTabs);
  if (!cleanTabs || cleanTabs.length === 0) {
    return [...(ROLE_PERMISSIONS[user.role] ?? [])];
  }

  const permSet = new Set<Permission>();
  for (const tabId of cleanTabs) {
    const def = TAB_DEFINITION_BY_ID.get(tabId);
    if (!def) continue;
    for (const perm of def.grantedPermissions) {
      permSet.add(perm);
    }
  }
  return Array.from(permSet);
}

/**
 * Determines whether a user can see and open a specific MMS navigation tab.
 */
export function canAccessTab(
  user: Pick<PublicUser, 'role' | 'permissions' | 'allowedTabs'> | null | undefined,
  tabId: string
): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  if (user.role === 'STUDENT') return false;

  const def = TAB_DEFINITION_BY_ID.get(tabId);
  if (!def) return false;

  const cleanTabs = sanitizeAllowedTabs(user.role, user.allowedTabs);
  if (cleanTabs && cleanTabs.length > 0) {
    return cleanTabs.includes(tabId);
  }

  return user.permissions.includes(def.defaultPermission);
}

/**
 * Computes the best default landing route inside /mms-administration for a user.
 * Ensures an expenses-only user lands directly on /mms-administration/expenses
 * instead of hitting an Access Restricted dashboard page.
 */
export function getDefaultMmsRoute(
  user: Pick<PublicUser, 'role' | 'permissions' | 'allowedTabs'> | null | undefined
): string {
  if (!user) return '/mms-administration/login';
  if (user.role === 'STUDENT') return '/student-portal';
  if (canAccessTab(user, 'dashboard')) return '/mms-administration';

  const cleanTabs = sanitizeAllowedTabs(user.role, user.allowedTabs);
  if (cleanTabs && cleanTabs.length > 0) {
    const first = TAB_DEFINITION_BY_ID.get(cleanTabs[0]);
    if (first) return first.path;
  }

  if (user.role === 'ATTENDANCE_OPERATOR') {
    return '/mms-administration/attendance/scanner';
  }

  for (const def of MMS_TAB_DEFINITIONS) {
    if (canAccessTab(user, def.id)) {
      return def.path;
    }
  }

  return '/mms-administration';
}

export interface GroupedTabDefinitions {
  groupId: MmsTabDefinition['groupId'];
  groupLabelEn: string;
  groupLabelBn: string;
  tabs: MmsTabDefinition[];
}

export function getGroupedTabDefinitions(): GroupedTabDefinitions[] {
  const groups: GroupedTabDefinitions[] = [];
  const byId = new Map<MmsTabDefinition['groupId'], GroupedTabDefinitions>();

  for (const def of MMS_TAB_DEFINITIONS) {
    let group = byId.get(def.groupId);
    if (!group) {
      group = {
        groupId: def.groupId,
        groupLabelEn: def.groupLabelEn,
        groupLabelBn: def.groupLabelBn,
        tabs: [],
      };
      byId.set(def.groupId, group);
      groups.push(group);
    }
    group.tabs.push(def);
  }
  return groups;
}
