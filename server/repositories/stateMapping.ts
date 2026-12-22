/**
 * stateMapping.ts — pure MMS state <-> Supabase rows transforms (Phase A).
 *
 * Forward direction (stateToRows) reuses the verified mapping logic of
 * ../../import/import.mjs (same column whitelist, renames, normalisation,
 * installment explosion, sort_order = array index). rowsToState is the
 * reverse, built for hydrate. No I/O, no app imports: unit-testable alone.
 *
 * Decisions honoured (Saleh, 2026-12-12):
 *  - Permanent IDs: drag-reorder changes ONLY sort_order, never IDs.
 *  - Supabase is primary; Sheets is nightly backup (no dual-write here).
 *
 * Documented normalisations (round-trip state->rows->state is lossless
 * except these):
 *  1. Unknown/extra source fields (not in 01-schema.sql) are dropped.
 *  2. Duplicate publicVisitorHashes are de-duplicated (PK table).
 *  3. '' in nullable reference/enum columns becomes absent (null in DB).
 *  4. Dates are truncated to YYYY-MM-DD; timestamps to ISO-8601 UTC (…Z);
 *     money/marks rounded to 2dp; "HH:MM:SS" times become "HH:MM".
 *  5. Empty payments[]/paymentHistory[] arrays become absent; a legacy
 *     record with paidAmount > 0 but no installment history stays absent
 *     (import.mjs flags these in its report).
 *  6. On live hydrate only (DB defaults): created_at/updated_at filled by
 *     Postgres appear as createdAt/updatedAt where the blob had none, and
 *     null optional columns are dropped (absent), except JSONB documents
 *     and class_routine_slots.subject_id (null = AS_PER_REQUIRED).
 */

