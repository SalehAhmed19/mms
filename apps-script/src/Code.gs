/**
 * Mentorium Management System (MMS) — Google Apps Script Backend
 * Architecture: Controller -> Service -> Repository -> Google Sheets & Google Drive
 * Timezone: Asia/Dhaka | Currency: BDT (৳)
 *
 * Works on ANY separate/dedicated institutional Google account completely free:
 *   1. Open Google Sheets in your institutional Gmail and create a private spreadsheet.
 *   2. Click Extensions -> Apps Script, paste this file, and Save.
 *   3. Click Deploy -> New deployment -> Web app:
 *        - Execute as: Me
 *        - Who has access: Anyone
 *   4. Paste the resulting Web App URL (https://script.google.com/macros/s/.../exec)
 *      into MMS -> Google Sheets Sync and click "Save & Test Connection".
 *
 * Optional Security Hardening:
 *   Set Script Property `SYNC_SECRET` here and `MMS_APPS_SCRIPT_SECRET` on the MMS server
 *   to require a shared secret on every Web App sync request.
 */

var MMS_SHEETS = [
  'Users', 'Students', 'Teachers', 'Staff', 'Courses', 'Subjects',
  'AcademicSessions', 'Batches', 'Enrollments', 'TeacherAssignments',
  'FeeStructures', 'FeeObligations', 'Discounts', 'Payments',
  'FinancialLedger', 'LateFines', 'PaymentApplications', 'FineExemptions',
  'RevenueAllocations', 'TeacherSettlements', 'TeacherSalaries', 'CharityLedger', 'QRTokens',
  'AttendanceSessions', 'AttendanceEvents', 'GoogleSyncLogs', 'IDCounters',
  'AuditLogs', 'SystemSettings'
];

var MMS_HEADERS = {
  Users: ['userId', 'email', 'fullName', 'role', 'status', 'preferredLanguage', 'createdAt'],
  Students: ['studentId', 'internalId', 'fullName', 'currentClass', 'institution', 'guardianName', 'guardianPhone', 'guardianWhatsapp', 'admissionDate', 'status', 'monthlyFeeOverride', 'discountType', 'discountValue', 'waiverAmount', 'qrTokenId', 'createdAt'],
  Teachers: ['teacherId', 'internalId', 'fullName', 'phone', 'email', 'qualification', 'compensationCategory', 'fixedSalary', 'revenueSharePercent', 'status', 'createdAt'],
  Staff: ['staffId', 'internalId', 'fullName', 'phone', 'designation', 'monthlySalary', 'attendanceEligible', 'status', 'createdAt'],
  Courses: ['courseId', 'name', 'category', 'academicLevel', 'defaultFee', 'teacherIds', 'status', 'createdAt'],
  Subjects: ['subjectId', 'code', 'name', 'category', 'defaultSubjectFee', 'status'],
  AcademicSessions: ['sessionId', 'name', 'startDate', 'endDate', 'isCurrent', 'status'],
  Batches: ['batchId', 'name', 'category', 'sessionId', 'courseId', 'className', 'schedule', 'monthlyFee', 'visibility', 'revenueSharingEnabled', 'revenueTeacherId', 'teacherIds', 'status'],
  Enrollments: ['enrollmentId', 'studentId', 'batchId', 'sessionId', 'enrolledAt', 'status'],
  TeacherAssignments: ['assignmentId', 'teacherId', 'batchId', 'subjectId', 'revenueEligible', 'teacherSharePercent', 'effectiveDate', 'status'],
  FeeStructures: ['feeStructureId', 'name', 'feeType', 'scope', 'targetId', 'amount', 'description', 'status', 'createdAt'],
  FeeObligations: ['obligationId', 'studentId', 'batchId', 'billingMonth', 'billingYear', 'principalAmount', 'discountAmount', 'waiverAmount', 'netPrincipal', 'paidPrincipal', 'paidFine', 'dueDate', 'originalFine', 'approvedExemption', 'finalFine', 'totalOutstanding', 'paymentStatus', 'applicationStatus', 'fineExemptionStatus', 'updatedAt'],
  Discounts: ['discountId', 'studentId', 'discountType', 'discountValue', 'reason', 'effectiveDate', 'approvedBy', 'createdAt'],
  Payments: ['paymentId', 'receiptNumber', 'obligationId', 'studentId', 'billingMonth', 'billingYear', 'principalPaid', 'finePaid', 'totalAmount', 'paymentDate', 'paymentMethod', 'receivedBy', 'status', 'createdAt'],
  FinancialLedger: ['ledgerId', 'studentId', 'obligationId', 'paymentId', 'entryType', 'debit', 'credit', 'openingBalance', 'closingBalance', 'description', 'referenceId', 'actorId', 'createdAt'],
  LateFines: ['fineId', 'studentId', 'obligationId', 'billingPeriod', 'fineDate', 'dailyRate', 'chargeableDayCount', 'calculatedAmount', 'exemptedAmount', 'finalAmount', 'fineStatus', 'calculationTimestamp'],
  PaymentApplications: ['applicationId', 'studentId', 'obligationId', 'billingMonth', 'billingYear', 'submitted', 'submissionDate', 'referenceNumber', 'reason', 'reviewStatus', 'reviewedBy', 'reviewDate'],
  FineExemptions: ['exemptionId', 'studentId', 'obligationId', 'applicationId', 'exemptionType', 'originalFineSnapshot', 'exemptionAmount', 'finalFineAfterExemption', 'reason', 'approvedBy', 'approvedDate', 'status'],
  RevenueAllocations: ['allocationId', 'paymentId', 'studentId', 'batchId', 'teacherId', 'allocationPeriod', 'eligibleRevenue', 'teacherPercent', 'mentoriumPercent', 'charityPercent', 'teacherShare', 'mentoriumShare', 'charityShare', 'isReversal', 'createdAt'],
  TeacherSettlements: ['settlementId', 'receiptNumber', 'teacherId', 'period', 'eligibleCollectedRevenue', 'teacherShare', 'paidAmount', 'currentPayable', 'settlementDate', 'status', 'processedBy'],
  TeacherSalaries: ['salaryId', 'receiptNumber', 'teacherId', 'period', 'baseSalary', 'paidAmount', 'outstandingAmount', 'paymentDate', 'status', 'processedBy'],
  CharityLedger: ['charityId', 'entryType', 'sourcePaymentId', 'amount', 'balanceAfter', 'beneficiary', 'purpose', 'date', 'recordedBy', 'createdAt'],
  QRTokens: ['qrTokenId', 'personId', 'personType', 'status', 'issuedAt', 'revokedAt'],
  AttendanceSessions: ['attendanceId', 'personId', 'personName', 'personType', 'date', 'entryTimestamp', 'exitTimestamp', 'durationMinutes', 'status', 'entryOperatorId', 'exitOperatorId', 'qrTokenId'],
  AttendanceEvents: ['attendanceEventId', 'attendanceId', 'personId', 'personType', 'qrTokenId', 'eventType', 'eventTimestamp', 'operatorId', 'status'],
  GoogleSyncLogs: ['syncLogId', 'sourceRecordId', 'destination', 'operationType', 'status', 'attemptCount', 'lastAttemptAt', 'errorCode', 'createdAt'],
  IDCounters: ['counterName', 'currentValue', 'updatedAt'],
  AuditLogs: ['auditId', 'userId', 'userRole', 'actionType', 'affectedEntity', 'affectedRecordId', 'timestamp', 'requestId'],
  SystemSettings: ['settingKey', 'settingValue', 'updatedAt']
};

