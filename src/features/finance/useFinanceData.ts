import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../../services/api/apiClient';
import type {
  BatchSubjectConfig,
  CharityLedgerEntry,
  DiscountRecord,
  EnrollmentMode,
  ExpenseRecord,
  FeeObligation,
  FeeStructure,
  FinancialLedgerEntry,
  FineExemption,
  LateFineRecord,
  Payment,
  PaymentApplication,
  RevenueAllocation,
  StaffMember,
  StudentPaymentRequest,
  Subject,
  TeacherAssignment,
  TeacherSalaryRecord,
  TeacherSettlement,
} from '../../types/mms';

export interface FinanceOverviewPayload {
  feeStructures: FeeStructure[];
  discounts: DiscountRecord[];
  obligations: FeeObligation[];
  payments: Payment[];
  ledger: FinancialLedgerEntry[];
  lateFines: LateFineRecord[];
  applications: PaymentApplication[];
  exemptions: FineExemption[];
  revenueAllocations: RevenueAllocation[];
  settlements: TeacherSettlement[];
  teacherSalaries: TeacherSalaryRecord[];
  teacherAssignments: TeacherAssignment[];
  charityLedger: CharityLedgerEntry[];
  expenses: ExpenseRecord[];
  staff: Array<Pick<StaffMember, 'staffId' | 'fullName' | 'designation' | 'monthlySalary' | 'status'>>;
  settings?: {
    revenueShareTeacherPct: number;
    revenueShareMentoriumPct: number;
    revenueShareCharityPct: number;
    ownerTeacherId?: string;
  };
  students: Array<{
    studentId: string;
    fullName: string;
    currentClass: string;
    status: string;
    batchIds: string[];
    subjectIds?: string[];
    enrollmentMode?: EnrollmentMode;
    guardianName?: string;
    guardianPhone: string;
    guardianWhatsapp: string;
    monthlyFeeOverride?: number;
    discountType?: 'NONE' | 'FIXED' | 'PERCENTAGE';
    discountValue?: number;
    waiverAmount?: number;
    scholarshipInfo?: string;
  }>;
  teachers: Array<{
    teacherId: string;
    fullName: string;
    specialization?: string;
    phone?: string;
    status: string;
    compensationCategory: 'FIXED_SALARY' | 'REVENUE_SHARING';
    fixedSalary: number;
    revenueSharePercent: number;
    mentoriumSharePercent: number;
    charitySharePercent: number;
    batchIds: string[];
    subjectIds: string[];
  }>;
  batches: Array<{
    batchId: string;
    name: string;
    className?: string;
    monthlyFee: number;
    revenueSharingEnabled: boolean;
    revenueTeacherId?: string;
    customRevenueShareEnabled?: boolean;
    teacherSharePercent?: number;
    mentoriumSharePercent?: number;
    charitySharePercent?: number;
    teacherIds?: string[];
    subjectIds?: string[];
    subjectConfigs?: BatchSubjectConfig[];
  }>;
  subjects: Array<Pick<Subject, 'subjectId' | 'code' | 'name' | 'category' | 'defaultSubjectFee'>>;
  studentPaymentRequests?: StudentPaymentRequest[];
}

export function useFinanceData(enabled: boolean) {
  return useQuery({
    queryKey: ['finance-overview'],
    queryFn: async () => {
      const res = await apiRequest<FinanceOverviewPayload>('/finance/overview');
      return res.data!;
    },
    enabled,
  });
}