export type Row = Record<string, unknown>;
export type RowsByTable = Record<string, Row[]>;
/** Structural view of MmsDatabaseSchema; concrete type lives in the app. */
export type MmsStateLike = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Column whitelist per table (mirrors 01-schema.sql / import.mjs, 45 tables)
// ---------------------------------------------------------------------------
const COLUMN_LISTS: Record<string, string> = {
  users: 'user_id email full_name role status password_hash password_salt preferred_language allowed_tabs created_at last_login_at updated_at',
  student_portal_accounts: 'student_id password_hash password_salt status must_change_password last_login_at created_at updated_at',
  academic_sessions: 'session_id name start_date end_date is_current status created_at updated_at',
  courses: 'course_id name category academic_level default_fee subject_ids teacher_ids description status sort_order created_at updated_at',
  subjects: 'subject_id code name class_name category academic_levels course_ids default_subject_fee status sort_order created_at updated_at',
  batches: 'batch_id name category session_id course_id class_name subject_ids subject_configs teacher_ids schedule start_date end_date fee_type monthly_fee visibility revenue_sharing_enabled revenue_teacher_id custom_revenue_share_enabled teacher_share_percent mentorium_share_percent charity_share_percent status sort_order created_at updated_at',
  students: 'student_id internal_id full_name nickname nickname_en date_of_birth gender blood_group present_address permanent_address institution academic_level current_class session_id academic_group course_ids subject_ids batch_ids guardian_name guardian_relationship guardian_phone guardian_secondary_phone guardian_whatsapp emergency_contact admission_date status fee_structure_id enrollment_mode monthly_fee_override discount_type discount_value waiver_amount scholarship_info remarks qr_token_id sort_order created_at updated_at',
  teachers: 'teacher_id internal_id full_name date_of_birth phone whatsapp email address qualification specialization subject_ids course_ids batch_ids joining_date status compensation_category fixed_salary revenue_share_percent mentorium_share_percent charity_share_percent effective_date remarks qr_token_id sort_order created_at updated_at',
  staff: 'staff_id internal_id full_name phone designation joining_date status monthly_salary attendance_eligible qr_token_id sort_order created_at updated_at',
  enrollments: 'enrollment_id student_id batch_id session_id enrollment_mode subject_ids monthly_fee custom_fee_amount enrolled_at removed_at transferred_from_batch_id status sort_order created_at updated_at',
  teacher_assignments: 'assignment_id teacher_id batch_id subject_id revenue_eligible teacher_share_percent mentorium_share_percent charity_share_percent effective_date status created_at updated_at',
  fee_structures: 'fee_structure_id name fee_type scope target_id amount description status sort_order created_at updated_at',
  discounts: 'discount_id student_id fee_type discount_type discount_value reason effective_date expiry_date approved_by created_at updated_at',
  fee_obligations: 'obligation_id student_id batch_id billing_month billing_year principal_amount discount_amount waiver_amount net_principal paid_principal paid_fine outstanding_principal payment_window_start due_date chargeable_late_days original_fine approved_exemption final_fine fine_provisional total_outstanding payment_status application_submitted application_status fine_exemption_status principal_completed_date last_fine_calculated_date created_at updated_at',
  payments: 'payment_id receipt_number idempotency_key obligation_id student_id batch_id billing_month billing_year principal_paid fine_paid total_amount payment_date payment_method reference_no received_by remarks status reversed_by_payment_id reversal_reason created_at updated_at',
  financial_ledger: 'ledger_id student_id obligation_id payment_id entry_type debit credit opening_balance closing_balance description reference_id actor_id created_at',
  late_fines: 'fine_id student_id obligation_id billing_period fine_date daily_rate chargeable_day_count calculated_amount exempted_amount final_amount fine_status administrative_decision decision_timestamp administrator_id remarks calculation_timestamp created_at updated_at',
  payment_applications: 'application_id student_id obligation_id billing_month billing_year submitted submission_date reference_number document_name reason review_status reviewed_by review_date admin_comments created_at updated_at',
  fine_exemptions: 'exemption_id student_id obligation_id application_id exemption_type original_fine_snapshot exemption_amount final_fine_after_exemption approved_period reason approved_by approved_date status reversed_by reversal_reason created_at updated_at',
  student_payment_requests: 'request_id student_id obligation_id billing_month billing_year amount principal_portion fine_portion payment_method provider_name sender_account transaction_id note status submitted_at reviewed_by reviewed_at review_note payment_id created_at updated_at',
  revenue_allocations: 'allocation_id payment_id student_id enrollment_id batch_id subject_id teacher_id allocation_period eligible_revenue teacher_percent mentorium_percent charity_percent teacher_share mentorium_share charity_share is_reversal reverses_allocation_id created_at',
  teacher_settlements: 'settlement_id receipt_number teacher_id period batch_ids eligible_collected_revenue teacher_share previous_outstanding paid_amount last_payment_amount current_payable settlement_date payment_method reference_no status remarks processed_by created_at updated_at',
  teacher_salaries: 'salary_id receipt_number teacher_id period base_salary paid_amount last_payment_amount outstanding_amount payment_date payment_method reference_no status processed_by created_at updated_at',
  teacher_payment_entries: 'payment_id settlement_id salary_id entry_date amount payment_method reference_no note balance_after processed_by recorded_at',
  charity_ledger: 'charity_id entry_type source_payment_id source_allocation_id amount balance_after beneficiary purpose entry_date recorded_by created_at',
  expenses: 'expense_id title category amount paid_amount due_amount payment_status last_payment_date expense_date billing_month billing_year payment_method paid_to reference_no notes recorded_by created_at updated_at',
  expense_payment_entries: 'payment_id expense_id amount payment_date payment_method reference_no notes recorded_by recorded_at',
  qr_tokens: 'qr_token_id token_value person_id person_type status issued_at revoked_at issued_by created_at updated_at',
  nfc_cards: 'nfc_card_id card_uid token_value person_id person_name person_type card_type write_verified status label linked_at linked_by revoked_at created_at updated_at',
  nfc_pairing_requests: 'pairing_id person_id person_name person_type subtitle token_value requested_by requested_by_name status expires_at completed_at completed_card_uid completed_write_verified note created_at updated_at',
  attendance_sessions: 'attendance_id person_id person_name person_type batch_id session_date entry_timestamp exit_timestamp entry_method exit_method duration_minutes status entry_operator_id exit_operator_id qr_token_id correction_reason corrected_by created_at updated_at',
  attendance_events: 'attendance_event_id attendance_id person_id person_type qr_token_id event_type scan_method nfc_card_uid event_timestamp operator_id device_reference status created_at',
  exams: 'exam_id title exam_type class_name batch_id subject_id exam_date total_marks pass_marks remarks created_by created_at updated_at',
  exam_scores: 'score_id exam_id student_id obtained_marks absent remarks recorded_by recorded_at',
  class_routine_slots: 'slot_id batch_id class_name subject_id subject_mode teacher_id substitute_for_teacher_id is_merged_class merged_batch_ids merged_class_names day_of_week start_time end_time room notes created_at updated_at',
  admission_inquiries: 'inquiry_id student_name student_class phone course_interest batch_interest message status notes created_at updated_at',
  quiz_leaderboard: 'entry_id player_name class_name subject score correct_count total_questions max_streak created_at',
  public_visitor_hashes: 'visitor_hash first_seen_at',
  audit_logs: 'audit_id user_id user_name user_role action_type affected_entity affected_record_id previous_value updated_value event_timestamp request_id metadata created_at',
  google_sync_logs: 'sync_log_id source_record_id destination operation_type status attempt_count last_attempt_at error_code error_message payload_summary created_at',
  backups: 'backup_id backup_timestamp source file_name record_count status verification_result created_by external_url created_at',
  system_settings: 'id data updated_at',
  website_settings: 'id data updated_at',
  id_counters: 'counter_name counter_value updated_at',
  mms_meta: 'key value updated_at',
};