// ===================== WEB APP GET HEALTH / HTML ENTRYPOINT =====================
function doGet() {
  return jsonOutput_(buildSuccess_(Utilities.getUuid(), 'Mentorium MMS Apps Script Web App is active', {
    service: 'Mentorium Management System (MMS)',
    timezone: Session.getScriptTimeZone(),
    status: 'READY'
  }));
}

// ===================== WEB APP POST LIVE SYNC ENDPOINT =====================
function doPost(e) {
  var requestId = Utilities.getUuid();
  try {
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(rawBody);

    var expectedSecret = PropertiesService.getScriptProperties().getProperty('SYNC_SECRET');
    if (expectedSecret) {
      var providedSecret = String(body.syncSecret || '');
      if (!constantTimeEquals_(providedSecret, expectedSecret)) {
        return jsonOutput_(buildError_(requestId, 'AUTH_REQUIRED', 'Invalid SYNC_SECRET token.'));
      }
    }

    var action = String(body.action || '');
    var payload = body.payload || {};
    var actor = {
      userId: 'WEB_APP_BRIDGE',
      email: Session.getEffectiveUser().getEmail() || 'institutional-owner',
      fullName: String(body.actorName || 'MMS Server Bridge'),
      role: 'SUPER_ADMIN'
    };

    switch (action) {
      case 'system.ping': {
        var ss = initializeInstitutionalWorkbook();
        var ssId = ss.getId();
        var masked = ssId.length > 10 ? ssId.slice(0, 5) + '...' + ssId.slice(-4) : ssId;
        return jsonOutput_(buildSuccess_(requestId, 'Connected to institutional Google Sheet', {
          spreadsheetName: ss.getName(),
          spreadsheetMaskedId: masked,
          spreadsheetUrl: ss.getUrl(),
          ownerEmail: Session.getEffectiveUser().getEmail() || 'Private Institutional Account',
          worksheetCount: ss.getSheets().length,
          secretProtected: Boolean(expectedSecret),
          timezone: Session.getScriptTimeZone()
        }));
      }

      case 'sync.snapshot': {
        var result = SyncService_.writeSnapshot(payload, actor, requestId);
        return jsonOutput_(buildSuccess_(requestId, 'Full institutional workbook synced to Google Sheets', result));
      }

      case 'sync.append': {
        var appendRes = SyncService_.appendLogRow(payload, actor, requestId);
        return jsonOutput_(buildSuccess_(requestId, 'Incremental sync record written to Google Sheets', appendRes));
      }

      case 'system.backup': {
        var backupRes = BackupService_.createBackup(actor, requestId);
        return jsonOutput_(buildSuccess_(requestId, 'Google Drive spreadsheet backup created', backupRes));
      }

      case 'state.save': {
        var saveRes = StateStoreService_.save(payload);
        return jsonOutput_(buildSuccess_(requestId, 'Institutional state saved to Google Sheet', saveRes));
      }

      case 'state.load': {
        var loadRes = StateStoreService_.load();
        return jsonOutput_(buildSuccess_(requestId, 'Institutional state loaded from Google Sheet', loadRes));
      }

      default:
        return jsonOutput_(buildError_(requestId, 'VALIDATION_ERROR', 'Unsupported Apps Script action: ' + action));
    }
  } catch (err) {
    Logger.log('[MMS WEB APP ERROR][' + requestId + '] ' + err.message);
    return jsonOutput_(buildError_(requestId, 'INTERNAL_ERROR', err.message || 'Unable to process request.'));
  }
}

