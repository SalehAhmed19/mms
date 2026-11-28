import type {
  FeeObligation,
  Payment,
  TeacherSalaryRecord,
  TeacherSettlement,
} from '../types/mms';

export interface ReceiptLineItem {
  label: string;
  detail?: string;
  amount: number;
}

export interface StudentPaymentReceiptData {
  kind: 'STUDENT_PAYMENT';
  receiptNumber: string;
  paymentId: string;
  paymentDate: string;
  issuedAt: string;
  status: Payment['status'];
  studentId: string;
  studentName: string;
  currentClass?: string;
  batchName?: string;
  guardianName?: string;
  guardianPhone?: string;
  billingPeriodLabel: string;
  dueDate?: string;
  paymentMethod: string;
  referenceNo?: string;
  receivedBy: string;
  remarks?: string;
  items: ReceiptLineItem[];
  principalPaid: number;
  finePaid: number;
  totalPaid: number;
  remainingPrincipal?: number;
  remainingFine?: number;
  totalOutstandingAfter?: number;
}

export interface TeacherSalaryReceiptData {
  kind: 'TEACHER_SALARY' | 'TEACHER_SETTLEMENT';
  receiptNumber: string;
  recordId: string;
  paymentDate: string;
  issuedAt: string;
  status: string;
  compensationModel: string;
  teacherId: string;
  teacherName: string;
  specialization?: string;
  phone?: string;
  period: string;
  paymentMethod: string;
  referenceNo?: string;
  processedBy: string;
  remarks?: string;
  items: ReceiptLineItem[];
  currentPaymentAmount: number;
  totalPaidForPeriod: number;
  remainingPayable: number;
}

export type InstitutionalReceiptData = StudentPaymentReceiptData | TeacherSalaryReceiptData;

const EN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function formatReceiptNumber(prefix: 'PAY' | 'SAL' | 'SET', sourceId: string): string {
  const cleaned = sourceId.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (cleaned.startsWith(`RCP-`)) return cleaned;
  if (cleaned.startsWith(`${prefix}-`)) return `RCP-${cleaned}`;
  return `RCP-${prefix}-${cleaned}`;
}

export function buildStudentPaymentReceipt(params: {
  payment: Payment;
  obligation?: FeeObligation;
  student?: {
    studentId: string;
    fullName: string;
    currentClass?: string;
    guardianName?: string;
    guardianPhone?: string;
  };
  batchName?: string;
}): StudentPaymentReceiptData {
  const { payment, obligation, student, batchName } = params;
  const monthIdx = Math.max(0, Math.min(11, payment.billingMonth - 1));
  const billingPeriodLabel = `${EN_MONTHS[monthIdx]} ${payment.billingYear}`;

  const items: ReceiptLineItem[] = [
    {
      label: `Monthly Tuition Principal (${billingPeriodLabel})`,
      detail: batchName ? `Batch: ${batchName}` : undefined,
      amount: payment.principalPaid,
    },
  ];

  if (payment.finePaid > 0) {
    items.push({
      label: 'Late Fine Payment',
      detail: obligation?.chargeableLateDays
        ? `${obligation.chargeableLateDays} chargeable late day(s) @ BDT 50/day`
        : 'Late fine settlement',
      amount: payment.finePaid,
    });
  }

  const remainingFine = obligation
    ? Math.max(0, obligation.finalFine - obligation.paidFine)
    : undefined;

  return {
    kind: 'STUDENT_PAYMENT',
    receiptNumber: payment.receiptNumber || formatReceiptNumber('PAY', payment.paymentId),
    paymentId: payment.paymentId,
    paymentDate: payment.paymentDate,
    issuedAt: payment.createdAt,
    status: payment.status,
    studentId: payment.studentId,
    studentName: student?.fullName || payment.studentId,
    currentClass: student?.currentClass,
    batchName,
    guardianName: student?.guardianName,
    guardianPhone: student?.guardianPhone,
    billingPeriodLabel,
    dueDate: obligation?.dueDate,
    paymentMethod: payment.paymentMethod,
    referenceNo: payment.referenceNo,
    receivedBy: payment.receivedBy,
    remarks: payment.remarks,
    items,
    principalPaid: payment.principalPaid,
    finePaid: payment.finePaid,
    totalPaid: payment.totalAmount,
    remainingPrincipal: obligation?.outstandingPrincipal,
    remainingFine,
    totalOutstandingAfter: obligation?.totalOutstanding,
  };
}

