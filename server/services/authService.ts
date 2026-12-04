import crypto from 'node:crypto';
import type {
  PublicUser,
  Student,
  StudentPortalAccount,
  StudentPortalAccountSummary,
  UserRecord,
  UserRole,
} from '../../src/types/mms';
import { ROLE_PERMISSIONS } from '../../src/lib/businessRules';
import {
  resolveEffectivePermissions,
  sanitizeAllowedTabs,
} from '../../src/lib/tabAccess';
import { mmsRepository } from '../repositories/mmsRepository';
import { signSessionToken, verifySessionToken } from './sessionToken';

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 12;

// Stateless signing secret: reads process.env.MMS_SESSION_SECRET in production/Netlify,
// falling back to a process-scoped random 256-bit key in local dev.
const FALLBACK_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
function getSessionSecret(): string {
  return process.env.MMS_SESSION_SECRET?.trim() || FALLBACK_SESSION_SECRET;
}

const revokedTokenIds = new Map<string, number>(); // jti -> expiresAt
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function pruneRevokedTokens() {
  const now = Date.now();
  for (const [jti, exp] of revokedTokenIds.entries()) {
    if (exp <= now) revokedTokenIds.delete(jti);
  }
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function toPublicUser(u: UserRecord): PublicUser {
  const allowedTabs = sanitizeAllowedTabs(u.role, u.allowedTabs);
  return {
    userId: u.userId,
    email: u.email,
    fullName: u.fullName,
    role: u.role,
    status: u.status,
    preferredLanguage: u.preferredLanguage,
    ...(allowedTabs ? { allowedTabs } : {}),
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
    permissions: resolveEffectivePermissions({ role: u.role, allowedTabs }),
  };
}

const TEMP_PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a readable, cryptographically random temporary student portal password (e.g. MIE-7K4Q9P).
 */
export function generateReadableTempPassword(): string {
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += TEMP_PASSWORD_ALPHABET[bytes[i] % TEMP_PASSWORD_ALPHABET.length];
  }
  return `MIE-${suffix}`;
}

export function toPublicStudentUser(
  student: Student,
  account: StudentPortalAccount,
  preferredLanguage: 'en' | 'bn' = 'en'
): PublicUser {
  return {
    userId: `STU-${student.studentId}`,
    studentId: student.studentId,
    email: `${student.studentId.toLowerCase()}@student.mentorium.local`,
    fullName: student.fullName,
    role: 'STUDENT',
    status: account.status === 'Active' ? 'Active' : 'Inactive',
    preferredLanguage,
    createdAt: account.createdAt,
    lastLoginAt: account.lastLoginAt,
    permissions: ROLE_PERMISSIONS.STUDENT,
  };
}

function issueSession(user: UserRecord): { token: string; expiresAt: string } {
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  const token = signSessionToken(
    {
      uid: user.userId,
      role: user.role,
      iat: now,
      exp: expiresAt,
      jti: crypto.randomBytes(12).toString('hex'),
    },
    getSessionSecret()
  );
  return { token, expiresAt: new Date(expiresAt).toISOString() };
}

function issueStudentSession(student: Student): { token: string; expiresAt: string } {
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  const token = signSessionToken(
    {
      uid: `STU-${student.studentId}`,
      role: 'STUDENT',
      studentId: student.studentId,
      iat: now,
      exp: expiresAt,
      jti: crypto.randomBytes(12).toString('hex'),
    },
    getSessionSecret()
  );
  return { token, expiresAt: new Date(expiresAt).toISOString() };
}

