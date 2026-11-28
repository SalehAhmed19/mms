import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../../services/api/apiClient';
import type {
  CharityLedgerEntry,
  DiscountRecord,
  FeeObligation,
  FeeStructure,
  FinancialLedgerEntry,
  FineExemption,
  LateFineRecord,
  Payment,
  PaymentApplication,
  RevenueAllocation,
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
  charityLedger: CharityLedgerEntry[];
  students: Array<{
    studentId: string;
    fullName: string;
    currentClass: string;
    status: string;
    batchIds: string[];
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
    compensationCategory: string;
  }>;
  batches: Array<{
    batchId: string;
    name: string;
    monthlyFee: number;
    revenueSharingEnabled: boolean;
    revenueTeacherId?: string;
  }>;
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