export const COLUMNS: Record<string, ReadonlySet<string>> = Object.fromEntries(
  Object.entries(COLUMN_LISTS).map(([t, cols]) => [t, new Set(cols.split(' '))]),
);

export const PRIMARY_KEYS: Record<string, string> = {
  users: 'user_id', student_portal_accounts: 'student_id',
  academic_sessions: 'session_id', courses: 'course_id', subjects: 'subject_id',
  batches: 'batch_id', students: 'student_id', teachers: 'teacher_id',
  staff: 'staff_id', enrollments: 'enrollment_id',
  teacher_assignments: 'assignment_id', fee_structures: 'fee_structure_id',
  discounts: 'discount_id', fee_obligations: 'obligation_id',
  payments: 'payment_id', financial_ledger: 'ledger_id', late_fines: 'fine_id',
  payment_applications: 'application_id', fine_exemptions: 'exemption_id',
  student_payment_requests: 'request_id', revenue_allocations: 'allocation_id',
  teacher_settlements: 'settlement_id', teacher_salaries: 'salary_id',
  teacher_payment_entries: 'payment_id', charity_ledger: 'charity_id',
  expenses: 'expense_id', expense_payment_entries: 'payment_id',
  qr_tokens: 'qr_token_id', nfc_cards: 'nfc_card_id',
  nfc_pairing_requests: 'pairing_id', attendance_sessions: 'attendance_id',
  attendance_events: 'attendance_event_id', exams: 'exam_id',
  exam_scores: 'score_id', class_routine_slots: 'slot_id',
  admission_inquiries: 'inquiry_id', quiz_leaderboard: 'entry_id',
  public_visitor_hashes: 'visitor_hash', audit_logs: 'audit_id',
  google_sync_logs: 'sync_log_id', backups: 'backup_id',
  system_settings: 'id', website_settings: 'id',
  id_counters: 'counter_name', mms_meta: 'key',
};

/** FK-safe upsert order (parents first). Deletes run in reverse. */
export const TABLE_ORDER: string[] = [
  'users', 'academic_sessions', 'courses', 'subjects', 'batches',
  'students', 'teachers', 'staff', 'student_portal_accounts', 'enrollments',
  'teacher_assignments', 'fee_structures', 'discounts', 'fee_obligations',
  'payments', 'financial_ledger', 'late_fines', 'payment_applications',
  'fine_exemptions', 'student_payment_requests', 'revenue_allocations',
  'teacher_settlements', 'teacher_salaries', 'teacher_payment_entries',
  'charity_ledger', 'expenses', 'expense_payment_entries', 'qr_tokens',
  'nfc_cards', 'nfc_pairing_requests', 'attendance_sessions',
  'attendance_events', 'exams', 'exam_scores', 'class_routine_slots',
  'admission_inquiries', 'quiz_leaderboard', 'public_visitor_hashes',
  'audit_logs', 'google_sync_logs', 'backups', 'system_settings',
  'website_settings', 'id_counters', 'mms_meta',
];

export interface CollectionConfig {
  key: string;
  table: string;
  /** Drag-reorderable: sort_order = array index; hydrate ORDER BY sort_order. */
  sort?: boolean;
  /** Source field -> column overrides (before camel->snake). */
  rename?: Record<string, string>;
  /** Source fields exploded into entry tables, not columns. */
  drop?: string[];
}

