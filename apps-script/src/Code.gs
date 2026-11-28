/**
 * Mentorium Management System (MMS) — Google Apps Script Backend
 * Architecture: Controller -> Service -> Repository -> Google Sheets
 * Timezone: Asia/Dhaka | Currency: BDT (৳)
 *
 * Deployment Strategy (Tech Arch §6.1):
 * Preferred PoC: Apps Script HTML Service (google.script.run)
 * Configure SPREADSHEET_ID & BACKUP_FOLDER_ID in Script Properties (never hardcode in frontend).
 */

var MMS_SHEETS = [
  'Users', 'Students', 'Teachers', 'Staff', 'Courses', 'Subjects',
  'AcademicSessions', 'Batches', 'Enrollments', 'TeacherAssignments',
  'FeeStructures', 'FeeObligations', 'Discounts', 'Payments',
  'FinancialLedger', 'LateFines', 'PaymentApplications', 'FineExemptions',
  'RevenueAllocations', 'TeacherSettlements', 'CharityLedger', 'QRTokens',
  'AttendanceSessions', 'AttendanceEvents', 'GoogleSyncLogs', 'IDCounters',
  'AuditLogs', 'SystemSettings'
];

var MMS_HEADERS = {
  Users: ['userId', 'email', 'fullName', 'role', 'status', 'preferredLanguage', 'createdAt'],
  Students: ['studentId', 'internalId', 'fullName', 'currentClass', 'institution', 'guardianName', 'guardianPhone', 'guardianWhatsapp', 'admissionDate', 'status', 'monthlyFeeOverride', 'qrTokenId', 'createdAt'],
  Teachers: ['teacherId', 'internalId', 'fullName', 'phone', 'qualification', 'compensationCategory', 'fixedSalary', 'revenueSharePercent', 'status', 'createdAt'],
  Staff: ['staffId', 'internalId', 'fullName', 'phone', 'designation', 'monthlySalary', 'attendanceEligible', 'status', 'createdAt'],
  Courses: ['courseId', 'name', 'category', 'academicLevel', 'defaultFee', 'status', 'createdAt'],
  Subjects: ['subjectId', 'code', 'name', 'category', 'defaultSubjectFee', 'status'],
  AcademicSessions: ['sessionId', 'name', 'startDate', 'endDate', 'isCurrent', 'status'],
  Batches: ['batchId', 'name', 'category', 'sessionId', 'courseId', 'className', 'schedule', 'monthlyFee', 'visibility', 'revenueSharingEnabled', 'revenueTeacherId', 'status'],
  Enrollments: ['enrollmentId', 'studentId', 'batchId', 'sessionId', 'enrolledAt', 'status'],
  TeacherAssignments: ['assignmentId', 'teacherId', 'batchId', 'subjectId', 'revenueEligible', 'teacherSharePercent', 'effectiveDate', 'status'],
  FeeStructures: ['feeStructureId', 'name', 'feeType', 'scope', 'targetId', 'amount', 'status', 'createdAt'],
  FeeObligations: ['obligationId', 'studentId', 'batchId', 'billingMonth', 'billingYear', 'principalAmount', 'discountAmount', 'waiverAmount', 'netPrincipal', 'paidPrincipal', 'paidFine', 'dueDate', 'originalFine', 'approvedExemption', 'finalFine', 'totalOutstanding', 'paymentStatus', 'applicationStatus', 'fineExemptionStatus', 'updatedAt'],
  Discounts: ['discountId', 'studentId', 'discountType', 'discountValue', 'reason', 'effectiveDate', 'approvedBy', 'createdAt'],
  Payments: ['paymentId', 'idempotencyKey', 'obligationId', 'studentId', 'billingMonth', 'billingYear', 'principalPaid', 'finePaid', 'totalAmount', 'paymentDate', 'paymentMethod', 'receivedBy', 'status', 'createdAt'],
  FinancialLedger: ['ledgerId', 'studentId', 'obligationId', 'paymentId', 'entryType', 'debit', 'credit', 'openingBalance', 'closingBalance', 'description', 'referenceId', 'actorId', 'createdAt'],
  LateFines: ['fineId', 'studentId', 'obligationId', 'billingPeriod', 'fineDate', 'dailyRate', 'chargeableDayCount', 'calculatedAmount', 'exemptedAmount', 'finalAmount', 'fineStatus', 'calculationTimestamp'],
  PaymentApplications: ['applicationId', 'studentId', 'obligationId', 'billingMonth', 'billingYear', 'submitted', 'submissionDate', 'referenceNumber', 'reason', 'reviewStatus', 'reviewedBy', 'reviewDate'],
  FineExemptions: ['exemptionId', 'studentId', 'obligationId', 'applicationId', 'exemptionType', 'originalFineSnapshot', 'exemptionAmount', 'finalFineAfterExemption', 'reason', 'approvedBy', 'approvedDate', 'status'],
  RevenueAllocations: ['allocationId', 'paymentId', 'studentId', 'batchId', 'teacherId', 'allocationPeriod', 'eligibleRevenue', 'teacherPercent', 'mentoriumPercent', 'charityPercent', 'teacherShare', 'mentoriumShare', 'charityShare', 'isReversal', 'createdAt'],
  TeacherSettlements: ['settlementId', 'teacherId', 'period', 'eligibleCollectedRevenue', 'teacherShare', 'paidAmount', 'currentPayable', 'settlementDate', 'status', 'processedBy'],
  CharityLedger: ['charityId', 'entryType', 'sourcePaymentId', 'amount', 'balanceAfter', 'beneficiary', 'purpose', 'date', 'recordedBy', 'createdAt'],
  QRTokens: ['qrTokenId', 'tokenValue', 'personId', 'personType', 'status', 'issuedAt', 'revokedAt'],
  AttendanceSessions: ['attendanceId', 'personId', 'personName', 'personType', 'date', 'entryTimestamp', 'exitTimestamp', 'durationMinutes', 'status', 'entryOperatorId', 'exitOperatorId', 'qrTokenId'],
  AttendanceEvents: ['attendanceEventId', 'attendanceId', 'personId', 'personType', 'qrTokenId', 'eventType', 'eventTimestamp', 'operatorId', 'status'],
  GoogleSyncLogs: ['syncLogId', 'sourceRecordId', 'destination', 'operationType', 'status', 'attemptCount', 'lastAttemptAt', 'errorCode', 'createdAt'],
  IDCounters: ['counterName', 'currentValue', 'updatedAt'],
  AuditLogs: ['auditId', 'userId', 'userRole', 'actionType', 'affectedEntity', 'affectedRecordId', 'previousValue', 'updatedValue', 'timestamp', 'requestId'],
  SystemSettings: ['settingKey', 'settingValue', 'updatedAt']
};