// ===================== HTML SERVICE DISPATCHER (PoC Approach A) =====================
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

  var counterSheet = ss.getSheetByName('IDCounters');
  if (counterSheet && counterSheet.getLastRow() <= 1) {
    var now = new Date().toISOString();
    counterSheet.getRange(2, 1, 3, 3).setValues([
      ['STUDENT', 0, now],
      ['TEACHER', 0, now],
      ['STAFF', 0, now]
    ]);
  }
  return ss;
}

// ===================== REPOSITORY LAYER =====================
function getSpreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) {
    return SpreadsheetApp.openById(id);
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error('No bound spreadsheet found. Create this script via Extensions -> Apps Script inside your Google Sheet, or set SPREADSHEET_ID in Script Properties.');
  }
  return active;
}

var SyncService_ = {
  writeSnapshot: function(payload, actor, requestId) {
    var lock = LockService.getScriptLock();
    lock.waitLock(25000);
    try {
      var ss = initializeInstitutionalWorkbook();
      var sheetsMap = payload && payload.sheets ? payload.sheets : {};
      var sheetNames = Object.keys(sheetsMap);
      var syncedSheets = 0;
      var totalRows = 0;

      for (var i = 0; i < sheetNames.length; i++) {
        var name = sheetNames[i];
        var table = sheetsMap[name];
        if (!table || !Array.isArray(table.headers) || table.headers.length === 0) continue;

        var sheet = ss.getSheetByName(name) || ss.insertSheet(name);
        sheet.clearContents();

        var allRows = [table.headers];
        if (Array.isArray(table.rows) && table.rows.length > 0) {
          for (var r = 0; r < table.rows.length; r++) {
            allRows.push(table.rows[r]);
          }
        }

        sheet.getRange(1, 1, allRows.length, table.headers.length).setValues(allRows);
        sheet.setFrozenRows(1);
        syncedSheets += 1;
        totalRows += (allRows.length - 1);
      }

      SpreadsheetApp.flush();
      AuditService_.log(actor, 'WORKBOOK_SNAPSHOT_SYNCED', 'Spreadsheet', ss.getId(), '', 'Sheets: ' + syncedSheets + ', Rows: ' + totalRows, requestId);

      return {
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        ownerEmail: Session.getEffectiveUser().getEmail() || 'Private Institutional Account',
        syncedSheets: syncedSheets,
        totalRows: totalRows,
        syncedAt: new Date().toISOString()
      };
    } finally {
      lock.releaseLock();
    }
  },

  appendLogRow: function(payload, actor, requestId) {
    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      var ss = initializeInstitutionalWorkbook();
      var logSheet = ss.getSheetByName('GoogleSyncLogs');
      var now = new Date().toISOString();
      logSheet.appendRow([
        payload.syncLogId || ('SYN-' + Date.now()),
        payload.sourceRecordId || '',
        payload.destination || 'AttendanceEvents',
        payload.operationType || 'CREATE',
        'Synced',
        Number(payload.attemptCount || 1),
        now,
        '',
        payload.createdAt || now
      ]);
      AuditService_.log(actor, 'SYNC_RECORD_APPENDED', 'GoogleSyncLog', String(payload.syncLogId || ''), '', String(payload.payloadSummary || ''), requestId);
      return { syncedAt: now, spreadsheetName: ss.getName() };
    } finally {
      lock.releaseLock();
    }
  }
};