export const COLLECTIONS: CollectionConfig[] = [
  { key: 'users', table: 'users' },
  { key: 'academicSessions', table: 'academic_sessions' },
  { key: 'courses', table: 'courses', sort: true },
  { key: 'subjects', table: 'subjects', sort: true },
  { key: 'batches', table: 'batches', sort: true },
  { key: 'students', table: 'students', sort: true },
  { key: 'teachers', table: 'teachers', sort: true },
  { key: 'staff', table: 'staff', sort: true },
  { key: 'studentAccounts', table: 'student_portal_accounts' },
  { key: 'enrollments', table: 'enrollments', sort: true },
  { key: 'teacherAssignments', table: 'teacher_assignments' },
  { key: 'feeStructures', table: 'fee_structures', sort: true },
  { key: 'discounts', table: 'discounts' },
  { key: 'feeObligations', table: 'fee_obligations' },
  { key: 'payments', table: 'payments' },
  { key: 'financialLedger', table: 'financial_ledger' },
  { key: 'lateFines', table: 'late_fines' },
  { key: 'paymentApplications', table: 'payment_applications' },
  { key: 'fineExemptions', table: 'fine_exemptions' },
  { key: 'studentPaymentRequests', table: 'student_payment_requests' },
  { key: 'revenueAllocations', table: 'revenue_allocations' },
  { key: 'teacherSettlements', table: 'teacher_settlements', drop: ['payments'] },
  { key: 'teacherSalaries', table: 'teacher_salaries', drop: ['payments'] },
  { key: 'charityLedger', table: 'charity_ledger', rename: { date: 'entry_date' } },
  { key: 'expenses', table: 'expenses', drop: ['paymentHistory'] },
  { key: 'qrTokens', table: 'qr_tokens' },
  { key: 'nfcCards', table: 'nfc_cards' },
  { key: 'nfcPairingRequests', table: 'nfc_pairing_requests' },
  { key: 'attendanceSessions', table: 'attendance_sessions', rename: { date: 'session_date' } },
  { key: 'attendanceEvents', table: 'attendance_events' },
  { key: 'exams', table: 'exams' },
  { key: 'examScores', table: 'exam_scores' },
  { key: 'classRoutines', table: 'class_routine_slots' },
  { key: 'admissionInquiries', table: 'admission_inquiries' },
  { key: 'quizLeaderboard', table: 'quiz_leaderboard' },
  { key: 'auditLogs', table: 'audit_logs', rename: { timestamp: 'event_timestamp' } },
  { key: 'googleSyncLogs', table: 'google_sync_logs' },
  { key: 'backups', table: 'backups', rename: { timestamp: 'backup_timestamp' } },
];

/** The 8 drag-reorderable tables (sort_order carries the serial). */
export const SORTABLE_TABLES: ReadonlySet<string> = new Set(
  COLLECTIONS.filter((c) => c.sort).map((c) => c.table),
);

/**
 * PostgREST `order` clause per table for hydrate. Sortable tables use
 * sort_order (tie-break PK). Others approximate blob insertion order;
 * audit_logs/backups are newest-first in the blob (unshift), so desc.
 */
export function orderClauseFor(table: string): string {
  const pk = PRIMARY_KEYS[table];
  if (SORTABLE_TABLES.has(table)) return `sort_order.asc,${pk}.asc`;
  if (table === 'audit_logs') return 'event_timestamp.desc,audit_id.desc';
  if (table === 'backups') return 'backup_timestamp.desc,backup_id.desc';
  if (table === 'teacher_payment_entries' || table === 'expense_payment_entries') {
    return 'recorded_at.asc,payment_id.asc';
  }
  if (COLUMNS[table]?.has('created_at')) return `created_at.asc,${pk}.asc`;
  return `${pk}.asc`;
}

// ---------------------------------------------------------------------------
// Column kinds (same sets as import.mjs) + numeric columns for reverse
// ---------------------------------------------------------------------------
const DATE_COLS = new Set(['start_date', 'end_date', 'date_of_birth', 'admission_date',
  'joining_date', 'effective_date', 'expiry_date', 'payment_window_start', 'due_date',
  'principal_completed_date', 'last_fine_calculated_date', 'payment_date', 'fine_date',
  'submission_date', 'review_date', 'approved_date', 'settlement_date', 'entry_date',
  'expense_date', 'last_payment_date', 'session_date', 'exam_date']);
const TS_COLS = new Set(['created_at', 'updated_at', 'last_login_at', 'enrolled_at',
  'removed_at', 'decision_timestamp', 'calculation_timestamp', 'submitted_at',
  'reviewed_at', 'recorded_at', 'issued_at', 'revoked_at', 'linked_at', 'expires_at',
  'completed_at', 'entry_timestamp', 'exit_timestamp', 'event_timestamp',
  'last_attempt_at', 'backup_timestamp', 'first_seen_at']);