export const authService = {
  /**
   * Synchronize optional env-configured MMS_ADMIN_PASSWORD if present.
   * Never creates hardcoded fallback passwords or plaintext credential files.
   */
  async ensureEnvAdminSync(): Promise<void> {
    const envPass = process.env.MMS_ADMIN_PASSWORD?.trim();
    if (!envPass) return;

    await mmsRepository.withWriteLock((db) => {
      const { hash, salt } = hashPassword(envPass);
      const existing = db.users.find((u) => u.role === 'SUPER_ADMIN');
      if (existing) {
        existing.passwordHash = hash;
        existing.passwordSalt = salt;
        existing.status = 'Active';
      } else {
        db.users.push({
          userId: 'USR-SUPER-001',
          email: 'admin@mentorium.edu.bd',
          fullName: 'Super Administrator',
          role: 'SUPER_ADMIN',
          status: 'Active',
          passwordHash: hash,
          passwordSalt: salt,
          preferredLanguage: 'en',
          createdAt: new Date().toISOString(),
        });
      }
      db.bootstrapped = true;
    });
  },

  getBootstrapStatus(): { needsSetup: boolean; envConfigured: boolean } {
    const envConfigured = Boolean(process.env.MMS_ADMIN_PASSWORD?.trim());
    const db = mmsRepository.load();
    const hasSuperAdmin = db.users.some((u) => u.role === 'SUPER_ADMIN');
    return {
      needsSetup: !envConfigured && !hasSuperAdmin,
      envConfigured,
    };
  },

  /**
   * One-time atomic first-run Super Admin setup/claim.
   * Locks permanently once a Super Admin exists or MMS_ADMIN_PASSWORD is set.
   */
  async bootstrapSuperAdmin(params: {
    fullName: string;
    email: string;
    password: string;
    requestId: string;
  }): Promise<{ user: PublicUser; token: string; expiresAt: string }> {
    if (process.env.MMS_ADMIN_PASSWORD?.trim()) {
      throw Object.assign(new Error('Super Administrator is configured via environment variables.'), {
        code: 'CONFLICT_ERROR',
        status: 409,
      });
    }

    return mmsRepository.withWriteLock((db) => {
      if (db.users.some((u) => u.role === 'SUPER_ADMIN')) {
        throw Object.assign(new Error('Initial Super Administrator setup has already been completed.'), {
          code: 'CONFLICT_ERROR',
          status: 409,
        });
      }

      const normalizedEmail = params.email.trim().toLowerCase();
      const { hash, salt } = hashPassword(params.password);
      const nowIso = new Date().toISOString();

      const superAdmin: UserRecord = {
        userId: 'USR-SUPER-001',
        email: normalizedEmail,
        fullName: params.fullName.trim(),
        role: 'SUPER_ADMIN',
        status: 'Active',
        passwordHash: hash,
        passwordSalt: salt,
        preferredLanguage: 'en',
        createdAt: nowIso,
        lastLoginAt: nowIso,
      };
      db.users.push(superAdmin);
      db.bootstrapped = true;

      db.auditLogs.unshift({
        auditId: `AUD-${Date.now()}`,
        userId: superAdmin.userId,
        userName: superAdmin.fullName,
        userRole: superAdmin.role,
        actionType: 'SUPER_ADMIN_CLAIMED',
        affectedEntity: 'User',
        affectedRecordId: superAdmin.userId,
        updatedValue: { email: superAdmin.email, role: superAdmin.role },
        timestamp: nowIso,
        requestId: params.requestId,
      });

      const session = issueSession(superAdmin);
      return {
        user: toPublicUser(superAdmin),
        token: session.token,
        expiresAt: session.expiresAt,
      };
    });
  },

  async login(params: {
    email: string;
    password: string;
    ip: string;
    requestId: string;
  }): Promise<{ user: PublicUser; token: string; expiresAt: string }> {
    const normalizedEmail = params.email.trim().toLowerCase();
    const rateKey = `${params.ip}:${normalizedEmail}`;
    const now = Date.now();
    const attempt = loginAttempts.get(rateKey);

    if (attempt && attempt.resetAt > now && attempt.count >= RATE_LIMIT_MAX_ATTEMPTS) {
      throw Object.assign(
        new Error('Too many login attempts. Please try again in 15 minutes.'),
        { code: 'RATE_LIMITED', status: 429 }
      );
    }

    const db = mmsRepository.load();
    const user = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);

    const isValid =
      user &&
      user.status === 'Active' &&
      verifyPassword(params.password, user.passwordHash, user.passwordSalt);

    if (!isValid || !user) {
      const nextCount = attempt && attempt.resetAt > now ? attempt.count + 1 : 1;
      loginAttempts.set(rateKey, { count: nextCount, resetAt: now + RATE_LIMIT_WINDOW_MS });
      throw Object.assign(new Error('Invalid email or password.'), {
        code: 'AUTH_REQUIRED',
        status: 401,
      });
    }

    loginAttempts.delete(rateKey);

    await mmsRepository.withWriteLock(
      (store) => {
        const target = store.users.find((u) => u.userId === user.userId);
        if (target) {
          target.lastLoginAt = new Date().toISOString();
        }
        store.auditLogs.unshift({
          auditId: `AUD-${Date.now()}`,
          userId: user.userId,
          userName: user.fullName,
          userRole: user.role,
          actionType: 'USER_LOGIN',
          affectedEntity: 'Session',
          affectedRecordId: user.userId,
          timestamp: new Date().toISOString(),
          requestId: params.requestId,
        });
      },
      { skipSheetTables: true }
    );

    const session = issueSession(user);
    return {
      user: toPublicUser(user),
      token: session.token,
      expiresAt: session.expiresAt,
    };
  },

  async loginStudent(params: {
    studentId: string;
    password: string;
    ip: string;
    requestId: string;
  }): Promise<{ user: PublicUser; token: string; expiresAt: string }> {
    const normalizedId = params.studentId.trim().toUpperCase();
    const rateKey = `student:${params.ip}:${normalizedId}`;
    const now = Date.now();
    const attempt = loginAttempts.get(rateKey);

    if (attempt && attempt.resetAt > now && attempt.count >= RATE_LIMIT_MAX_ATTEMPTS) {
      throw Object.assign(
        new Error('Too many login attempts. Please try again in 15 minutes.'),
        { code: 'RATE_LIMITED', status: 429 }
      );
    }

    const db = mmsRepository.load();
    const student = db.students.find((s) => s.studentId.toUpperCase() === normalizedId);
    const account = db.studentAccounts.find((a) => a.studentId.toUpperCase() === normalizedId);

    const eligibleStatus = student && (student.status === 'Active' || student.status === 'Completed');
    const isValid =
      Boolean(eligibleStatus) &&
      Boolean(account) &&
      account!.status === 'Active' &&
      verifyPassword(params.password, account!.passwordHash, account!.passwordSalt);

    if (!isValid || !student || !account) {
      const nextCount = attempt && attempt.resetAt > now ? attempt.count + 1 : 1;
      loginAttempts.set(rateKey, { count: nextCount, resetAt: now + RATE_LIMIT_WINDOW_MS });
      throw Object.assign(new Error('Invalid Student ID or password.'), {
        code: 'AUTH_REQUIRED',
        status: 401,
      });
    }

    loginAttempts.delete(rateKey);

    const nowIso = new Date().toISOString();
    await mmsRepository.withWriteLock(
      (store) => {
        const target = store.studentAccounts.find((a) => a.studentId === student.studentId);
        if (target) {
          target.lastLoginAt = nowIso;
        }
        store.auditLogs.unshift({
          auditId: `AUD-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
          userId: `STU-${student.studentId}`,
          userName: student.fullName,
          userRole: 'STUDENT',
          actionType: 'STUDENT_PORTAL_LOGIN',
          affectedEntity: 'StudentPortalAccount',
          affectedRecordId: student.studentId,
          timestamp: nowIso,
          requestId: params.requestId,
        });
      },
      { skipSheetTables: true }
    );

    const session = issueStudentSession(student);
    const refreshedAccount: StudentPortalAccount = { ...account, lastLoginAt: nowIso };
    return {
      user: toPublicStudentUser(student, refreshedAccount, db.systemSettings.defaultLanguage),
      token: session.token,
      expiresAt: session.expiresAt,
    };
  },

  verifySession(token: string | undefined): PublicUser | null {
    if (!token) return null;
    pruneRevokedTokens();
    const payload = verifySessionToken(token, getSessionSecret());
    if (!payload) return null;
    if (payload.scope === 'NFC_COMPANION') return null;
    if (revokedTokenIds.has(payload.jti)) return null;
    const db = mmsRepository.load();

    if (payload.role === 'STUDENT') {
      const sid = payload.studentId || payload.uid.replace(/^STU-/, '');
      const student = db.students.find((s) => s.studentId === sid);
      const account = db.studentAccounts.find((a) => a.studentId === sid);
      if (
        !student ||
        !account ||
        account.status !== 'Active' ||
        (student.status !== 'Active' && student.status !== 'Completed')
      ) {
        return null;
      }
      return toPublicStudentUser(student, account, db.systemSettings.defaultLanguage);
    }

    const user = db.users.find((u) => u.userId === payload.uid);
    if (!user || user.status !== 'Active') {
      return null;
    }
    return toPublicUser(user);
  },

  /**
   * Issues a short-lived (2 hours), least-privilege HMAC-signed token strictly scoped
   * to the Mobile NFC Companion Bridge (NFC card linking + attendance scanning only).
   */
  issueNfcCompanionBridgeToken(actor: PublicUser): {
    bridgeToken: string;
    jti: string;
    expiresAt: string;
  } {
    const now = Date.now();
    const ttlMs = 2 * 60 * 60 * 1000; // 2 hours
    const exp = now + ttlMs;
    const jti = `NFCB-${crypto.randomBytes(10).toString('hex')}`;
    const bridgeToken = signSessionToken(
      {
        uid: actor.userId,
        role: actor.role,
        scope: 'NFC_COMPANION',
        iat: now,
        exp,
        jti,
      },
      getSessionSecret()
    );
    return {
      bridgeToken,
      jti,
      expiresAt: new Date(exp).toISOString(),
    };
  },

  /**
   * Verifies a scoped Mobile NFC Companion Bridge token and returns a least-privilege actor
   * with ONLY attendance.scan + attendance.read permissions.
   */
  verifyNfcCompanionBridgeToken(token: string | undefined): PublicUser | null {
    if (!token) return null;
    pruneRevokedTokens();
    const payload = verifySessionToken(token, getSessionSecret());
    if (!payload || payload.scope !== 'NFC_COMPANION') return null;
    if (revokedTokenIds.has(payload.jti)) return null;
    const db = mmsRepository.load();
    const user = db.users.find((u) => u.userId === payload.uid);
    if (!user || user.status !== 'Active') return null;
    const full = toPublicUser(user);
    if (!full.permissions.includes('attendance.scan')) return null;
    return {
      ...full,
      permissions: ['attendance.scan', 'attendance.read'],
    };
  },

  revokeBridgeToken(token: string | undefined): void {
    if (!token) return;
    const payload = verifySessionToken(token, getSessionSecret());
    if (payload && payload.scope === 'NFC_COMPANION') {
      revokedTokenIds.set(payload.jti, payload.exp);
    }
  },

  getStudentPortalAccountSummary(studentId: string): StudentPortalAccountSummary {
    const db = mmsRepository.load();
    const account = db.studentAccounts.find((a) => a.studentId === studentId);
    if (!account) {
      return { studentId, hasAccount: false, status: 'Disabled' };
    }
    return {
      studentId: account.studentId,
      hasAccount: true,
      status: account.status,
      mustChangePassword: account.mustChangePassword,
      lastLoginAt: account.lastLoginAt,
      updatedAt: account.updatedAt,
    };
  },

  async setStudentPortalPassword(
    actor: PublicUser,
    studentId: string,
    input: { password?: string; autoGenerate?: boolean; status?: 'Active' | 'Disabled' },
    requestId: string
  ): Promise<{ account: StudentPortalAccountSummary; issuedPassword?: string }> {
    return mmsRepository.withWriteLock((db) => {
      const student = db.students.find((s) => s.studentId === studentId);
      if (!student) {
        throw Object.assign(new Error('Student record not found.'), { code: 'RECORD_NOT_FOUND', status: 404 });
      }
      const nowIso = new Date().toISOString();
      let account = db.studentAccounts.find((a) => a.studentId === studentId);

      let issuedPassword: string | undefined;
      if (input.autoGenerate) {
        issuedPassword = generateReadableTempPassword();
      } else if (input.password && input.password.trim().length > 0) {
        const trimmed = input.password.trim();
        if (trimmed.length < 6) {
          throw Object.assign(new Error('Student portal password must be at least 6 characters.'), {
            code: 'VALIDATION_ERROR',
            status: 400,
          });
        }
        issuedPassword = trimmed;
      }

      if (!account) {
        const finalPwd = issuedPassword ?? generateReadableTempPassword();
        issuedPassword = finalPwd;
        const { hash, salt } = hashPassword(finalPwd);
        account = {
          studentId,
          passwordHash: hash,
          passwordSalt: salt,
          status: input.status ?? 'Active',
          mustChangePassword: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        db.studentAccounts.push(account);
      } else {
        if (issuedPassword) {
          const { hash, salt } = hashPassword(issuedPassword);
          account.passwordHash = hash;
          account.passwordSalt = salt;
          account.mustChangePassword = true;
        }
        if (input.status) {
          account.status = input.status;
        }
        account.updatedAt = nowIso;
      }

      db.auditLogs.unshift({
        auditId: `AUD-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        userId: actor.userId,
        userName: actor.fullName,
        userRole: actor.role,
        actionType: issuedPassword ? 'STUDENT_PORTAL_PASSWORD_RESET' : 'STUDENT_PORTAL_STATUS_UPDATED',
        affectedEntity: 'StudentPortalAccount',
        affectedRecordId: studentId,
        updatedValue: { status: account.status, passwordReset: Boolean(issuedPassword) },
        timestamp: nowIso,
        requestId,
      });

      return {
        account: {
          studentId: account.studentId,
          hasAccount: true,
          status: account.status,
          mustChangePassword: account.mustChangePassword,
          lastLoginAt: account.lastLoginAt,
          updatedAt: account.updatedAt,
        },
        issuedPassword,
      };
    });
  },

  async changeOwnStudentPassword(
    studentUser: PublicUser,
    currentPassword: string,
    newPassword: string,
    requestId: string
  ): Promise<{ changed: boolean }> {
    const sid = studentUser.studentId;
    if (!sid || studentUser.role !== 'STUDENT') {
      throw Object.assign(new Error('Only authenticated students can change their portal password here.'), {
        code: 'ACCESS_DENIED',
        status: 403,
      });
    }
    if (newPassword.trim().length < 6) {
      throw Object.assign(new Error('New password must be at least 6 characters long.'), {
        code: 'VALIDATION_ERROR',
        status: 400,
      });
    }
    return mmsRepository.withWriteLock((db) => {
      const account = db.studentAccounts.find((a) => a.studentId === sid);
      if (!account || account.status !== 'Active') {
        throw Object.assign(new Error('Student portal account is not active.'), {
          code: 'ACCESS_DENIED',
          status: 403,
        });
      }
      if (!verifyPassword(currentPassword, account.passwordHash, account.passwordSalt)) {
        throw Object.assign(new Error('Current password is incorrect.'), {
          code: 'AUTH_REQUIRED',
          status: 401,
        });
      }
      const { hash, salt } = hashPassword(newPassword.trim());
      const nowIso = new Date().toISOString();
      account.passwordHash = hash;
      account.passwordSalt = salt;
      account.mustChangePassword = false;
      account.updatedAt = nowIso;

      db.auditLogs.unshift({
        auditId: `AUD-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        userId: studentUser.userId,
        userName: studentUser.fullName,
        userRole: 'STUDENT',
        actionType: 'STUDENT_PASSWORD_CHANGED',
        affectedEntity: 'StudentPortalAccount',
        affectedRecordId: sid,
        timestamp: nowIso,
        requestId,
      });

      return { changed: true };
    });
  },

  logout(token: string | undefined): void {
    if (!token) return;
    const payload = verifySessionToken(token, getSessionSecret());
    if (payload) {
      revokedTokenIds.set(payload.jti, payload.exp);
    }
  },

  async createUser(
    actor: PublicUser,
    input: {
      fullName: string;
      email: string;
      password: string;
      role: UserRole;
      allowedTabs?: string[];
    },
    requestId: string
  ): Promise<PublicUser> {
    return mmsRepository.withWriteLock((db) => {
      const email = input.email.trim().toLowerCase();
      if (db.users.some((u) => u.email.toLowerCase() === email)) {
        throw Object.assign(new Error('A user with this email already exists.'), {
          code: 'DUPLICATE_RECORD',
          status: 409,
        });
      }
      const { hash, salt } = hashPassword(input.password);
      const nowIso = new Date().toISOString();
      const allowedTabs = sanitizeAllowedTabs(input.role, input.allowedTabs);
      const newUser: UserRecord = {
        userId: `USR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        email,
        fullName: input.fullName.trim(),
        role: input.role,
        status: 'Active',
        passwordHash: hash,
        passwordSalt: salt,
        preferredLanguage: 'en',
        ...(allowedTabs ? { allowedTabs } : {}),
        createdAt: nowIso,
      };
      db.users.push(newUser);
      db.auditLogs.unshift({
        auditId: `AUD-${Date.now()}`,
        userId: actor.userId,
        userName: actor.fullName,
        userRole: actor.role,
        actionType: 'USER_CREATED',
        affectedEntity: 'User',
        affectedRecordId: newUser.userId,
        updatedValue: {
          email: newUser.email,
          role: newUser.role,
          allowedTabs: allowedTabs ?? null,
        },
        timestamp: nowIso,
        requestId,
      });
      return toPublicUser(newUser);
    });
  },

  async updateUserAccess(
    actor: PublicUser,
    targetUserId: string,
    input: {
      role?: UserRole;
      allowedTabs?: string[] | null;
    },
    requestId: string
  ): Promise<PublicUser> {
    if (actor.role !== 'SUPER_ADMIN') {
      throw Object.assign(new Error('Only Super Administrator can update user tab access.'), {
        code: 'ACCESS_DENIED',
        status: 403,
      });
    }
    return mmsRepository.withWriteLock((db) => {
      const target = db.users.find((u) => u.userId === targetUserId);
      if (!target) {
        throw Object.assign(new Error('User not found.'), { code: 'RECORD_NOT_FOUND', status: 404 });
      }
      if (target.userId === actor.userId) {
        throw Object.assign(
          new Error('You cannot modify your own Super Admin role or tab access.'),
          { code: 'CONFLICT_ERROR', status: 409 }
        );
      }

      const prevRole = target.role;
      const prevTabs = target.allowedTabs ?? null;
      const nextRole = input.role ?? target.role;

      if (nextRole === 'STUDENT') {
        throw Object.assign(new Error('Cannot assign STUDENT role to a system user.'), {
          code: 'VALIDATION_ERROR',
          status: 400,
        });
      }

      target.role = nextRole;
      if (nextRole === 'SUPER_ADMIN') {
        delete target.allowedTabs;
      } else if (input.allowedTabs !== undefined) {
        const sanitized =
          input.allowedTabs === null ? undefined : sanitizeAllowedTabs(nextRole, input.allowedTabs);
        if (sanitized && sanitized.length > 0) {
          target.allowedTabs = sanitized;
        } else {
          delete target.allowedTabs;
        }
      }

      db.auditLogs.unshift({
        auditId: `AUD-${Date.now()}`,
        userId: actor.userId,
        userName: actor.fullName,
        userRole: actor.role,
        actionType: 'USER_ACCESS_UPDATED',
        affectedEntity: 'User',
        affectedRecordId: target.userId,
        previousValue: { role: prevRole, allowedTabs: prevTabs },
        updatedValue: { role: target.role, allowedTabs: target.allowedTabs ?? null },
        timestamp: new Date().toISOString(),
        requestId,
      });
      return toPublicUser(target);
    });
  },

  async toggleUserStatus(
    actor: PublicUser,
    targetUserId: string,
    status: 'Active' | 'Inactive',
    requestId: string
  ): Promise<PublicUser> {
    return mmsRepository.withWriteLock((db) => {
      const target = db.users.find((u) => u.userId === targetUserId);
      if (!target) {
        throw Object.assign(new Error('User not found.'), { code: 'RECORD_NOT_FOUND', status: 404 });
      }
      if (target.userId === actor.userId && status === 'Inactive') {
        throw Object.assign(new Error('You cannot deactivate your own active Super Admin account.'), {
          code: 'CONFLICT_ERROR',
          status: 409,
        });
      }
      const prev = target.status;
      target.status = status;
      db.auditLogs.unshift({
        auditId: `AUD-${Date.now()}`,
        userId: actor.userId,
        userName: actor.fullName,
        userRole: actor.role,
        actionType: 'USER_STATUS_CHANGED',
        affectedEntity: 'User',
        affectedRecordId: target.userId,
        previousValue: { status: prev },
        updatedValue: { status },
        timestamp: new Date().toISOString(),
        requestId,
      });
      return toPublicUser(target);
    });
  },

  async updateLanguage(userId: string, language: 'en' | 'bn'): Promise<PublicUser | null> {
    return mmsRepository.withWriteLock(
      (db) => {
        if (userId.startsWith('STU-')) {
          const sid = userId.slice(4);
          const student = db.students.find((s) => s.studentId === sid);
          const account = db.studentAccounts.find((a) => a.studentId === sid);
          if (!student || !account) return null;
          return toPublicStudentUser(student, account, language);
        }
        const target = db.users.find((u) => u.userId === userId);
        if (!target) return null;
        target.preferredLanguage = language;
        return toPublicUser(target);
      },
      { skipSheetTables: true }
    );
  },

  listUsers(): PublicUser[] {
    return mmsRepository.load().users.map(toPublicUser);
  },
};