export function buildTeacherSalaryReceipt(params: {
  salary: TeacherSalaryRecord;
  teacher?: {
    teacherId: string;
    fullName: string;
    specialization?: string;
    phone?: string;
  };
}): TeacherSalaryReceiptData {
  const { salary, teacher } = params;
  const currentPayment =
    salary.lastPaymentAmount && salary.lastPaymentAmount > 0
      ? salary.lastPaymentAmount
      : salary.paidAmount;

  return {
    kind: 'TEACHER_SALARY',
    receiptNumber: salary.receiptNumber || formatReceiptNumber('SAL', salary.salaryId),
    recordId: salary.salaryId,
    paymentDate: salary.paymentDate || salary.createdAt.slice(0, 10),
    issuedAt: salary.createdAt,
    status: salary.status,
    compensationModel: 'Fixed Monthly Salary',
    teacherId: salary.teacherId,
    teacherName: teacher?.fullName || salary.teacherId,
    specialization: teacher?.specialization,
    phone: teacher?.phone,
    period: salary.period,
    paymentMethod: salary.paymentMethod || 'Bank Transfer',
    referenceNo: salary.referenceNo,
    processedBy: salary.processedBy,
    items: [
      {
        label: `Base Monthly Salary (${salary.period})`,
        detail: 'Agreed institutional fixed salary',
        amount: salary.baseSalary,
      },
      {
        label: 'Disbursed This Payment',
        detail: salary.paidAmount > currentPayment ? `Cumulative Paid: BDT ${salary.paidAmount.toLocaleString('en-IN')}` : 'Salary disbursement',
        amount: currentPayment,
      },
    ],
    currentPaymentAmount: currentPayment,
    totalPaidForPeriod: salary.paidAmount,
    remainingPayable: salary.outstandingAmount,
  };
}

export function buildTeacherSettlementReceipt(params: {
  settlement: TeacherSettlement;
  teacher?: {
    teacherId: string;
    fullName: string;
    specialization?: string;
    phone?: string;
  };
}): TeacherSalaryReceiptData {
  const { settlement, teacher } = params;
  const currentPayment =
    settlement.lastPaymentAmount && settlement.lastPaymentAmount > 0
      ? settlement.lastPaymentAmount
      : settlement.paidAmount;

  return {
    kind: 'TEACHER_SETTLEMENT',
    receiptNumber: settlement.receiptNumber || formatReceiptNumber('SET', settlement.settlementId),
    recordId: settlement.settlementId,
    paymentDate: settlement.settlementDate || settlement.updatedAt.slice(0, 10),
    issuedAt: settlement.updatedAt,
    status: settlement.status,
    compensationModel: 'Revenue-Sharing (66% Teacher · 33% Mentorium · 1% Charity)',
    teacherId: settlement.teacherId,
    teacherName: teacher?.fullName || settlement.teacherId,
    specialization: teacher?.specialization,
    phone: teacher?.phone,
    period: settlement.period,
    paymentMethod: settlement.paymentMethod || 'Bank Transfer',
    referenceNo: settlement.referenceNo,
    processedBy: settlement.processedBy,
    remarks: settlement.remarks,
    items: [
      {
        label: `Eligible Collected Revenue (${settlement.period})`,
        detail: '100% revenue-sharing cohort collections',
        amount: settlement.eligibleCollectedRevenue,
      },
      {
        label: 'Teacher Entitlement Share (66%)',
        detail: 'Calculated deterministically per SRS §8',
        amount: settlement.teacherShare,
      },
      {
        label: 'Disbursed This Settlement',
        detail:
          settlement.paidAmount > currentPayment
            ? `Cumulative Paid: BDT ${settlement.paidAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : 'Teacher revenue-share payout',
        amount: currentPayment,
      },
    ],
    currentPaymentAmount: currentPayment,
    totalPaidForPeriod: settlement.paidAmount,
    remainingPayable: settlement.currentPayable,
  };
}