const INT_COLS = new Set(['billing_month', 'billing_year', 'chargeable_late_days',
  'chargeable_day_count', 'duration_minutes', 'attempt_count', 'record_count',
  'score', 'correct_count', 'total_questions', 'max_streak', 'sort_order',
  'counter_value']);
const BOOL_COLS = new Set(['is_current', 'revenue_sharing_enabled',
  'custom_revenue_share_enabled', 'attendance_eligible', 'revenue_eligible',
  'fine_provisional', 'application_submitted', 'submitted', 'is_reversal',
  'write_verified', 'completed_write_verified', 'is_merged_class', 'absent',
  'must_change_password']);
const ARRAY_COLS = new Set(['allowed_tabs', 'subject_ids', 'teacher_ids',
  'academic_levels', 'course_ids', 'batch_ids', 'merged_batch_ids',
  'merged_class_names']);
const JSON_COLS = new Set(['subject_configs', 'previous_value', 'updated_value',
  'metadata', 'data']);
const TIME_COLS = new Set(['start_time', 'end_time']);
/** numeric(12,2)/(5,2)/(8,2) columns: coerce string->number on hydrate. */
const NUMERIC_COLS = new Set(['default_fee', 'default_subject_fee', 'monthly_fee',
  'teacher_share_percent', 'mentorium_share_percent', 'charity_share_percent',
  'monthly_fee_override', 'discount_value', 'waiver_amount', 'fixed_salary',
  'monthly_salary', 'custom_fee_amount', 'amount', 'principal_amount',
  'discount_amount', 'net_principal', 'paid_principal', 'paid_fine',
  'outstanding_principal', 'original_fine', 'approved_exemption', 'final_fine',
  'total_outstanding', 'principal_paid', 'fine_paid', 'total_amount', 'debit',
  'credit', 'opening_balance', 'closing_balance', 'daily_rate',
  'calculated_amount', 'exempted_amount', 'final_amount',
  'original_fine_snapshot', 'exemption_amount', 'final_fine_after_exemption',
  'principal_portion', 'fine_portion', 'eligible_revenue', 'teacher_percent',
  'mentorium_percent', 'charity_percent', 'teacher_share', 'mentorium_share',
  'charity_share', 'eligible_collected_revenue', 'previous_outstanding',
  'paid_amount', 'last_payment_amount', 'current_payable', 'base_salary',
  'outstanding_amount', 'balance_after', 'due_amount', 'total_marks',
  'pass_marks', 'obtained_marks']);
const NULLABLE_REF_COLS = new Set(['session_id', 'course_id', 'batch_id',
  'subject_id', 'student_id', 'teacher_id', 'obligation_id', 'payment_id',
  'enrollment_id', 'application_id', 'settlement_id', 'salary_id',
  'source_payment_id', 'source_allocation_id', 'fee_structure_id',
  'qr_token_id', 'revenue_teacher_id', 'target_id', 'transferred_from_batch_id',
  'reversed_by_payment_id', 'reverses_allocation_id', 'substitute_for_teacher_id',
  'entry_operator_id', 'exit_operator_id', 'nfc_card_uid', 'completed_card_uid',
  'gender', 'enrollment_mode', 'discount_type', 'entry_method', 'exit_method',
  'scan_method', 'subject_mode', 'payment_status', 'receipt_number',
  'idempotency_key', 'reference_no', 'payment_method']);

export const camelToSnake = (s: string): string =>
  s.replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toLowerCase();
export const snakeToCamel = (s: string): string =>
  s.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

// ---------------------------------------------------------------------------
// Forward: state record -> row (import.mjs normalise, warnings dropped:
// the repository path must not silently coerce differently from import)
// ---------------------------------------------------------------------------
function normaliseValue(col: string, value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (JSON_COLS.has(col)) return value;
  if (ARRAY_COLS.has(col)) {
    return Array.isArray(value) ? value.map(String) : [String(value)];
  }
  if (BOOL_COLS.has(col)) {
    if (typeof value === 'boolean') return value;
    if (value === 'true' || value === 1) return true;
    if (value === 'false' || value === 0 || value === '') return false;
    return Boolean(value);
  }
  if (DATE_COLS.has(col)) {
    const s = String(value).trim();
    if (!s) return null;
    const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : null;
  }
  if (TS_COLS.has(col)) {
    const s = String(value).trim();
    if (!s) return null;
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (INT_COLS.has(col)) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n) : null;
  }
  if (typeof value === 'number') return round2(value);
  if (typeof value === 'string') {
    if (value === '' && NULLABLE_REF_COLS.has(col)) return null;
    return value;
  }
  return JSON.stringify(value);
}

