import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  RefreshCw,
  ShieldCheck,
  HardDriveDownload,
  RotateCcw,
  FileSpreadsheet,
  Save,
  Info,
  CheckCircle2,
  CloudUpload,
  CloudDownload,
  Copy,
  Check,
  Code2,
  ExternalLink,
  Link2,
  Unlink,
  AlertTriangle,
  Trash2,
  FlaskConical,
  SlidersHorizontal,
} from "lucide-react";
import { apiRequest } from "../../services/api/apiClient";
import { useAuth } from "../../contexts/AuthContext";
import type {
  AuditLog,
  BackupRecord,
  GoogleSyncLog,
  Permission,
  PublicUser,
  SystemSettings,
  UserRole,
} from "../../types/mms";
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
} from "../../components/ui/primitives";
import { formatDateTimeDhaka } from "../../lib/utils";
import {
  isSafeGoogleDriveUrl,
  validateAppsScriptWebAppUrl,
} from "../../lib/googleSheetsSync";
import {
  getGroupedTabDefinitions,
  TAB_DEFINITION_BY_ID,
} from "../../lib/tabAccess";

const GROUPED_MMS_TABS = getGroupedTabDefinitions();

function TabAccessSelector({
  role,
  accessMode,
  selectedTabs,
  language,
  onChangeMode,
  onChangeTabs,
}: {
  role: UserRole;
  accessMode: "role_default" | "custom_tabs";
  selectedTabs: string[];
  language: "en" | "bn";
  onChangeMode: (mode: "role_default" | "custom_tabs") => void;
  onChangeTabs: (tabs: string[]) => void;
}) {
  if (role === "SUPER_ADMIN") {
    return (
      <div className="rounded-[12px] border border-[#E7EBF2] bg-[#F8FAFC] p-3 text-[12px] text-[#475569]">
        {language === "bn"
          ? "Super Admin সব ট্যাব ও সিস্টেম কন্ট্রোলের সম্পূর্ণ অ্যাক্সেস রাখেন।"
          : "Super Admin always retains unrestricted access to all MMS tabs and system controls."}
      </div>
    );
  }

  const toggleTab = (tabId: string) => {
    if (selectedTabs.includes(tabId)) {
      onChangeTabs(selectedTabs.filter((id) => id !== tabId));
    } else {
      onChangeTabs([...selectedTabs, tabId]);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onChangeMode("role_default")}
          className={`rounded-[10px] border px-3 py-2 text-left text-[12px] font-semibold transition-colors ${
            accessMode === "role_default"
              ? "border-[#4263EB] bg-[#EEF2FF] text-[#2B43B8]"
              : "border-[#E7EBF2] bg-white text-[#475569] hover:bg-[#F8FAFC]"
          }`}
        >
          <div>
            {language === "bn"
              ? "রোল ডিফল্ট অ্যাক্সেস"
              : "Standard Role Default"}
          </div>
          <div className="font-normal text-[11px] opacity-80">
            {language === "bn"
              ? "রোলের সব ডিফল্ট ট্যাব"
              : "All default tabs for this role"}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onChangeMode("custom_tabs")}
          className={`rounded-[10px] border px-3 py-2 text-left text-[12px] font-semibold transition-colors ${
            accessMode === "custom_tabs"
              ? "border-[#4263EB] bg-[#EEF2FF] text-[#2B43B8]"
              : "border-[#E7EBF2] bg-white text-[#475569] hover:bg-[#F8FAFC]"
          }`}
        >
          <div>
            {language === "bn"
              ? "নির্দিষ্ট ট্যাব অ্যাক্সেস"
              : "Specific Tabs Only"}
          </div>
          <div className="font-normal text-[11px] opacity-80">
            {language === "bn"
              ? "শুধু নির্বাচিত ট্যাবগুলো দেখতে পারবে"
              : "Restrict strictly to chosen tabs"}
          </div>
        </button>
      </div>

      {accessMode === "custom_tabs" && (
        <div className="rounded-[12px] border border-[#E7EBF2] bg-[#FAFBFD] p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E7EBF2]">
            <div className="text-[12px] font-semibold text-[#172033]">
              {language === "bn"
                ? `নির্বাচিত ট্যাব (${selectedTabs.length})`
                : `Selected Tabs (${selectedTabs.length})`}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onChangeTabs(["expenses"])}
                className="px-2.5 py-1 rounded-[8px] border border-[#C7D2FE] bg-white text-[11px] font-semibold text-[#3B5BDB] hover:bg-[#EEF2FF]"
              >
                {language === "bn"
                  ? "শুধু খরচ (Expenses Only)"
                  : "Expenses Only"}
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeTabs([
                    "qr-scanner",
                    "attendance-records",
                    "daily-attendance",
                  ])
                }
                className="px-2.5 py-1 rounded-[8px] border border-[#E7EBF2] bg-white text-[11px] font-medium text-[#475569] hover:bg-[#F1F5F9]"
              >
                {language === "bn" ? "উপস্থিতি ডেস্ক" : "Attendance Desk"}
              </button>
              <button
                type="button"
                onClick={() => onChangeTabs([])}
                className="px-2.5 py-1 rounded-[8px] border border-[#E7EBF2] bg-white text-[11px] font-medium text-[#64748B] hover:bg-[#F1F5F9]"
              >
                {language === "bn" ? "সব মুছুন" : "Clear"}
              </button>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto pr-1 space-y-3">
            {GROUPED_MMS_TABS.map((group) => (
              <div key={group.groupId}>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-1.5">
                  {language === "bn" ? group.groupLabelBn : group.groupLabelEn}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {group.tabs.map((tab) => {
                    const checked = selectedTabs.includes(tab.id);
                    return (
                      <label
                        key={tab.id}
                        className={`flex items-center gap-2 rounded-[8px] border px-2.5 py-1.5 text-[12px] cursor-pointer transition-colors ${
                          checked
                            ? "border-[#4263EB] bg-[#EEF2FF] text-[#172033] font-semibold"
                            : "border-[#E7EBF2] bg-white text-[#475569] hover:bg-[#F8FAFC]"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTab(tab.id)}
                          className="h-3.5 w-3.5 accent-[#4263EB]"
                        />
                        <span className="truncate">
                          {language === "bn"
                            ? `${tab.labelBn} (${tab.labelEn})`
                            : tab.labelEn}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {selectedTabs.length === 0 && (
            <p className="text-[11px] text-[#B45309] bg-[#FEF3C7] border border-[#FDE68A] rounded-[8px] px-2.5 py-1.5">
              {language === "bn"
                ? "অন্তত একটি ট্যাব নির্বাচন করুন (যেমন: প্রতিষ্ঠানের খরচ)।"
                : "Select at least one tab to restrict access, or switch back to Standard Role Default."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function UserManagementPage() {
  const { user: currentUser, can, language, notify } = useAuth();
  const queryClient = useQueryClient();

  // Create modal state
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("ADMIN");
  const [createAccessMode, setCreateAccessMode] = useState<
    "role_default" | "custom_tabs"
  >("role_default");
  const [createSelectedTabs, setCreateSelectedTabs] = useState<string[]>([]);

  // Manage Access modal state
  const [accessTarget, setAccessTarget] = useState<PublicUser | null>(null);
  const [editRole, setEditRole] = useState<UserRole>("ADMIN");
  const [editAccessMode, setEditAccessMode] = useState<
    "role_default" | "custom_tabs"
  >("role_default");
  const [editSelectedTabs, setEditSelectedTabs] = useState<string[]>([]);

  const canManage = can("users.manage");
  const isSuperAdmin = currentUser?.role === "SUPER_ADMIN";
  const query = useQuery({
    queryKey: ["system-users"],
    queryFn: async () =>
      (await apiRequest<{ users: PublicUser[] }>("/system/users")).data!.users,
    enabled: canManage,
  });

  const openCreateModal = () => {
    setFullName("");
    setEmail("");
    setPassword("");
    setRole("ADMIN");
    setCreateAccessMode("role_default");
    setCreateSelectedTabs([]);
    setOpen(true);
  };

  const openAccessModal = (target: PublicUser) => {
    setAccessTarget(target);
    setEditRole(target.role);
    if (
      target.role !== "SUPER_ADMIN" &&
      Array.isArray(target.allowedTabs) &&
      target.allowedTabs.length > 0
    ) {
      setEditAccessMode("custom_tabs");
      setEditSelectedTabs([...target.allowedTabs]);
    } else {
      setEditAccessMode("role_default");
      setEditSelectedTabs([]);
    }
  };

  const createMutation = useMutation({
    mutationFn: () => {
      if (
        role !== "SUPER_ADMIN" &&
        createAccessMode === "custom_tabs" &&
        createSelectedTabs.length === 0
      ) {
        throw new Error(
          "Please select at least one tab for Specific Tabs Only access.",
        );
      }
      return apiRequest("/system/users", {
        method: "POST",
        body: {
          fullName,
          email,
          password,
          role,
          ...(role !== "SUPER_ADMIN" && createAccessMode === "custom_tabs"
            ? { allowedTabs: createSelectedTabs }
            : {}),
        },
      });
    },
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      queryClient.invalidateQueries({ queryKey: ["system-users"] });
      setOpen(false);
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Creation failed",
        description: err.message,
      }),
  });

  const updateAccessMutation = useMutation({
    mutationFn: () => {
      if (!accessTarget) throw new Error("No user selected");
      if (
        editRole !== "SUPER_ADMIN" &&
        editAccessMode === "custom_tabs" &&
        editSelectedTabs.length === 0
      ) {
        throw new Error(
          "Please select at least one tab, or switch to Standard Role Default.",
        );
      }
      return apiRequest(`/system/users/${accessTarget.userId}/access`, {
        method: "PATCH",
        body: {
          role: editRole,
          allowedTabs:
            editRole === "SUPER_ADMIN" || editAccessMode === "role_default"
              ? null
              : editSelectedTabs,
        },
      });
    },
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      queryClient.invalidateQueries({ queryKey: ["system-users"] });
      setAccessTarget(null);
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Access update failed",
        description: err.message,
      }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: "Active" | "Inactive";
    }) =>
      apiRequest(`/system/users/${id}/status`, {
        method: "PATCH",
        body: { status },
      }),
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      queryClient.invalidateQueries({ queryKey: ["system-users"] });
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Update failed",
        description: err.message,
      }),
  });

  if (!canManage) return <AccessRestrictedPanel />;

  return (
    <div>
      <PageHeader
        title="User Management"
        description="Provision accounts and grant either full role defaults or specific MMS tabs (e.g., Institutional Expenses only) with server-enforced RBAC."
        actions={
          isSuperAdmin ? (
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Add User Account
            </Button>
          ) : null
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
                  <th className="px-4 py-3">Tab Access Scope</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7EBF2]">
                {(query.data || []).map((u) => {
                  const customTabs =
                    u.role !== "SUPER_ADMIN" &&
                    Array.isArray(u.allowedTabs) &&
                    u.allowedTabs.length > 0
                      ? u.allowedTabs
                      : null;
                  const isSelf = u.userId === currentUser?.userId;
                  return (
                    <tr key={u.userId} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-semibold text-[#172033]">
                        {u.fullName}
                      </td>
                      <td className="px-4 py-3 text-[#64748B]">{u.email}</td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-[#EEF2FF] text-[#4263EB]">
                          {u.role}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {customTabs ? (
                          <div className="space-y-1">
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] text-[11px] font-semibold">
                              Custom: {customTabs.length} Tab
                              {customTabs.length > 1 ? "s" : ""}
                            </span>
                            <div className="flex flex-wrap gap-1 max-w-[260px]">
                              {customTabs.slice(0, 3).map((tabId) => {
                                const def = TAB_DEFINITION_BY_ID.get(tabId);
                                return (
                                  <span
                                    key={tabId}
                                    className="px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#334155] text-[10px] font-medium"
                                  >
                                    {def
                                      ? language === "bn"
                                        ? def.labelBn
                                        : def.labelEn
                                      : tabId}
                                  </span>
                                );
                              })}
                              {customTabs.length > 3 && (
                                <span className="text-[10px] text-[#64748B] font-medium">
                                  +{customTabs.length - 3} more
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[12px] text-[#475569]">
                            {u.role === "SUPER_ADMIN"
                              ? "All Tabs (Full Access)"
                              : "Role Default Tabs"}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[12px] text-[#64748B]">
                        {formatDateTimeDhaka(u.lastLoginAt)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={u.status} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isSuperAdmin && !isSelf && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openAccessModal(u)}
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" />
                              Manage Tabs
                            </Button>
                          )}
                          {isSuperAdmin && !isSelf && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                toggleMutation.mutate({
                                  id: u.userId,
                                  status:
                                    u.status === "Active"
                                      ? "Inactive"
                                      : "Active",
                                })
                              }
                            >
                              {u.status === "Active"
                                ? "Deactivate"
                                : "Activate"}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Create System User"
        description="Assign a standard role or restrict this user strictly to specific MMS tabs."
        size="lg"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Full Name" required>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Email Address" required>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Initial Password (min 8 chars)" required>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Base Role" required>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className={selectClass}
              >
                <option value="ADMIN">Admin (Operations & Finance)</option>
                <option value="ATTENDANCE_OPERATOR">
                  Attendance Operator (QR Scanning Only)
                </option>
                <option value="SUPER_ADMIN">
                  Super Admin (Full Governance & Private Batches)
                </option>
              </select>
            </Field>
          </div>

          <TabAccessSelector
            role={role}
            accessMode={createAccessMode}
            selectedTabs={createSelectedTabs}
            language={language}
            onChangeMode={setCreateAccessMode}
            onChangeTabs={setCreateSelectedTabs}
          />

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E7EBF2]">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => createMutation.mutate()}
              loading={createMutation.isPending}
            >
              Create Account
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(accessTarget)}
        onClose={() => setAccessTarget(null)}
        title={
          accessTarget
            ? `Manage Tab Access — ${accessTarget.fullName}`
            : "Manage Tab Access"
        }
        description="Changes take effect immediately on the user's next request."
        size="lg"
      >
        {accessTarget && (
          <div className="space-y-4">
            <div className="rounded-[10px] border border-[#E7EBF2] bg-[#F8FAFC] px-3 py-2 text-[12px] text-[#475569] flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#172033]">
                {accessTarget.email}
              </span>
              <span className="font-mono text-[11px]">
                {accessTarget.userId}
              </span>
            </div>

            <Field label="Base Role" required>
              <select
                value={editRole}
                onChange={(e) => setEditRole(e.target.value as UserRole)}
                className={selectClass}
              >
                <option value="ADMIN">Admin (Operations & Finance)</option>
                <option value="ATTENDANCE_OPERATOR">
                  Attendance Operator (QR Scanning Only)
                </option>
                <option value="SUPER_ADMIN">
                  Super Admin (Full Governance & Private Batches)
                </option>
              </select>
            </Field>

            <TabAccessSelector
              role={editRole}
              accessMode={editAccessMode}
              selectedTabs={editSelectedTabs}
              language={language}
              onChangeMode={setEditAccessMode}
              onChangeTabs={setEditSelectedTabs}
            />

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E7EBF2]">
              <Button variant="outline" onClick={() => setAccessTarget(null)}>
                Cancel
              </Button>
              <Button
                onClick={() => updateAccessMutation.mutate()}
                loading={updateAccessMutation.isPending}
              >
                Save Access Changes
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function RolesPermissionsPage() {
  const { can } = useAuth();
  const canView = can("roles.view");
  const query = useQuery({
    queryKey: ["system-roles"],
    queryFn: async () =>
      (
        await apiRequest<{ roles: Record<UserRole, Permission[]> }>(
          "/system/roles",
        )
      ).data!.roles,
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
                    <td className="px-4 py-2.5 font-mono text-[12px] text-[#172033]">
                      {perm}
                    </td>
                    {(
                      ["SUPER_ADMIN", "ADMIN", "ATTENDANCE_OPERATOR"] as const
                    ).map((r) => (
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
  const [entityFilter, setEntityFilter] = useState("ALL");
  const canRead = can("audit.read");
  const query = useQuery({
    queryKey: ["system-overview"],
    queryFn: async () =>
      (
        await apiRequest<{
          settings: SystemSettings;
          backups: BackupRecord[];
          auditLogs: AuditLog[];
        }>("/system/overview")
      ).data!,
    enabled: canRead,
  });

  if (!canRead) return <AccessRestrictedPanel />;

  const logs = (query.data?.auditLogs || []).filter(
    (l) => entityFilter === "ALL" || l.affectedEntity === entityFilter,
  );
  const entities = Array.from(
    new Set((query.data?.auditLogs || []).map((l) => l.affectedEntity)),
  );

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
            <option key={ent} value={ent}>
              {ent}
            </option>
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
                      <div className="font-semibold text-[#172033]">
                        {log.userName}
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        {log.userRole}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px] text-[#4263EB]">
                      {log.actionType}
                    </td>
                    <td className="px-4 py-3">
                      {log.affectedEntity} ·{" "}
                      <span className="font-mono text-[12px]">
                        {log.affectedRecordId}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#94A3B8]">
                      {log.requestId}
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

interface GoogleSyncStatusPayload {
  connected: boolean;
  mode: string;
  spreadsheetMaskedId: string;
  appsScriptWebAppUrl: string;
  maskedWebAppUrl: string;
  configuredViaEnv: boolean;
  secretConfigured: boolean;
  connectedGoogleEmail: string;
  connectedSpreadsheetName: string;
  connectedSpreadsheetUrl: string;
  lastGoogleSyncAt: string;
  lastDriveBackupAt: string;
  autoSyncEnabled: boolean;
  logs: GoogleSyncLog[];
  summary: { total: number; synced: number; pending: number; failed: number };
}

export function GoogleSheetsPage() {
  const { can, notify } = useAuth();
  const queryClient = useQueryClient();
  const canManage = can("sheets.manage");

  const [webAppUrlInput, setWebAppUrlInput] = useState("");
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);
  const [urlHydrated, setUrlHydrated] = useState(false);
  const [codeModalOpen, setCodeModalOpen] = useState(false);
  const [disconnectModalOpen, setDisconnectModalOpen] = useState(false);
  const [pullModalOpen, setPullModalOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const query = useQuery({
    queryKey: ["google-sync-status"],
    queryFn: async () =>
      (await apiRequest<GoogleSyncStatusPayload>("/integrations/google/status"))
        .data!,
    enabled: canManage,
  });

  const templateQuery = useQuery({
    queryKey: ["apps-script-template"],
    queryFn: async () =>
      (
        await apiRequest<{ fileName: string; code: string }>(
          "/integrations/google/script-template",
        )
      ).data!,
    enabled: canManage,
    staleTime: 60 * 60 * 1000,
  });

  useEffect(() => {
    if (query.data && !urlHydrated) {
      setWebAppUrlInput(query.data.appsScriptWebAppUrl || "");
      setAutoSyncEnabled(query.data.autoSyncEnabled ?? true);
      setUrlHydrated(true);
    }
  }, [query.data, urlHydrated]);

  const urlCheck = webAppUrlInput.trim()
    ? validateAppsScriptWebAppUrl(webAppUrlInput.trim())
    : { valid: true as const };

  const saveConfigMutation = useMutation({
    mutationFn: (payload: {
      webAppUrl?: string;
      autoSyncEnabled?: boolean;
      disconnect?: boolean;
    }) =>
      apiRequest<GoogleSyncStatusPayload>("/integrations/google/config", {
        method: "PATCH",
        body: payload,
      }),
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      if (res.data) {
        setWebAppUrlInput(res.data.appsScriptWebAppUrl || "");
        setAutoSyncEnabled(res.data.autoSyncEnabled);
      }
      setDisconnectModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["google-sync-status"] });
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Save failed",
        description: err.message,
      }),
  });

  const testMutation = useMutation({
    mutationFn: () =>
      apiRequest("/integrations/google/test", {
        method: "POST",
        body: { webAppUrl: webAppUrlInput.trim() || undefined },
      }),
    onSuccess: (res) => {
      notify({
        variant: "success",
        title: "Google Sheet Connected!",
        description: res.message,
      });
      queryClient.invalidateQueries({ queryKey: ["google-sync-status"] });
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Connection test failed",
        description: err.message,
      }),
  });

  const pushMutation = useMutation({
    mutationFn: () =>
      apiRequest("/integrations/google/push", { method: "POST" }),
    onSuccess: (res) => {
      notify({
        variant: "success",
        title: "Workbook Synced Safely",
        description: res.message,
      });
      queryClient.invalidateQueries({ queryKey: ["google-sync-status"] });
      queryClient.invalidateQueries({ queryKey: ["attendance-sessions"] });
      queryClient.invalidateQueries({ queryKey: ["attendance-events"] });
      queryClient.invalidateQueries({ queryKey: ["daily-attendance"] });
      queryClient.invalidateQueries({ queryKey: ["nfc-sessions"] });
      queryClient.invalidateQueries();
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Full sync failed",
        description: err.message,
      }),
  });

  const pullMutation = useMutation({
    mutationFn: () =>
      apiRequest("/integrations/google/pull", { method: "POST" }),
    onSuccess: (res) => {
      setPullModalOpen(false);
      notify({
        variant: "success",
        title: "Restored from Google Sheet",
        description: res.message,
      });
      queryClient.invalidateQueries({ queryKey: ["google-sync-status"] });
      queryClient.invalidateQueries({ queryKey: ["attendance-sessions"] });
      queryClient.invalidateQueries({ queryKey: ["attendance-events"] });
      queryClient.invalidateQueries({ queryKey: ["daily-attendance"] });
      queryClient.invalidateQueries({ queryKey: ["nfc-sessions"] });
      queryClient.invalidateQueries();
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Restore from Sheet failed",
        description: err.message,
      }),
  });

  const driveBackupMutation = useMutation({
    mutationFn: () =>
      apiRequest("/integrations/google/backup-drive", { method: "POST" }),
    onSuccess: (res) => {
      notify({
        variant: "success",
        title: "Google Drive Backup Saved",
        description: res.message,
      });
      queryClient.invalidateQueries({ queryKey: ["google-sync-status"] });
      queryClient.invalidateQueries({ queryKey: ["system-overview"] });
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Google Drive backup failed",
        description: err.message,
      }),
  });

  const retryMutation = useMutation({
    mutationFn: (syncLogId?: string) =>
      apiRequest("/integrations/google/retry", {
        method: "POST",
        body: { syncLogId },
      }),
    onSuccess: (res) => {
      notify({ variant: "info", title: res.message });
      queryClient.invalidateQueries({ queryKey: ["google-sync-status"] });
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Retry error",
        description: err.message,
      }),
  });

  const handleCopyScript = async () => {
    const code = templateQuery.data?.code;
    if (!code) {
      notify({ variant: "error", title: "Script template is still loading" });
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      notify({
        variant: "success",
        title: "Apps Script Code.gs copied!",
        description:
          "Open Extensions -> Apps Script in your separate Gmail Google Sheet and paste.",
      });
      setTimeout(() => setCopiedCode(false), 3000);
    } catch {
      setCodeModalOpen(true);
    }
  };

  if (!canManage) return <AccessRestrictedPanel />;

  const data = query.data;
  const hasSavedUrl = Boolean(data?.appsScriptWebAppUrl);
  const canRunLiveSync =
    hasSavedUrl || (Boolean(webAppUrlInput.trim()) && urlCheck.valid);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Google Sheets & Drive Sync (Apps Script)"
        description="Connect any separate institutional Gmail account's private Google Sheet & Google Drive completely free via Apps Script Web App URL."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => pushMutation.mutate()}
              loading={pushMutation.isPending}
              disabled={!hasSavedUrl}
            >
              <CloudUpload className="h-4 w-4" />
              Sync All Data to Sheet
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPullModalOpen(true)}
              loading={pullMutation.isPending}
              disabled={!hasSavedUrl}
            >
              <CloudDownload className="h-4 w-4" />
              Restore from Sheet
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => driveBackupMutation.mutate()}
              loading={driveBackupMutation.isPending}
              disabled={!hasSavedUrl}
            >
              <HardDriveDownload className="h-4 w-4" />
              Backup to Google Drive
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => retryMutation.mutate(undefined)}
              loading={retryMutation.isPending}
            >
              <RefreshCw className="h-4 w-4" />
              Retry Pending Jobs
            </Button>
          </div>
        }
      />

      {/* Live Status Banner */}
      <Card
        className={`p-5 ${
          data?.connected
            ? "bg-[#ECFDF5] border-[#A7F3D0]"
            : "bg-[#EEF5FF] border-[#C5DCFA]"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            {data?.connected ? (
              <CheckCircle2 className="h-5 w-5 text-[#15966A] shrink-0 mt-0.5" />
            ) : (
              <FileSpreadsheet className="h-5 w-5 text-[#3978D6] shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 text-[13px] text-[#1E3A5F]">
              <div className="font-semibold flex flex-wrap items-center gap-2">
                <span>
                  {data?.connected
                    ? `Connected: ${data.connectedSpreadsheetName || "Institutional Google Sheet"}`
                    : "Not Connected — Ready to Connect Any Separate Gmail Sheet & Drive"}
                </span>
                {data?.connected && (
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#15966A] text-white">
                    Live Web App
                  </span>
                )}
              </div>
              {data?.connected ? (
                <div className="text-[12px] text-[#065F46] space-y-0.5">
                  <div>
                    Connected Google Account:{" "}
                    <strong>
                      {data.connectedGoogleEmail ||
                        "Private Institutional Account"}
                    </strong>{" "}
                    · Sheet ID:{" "}
                    <span className="font-mono">
                      {data.spreadsheetMaskedId}
                    </span>
                  </div>
                  <div>
                    Last Sheet Sync:{" "}
                    <strong>
                      {data.lastGoogleSyncAt
                        ? formatDateTimeDhaka(data.lastGoogleSyncAt)
                        : "Not pushed yet"}
                    </strong>
                    {" · "}
                    Last Drive Backup:{" "}
                    <strong>
                      {data.lastDriveBackupAt
                        ? formatDateTimeDhaka(data.lastDriveBackupAt)
                        : "Not backed up yet"}
                    </strong>
                  </div>
                </div>
              ) : (
                <p className="text-[12.5px] text-[#334155]">
                  আপনার পছন্দের ভিন্ন Gmail অ্যাকাউন্টে ফ্রি Google Sheet তৈরি
                  করে তার Apps Script Web App URL নিচে বসিয়ে কানেক্ট করুন। কোনো
                  পেইড সার্ভার বা কার্ড পারমিশন ছাড়াই সব ডেটা সরাসরি আপনার
                  প্রাইভেট শিট ও ড্রাইভে সেভ হবে।
                </p>
              )}
            </div>
          </div>

          {data?.connected &&
            isSafeGoogleDriveUrl(data.connectedSpreadsheetUrl) && (
              <a
                href={data.connectedSpreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[12px] font-semibold px-3 py-1.5 rounded-[8px] bg-white border border-[#A7F3D0] text-[#065F46] hover:bg-[#D1FAE5] transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Connected Sheet
              </a>
            )}
        </div>
      </Card>

      {/* Main Connection Form + 4-Step Bilingual Setup Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="p-5 lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-[#243B64] flex items-center gap-2">
                <Link2 className="h-4 w-4 text-[#4263EB]" />
                Apps Script Web App Connection
              </h2>
              <p className="text-[12px] text-[#64748B] mt-0.5">
                Paste the Web App URL deployed from your separate institutional
                Gmail account.
              </p>
            </div>
            {hasSavedUrl && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDisconnectModalOpen(true)}
                className="text-[#D94848] border-[#FECACA] hover:bg-[#FEF2F2]"
              >
                <Unlink className="h-3.5 w-3.5" />
                Disconnect
              </Button>
            )}
          </div>

          <Field
            label="Google Apps Script Web App URL"
            required
            helperText="Format: https://script.google.com/macros/s/AKfycb.../exec"
            error={
              webAppUrlInput.trim() && !urlCheck.valid
                ? urlCheck.error
                : undefined
            }
          >
            <input
              type="url"
              value={webAppUrlInput}
              onChange={(e) => setWebAppUrlInput(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className={`${inputClass} font-mono text-[12.5px]`}
            />
          </Field>

          <label className="flex items-start gap-2.5 p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] cursor-pointer">
            <input
              type="checkbox"
              checked={autoSyncEnabled}
              onChange={(e) => setAutoSyncEnabled(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] text-[#4263EB] focus:ring-[#4263EB]"
            />
            <span className="text-[12.5px] text-[#334155]">
              <strong className="text-[#243B64]">
                Enable live sync queue mode
              </strong>{" "}
              — Keep attendance & ledger sync jobs ready for one-click push and
              automatic sheet updates.
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Button
              onClick={() => testMutation.mutate()}
              loading={testMutation.isPending}
              disabled={!canRunLiveSync}
            >
              <CheckCircle2 className="h-4 w-4" />
              Save & Test Connection
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                saveConfigMutation.mutate({
                  webAppUrl: webAppUrlInput.trim(),
                  autoSyncEnabled,
                })
              }
              loading={saveConfigMutation.isPending}
              disabled={Boolean(webAppUrlInput.trim()) && !urlCheck.valid}
            >
              <Save className="h-4 w-4" />
              Save Settings Only
            </Button>
          </div>

          <div className="pt-2 border-t border-[#E7EBF2] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#64748B]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-[#15966A]" />
              {data?.secretConfigured
                ? "Server shared secret protection is active."
                : "Private spreadsheet stays restricted to your separate Gmail owner."}
            </span>
            <span className="font-mono text-[11px]">
              27 Institutional Sheets + MMS_Backups
            </span>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-5 space-y-3.5 bg-[#FAFBFD]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[#243B64]">
              ৪ ধাপে ভিন্ন Gmail কানেক্ট করুন
            </h2>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#EEF2FF] text-[#4263EB]">
              100% Free
            </span>
          </div>

          <ol className="space-y-2.5 text-[12.5px] text-[#334155] list-decimal pl-4">
            <li>
              আপনার <strong>ভিন্ন Gmail অ্যাকাউন্টে</strong> লগইন করে{" "}
              <strong className="text-[#243B64]">Google Sheets</strong>-এ নতুন
              একটি প্রাইভেট শিট তৈরি করুন (যেমন:{" "}
              <code className="font-mono bg-white px-1 rounded border border-[#E7EBF2]">
                Mentorium_MMS
              </code>
              )।
            </li>
            <li>
              শিটের উপরের মেনু থেকে <strong>Extensions → Apps Script</strong>{" "}
              খুলুন। নিচের <strong>Copy Apps Script Code</strong> বাটনে ক্লিক
              করে কোডটি পেস্ট করে <strong>Save (Ctrl+S)</strong> করুন।
            </li>
            <li>
              ডানদিকে <strong>Deploy → New deployment → Web app</strong> সিলেক্ট
              করুন।
              <div className="mt-1 text-[11.5px] text-[#475569] bg-white px-2.5 py-1.5 rounded border border-[#E7EBF2]">
                Execute as: <strong>Me</strong> · Who has access:{" "}
                <strong>Anyone</strong> → <strong>Deploy</strong>
              </div>
            </li>
            <li>
              পাওয়া <strong>Web App URL</strong> (
              <code className="font-mono text-[11px]">.../exec</code>) বাম পাশে
              পেস্ট করে <strong>Save & Test Connection</strong> ক্লিক করুন।
              ব্যাকআপ ফাইল স্বয়ংক্রিয়ভাবে ওই Gmail-এর Google Drive-এ{" "}
              <code className="font-mono text-[11px]">MMS_Backups</code>{" "}
              ফোল্ডারে সেভ হবে।
            </li>
          </ol>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopyScript}
              loading={templateQuery.isLoading}
            >
              {copiedCode ? (
                <Check className="h-3.5 w-3.5 text-[#15966A]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedCode ? "Copied Code.gs!" : "Copy Apps Script Code"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setCodeModalOpen(true)}
            >
              <Code2 className="h-3.5 w-3.5" />
              View Code.gs
            </Button>
          </div>

          <div className="mt-2 p-3 rounded-[10px] bg-white border border-[#E7EBF2] text-[12px] text-[#475569] space-y-1">
            <div className="font-semibold text-[#243B64]">
              Netlify Free Deploy Environment Variables
            </div>
            <div>
              Netlify-তে ডিপ্লয়ের পর{" "}
              <code className="font-mono text-[11px] bg-[#F1F5F9] px-1 rounded">
                MMS_APPS_SCRIPT_URL
              </code>{" "}
              ও{" "}
              <code className="font-mono text-[11px] bg-[#F1F5F9] px-1 rounded">
                MMS_SESSION_SECRET
              </code>{" "}
              সেট করলেই প্রতিটি পরিবর্তনের ডেটা অটোমেটিক আপনার Google Sheet-এ
              স্থায়ীভাবে সেভ ও রিস্টোর হবে।
            </div>
          </div>
        </Card>
      </div>

      {/* Sync Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Total Sync Jobs</div>
          <div className="text-[22px] font-bold text-[#243B64] tabular-nums mt-1">
            {data?.summary.total ?? 0}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Synced</div>
          <div className="text-[22px] font-bold text-[#15966A] tabular-nums mt-1">
            {data?.summary.synced ?? 0}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">
            Pending / Retry Scheduled
          </div>
          <div className="text-[22px] font-bold text-[#D99020] tabular-nums mt-1">
            {data?.summary.pending ?? 0}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Failed</div>
          <div className="text-[22px] font-bold text-[#D94848] tabular-nums mt-1">
            {data?.summary.failed ?? 0}
          </div>
        </Card>
      </div>

      {/* Sync Queue Table */}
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
                    <td className="px-4 py-3 font-mono text-[12px] font-semibold text-[#4263EB]">
                      {job.destination}
                    </td>
                    <td className="px-4 py-3">{job.payloadSummary}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {job.attemptCount}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={job.status} />
                    </td>
                    <td className="px-4 py-3 text-[12px] text-[#64748B] max-w-xs">
                      {job.errorMessage || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => retryMutation.mutate(job.syncLogId)}
                      >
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

      {/* View Code.gs Modal */}
      <Modal
        open={codeModalOpen}
        onClose={() => setCodeModalOpen(false)}
        title="Apps Script Backend — Code.gs"
        size="lg"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[#64748B]">
            <span>
              Paste this entire script into{" "}
              <strong>Extensions → Apps Script</strong> inside your separate
              institutional Google Sheet.
            </span>
            <Button size="sm" onClick={handleCopyScript}>
              {copiedCode ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedCode ? "Copied!" : "Copy All"}
            </Button>
          </div>
          <pre className="p-3.5 rounded-[10px] bg-[#0F172A] text-[#E2E8F0] text-[11.5px] font-mono overflow-auto max-h-[55vh] leading-relaxed">
            {templateQuery.data?.code || "Loading Code.gs..."}
          </pre>
        </div>
      </Modal>

      {/* Restore from Google Sheet Confirmation Modal */}
      <Modal
        open={pullModalOpen}
        onClose={() => setPullModalOpen(false)}
        title="Restore Data from Google Sheet?"
        size="sm"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 p-3 rounded-[10px] bg-[#FFFBEB] border border-[#FDE68A] text-[12.5px] text-[#92400E]">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              This will load the last saved institutional snapshot from your
              connected Google Sheet (
              <code className="font-mono">_MMS_State</code>). A local safety
              backup is created automatically first.
            </span>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPullModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              loading={pullMutation.isPending}
              onClick={() => pullMutation.mutate()}
            >
              <CloudDownload className="h-4 w-4" />
              Confirm Restore
            </Button>
          </div>
        </div>
      </Modal>

      {/* Disconnect Confirmation Modal */}
      <Modal
        open={disconnectModalOpen}
        onClose={() => setDisconnectModalOpen(false)}
        title="Disconnect Google Sheets Web App?"
        size="sm"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 p-3 rounded-[10px] bg-[#FEF2F2] border border-[#FECACA] text-[12.5px] text-[#991B1B]">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              This will unlink the saved Apps Script Web App URL from MMS. Data
              already synced to your Google Sheet and Drive will not be deleted.
            </span>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDisconnectModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              className="bg-[#D94848] hover:bg-[#B91C1C]"
              loading={saveConfigMutation.isPending}
              onClick={() => saveConfigMutation.mutate({ disconnect: true })}
            >
              Confirm Disconnect
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function SystemSettingsPage() {
  const { user, can, notify } = useAuth();
  const queryClient = useQueryClient();
  const canManage = can("settings.manage");
  const canBackup = can("backups.manage");
  const isSuperAdmin = user?.role === "SUPER_ADMIN";

  const query = useQuery({
    queryKey: ["system-overview"],
    queryFn: async () =>
      (
        await apiRequest<{
          settings: SystemSettings;
          backups: BackupRecord[];
          auditLogs: AuditLog[];
          testingMode?: {
            enabled: boolean;
            activatedAt?: string;
            liveStudentCount: number;
            sandboxStudentCount: number;
          };
        }>("/system/overview")
      ).data!,
    enabled: canManage || canBackup,
  });

  const [institutionNameEn, setInstitutionNameEn] = useState("");
  const [institutionNameBn, setInstitutionNameBn] = useState("");
  const [dailyFine, setDailyFine] = useState("50");
  const [clearDemoModalOpen, setClearDemoModalOpen] = useState(false);
  const [confirmClearText, setConfirmClearText] = useState("");

  useEffect(() => {
    if (!query.data?.settings) return;
    setInstitutionNameEn(query.data.settings.institutionNameEn);
    setInstitutionNameBn(query.data.settings.institutionNameBn);
    setDailyFine(String(query.data.settings.dailyLateFineBdt));
  }, [
    query.data?.settings.institutionNameEn,
    query.data?.settings.institutionNameBn,
    query.data?.settings.dailyLateFineBdt,
  ]);

  const saveMutation = useMutation({
    mutationFn: () =>
      apiRequest("/system/settings", {
        method: "PATCH",
        body: {
          institutionNameEn,
          institutionNameBn,
          dailyLateFineBdt: Number(dailyFine),
        },
      }),
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      queryClient.invalidateQueries({ queryKey: ["system-overview"] });
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Save failed",
        description: err.message,
      }),
  });

  const clearDemoMutation = useMutation({
    mutationFn: () =>
      apiRequest("/system/clear-demo-data", {
        method: "POST",
        body: { confirmText: confirmClearText.trim() },
      }),
    onSuccess: (res) => {
      setClearDemoModalOpen(false);
      setConfirmClearText("");
      notify({
        variant: "success",
        title: "Production Mode Active!",
        description: res.message,
      });
      queryClient.invalidateQueries();
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Clear demo data failed",
        description: err.message,
      }),
  });

  const backupMutation = useMutation({
    mutationFn: () => apiRequest("/system/backups", { method: "POST" }),
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      queryClient.invalidateQueries({ queryKey: ["system-overview"] });
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Backup failed",
        description: err.message,
      }),
  });

  const restoreMutation = useMutation({
    mutationFn: (backupId: string) =>
      apiRequest(`/system/backups/${backupId}/restore`, { method: "POST" }),
    onSuccess: (res) => {
      notify({ variant: "success", title: res.message });
      queryClient.invalidateQueries();
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Restore failed",
        description: err.message,
      }),
  });

  const toggleTestingModeMutation = useMutation({
    mutationFn: (enabled: boolean) =>
      apiRequest("/system/testing-mode", {
        method: "POST",
        body: { enabled },
      }),
    onSuccess: (res, enabled) => {
      notify({
        variant: "success",
        title: enabled
          ? "Testing Mode Enabled (_Demo)"
          : "Returned to Live Mode",
        description: res.message,
      });
      queryClient.invalidateQueries();
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Testing Mode toggle failed",
        description: err.message,
      }),
  });

  const resetTestingModeMutation = useMutation({
    mutationFn: () =>
      apiRequest("/system/testing-mode/reset", {
        method: "POST",
      }),
    onSuccess: (res) => {
      notify({
        variant: "success",
        title: "Testing Sandbox Refreshed",
        description: res.message,
      });
      queryClient.invalidateQueries();
    },
    onError: (err: Error) =>
      notify({
        variant: "error",
        title: "Sandbox reset failed",
        description: err.message,
      }),
  });

  if (!canManage && !canBackup) return <AccessRestrictedPanel />;
  const isTestingMode = query.data?.testingMode?.enabled === true;
  const isDemoMode = query.data?.settings.demoMode === true && !isTestingMode;

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings & Backup Recovery"
        description="Configure institutional parameters (Asia/Dhaka · BDT), switch into safe Testing Mode, and manage verified point-in-time snapshots."
      />

      {isSuperAdmin && (
        <Card
          data-testid="testing-mode-settings-card"
          className={`p-5 ${
            isTestingMode
              ? "bg-[#EEF2FF] border-[#A5B4FC]"
              : "bg-white border-[#E7EBF2]"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <FlaskConical
                  className={`h-5 w-5 ${isTestingMode ? "text-[#4F46E5]" : "text-[#243B64]"}`}
                />
                <h2 className="text-[16px] font-semibold text-[#243B64]">
                  Testing Mode (Full-Website Sandbox)
                </h2>
                {isTestingMode ? (
                  <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-[#4F46E5] text-white">
                    Testing Mode Active (_Demo)
                  </span>
                ) : (
                  <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-[#E2E8F0] text-[#475569]">
                    Live Production
                  </span>
                )}
              </div>
              <p className="text-[12.5px] text-[#475569] leading-relaxed">
                টেস্টিং মোড চালু করলে পুরো ওয়েবসাইট একটি নিরাপদ স্যান্ডবক্সে চলে
                যাবে এবং আপনার বর্তমান আসল ডেটা অনুযায়ী ক্লোন করা ডেমো ডেটা
                দেখাবে — প্রতিটি নাম ও রেকর্ডের সাথে{" "}
                <strong className="font-mono text-[#3730A3]">_Demo</strong>{" "}
                যুক্ত থাকবে। এখানে ফি জেনারেট, পেমেন্ট, অ্যাটেনডেন্স বা যেকোনো
                ফিচার টেস্ট করলে আপনার আসল (Live) ডেটা বা Google Sheets-এ কোনো
                পরিবর্তন হবে না।
              </p>
              {isTestingMode && (
                <p className="text-[12px] text-[#3730A3] font-medium">
                  Active sandbox records:{" "}
                  {query.data?.testingMode?.sandboxStudentCount ?? 0} _Demo
                  students cloned from{" "}
                  {query.data?.testingMode?.liveStudentCount ?? 0} live student
                  records.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                role="switch"
                aria-checked={isTestingMode}
                aria-label="Toggle Full-Website Testing Mode"
                disabled={
                  toggleTestingModeMutation.isPending ||
                  resetTestingModeMutation.isPending
                }
                onClick={() => toggleTestingModeMutation.mutate(!isTestingMode)}
                className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                  isTestingMode ? "bg-[#4F46E5]" : "bg-[#CBD5E1]"
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    isTestingMode ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>

              <Button
                size="sm"
                variant={isTestingMode ? "outline" : "primary"}
                loading={toggleTestingModeMutation.isPending}
                onClick={() => toggleTestingModeMutation.mutate(!isTestingMode)}
              >
                <FlaskConical className="h-4 w-4" />
                {isTestingMode ? "Exit Testing Mode" : "Switch to Testing Mode"}
              </Button>

              {isTestingMode && (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={resetTestingModeMutation.isPending}
                  onClick={() => resetTestingModeMutation.mutate()}
                >
                  <RotateCcw className="h-4 w-4" />
                  Re-clone Live Data (_Demo)
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      {canManage && (
        <Card
          className={`p-5 ${
            isDemoMode
              ? "bg-[#FFFBEB] border-[#FDE68A]"
              : "bg-white border-[#E7EBF2]"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex items-center gap-2">
                <h2 className="text-[16px] font-semibold text-[#243B64]">
                  {isTestingMode
                    ? "Production Data Controls (Paused in Testing Mode)"
                    : isDemoMode
                      ? "Production Go-Live — Clear Demo Data"
                      : "Production Mode Active (Demo Data Cleared)"}
                </h2>
                {isTestingMode ? (
                  <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-[#E2E8F0] text-[#475569]">
                    Paused
                  </span>
                ) : isDemoMode ? (
                  <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-[#D99020] text-white">
                    Demo Active
                  </span>
                ) : (
                  <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded bg-[#15966A] text-white">
                    Live
                  </span>
                )}
              </div>
              <p className="text-[12.5px] text-[#475569]">
                {isDemoMode
                  ? "সব ডেমো স্টুডেন্ট, টিচার, ব্যাচ, কোর্স, ফি, পেমেন্ট ও অ্যাটেনডেন্স মুছে নতুন করে আসল ডেটা শুরু করুন। আপনার Super Admin অ্যাকাউন্ট, প্রতিষ্ঠানের সেটিংস, Google Sheets কানেকশন এবং চলতি Academic Session নিরাপদ থাকবে, এবং প্রথম আসল স্টুডেন্টের আইডি MIE-S001 থেকে শুরু হবে।"
                  : "ডেমো ডেটা ইতোমধ্যে মুছে ফেলা হয়েছে এবং অ্যাপটি এখন লাইভ প্রোডাকশন মোডে চলছে। প্রয়োজনে আগে সেফটি ব্যাকআপ রেখে আবার ফাঁকা প্রোডাকশন রিসেট করতে পারেন।"}
              </p>
            </div>
            <Button
              size="sm"
              className="bg-[#D94848] hover:bg-[#B91C1C]"
              disabled={isTestingMode}
              title={
                isTestingMode
                  ? "Exit Testing Mode first to manage Live production data"
                  : undefined
              }
              onClick={() => {
                setConfirmClearText("");
                setClearDemoModalOpen(true);
              }}
            >
              <Trash2 className="h-4 w-4" />
              {isDemoMode
                ? "Clear Demo Data & Go Live"
                : "Reset Institutional Data"}
            </Button>
          </div>
          {isTestingMode && (
            <p className="mt-2.5 text-[11.5px] text-[#4F46E5] font-medium">
              Live production reset is safely paused while Testing Mode is
              active. Exit Testing Mode to modify live data.
            </p>
          )}
        </Card>
      )}

      {canManage && (
        <Card className="p-5 space-y-4">
          <h2 className="text-[16px] font-semibold text-[#243B64]">
            Institutional Configuration
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Organization Name (English)">
              <input
                value={institutionNameEn}
                onChange={(e) => setInstitutionNameEn(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Organization Name (Bangla)">
              <input
                value={institutionNameBn}
                onChange={(e) => setInstitutionNameBn(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Daily Late Fine Rate (BDT)">
              <input
                type="number"
                value={dailyFine}
                onChange={(e) => setDailyFine(e.target.value)}
                className={inputClass}
              />
            </Field>
            <div className="p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] text-[12px] text-[#64748B] flex items-start gap-2">
              <Info className="h-4 w-4 text-[#4263EB] shrink-0 mt-0.5" />
              <span>
                Billing Policy:{" "}
                <strong>
                  2026 Postpaid (1st–10th of next month, fine from 11th)
                </strong>{" "}
                → Auto-switches{" "}
                <strong>Jan 2027+ Same-Month (5th–15th, fine from 16th)</strong>
                . Currency <strong>BDT (৳)</strong>, Timezone{" "}
                <strong>Asia/Dhaka</strong>, Revenue Split{" "}
                <strong>66:33:1</strong>.
              </span>
            </div>
          </div>
          <div className="flex justify-end">
            <Button
              onClick={() => saveMutation.mutate()}
              loading={saveMutation.isPending}
            >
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
              <h2 className="text-[16px] font-semibold text-[#243B64]">
                Verified Institutional Backups
              </h2>
              <p className="text-[12px] text-[#64748B]">
                Restoring a backup automatically creates a pre-restore safety
                snapshot first (SRS §15.4).
              </p>
            </div>
            <Button
              size="sm"
              onClick={() => backupMutation.mutate()}
              loading={backupMutation.isPending}
              disabled={isTestingMode}
              title={
                isTestingMode
                  ? "Exit Testing Mode first to create a live backup"
                  : undefined
              }
            >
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
                      <td className="px-4 py-3 font-mono text-[#4263EB] font-semibold">
                        {bk.backupId}
                      </td>
                      <td className="px-4 py-3 text-[12px] text-[#64748B]">
                        {formatDateTimeDhaka(bk.timestamp)}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {bk.recordCount}
                      </td>
                      <td className="px-4 py-3 text-[12px] text-[#15966A] inline-flex items-center gap-1">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        {bk.verificationResult}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={bk.status} />
                      </td>
                      <td className="px-4 py-3">
                        {bk.source.startsWith("Google Drive") ? (
                          isSafeGoogleDriveUrl(bk.externalUrl) ? (
                            <a
                              href={bk.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#4263EB] hover:underline"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              Open in Drive
                            </a>
                          ) : (
                            <span className="text-[12px] text-[#64748B]">
                              Drive Snapshot
                            </span>
                          )
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => restoreMutation.mutate(bk.backupId)}
                            loading={restoreMutation.isPending}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Restore
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Clear Demo Data Confirmation Modal */}
      <Modal
        open={clearDemoModalOpen}
        onClose={() => setClearDemoModalOpen(false)}
        title="Clear All Demo Data & Go Live?"
        size="sm"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 p-3 rounded-[10px] bg-[#FEF2F2] border border-[#FECACA] text-[12.5px] text-[#991B1B]">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">
                This removes all current students, teachers, staff, courses,
                batches, fees, payments, and attendance records.
              </p>
              <p>
                A safety backup is created first. Your Admin login, Google
                Sheets connection, and active Academic Session stay intact, and
                IDs reset to <strong>MIE-S001</strong>.
              </p>
            </div>
          </div>

          <Field label="Type CLEAR DEMO DATA to confirm" required>
            <input
              value={confirmClearText}
              onChange={(e) => setConfirmClearText(e.target.value)}
              placeholder="CLEAR DEMO DATA"
              className={`${inputClass} font-mono`}
            />
          </Field>

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setClearDemoModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              className="bg-[#D94848] hover:bg-[#B91C1C]"
              loading={clearDemoMutation.isPending}
              disabled={confirmClearText.trim() !== "CLEAR DEMO DATA"}
              onClick={() => clearDemoMutation.mutate()}
            >
              <Trash2 className="h-4 w-4" />
              Confirm & Go Live
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
