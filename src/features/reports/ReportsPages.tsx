import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  Legend,
} from 'recharts';
import { Download, Printer } from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { useAuth } from '../../contexts/AuthContext';
import type { DashboardSummary, Student } from '../../types/mms';
import {
  AccessRestrictedPanel,
  Button,
  Card,
  LoadingSkeleton,
  PageHeader,
} from '../../components/ui/primitives';
import { useFinanceData } from '../finance/useFinanceData';
import { SensitiveAmount } from '../../components/ui/SensitiveAmount';
import { exportToCsv, exportToXlsx, formatBdt, printCurrentReport } from '../../lib/utils';

export function AcademicReportsPage() {
  const { can } = useAuth();
  const canView = can('reports.academic');

  const studentsQuery = useQuery({
    queryKey: ['students-report'],
    queryFn: async () => (await apiRequest<{ students: Student[] }>('/students')).data!.students,
    enabled: canView,
  });

  if (!canView) return <AccessRestrictedPanel />;

  const students = studentsQuery.data || [];
  const byClassMap = new Map<string, number>();
  students.forEach((s) => byClassMap.set(s.currentClass, (byClassMap.get(s.currentClass) || 0) + 1));
  const chartData = Array.from(byClassMap.entries()).map(([className, count]) => ({ className, count }));

  const exportRows = students.map((s) => ({
    StudentID: s.studentId,
    FullName: s.fullName,
    Class: s.currentClass,
    Group: s.academicGroup,
    Institution: s.institution,
    Status: s.status,
    AdmissionDate: s.admissionDate,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Academic Reports"
        description="Enrollment distribution by class, academic group, and student status."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => exportToCsv('academic-report', exportRows)}>
              <Download className="h-4 w-4" />
              CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => exportToXlsx('academic-report', 'Academics', exportRows)}>
              <Download className="h-4 w-4" />
              Excel
            </Button>
            <Button size="sm" onClick={printCurrentReport}>
              <Printer className="h-4 w-4" />
              Print / PDF
            </Button>
          </>
        }
      />

      <Card className="p-5">
        <h2 className="text-[16px] font-semibold text-[#243B64] mb-4">Students Enrolled by Class</h2>
        {studentsQuery.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7EBF2" />
                <XAxis dataKey="className" tick={{ fontSize: 12, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="count" name="Students" fill="#4263EB" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}

export function FinancialReportsPage() {
  const { can } = useAuth();
  const canView = can('reports.financial');
  const query = useFinanceData(canView);

  if (!canView) return <AccessRestrictedPanel />;

  const obls = query.data?.obligations || [];
  const totalNet = obls.reduce((s, o) => s + o.netPrincipal, 0);
  const totalCollected = obls.reduce((s, o) => s + o.paidPrincipal, 0);
  const totalOutstanding = obls.reduce((s, o) => s + o.outstandingPrincipal, 0);
  const totalFines = obls.reduce((s, o) => s + o.finalFine, 0);

  const rows = obls.map((o) => ({
    ObligationID: o.obligationId,
    StudentID: o.studentId,
    Period: `${o.billingYear}-${String(o.billingMonth).padStart(2, '0')}`,
    NetPrincipalBDT: o.netPrincipal,
    PaidPrincipalBDT: o.paidPrincipal,
    OutstandingPrincipalBDT: o.outstandingPrincipal,
    FinalFineBDT: o.finalFine,
    TotalDueBDT: o.totalOutstanding,
    Status: o.paymentStatus,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Reports"
        description="Institutional tuition billing, collection, outstanding balance, and fine reconciliation."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => exportToCsv('financial-report', rows)}>
              <Download className="h-4 w-4" />
              CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => exportToXlsx('financial-report', 'Finance', rows)}>
              <Download className="h-4 w-4" />
              Excel
            </Button>
            <Button size="sm" onClick={printCurrentReport}>
              <Printer className="h-4 w-4" />
              Print / PDF
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Net Billed Principal</div>
          <div className="mt-1.5">
            <SensitiveAmount
              amount={totalNet}
              size="lg"
              label="Net billed principal"
              className="text-[20px] font-bold text-[#243B64]"
            />
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Collected Principal</div>
          <div className="mt-1.5">
            <SensitiveAmount
              amount={totalCollected}
              size="lg"
              label="Collected principal"
              className="text-[20px] font-bold text-[#15966A]"
            />
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Outstanding Principal</div>
          <div className="mt-1.5">
            <SensitiveAmount
              amount={totalOutstanding}
              size="lg"
              label="Outstanding principal"
              className="text-[20px] font-bold text-[#D94848]"
            />
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[12px] text-[#64748B]">Net Late Fines</div>
          <div className="mt-1.5">
            <SensitiveAmount
              amount={totalFines}
              size="lg"
              label="Net late fines"
              className="text-[20px] font-bold text-[#D99020]"
            />
          </div>
        </Card>
      </div>
    </div>
  );
}

export function CollectionAnalyticsPage() {
  const { can } = useAuth();
  const canView = can('reports.financial');
  const query = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => (await apiRequest<DashboardSummary>('/reports/dashboard')).data!,
    enabled: canView,
  });

  if (!canView) return <AccessRestrictedPanel />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Collection Analytics"
        description="Monthly collected principal vs outstanding dues and late fine collection trends."
      />
      <Card className="p-5">
        <h2 className="text-[16px] font-semibold text-[#243B64] mb-4">Monthly Collection Performance (BDT)</h2>
        {query.isLoading ? (
          <LoadingSkeleton rows={5} />
        ) : (
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={query.data?.financialOverview || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7EBF2" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
                <Tooltip formatter={(val: unknown) => formatBdt(Number(val))} />
                <Legend />
                <Bar dataKey="collectedPrincipal" name="Collected Principal" fill="#4263EB" radius={[6, 6, 0, 0]} />
                <Bar dataKey="outstandingPrincipal" name="Outstanding" fill="#D99020" radius={[6, 6, 0, 0]} />
                <Bar dataKey="lateFineCollected" name="Late Fines" fill="#15966A" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}

export function AttendanceAnalyticsPage() {
  const { can } = useAuth();
  const canView = can('reports.attendance') || can('attendance.read');
  const query = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => (await apiRequest<DashboardSummary>('/reports/dashboard')).data!,
    enabled: canView,
  });

  if (!canView) return <AccessRestrictedPanel />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance Analytics"
        description="7-day student presence trend calculated from QR attendance sessions (Asia/Dhaka)."
      />
      <Card className="p-5">
        <h2 className="text-[16px] font-semibold text-[#243B64] mb-4">7-Day Attendance Rate (%)</h2>
        {query.isLoading ? (
          <LoadingSkeleton rows={5} />
        ) : (
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={query.data?.attendanceOverview.sevenDayTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7EBF2" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#64748B' }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="rate" name="Attendance %" stroke="#4263EB" strokeWidth={2.5} />
                <Line type="monotone" dataKey="present" name="Present Count" stroke="#15966A" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}
