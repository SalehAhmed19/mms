import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  RefreshCw,
  ShieldCheck,
  HardDriveDownload,
  RotateCcw,
  FileSpreadsheet,
  Save,
  Info,
} from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import type {
  AuditLog,
  BackupRecord,
  GoogleSyncLog,
  Permission,
  PublicUser,
  SystemSettings,
  UserRole,
} from '../../types/mms';
import {
  AccessRestrictedPanel,
  Button,
  Card,
  EmptyState,
  Field,
  LoadingSkeleton,
  Modal,
  PageHeader,
  StatusBadge,
  inputClass,
  selectClass,
} from '../../components/ui/primitives';
import { formatDateTimeDhaka } from '../../lib/utils';

export function UserManagementPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('ADMIN');

  const canManage = can('users.manage');
  const query = useQuery({
    queryKey: ['system-users'],
    queryFn: async () => (await apiRequest<{ users: PublicUser[] }>('/system/users')).data!.users,
    enabled: canManage,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest('/system/users', {
        method: 'POST',
        body: { fullName, email, password, role },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['system-users'] });
      setOpen(false);
      setFullName('');
      setEmail('');
      setPassword('');
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Creation failed', description: err.message }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'Active' | 'Inactive' }) =>
      apiRequest(`/system/users/${id}/status`, { method: 'PATCH', body: { status } }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['system-users'] });
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Update failed', description: err.message }),
  });

  if (!canManage) return <AccessRestrictedPanel />;

  return (
    <div>
      <PageHeader
        title="User Management"
        description="Provision Super Admin, Admin, and Attendance Operator accounts with server-enforced RBAC."
        actions={
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" />
            Add User Account
          </Button>
        }
      />

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">User Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {(query.data || []).map((u) => (
                  <tr key={u.userId} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-semibold text-[#172033]">{u.fullName}</td>
                    <td className="px-4 py-3 text-[#64748B]">{u.email}</td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-[#EEF2FF] text-[#4263EB]">
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[12px] text-[#64748B]">{formatDateTimeDhaka(u.lastLoginAt)}</td>
                    <td className="px-4 py-3"><StatusBadge status={u.status} /></td>
                    <td className="px-4 py-3">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          toggleMutation.mutate({
                            id: u.userId,
                            status: u.status === 'Active' ? 'Inactive' : 'Active',
                          })
                        }
                      >
                        {u.status === 'Active' ? 'Deactivate' : 'Activate'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Create System User">
        <div className="space-y-4">
          <Field label="Full Name" required>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Email Address" required>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Initial Password (min 8 chars)" required>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Role" required>
            <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className={selectClass}>
              <option value="ADMIN">Admin (Operations & Finance)</option>
              <option value="ATTENDANCE_OPERATOR">Attendance Operator (QR Scanning Only)</option>
              <option value="SUPER_ADMIN">Super Admin (Full Governance & Private Batches)</option>
            </select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => createMutation.mutate()} loading={createMutation.isPending}>Create Account</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function RolesPermissionsPage() {
  const { can } = useAuth();
  const canView = can('roles.view');
  const query = useQuery({
    queryKey: ['system-roles'],
    queryFn: async () => (await apiRequest<{ roles: Record<UserRole, Permission[]> }>('/system/roles')).data!.roles,
    enabled: canView,
  });

  if (!canView) return <AccessRestrictedPanel />;

  const roles = query.data;
  const allPerms = roles ? Array.from(new Set(roles.SUPER_ADMIN)) : [];

  return (
    <div>
      <PageHeader
        title="Roles & Permissions Matrix"
        description="Backend-enforced authorization boundaries per SRS §4.5. Attendance Operators have zero access to financial records or student PII."
      />
      <Card className="overflow-hidden">
        {query.isLoading || !roles ? (
          <LoadingSkeleton rows={8} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">Permission Capability</th>
                  <th className="px-4 py-3 text-center">Super Admin</th>
                  <th className="px-4 py-3 text-center">Admin</th>
                  <th className="px-4 py-3 text-center">Attendance Operator</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {allPerms.map((perm) => (
                  <tr key={perm} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-2.5 font-mono text-[12px] text-[#172033]">{perm}</td>
                    {(['SUPER_ADMIN', 'ADMIN', 'ATTENDANCE_OPERATOR'] as const).map((r) => (
                      <td key={r} className="px-4 py-2.5 text-center">
                        {roles[r].includes(perm) ? (
                          <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-[#EAF8F1] text-[#15966A] font-bold text-[11px]">
                            ✓
                          </span>
                        ) : (
                          <span className="text-[#CBD5E1]">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export function AuditLogsPage() {
  const { can } = useAuth();
  const [entityFilter, setEntityFilter] = useState('ALL');
  const canRead = can('audit.read');
  const query = useQuery({
    queryKey: ['system-overview'],
    queryFn: async () =>
      (
        await apiRequest<{
          settings: SystemSettings;
          backups: BackupRecord[];
          auditLogs: AuditLog[];
        }>('/system/overview')
      ).data!,
    enabled: canRead,
  });

  if (!canRead) return <AccessRestrictedPanel />;

  const logs = (query.data?.auditLogs || []).filter(
    (l) => entityFilter === 'ALL' || l.affectedEntity === entityFilter
  );
  const entities = Array.from(new Set((query.data?.auditLogs || []).map((l) => l.affectedEntity)));

  return (
    <div>
      <PageHeader
        title="Immutable Audit Logs"
        description="Chronological security and financial audit trail capturing actor, action, affected entity, and request ID."
      />
      <Card className="p-4 mb-5">
        <select
          value={entityFilter}
          onChange={(e) => setEntityFilter(e.target.value)}
          className={`${selectClass} max-w-xs`}
          aria-label="Filter by entity"
        >
          <option value="ALL">All Entities</option>
          {entities.map((ent) => (
            <option key={ent} value={ent}>{ent}</option>
          ))}
        </select>
      </Card>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <LoadingSkeleton rows={6} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">Timestamp (Dhaka)</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity & Record</th>
                  <th className="px-4 py-3">Request ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {logs.map((log) => (
                  <tr key={log.auditId} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 text-[12px] text-[#64748B] whitespace-nowrap">
                      {formatDateTimeDhaka(log.timestamp)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#172033]">{log.userName}</div>
                      <div className="text-[11px] text-[#64748B]">{log.userRole}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px] text-[#4263EB]">{log.actionType}</td>
                    <td className="px-4 py-3">
                      {log.affectedEntity} · <span className="font-mono text-[12px]">{log.affectedRecordId}</span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#94A3B8]">{log.requestId}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export function GoogleSheetsPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const canManage = can('sheets.manage');

  const query = useQuery({
    queryKey: ['google-sync-status'],
    queryFn: async () =>
      (
        await apiRequest<{
          connected: boolean;
          mode: string;
          spreadsheetMaskedId: string;
          logs: GoogleSyncLog[];
          summary: { total: number; synced: number; pending: number; failed: number };
        }>('/integrations/google/status')
      ).data!,
    enabled: canManage,
  });

  const retryMutation = useMutation({
    mutationFn: (syncLogId?: string) =>
      apiRequest('/integrations/google/retry', { method: 'POST', body: { syncLogId } }),
    onSuccess: (res) => {
      notify({ variant: 'info', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['google-sync-status'] });
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Retry error', description: err.message }),
  });

  if (!canManage) return <AccessRestrictedPanel />;

  const data = query.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Google Sheets Synchronization & Apps Script"
        description="Decoupled attendance & ledger sync queue. Attendance records remain authoritative even while awaiting Google Sheets connection (SRS §13)."
        actions={
          <Button size="sm" onClick={() => retryMutation.mutate(undefined)} loading={retryMutation.isPending}>
            <RefreshCw className="h-4 w-4" />
            Retry Pending Jobs
          </Button>
        }
      />

      <Card className="p-5 bg-[#EEF5FF] border-[#C5DCFA]">
        <div className="flex items-start gap-3">
          <FileSpreadsheet className="h-5 w-5 text-[#3978D6] shrink-0 mt-0.5" />
          <div className="space-y-1.5 text-[13px] text-[#1E3A5F]">
            <div className="font-semibold">
              Adapter Mode: {data?.mode || 'LOCAL_STORAGE_ADAPTER'} ·{' '}
              {data?.connected ? 'Connected to Private Spreadsheet' : 'Awaiting Google Apps Script Deployment'}
            </div>
            <p>
              This workspace includes the complete deployable Google Apps Script backend under{' '}
              <code className="font-mono text-[12px] bg-white/70 px-1.5 py-0.5 rounded">apps-script/src/Code.gs</code>{' '}
              and setup instructions in{' '}
              <code className="font-mono text-[12px] bg-white/70 px-1.5 py-0.5 rounded">docs/APPS_SCRIPT_SETUP.md</code>.
              Queued sync jobs are honestly retained here until your institutional spreadsheet is linked.
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Total Sync Jobs</div>
          <div className="text-[22px] font-bold text-[#243B64] tabular-nums mt-1">{data?.summary.total ?? 0}</div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Synced</div>
          <div className="text-[22px] font-bold text-[#15966A] tabular-nums mt-1">{data?.summary.synced ?? 0}</div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Pending / Retry Scheduled</div>
          <div className="text-[22px] font-bold text-[#D99020] tabular-nums mt-1">{data?.summary.pending ?? 0}</div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Failed</div>
          <div className="text-[22px] font-bold text-[#D94848] tabular-nums mt-1">{data?.summary.failed ?? 0}</div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        {query.isLoading ? (
          <LoadingSkeleton rows={5} />
        ) : (data?.logs || []).length === 0 ? (
          <EmptyState title="No sync jobs queued yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                  <th className="px-4 py-3">Destination Sheet</th>
                  <th className="px-4 py-3">Payload Summary</th>
                  <th className="px-4 py-3">Attempts</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Diagnostic Message</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {(data?.logs || []).map((job) => (
                  <tr key={job.syncLogId}>
                    <td className="px-4 py-3 font-mono text-[12px] font-semibold text-[#4263EB]">{job.destination}</td>
                    <td className="px-4 py-3">{job.payloadSummary}</td>
                    <td className="px-4 py-3 tabular-nums">{job.attemptCount}</td>
                    <td className="px-4 py-3"><StatusBadge status={job.status} /></td>
                    <td className="px-4 py-3 text-[12px] text-[#64748B] max-w-xs">{job.errorMessage || '—'}</td>
                    <td className="px-4 py-3">
                      <Button variant="outline" size="sm" onClick={() => retryMutation.mutate(job.syncLogId)}>
                        Retry
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export function SystemSettingsPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const canManage = can('settings.manage');
  const canBackup = can('backups.manage');

  const query = useQuery({
    queryKey: ['system-overview'],
    queryFn: async () =>
      (
        await apiRequest<{
          settings: SystemSettings;
          backups: BackupRecord[];
          auditLogs: AuditLog[];
        }>('/system/overview')
      ).data!,
    enabled: canManage || canBackup,
  });

  const [institutionNameEn, setInstitutionNameEn] = useState('');
  const [institutionNameBn, setInstitutionNameBn] = useState('');
  const [dailyFine, setDailyFine] = useState('50');
  const [initialized, setInitialized] = useState(false);

  if (query.data && !initialized) {
    setInstitutionNameEn(query.data.settings.institutionNameEn);
    setInstitutionNameBn(query.data.settings.institutionNameBn);
    setDailyFine(String(query.data.settings.dailyLateFineBdt));
    setInitialized(true);
  }

  const saveMutation = useMutation({
    mutationFn: () =>
      apiRequest('/system/settings', {
        method: 'PATCH',
        body: {
          institutionNameEn,
          institutionNameBn,
          dailyLateFineBdt: Number(dailyFine),
        },
      }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['system-overview'] });
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Save failed', description: err.message }),
  });

  const backupMutation = useMutation({
    mutationFn: () => apiRequest('/system/backups', { method: 'POST' }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries({ queryKey: ['system-overview'] });
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Backup failed', description: err.message }),
  });

  const restoreMutation = useMutation({
    mutationFn: (backupId: string) => apiRequest(`/system/backups/${backupId}/restore`, { method: 'POST' }),
    onSuccess: (res) => {
      notify({ variant: 'success', title: res.message });
      queryClient.invalidateQueries();
    },
    onError: (err: Error) => notify({ variant: 'error', title: 'Restore failed', description: err.message }),
  });

  if (!canManage && !canBackup) return <AccessRestrictedPanel />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings & Backup Recovery"
        description="Configure institutional parameters (Asia/Dhaka · BDT) and manage verified point-in-time snapshots."
      />

      {canManage && (
        <Card className="p-5 space-y-4">
          <h2 className="text-[16px] font-semibold text-[#243B64]">Institutional Configuration</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Organization Name (English)">
              <input value={institutionNameEn} onChange={(e) => setInstitutionNameEn(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Organization Name (Bangla)">
              <input value={institutionNameBn} onChange={(e) => setInstitutionNameBn(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Daily Late Fine Rate (BDT)">
              <input type="number" value={dailyFine} onChange={(e) => setDailyFine(e.target.value)} className={inputClass} />
            </Field>
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] text-[12px] text-[#64748B] flex items-start gap-2">
              <Info className="h-4 w-4 text-[#4263EB] shrink-0 mt-0.5" />
              <span>
                Fixed institutional defaults: Currency <strong>BDT (৳)</strong>, Timezone <strong>Asia/Dhaka</strong>,
                Payment Window <strong>5th–15th</strong>, Revenue Split <strong>66:33:1</strong>.
              </span>
            </div>
          </div>
          <div className="flex justify-end">
            <Button onClick={() => saveMutation.mutate()} loading={saveMutation.isPending}>
              <Save className="h-4 w-4" />
              Save Settings
            </Button>
          </div>
        </Card>
      )}

      {canBackup && (
        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E7EBF2] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold text-[#243B64]">Verified Institutional Backups</h2>
              <p className="text-[12px] text-[#64748B]">
                Restoring a backup automatically creates a pre-restore safety snapshot first (SRS §15.4).
              </p>
            </div>
            <Button size="sm" onClick={() => backupMutation.mutate()} loading={backupMutation.isPending}>
              <HardDriveDownload className="h-4 w-4" />
              Create Verified Backup
            </Button>
          </div>
          {query.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : (query.data?.backups || []).length === 0 ? (
            <EmptyState
              title="No backups created yet"
              description="Click 'Create Verified Backup' to generate an integrity-checked institutional snapshot."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E7EBF2] text-[12px] uppercase text-[#64748B]">
                    <th className="px-4 py-3">Backup ID</th>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Records</th>
                    <th className="px-4 py-3">Verification</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EBF2]">
                  {(query.data?.backups || []).map((bk) => (
                    <tr key={bk.backupId}>
                      <td className="px-4 py-3 font-mono text-[#4263EB] font-semibold">{bk.backupId}</td>
                      <td className="px-4 py-3 text-[12px] text-[#64748B]">{formatDateTimeDhaka(bk.timestamp)}</td>
                      <td className="px-4 py-3 tabular-nums">{bk.recordCount}</td>
                      <td className="px-4 py-3 text-[12px] text-[#15966A] inline-flex items-center gap-1">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        {bk.verificationResult}
                      </td>
                      <td className="px-4 py-3"><StatusBadge status={bk.status} /></td>
                      <td className="px-4 py-3">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => restoreMutation.mutate(bk.backupId)}
                          loading={restoreMutation.isPending}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Restore
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