// ===================== HTML SERVICE ENTRYPOINT (PoC Approach A) =====================
function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('Mentorium Management System (MMS)')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

// ===================== CONTROLLER DISPATCHER =====================
function dispatchAction(action, payload) {
  var requestId = Utilities.getUuid();
  try {
    var actor = authorizeCurrentUser_(action);
    if (!actor) {
      return buildError_(requestId, 'AUTH_REQUIRED', 'Authorized institutional account required.');
    }

    switch (action) {
      case 'system.health':
        return buildSuccess_(requestId, 'Apps Script backend healthy', {
          timezone: Session.getScriptTimeZone(),
          sheetsInitialized: true
        });
      case 'students.list':
        return buildSuccess_(requestId, 'Students fetched', { students: StudentRepository_.list() });
      case 'students.create':
        return buildSuccess_(requestId, 'Student registered', StudentService_.create(actor, payload, requestId));
      case 'system.backup':
        return buildSuccess_(requestId, 'Google Drive backup created', BackupService_.createBackup(actor, requestId));
      default:
        return buildError_(requestId, 'VALIDATION_ERROR', 'Unknown action: ' + action);
    }
  } catch (err) {
    Logger.log('[MMS ERROR][' + requestId + '] ' + err.message);
    return buildError_(requestId, 'INTERNAL_ERROR', 'Unable to process the request.');
  }
}

// ===================== SCHEMA INITIALIZER =====================
function initializeInstitutionalWorkbook() {
  var ss = getSpreadsheet_();
  MMS_SHEETS.forEach(function(sheetName) {
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
      var headers = MMS_HEADERS[sheetName] || ['id', 'createdAt'];
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    }
  });

  // Seed IDCounters if empty
  var counterSheet = ss.getSheetByName('IDCounters');
  if (counterSheet.getLastRow() <= 1) {
    var now = new Date().toISOString();
    counterSheet.getRange(2, 1, 3, 3).setValues([
      ['STUDENT', 0, now],
      ['TEACHER', 0, now],
      ['STAFF', 0, now]
    ]);
  }
}

