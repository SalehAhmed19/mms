import { jsPDF } from 'jspdf';
import type { InstitutionalReceiptData } from './receiptBuilder';
import { formatDateTimeDhaka } from './utils';

function formatPdfBdt(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `BDT ${formatted}`;
}

function safeFileSegment(val: string): string {
  return val.replace(/[^a-zA-Z0-9_-]/g, '-');
}

/**
 * Generates and downloads a clean, institutional A4 PDF receipt using jsPDF.
 */
export function downloadReceiptPdf(receipt: InstitutionalReceiptData): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 18;
  const contentWidth = pageWidth - margin * 2;

  const isStudent = receipt.kind === 'STUDENT_PAYMENT';
  const documentTitle = isStudent
    ? 'OFFICIAL STUDENT FEE PAYMENT RECEIPT'
    : receipt.kind === 'TEACHER_SALARY'
      ? 'OFFICIAL TEACHER SALARY RECEIPT'
      : 'OFFICIAL TEACHER REVENUE-SHARE SETTLEMENT RECEIPT';

  // Top Institutional Navy Header Banner
  doc.setFillColor(36, 59, 100); // #243B64 Navy
  doc.rect(0, 0, pageWidth, 38, 'F');
  doc.setFillColor(66, 99, 235); // #4263EB Primary accent strip
  doc.rect(0, 38, pageWidth, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('MENTORIUM: INSTITUTE OF EXCELLENCE', margin, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('Mentorium Management System (MMS)  |  Currency: BDT  |  Timezone: Asia/Dhaka', margin, 23);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(documentTitle, margin, 32);

  // Receipt No & Status Box on right side of header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`Receipt No: ${receipt.receiptNumber}`, pageWidth - margin, 16, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Date: ${receipt.paymentDate}`, pageWidth - margin, 22, { align: 'right' });
  doc.text(`Status: ${receipt.status.toUpperCase()}`, pageWidth - margin, 28, { align: 'right' });

  let y = 50;

  // Recipient & Transaction Metadata Card
  doc.setDrawColor(231, 235, 242); // #E7EBF2
  doc.setFillColor(248, 250, 252); // #F8FAFC
  doc.roundedRect(margin, y, contentWidth, 38, 3, 3, 'FD');

  doc.setTextColor(100, 116, 139); // #64748B
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(isStudent ? 'STUDENT INFORMATION' : 'TEACHER INFORMATION', margin + 5, y + 7);
  doc.text('PAYMENT DETAILS', margin + contentWidth / 2 + 4, y + 7);

  doc.setTextColor(23, 32, 51); // #172033
  doc.setFontSize(9.5);

  if (isStudent) {
    doc.setFont('helvetica', 'bold');
    doc.text(receipt.studentName, margin + 5, y + 14);
    doc.setFont('helvetica', 'normal');
    doc.text(`Student ID: ${receipt.studentId}`, margin + 5, y + 20);
    doc.text(
      `Class / Batch: ${[receipt.currentClass, receipt.batchName].filter(Boolean).join(' · ') || 'Standard'}`,
      margin + 5,
      y + 26
    );
    if (receipt.guardianName || receipt.guardianPhone) {
      doc.text(
        `Guardian: ${[receipt.guardianName, receipt.guardianPhone].filter(Boolean).join(' · ')}`,
        margin + 5,
        y + 32
      );
    }

    const col2 = margin + contentWidth / 2 + 4;
    doc.text(`Payment ID: ${receipt.paymentId}`, col2, y + 14);
    doc.text(`Billing Period: ${receipt.billingPeriodLabel}`, col2, y + 20);
    doc.text(`Method: ${receipt.paymentMethod}`, col2, y + 26);
    doc.text(
      `Reference: ${receipt.referenceNo || 'N/A'}  |  By: ${receipt.receivedBy}`,
      col2,
      y + 32
    );
  } else {
    doc.setFont('helvetica', 'bold');
    doc.text(receipt.teacherName, margin + 5, y + 14);
    doc.setFont('helvetica', 'normal');
    doc.text(`Teacher ID: ${receipt.teacherId}`, margin + 5, y + 20);
    doc.text(`Specialization: ${receipt.specialization || 'Faculty'}`, margin + 5, y + 26);
    doc.text(`Phone: ${receipt.phone || 'N/A'}`, margin + 5, y + 32);

    const col2 = margin + contentWidth / 2 + 4;
    doc.text(`Record ID: ${receipt.recordId}`, col2, y + 14);
    doc.text(`Pay Period: ${receipt.period}`, col2, y + 20);
    doc.text(`Method: ${receipt.paymentMethod}`, col2, y + 26);
    doc.text(
      `Ref: ${receipt.referenceNo || 'N/A'}  |  By: ${receipt.processedBy}`,
      col2,
      y + 32
    );
  }

  y += 46;

  if (!isStudent) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(66, 99, 235);
    doc.text(`Compensation Model: ${receipt.compensationModel}`, margin, y);
    y += 6;
  }

  // Itemized Breakdown Table Header
  doc.setFillColor(238, 242, 255); // #EEF2FF
  doc.rect(margin, y, contentWidth, 9, 'F');
  doc.setTextColor(36, 59, 100);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('DESCRIPTION', margin + 4, y + 6);
  doc.text('AMOUNT (BDT)', pageWidth - margin - 4, y + 6, { align: 'right' });
  y += 9;

  // Table Rows
  doc.setFont('helvetica', 'normal');
  receipt.items.forEach((item) => {
    const rowH = item.detail ? 14 : 10;
    doc.setDrawColor(231, 235, 242);
    doc.line(margin, y + rowH, pageWidth - margin, y + rowH);

    doc.setTextColor(23, 32, 51);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(item.label, margin + 4, y + 6);

    if (item.detail) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(item.detail, margin + 4, y + 11);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(23, 32, 51);
    doc.text(formatPdfBdt(item.amount), pageWidth - margin - 4, y + 6, { align: 'right' });
    y += rowH;
  });

  y += 8;

  // Summary Totals Box (Right aligned)
  const boxW = 86;
  const boxX = pageWidth - margin - boxW;
  const boxH = isStudent ? 30 : 28;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(231, 235, 242);
  doc.roundedRect(boxX, y, boxW, boxH, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(21, 150, 106); // #15966A Success
  doc.text(isStudent ? 'TOTAL PAID:' : 'DISBURSED AMOUNT:', boxX + 4, y + 8);
  doc.text(
    formatPdfBdt(isStudent ? receipt.totalPaid : receipt.currentPaymentAmount),
    boxX + boxW - 4,
    y + 8,
    { align: 'right' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);

  if (isStudent) {
    const remPrincipal = receipt.remainingPrincipal ?? 0;
    const remTotal = receipt.totalOutstandingAfter ?? 0;
    doc.text('Remaining Principal:', boxX + 4, y + 16);
    doc.text(formatPdfBdt(remPrincipal), boxX + boxW - 4, y + 16, { align: 'right' });
    doc.text('Total Outstanding After:', boxX + 4, y + 23);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(remTotal > 0 ? 217 : 21, remTotal > 0 ? 72 : 150, remTotal > 0 ? 72 : 106);
    doc.text(formatPdfBdt(remTotal), boxX + boxW - 4, y + 23, { align: 'right' });
  } else {
    doc.text('Cumulative Paid (Period):', boxX + 4, y + 16);
    doc.text(formatPdfBdt(receipt.totalPaidForPeriod), boxX + boxW - 4, y + 16, { align: 'right' });
    doc.text('Remaining Payable:', boxX + 4, y + 22);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(
      receipt.remainingPayable > 0 ? 217 : 21,
      receipt.remainingPayable > 0 ? 144 : 150,
      receipt.remainingPayable > 0 ? 32 : 106
    );
    doc.text(formatPdfBdt(receipt.remainingPayable), boxX + boxW - 4, y + 22, { align: 'right' });
  }

  if (receipt.remarks) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Remarks: ${receipt.remarks}`, margin, y + 8, { maxWidth: contentWidth - boxW - 8 });
  }

  // Signature Lines
  const sigY = Math.max(y + boxH + 30, 225);
  doc.setDrawColor(148, 163, 184);
  doc.line(margin, sigY, margin + 55, sigY);
  doc.line(pageWidth - margin - 55, sigY, pageWidth - margin, sigY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(isStudent ? 'Guardian / Student Signature' : 'Teacher Signature', margin + 27.5, sigY + 5, {
    align: 'center',
  });
  doc.text('Authorized Accounts Officer', pageWidth - margin - 27.5, sigY + 5, {
    align: 'center',
  });

  // Footer
  const footerY = 278;
  doc.setDrawColor(231, 235, 242);
  doc.line(margin, footerY - 5, pageWidth - margin, footerY - 5);
  doc.setFontSize(7.8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Auto-generated by Mentorium Management System (MMS)  |  Issued: ${formatDateTimeDhaka(receipt.issuedAt)} (Asia/Dhaka)`,
    pageWidth / 2,
    footerY,
    { align: 'center' }
  );

  const prefix = isStudent ? 'Mentorium-Payment-Receipt' : 'Mentorium-Salary-Receipt';
  const fileName = `${prefix}-${safeFileSegment(receipt.receiptNumber)}.pdf`;
  doc.save(fileName);
  return fileName;
}