function recordToRow(
  table: string,
  rec: Record<string, unknown>,
  rename?: Record<string, string>,
  drop?: string[],
): Row {
  const row: Row = {};
  const dropSet = new Set(drop ?? []);
  for (const [field, value] of Object.entries(rec)) {
    if (dropSet.has(field)) continue;
    const col = rename?.[field] ?? camelToSnake(field);
    if (!COLUMNS[table].has(col)) continue; // unmapped: dropped (normalisation 1)
    const v = normaliseValue(col, value);
    if (v !== undefined) row[col] = v;
  }
  return row;
}

export interface StateToRowsOptions {
  /** Timestamp stamped on settings/counters/meta rows. Injectable for tests. */
  now?: string;
}

export function stateToRows(state: MmsStateLike, options?: StateToRowsOptions): RowsByTable {
  const now = options?.now ?? new Date().toISOString();
  const tables: RowsByTable = {};
  for (const t of TABLE_ORDER) tables[t] = [];

  for (const cfg of COLLECTIONS) {
    const src = state[cfg.key];
    if (!Array.isArray(src)) continue;
    tables[cfg.table] = src.map((rec, i) => {
      const row = recordToRow(cfg.table, (rec ?? {}) as Record<string, unknown>, cfg.rename, cfg.drop);
      if (cfg.sort) row.sort_order = i; // drag position; ID untouched
      return row;
    });

    if (cfg.key === 'teacherSettlements' || cfg.key === 'teacherSalaries') {
      const parentCol = cfg.key === 'teacherSettlements' ? 'settlement_id' : 'salary_id';
      const parentIdField = cfg.key === 'teacherSettlements' ? 'settlementId' : 'salaryId';
      for (const rec of src as Record<string, unknown>[]) {
        const entries = Array.isArray(rec?.payments) ? rec.payments : [];
        for (const p of entries as Record<string, unknown>[]) {
          const row = recordToRow('teacher_payment_entries', p ?? {}, { date: 'entry_date' });
          row[parentCol] = rec[parentIdField];
          row[parentCol === 'settlement_id' ? 'salary_id' : 'settlement_id'] = null;
          tables.teacher_payment_entries.push(row);
        }
      }
    }
    if (cfg.key === 'expenses') {
      for (const rec of src as Record<string, unknown>[]) {
        const hist = Array.isArray(rec?.paymentHistory) ? rec.paymentHistory : [];
        for (const p of hist as Record<string, unknown>[]) {
          const row = recordToRow('expense_payment_entries', p ?? {});
          row.expense_id = rec.expenseId;
          tables.expense_payment_entries.push(row);
        }
      }
    }
  }

  const systemSettings = state.systemSettings as Record<string, unknown> | undefined;
  const websiteSettings = state.websiteSettings as Record<string, unknown> | undefined;
  tables.system_settings = systemSettings
    ? [{ id: 1, data: systemSettings, updated_at: now }] : [];
  tables.website_settings = websiteSettings
    ? [{ id: 1, data: websiteSettings, updated_at: websiteSettings.updatedAt || now }] : [];
  tables.id_counters = Object.entries(
    (state.idCounters as Record<string, unknown> | undefined) ?? {},
  ).map(([k, v]) => ({
    counter_name: k, counter_value: Math.round(Number(v) || 0), updated_at: now,
  }));
  const meta: Row[] = [];
  if (state.version !== undefined) meta.push({ key: 'version', value: String(state.version), updated_at: now });
  if (state.stateVersion !== undefined) meta.push({ key: 'state_version', value: String(state.stateVersion), updated_at: now });
  if (state.bootstrapped !== undefined) meta.push({ key: 'bootstrapped', value: String(state.bootstrapped), updated_at: now });
  if (state.examHubData && typeof state.examHubData === 'object') {
    const hub = state.examHubData as { accounts?: unknown[]; attempts?: unknown[] };
    if ((Array.isArray(hub.accounts) && hub.accounts.length > 0) || (Array.isArray(hub.attempts) && hub.attempts.length > 0)) {
      meta.push({ key: 'exam_hub_data', value: JSON.stringify(hub), updated_at: now });
    }
  }
  tables.mms_meta = meta;
  const hashes = Array.isArray(state.publicVisitorHashes) ? state.publicVisitorHashes : [];
  tables.public_visitor_hashes = [...new Set(hashes.map(String))]
    .map((h) => ({ visitor_hash: h, first_seen_at: now }));
  return tables;
}