var StateStoreService_ = {
  SHEET_NAME: '_MMS_State',

  save: function(payload) {
    var lock = LockService.getScriptLock();
    lock.waitLock(25000);
    try {
      var ss = getSpreadsheet_();
      var sheet = ss.getSheetByName(this.SHEET_NAME);
      if (!sheet) {
        sheet = ss.insertSheet(this.SHEET_NAME);
      }
      var chunks = payload && Array.isArray(payload.chunks) ? payload.chunks : [];
      var savedAt = new Date().toISOString();
      sheet.clearContents();
      var rows = [['chunkIndex', 'payloadChunk', 'savedAt']];
      for (var i = 0; i < chunks.length; i++) {
        rows.push([i, String(chunks[i]), savedAt]);
      }
      sheet.getRange(1, 1, rows.length, 3).setValues(rows);
      SpreadsheetApp.flush();
      return {
        savedAt: savedAt,
        chunkCount: chunks.length,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        ownerEmail: Session.getEffectiveUser().getEmail() || 'Private Institutional Account'
      };
    } finally {
      lock.releaseLock();
    }
  },

  load: function() {
    var ss = getSpreadsheet_();
    var sheet = ss.getSheetByName(this.SHEET_NAME);
    if (!sheet || sheet.getLastRow() <= 1) {
      return {
        exists: false,
        chunks: [],
        savedAt: '',
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        ownerEmail: Session.getEffectiveUser().getEmail() || 'Private Institutional Account'
      };
    }
    var values = sheet.getDataRange().getValues();
    var chunks = [];
    var savedAt = '';
    for (var i = 1; i < values.length; i++) {
      chunks.push(String(values[i][1] || ''));
      if (!savedAt && values[i][2]) savedAt = String(values[i][2]);
    }
    return {
      exists: chunks.length > 0,
      chunks: chunks,
      savedAt: savedAt,
      spreadsheetName: ss.getName(),
      spreadsheetUrl: ss.getUrl(),
      ownerEmail: Session.getEffectiveUser().getEmail() || 'Private Institutional Account'
    };
  }
};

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
      payload.monthlyFeeOverride || 0, 'NONE', 0, 0, qrTokenId, now
    ]);
    AuditService_.log(actor, 'STUDENT_CREATED', 'Student', studentId, '', JSON.stringify(payload), requestId);
    return { studentId: studentId, internalId: internalId };
  }
};

var BackupService_ = {
  getOrCreateBackupFolder_: function() {
    var folderId = PropertiesService.getScriptProperties().getProperty('BACKUP_FOLDER_ID');
    if (folderId) {
      return DriveApp.getFolderById(folderId);
    }
    var existing = DriveApp.getFoldersByName('MMS_Backups');
    if (existing.hasNext()) {
      return existing.next();
    }
    return DriveApp.createFolder('MMS_Backups');
  },

  createBackup: function(actor, requestId) {
    var ss = getSpreadsheet_();
    var file = DriveApp.getFileById(ss.getId());
    var folder = this.getOrCreateBackupFolder_();
    var stamp = Utilities.formatDate(new Date(), 'Asia/Dhaka', 'yyyy-MM-dd_HH-mm-ss');
    var copyName = 'MMS_Backup_' + stamp;
    var copy = file.makeCopy(copyName, folder);
    var createdAt = new Date().toISOString();
    AuditService_.log(actor, 'BACKUP_CREATED', 'DriveBackup', copy.getId(), '', copyName, requestId);
    return {
      backupId: copy.getId(),
      fileName: copyName,
      fileUrl: copy.getUrl(),
      folderName: folder.getName(),
      ownerEmail: Session.getEffectiveUser().getEmail() || 'Private Institutional Account',
      createdAt: createdAt
    };
  }
};

var AuditService_ = {
  log: function(actor, actionType, entity, recordId, prevVal, newVal, requestId) {
    var sheet = getSpreadsheet_().getSheetByName('AuditLogs');
    if (!sheet) return;
    sheet.appendRow([
      'AUD-' + Date.now(), actor.userId, actor.role, actionType,
      entity, recordId, new Date().toISOString(), requestId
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

function constantTimeEquals_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonOutput_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function buildSuccess_(requestId, message, data) {
  return { success: true, message: message, data: data, meta: { requestId: requestId } };
}

function buildError_(requestId, code, message) {
  return { success: false, message: message, error: { code: code, details: [] }, meta: { requestId: requestId } };
}