// ===================== REPOSITORY LAYER =====================
function getSpreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('SPREADSHEET_ID Script Property not configured.');
  return SpreadsheetApp.openById(id);
}

var StudentRepository_ = {
  list: function() {
    var sheet = getSpreadsheet_().getSheetByName('Students');
    var values = sheet.getDataRange().getValues();
    if (values.length <= 1) return [];
    var headers = values[0];
    return values.slice(1).map(function(row) {
      var obj = {};
      headers.forEach(function(h, idx) { obj[h] = row[idx]; });
      return obj;
    });
  },
  append: function(rowValues) {
    var sheet = getSpreadsheet_().getSheetByName('Students');
    sheet.appendRow(rowValues);
  }
};

// ===================== BUSINESS LOGIC SERVICES =====================
var IDService_ = {
  nextInstitutionalId: function(counterName, prefix) {
    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      var sheet = getSpreadsheet_().getSheetByName('IDCounters');
      var data = sheet.getDataRange().getValues();
      for (var i = 1; i < data.length; i++) {
        if (data[i][0] === counterName) {
          var nextVal = Number(data[i][1]) + 1;
          sheet.getRange(i + 1, 2, 1, 2).setValues([[nextVal, new Date().toISOString()]]);
          return prefix + ('000' + nextVal).slice(-3);
        }
      }
      throw new Error('Counter not found: ' + counterName);
    } finally {
      lock.releaseLock();
    }
  }
};

var StudentService_ = {
  create: function(actor, payload, requestId) {
    var studentId = IDService_.nextInstitutionalId('STUDENT', 'MIE-S');
    var internalId = Utilities.getUuid();
    var now = new Date().toISOString();
    var qrTokenId = 'QRT-' + Utilities.getUuid().slice(0, 8).toUpperCase();
    StudentRepository_.append([
      studentId, internalId, payload.fullName, payload.currentClass,
      payload.institution, payload.guardianName, payload.guardianPhone,
      payload.guardianWhatsapp, payload.admissionDate, 'Active',
      payload.monthlyFeeOverride || 0, qrTokenId, now
    ]);
    AuditService_.log(actor, 'STUDENT_CREATED', 'Student', studentId, '', JSON.stringify(payload), requestId);
    return { studentId: studentId, internalId: internalId };
  }
};

var BackupService_ = {
  createBackup: function(actor, requestId) {
    var ssId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
    var folderId = PropertiesService.getScriptProperties().getProperty('BACKUP_FOLDER_ID');
    var file = DriveApp.getFileById(ssId);
    var stamp = Utilities.formatDate(new Date(), 'Asia/Dhaka', 'yyyy-MM-dd_HH-mm-ss');
    var copyName = 'MMS_Backup_' + stamp;
    var copy = folderId ? file.makeCopy(copyName, DriveApp.getFolderById(folderId)) : file.makeCopy(copyName);
    AuditService_.log(actor, 'BACKUP_CREATED', 'DriveBackup', copy.getId(), '', copyName, requestId);
    return { backupId: copy.getId(), fileName: copyName, createdAt: new Date().toISOString() };
  }
};

var AuditService_ = {
  log: function(actor, actionType, entity, recordId, prevVal, newVal, requestId) {
    var sheet = getSpreadsheet_().getSheetByName('AuditLogs');
    sheet.appendRow([
      'AUD-' + Date.now(), actor.userId, actor.role, actionType,
      entity, recordId, prevVal, newVal, new Date().toISOString(), requestId
    ]);
  }
};

// ===================== AUTH & RESPONSE HELPERS =====================
function authorizeCurrentUser_(action) {
  var email = Session.getActiveUser().getEmail();
  if (!email) return null;
  var sheet = getSpreadsheet_().getSheetByName('Users');
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][1]).toLowerCase() === email.toLowerCase() && rows[i][4] === 'Active') {
      return { userId: rows[i][0], email: rows[i][1], fullName: rows[i][2], role: rows[i][3] };
    }
  }
  return null;
}

function buildSuccess_(requestId, message, data) {
  return { success: true, message: message, data: data, meta: { requestId: requestId } };
}

function buildError_(requestId, code, message) {
  return { success: false, message: message, error: { code: code, details: [] }, meta: { requestId: requestId } };
}