// ---------------------------------------------------------------------------
// Reverse: row -> state record
// ---------------------------------------------------------------------------
/** Nulls kept as explicit null in state (all other nulls become absent). */
const KEEP_NULL: Record<string, ReadonlySet<string>> = {
  audit_logs: new Set(['previous_value', 'updated_value', 'metadata']),
  batches: new Set(['subject_configs']),
  class_routine_slots: new Set(['subject_id']), // null = AS_PER_REQUIRED
};

function denormaliseValue(col: string, value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (TS_COLS.has(col) && typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? value : d.toISOString();
  }
  if (TIME_COLS.has(col) && typeof value === 'string') {
    const m = value.match(/^(\d{2}:\d{2}):00$/);
    return m ? m[1] : value;
  }
  if ((INT_COLS.has(col) || NUMERIC_COLS.has(col)) && typeof value === 'string') {
    const n = Number(value); // PostgREST may return numeric as string
    return Number.isFinite(n) ? n : value;
  }
  return value;
}

function rowToRecord(
  table: string,
  row: Row,
  reverseRename?: Record<string, string>,
): Record<string, unknown> {
  const rec: Record<string, unknown> = {};
  for (const [col, value] of Object.entries(row)) {
    if (col === 'sort_order') continue; // position only, not a state field
    if (!COLUMNS[table]?.has(col)) continue;
    if (value === null && !KEEP_NULL[table]?.has(col)) continue;
    if (value === undefined) continue;
    const field = reverseRename?.[col] ?? snakeToCamel(col);
    rec[field] = denormaliseValue(col, value);
  }
  return rec;
}

const reverseOf = (rename?: Record<string, string>): Record<string, string> | undefined =>
  rename ? Object.fromEntries(Object.entries(rename).map(([f, c]) => [c, f])) : undefined;

const byRecordedAt = (a: Row, b: Row): number => {
  const ra = String(a.recorded_at ?? '');
  const rb = String(b.recorded_at ?? '');
  return ra === rb
    ? String(a.payment_id ?? '').localeCompare(String(b.payment_id ?? ''))
    : ra.localeCompare(rb);
};

export function rowsToState(rowsByTable: RowsByTable): MmsStateLike {
  const state: MmsStateLike = {};

  // Exploded installment entries, grouped by parent.
  const teacherEntries = new Map<string, Record<string, unknown>[]>();
  for (const row of [...(rowsByTable.teacher_payment_entries ?? [])].sort(byRecordedAt)) {
    const parentId = String(row.settlement_id ?? row.salary_id ?? '');
    if (!parentId) continue;
    const { settlement_id: _s, salary_id: _sa, ...rest } = row;
    const entry = rowToRecord('teacher_payment_entries', rest, { entry_date: 'date' });
    teacherEntries.set(parentId, [...(teacherEntries.get(parentId) ?? []), entry]);
  }
  const expenseEntries = new Map<string, Record<string, unknown>[]>();
  for (const row of [...(rowsByTable.expense_payment_entries ?? [])].sort(byRecordedAt)) {
    const parentId = String(row.expense_id ?? '');
    if (!parentId) continue;
    const { expense_id: _e, ...rest } = row;
    const entry = rowToRecord('expense_payment_entries', rest);
    expenseEntries.set(parentId, [...(expenseEntries.get(parentId) ?? []), entry]);
  }

  for (const cfg of COLLECTIONS) {
    let rows = [...(rowsByTable[cfg.table] ?? [])];
    if (cfg.sort) {
      const pk = PRIMARY_KEYS[cfg.table];
      rows.sort((a, b) =>
        (Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0)) ||
        String(a[pk] ?? '').localeCompare(String(b[pk] ?? '')));
    }
    const records = rows.map((row) => rowToRecord(cfg.table, row, reverseOf(cfg.rename)));
    if (cfg.key === 'teacherSettlements' || cfg.key === 'teacherSalaries') {
      const idField = cfg.key === 'teacherSettlements' ? 'settlementId' : 'salaryId';
      for (const rec of records) {
        const entries = teacherEntries.get(String(rec[idField] ?? ''));
        if (entries?.length) rec.payments = entries;
      }
    }
    if (cfg.key === 'expenses') {
      for (const rec of records) {
        const entries = expenseEntries.get(String(rec.expenseId ?? ''));
        if (entries?.length) rec.paymentHistory = entries;
      }
    }
    state[cfg.key] = records;
  }

  const systemRow = (rowsByTable.system_settings ?? [])[0];
  const websiteRow = (rowsByTable.website_settings ?? [])[0];
  state.systemSettings = systemRow?.data ?? {};
  state.websiteSettings = websiteRow?.data ?? {};

  const counters: Record<string, number> = {
    student: 0, teacher: 0, staff: 0, payment: 0, obligation: 0,
  };
  for (const row of rowsByTable.id_counters ?? []) {
    counters[String(row.counter_name)] = Number(row.counter_value) || 0;
  }
  state.idCounters = counters;

  const meta = new Map((rowsByTable.mms_meta ?? []).map((r) => [String(r.key), String(r.value)]));
  state.version = meta.has('version') ? Number(meta.get('version')) : 1;
  state.stateVersion = meta.has('state_version') ? Number(meta.get('state_version')) : 0;
  state.bootstrapped = meta.get('bootstrapped') === 'true';
  if (meta.has('exam_hub_data')) {
    try {
      const parsed = JSON.parse(String(meta.get('exam_hub_data')));
      if (parsed && typeof parsed === 'object') {
        state.examHubData = parsed;
      }
    } catch {
      // Ignore malformed legacy meta JSON safely
    }
  }
  state.publicVisitorHashes = (rowsByTable.public_visitor_hashes ?? [])
    .map((r) => String(r.visitor_hash));
  return state;
}

// ---------------------------------------------------------------------------
// Dirty-diff: which rows to upsert / delete to go from prev to next.
// Missing key == null (DB returns explicit nulls; state omits them).
// updated_at on settings/counters/meta rows is bookkeeping, not content:
// ignored so an unchanged persist writes nothing.
// ---------------------------------------------------------------------------
const DIFF_IGNORE_COLS: Record<string, ReadonlySet<string>> = {
  system_settings: new Set(['updated_at']),
  website_settings: new Set(['updated_at']),
  id_counters: new Set(['updated_at']),
  mms_meta: new Set(['updated_at']),
  public_visitor_hashes: new Set(['first_seen_at']),
};

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if ((a === null || a === undefined) && (b === null || b === undefined)) return true;
  if (typeof a === 'object' && typeof b === 'object' && a !== null && b !== null) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  // Same instant, different ISO spelling (PostgREST '+00:00' vs 'Z',
  // fractional seconds) compares equal. Guarded to ISO-like strings so
  // plain dates/ids never take this path.
  if (typeof a === 'string' && typeof b === 'string' &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(a) &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(b)) {
    const ta = Date.parse(a); const tb = Date.parse(b);
    if (Number.isFinite(ta) && Number.isFinite(tb)) return ta === tb;
  }
  // numeric string vs number (PostgREST) compares equal
  if ((typeof a === 'number' || typeof a === 'string') &&
      (typeof b === 'number' || typeof b === 'string') &&
      a !== '' && b !== '' && Number.isFinite(Number(a)) && Number.isFinite(Number(b)) &&
      (typeof a === 'number' || typeof b === 'number')) {
    return Number(a) === Number(b);
  }
  return false;
}

export function rowsEqual(table: string, a: Row, b: Row): boolean {
  const ignore = DIFF_IGNORE_COLS[table];
  const cols = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const col of cols) {
    if (ignore?.has(col)) continue;
    if (!valuesEqual(a[col], b[col])) return false;
  }
  return true;
}

export interface RowsDiff {
  /** table -> changed/new rows (full rows, FK order when iterated by TABLE_ORDER) */
  upserts: RowsByTable;
  /** table -> PK values to delete */
  deletes: Record<string, unknown[]>;
  /** true when nothing changed */
  isEmpty: boolean;
}

export function diffRows(prev: RowsByTable, next: RowsByTable): RowsDiff {
  const upserts: RowsByTable = {};
  const deletes: Record<string, unknown[]> = {};
  let isEmpty = true;
  for (const table of TABLE_ORDER) {
    const pk = PRIMARY_KEYS[table];
    const prevById = new Map((prev[table] ?? []).map((r) => [String(r[pk]), r]));
    const nextIds = new Set<string>();
    const changed: Row[] = [];
    for (const row of next[table] ?? []) {
      const id = String(row[pk]);
      nextIds.add(id);
      const before = prevById.get(id);
      if (!before || !rowsEqual(table, before, row)) changed.push(row);
    }
    const removed = [...prevById.keys()].filter((id) => !nextIds.has(id))
      .map((id) => prevById.get(id)![pk]);
    if (changed.length) { upserts[table] = changed; isEmpty = false; }
    if (removed.length) { deletes[table] = removed; isEmpty = false; }
  }
  return { upserts, deletes, isEmpty };
}
