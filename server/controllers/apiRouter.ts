import crypto from "node:crypto";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { z } from "zod";
import type {
  ApiResponse,
  Permission,
  PublicUser,
  Student,
} from "../../src/types/mms";
import { ROLE_PERMISSIONS } from "../../src/lib/businessRules";
import { isValidTabId } from "../../src/lib/tabAccess";
import {
  createStudentPayloadSchema,
  normalizeNewStudentInput,
  updateStudentPayloadSchema,
} from "../../src/lib/studentValidation";
import {
  VALID_QUIZ_SUBJECT_IDS,
  sortQuizLeaderboard,
  validateLeaderboardSubmission,
  type QuizLeaderboardEntry,
} from "../../src/lib/academicQuizEngine";
import {
  normalizeVisitorToken,
  recordUniquePublicVisitorHash,
} from "../../src/lib/publicVisitTracker";
import { authService } from "../services/authService";
import {
  buildSessionCookieHeader,
  isValidCookieCsrfRequest,
  parseCookieHeader,
  SESSION_COOKIE_NAME,
} from "../services/sessionToken";
import { mmsService } from "../services/mmsService";
import { mmsRepository } from "../repositories/mmsRepository";
import { examHubService } from "../services/examHubService";

const SESSION_COOKIE_MAX_AGE_SEC = 12 * 60 * 60; // 12 hours

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  return proto === "https";
}

function setSessionCookie(req: Request, res: Response, token: string) {
  res.setHeader(
    "Set-Cookie",
    buildSessionCookieHeader(token, {
      isHttps: isHttpsRequest(req),
      maxAgeSeconds: SESSION_COOKIE_MAX_AGE_SEC,
    }),
  );
}

function clearSessionCookie(req: Request, res: Response) {
  res.setHeader(
    "Set-Cookie",
    buildSessionCookieHeader("", {
      isHttps: isHttpsRequest(req),
      maxAgeSeconds: 0,
    }),
  );
}

interface AuthenticatedRequest extends Request {
  user?: PublicUser;
  token?: string;
  requestId: string;
}

function sendOk<T>(
  req: AuthenticatedRequest,
  res: Response,
  message: string,
  data: T,
  status = 200,
) {
  const db = mmsRepository.load();
  const payload: ApiResponse<T> = {
    success: true,
    message,
    data,
    meta: {
      requestId: req.requestId,
      timestamp: new Date().toISOString(),
      demoData: db.systemSettings.demoMode,
      testingMode: mmsRepository.isTestingMode(),
      stateVersion: db.stateVersion ?? 0,
    },
  };
  res.status(status).json(payload);
}

function sendErr(
  req: AuthenticatedRequest,
  res: Response,
  status: number,
  code: NonNullable<ApiResponse<never>["error"]>["code"],
  message: string,
  details?: Array<{ field?: string; message: string }>,
) {
  const payload: ApiResponse<never> = {
    success: false,
    message,
    error: { code, details },
    meta: {
      requestId: req.requestId,
      timestamp: new Date().toISOString(),
    },
  };
  res.status(status).json(payload);
}

function handleError(req: AuthenticatedRequest, res: Response, err: unknown) {
  if (err instanceof z.ZodError) {
    return sendErr(
      req,
      res,
      400,
      "VALIDATION_ERROR",
      "Validation failed. Please check the highlighted fields.",
      err.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    );
  }
  const e = err as {
    status?: number;
    code?: NonNullable<ApiResponse<never>["error"]>["code"];
    message?: string;
  };
  if (e && typeof e.status === "number" && e.code) {
    return sendErr(
      req,
      res,
      e.status,
      e.code,
      e.message || "Request could not be completed.",
    );
  }
  return sendErr(
    req,
    res,
    500,
    "INTERNAL_ERROR",
    "Unable to process the request at this time.",
  );
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const areq = req as AuthenticatedRequest;
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : undefined;
  const cookieToken = !bearerToken
    ? parseCookieHeader(req.headers.cookie, SESSION_COOKIE_NAME)
    : undefined;

  if (!bearerToken && cookieToken) {
    const csrfOk = isValidCookieCsrfRequest({
      method: req.method,
      requestedWith:
        typeof req.headers["x-requested-with"] === "string"
          ? req.headers["x-requested-with"]
          : undefined,
      origin:
        typeof req.headers.origin === "string" ? req.headers.origin : undefined,
      host: typeof req.headers.host === "string" ? req.headers.host : undefined,
      forwardedHost:
        typeof req.headers["x-forwarded-host"] === "string"
          ? req.headers["x-forwarded-host"]
          : undefined,
    });
    if (!csrfOk) {
      return sendErr(
        areq,
        res,
        403,
        "ACCESS_DENIED",
        "Cross-site state-changing request rejected.",
      );
    }
  }

  const token = bearerToken || cookieToken;
  const user = authService.verifySession(token);
  if (!user) {
    return sendErr(
      areq,
      res,
      401,
      "AUTH_REQUIRED",
      "Authentication required. Please sign in.",
    );
  }
  areq.user = user;
  areq.token = token;
  next();
}

function requireNfcCompanionOrAuth(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const areq = req as AuthenticatedRequest;
  const bridgeHeader =
    typeof req.headers["x-nfc-bridge-token"] === "string"
      ? req.headers["x-nfc-bridge-token"].trim()
      : undefined;
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : undefined;

  const candidateBridge = bridgeHeader || bearerToken;
  if (candidateBridge) {
    const bridgeUser =
      authService.verifyNfcCompanionBridgeToken(candidateBridge);
    if (bridgeUser) {
      areq.user = bridgeUser;
      areq.token = candidateBridge;
      return next();
    }
  }

  return requireAuth(req, res, () => {
    if (!areq.user || !areq.user.permissions.includes("attendance.scan")) {
      return sendErr(
        areq,
        res,
        403,
        "ACCESS_DENIED",
        "Attendance scanning permission is required for NFC companion access.",
      );
    }
    next();
  });
}

function normalizeMachineScanPayload(rawBody: unknown) {
  const body = (
    rawBody && typeof rawBody === "object" ? rawBody : {}
  ) as Record<string, unknown>;

  const rawUid =
    body.cardUid ??
    body.card_uid ??
    body.uid ??
    body.tagUid ??
    body.tag_uid ??
    body.rfid ??
    body.code;

  const rawToken =
    body.tokenValue ??
    body.token_value ??
    body.token ??
    body.qrToken ??
    body.qr_token;

  const cleanedUid =
    typeof rawUid === "string" || typeof rawUid === "number"
      ? String(rawUid)
          .replace(/[:\-\s]/g, "")
          .trim()
          .toUpperCase()
      : undefined;

  const cleanedToken =
    typeof rawToken === "string" || typeof rawToken === "number"
      ? String(rawToken).trim()
      : undefined;

  const rawEvent = String(
    body.eventType ?? body.event_type ?? body.direction ?? "AUTO",
  )
    .trim()
    .toUpperCase();
  const eventType: "ENTRY" | "EXIT" | "AUTO" =
    rawEvent === "ENTRY" || rawEvent === "IN"
      ? "ENTRY"
      : rawEvent === "EXIT" || rawEvent === "OUT"
        ? "EXIT"
        : "AUTO";

  const rawMethod = String(
    body.scanMethod ?? body.scan_method ?? body.source ?? "",
  )
    .trim()
    .toUpperCase();
  const scanMethod: "QR" | "NFC" | "MANUAL" | undefined =
    rawMethod === "NFC" ||
    rawMethod === "RFID" ||
    rawMethod === "MACHINE" ||
    cleanedUid
      ? "NFC"
      : rawMethod === "QR"
        ? "QR"
        : rawMethod === "MANUAL"
          ? "MANUAL"
          : undefined;

  const deviceReference =
    typeof (
      body.deviceReference ??
      body.device_reference ??
      body.device ??
      body.readerId
    ) === "string"
      ? String(
          body.deviceReference ??
            body.device_reference ??
            body.device ??
            body.readerId,
        )
          .trim()
          .slice(0, 120)
      : cleanedUid
        ? "Hardware NFC/RFID Reader"
        : undefined;

  return {
    tokenValue: cleanedToken || undefined,
    cardUid: cleanedUid || undefined,
    eventType,
    scanMethod,
    deviceReference,
  };
}

function requirePermission(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction) => {
    const areq = req as AuthenticatedRequest;
    if (!areq.user) {
      return sendErr(
        areq,
        res,
        401,
        "AUTH_REQUIRED",
        "Authentication required.",
      );
    }
    if (!areq.user.permissions.includes(permission)) {
      return sendErr(
        areq,
        res,
        403,
        "ACCESS_DENIED",
        `Your account does not have permission for this operation.`,
      );
    }
    next();
  };
}

function requireAnyPermission(permissions: Permission[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const areq = req as AuthenticatedRequest;
    if (!areq.user) {
      return sendErr(
        areq,
        res,
        401,
        "AUTH_REQUIRED",
        "Authentication required.",
      );
    }
    if (!permissions.some((p) => areq.user!.permissions.includes(p))) {
      return sendErr(
        areq,
        res,
        403,
        "ACCESS_DENIED",
        `Your account does not have permission for this operation.`,
      );
    }
    next();
  };
}

function requireStudent(req: Request, res: Response, next: NextFunction) {
  const areq = req as AuthenticatedRequest;
  if (!areq.user) {
    return sendErr(areq, res, 401, "AUTH_REQUIRED", "Authentication required.");
  }
  if (areq.user.role !== "STUDENT" || !areq.user.studentId) {
    return sendErr(
      areq,
      res,
      403,
      "ACCESS_DENIED",
      "This endpoint is restricted to authenticated students.",
    );
  }
  next();
}

function requireSuperAdmin(req: Request, res: Response, next: NextFunction) {
  const areq = req as AuthenticatedRequest;
  if (!areq.user) {
    return sendErr(areq, res, 401, "AUTH_REQUIRED", "Authentication required.");
  }
  if (areq.user.role !== "SUPER_ADMIN") {
    return sendErr(
      areq,
      res,
      403,
      "ACCESS_DENIED",
      "This action is restricted to Super Administrator only.",
    );
  }
  next();
}

export function createApiRouter() {
  const router = express.Router();

  // Attach unique requestId to every API request
  router.use((req, _res, next) => {
    (req as AuthenticatedRequest).requestId =
      `req-${crypto.randomBytes(6).toString("hex")}`;
    next();
  });

  // ======================= PUBLIC HEALTH & INSTITUTIONAL WEBSITE =======================
  router.get("/system/health", (req, res) => {
    const areq = req as AuthenticatedRequest;
    sendOk(areq, res, "MMS Backend operational", {
      status: "healthy",
      timezone: "Asia/Dhaka",
      currency: "BDT",
      storageAdapter: mmsRepository.load().systemSettings.googleIntegrationMode,
    });
  });

  router.get("/public/website", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      await mmsRepository.ensureHydrated({ allowDuringTestingMode: true });
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      const payload = mmsService.getPublicWebsiteData();
      sendOk(areq, res, "Public institutional website data retrieved", payload);
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  const inquiryRateMap = new Map<string, number[]>();
  const INQUIRY_WINDOW_MS = 15 * 60 * 1000;
  const INQUIRY_MAX_PER_WINDOW = 10;

  const publicInquirySchema = z.object({
    studentName: z
      .string()
      .trim()
      .min(2, "Enter student name (at least 2 characters)")
      .max(100),
    studentClass: z
      .string()
      .trim()
      .min(1, "Select or enter student class")
      .max(60),
    phone: z.string().trim().min(10, "Enter a valid mobile number").max(24),
    courseInterest: z.string().trim().max(140).optional().or(z.literal("")),
    batchInterest: z.string().trim().max(140).optional().or(z.literal("")),
    message: z.string().trim().max(600).optional().or(z.literal("")),
    companyTrap: z.string().max(120).optional().or(z.literal("")),
  });

  router.post("/public/inquiries", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      const forwarded = String(req.headers["x-forwarded-for"] || "")
        .split(",")[0]
        .trim();
      const ipKey = forwarded || req.ip || "unknown";
      const nowMs = Date.now();
      const recent = (inquiryRateMap.get(ipKey) || []).filter(
        (ts) => nowMs - ts < INQUIRY_WINDOW_MS,
      );
      if (recent.length >= INQUIRY_MAX_PER_WINDOW) {
        return sendErr(
          areq,
          res,
          429,
          "RATE_LIMITED",
          "Too many inquiries submitted recently. Please call our helpline directly or try again shortly.",
        );
      }
      if (inquiryRateMap.size > 500) {
        inquiryRateMap.clear();
      }
      recent.push(nowMs);
      inquiryRateMap.set(ipKey, recent);

      const parsed = publicInquirySchema.parse(req.body || {});
      const inquiry = await mmsService.submitPublicInquiry({
        studentName: parsed.studentName,
        studentClass: parsed.studentClass,
        phone: parsed.phone,
        courseInterest: parsed.courseInterest || undefined,
        batchInterest: parsed.batchInterest || undefined,
        message: parsed.message || undefined,
        companyTrap: parsed.companyTrap || undefined,
      });

      sendOk(
        areq,
        res,
        "Admission inquiry submitted successfully. Our admissions team will contact you shortly.",
        {
          inquiryId: inquiry.inquiryId,
          studentName: inquiry.studentName,
          createdAt: inquiry.createdAt,
        },
        201,
      );
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  const quizRateMap = new Map<string, number[]>();
  const QUIZ_WINDOW_MS = 10 * 60 * 1000;
  const QUIZ_MAX_PER_WINDOW = 20;

  router.get("/public/quiz/leaderboard", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      await mmsRepository.ensureHydrated({ allowDuringTestingMode: true });
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      const subjectParam = String(req.query.subject || "ALL")
        .trim()
        .toUpperCase();
      const subjectFilter = VALID_QUIZ_SUBJECT_IDS.has(subjectParam)
        ? subjectParam
        : "ALL";
      const db = mmsRepository.loadLive();
      const all = Array.isArray(db.quizLeaderboard) ? db.quizLeaderboard : [];
      const filtered =
        subjectFilter === "ALL"
          ? all
          : all.filter((e) => e.subject === subjectFilter);
      const sorted = sortQuizLeaderboard(filtered).slice(0, 30);
      sendOk(areq, res, "Quiz leaderboard retrieved", {
        subject: subjectFilter,
        entries: sorted,
        totalPlayers: all.length,
      });
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  const quizSubmitSchema = z.object({
    playerName: z.string().trim().min(2).max(40),
    className: z.string().trim().max(30).optional().or(z.literal("")),
    subject: z.string().trim().toUpperCase(),
    score: z.number().int().min(0).max(3600),
    correctCount: z.number().int().min(0).max(20),
    totalQuestions: z.number().int().min(1).max(20),
    maxStreak: z.number().int().min(0).max(20).optional().default(0),
  });

  router.post("/public/quiz/leaderboard", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      const forwarded = String(req.headers["x-forwarded-for"] || "")
        .split(",")[0]
        .trim();
      const ipKey = forwarded || req.ip || "unknown";
      const nowMs = Date.now();
      const recent = (quizRateMap.get(ipKey) || []).filter(
        (ts) => nowMs - ts < QUIZ_WINDOW_MS,
      );
      if (recent.length >= QUIZ_MAX_PER_WINDOW) {
        return sendErr(
          areq,
          res,
          429,
          "RATE_LIMITED",
          "Too many quiz scores submitted right now. Please try again in a few minutes.",
        );
      }
      if (quizRateMap.size > 500) quizRateMap.clear();
      recent.push(nowMs);
      quizRateMap.set(ipKey, recent);

      const parsed = quizSubmitSchema.parse(req.body || {});
      const validated = validateLeaderboardSubmission(parsed);
      if (!validated.valid) {
        return sendErr(areq, res, 400, "VALIDATION_ERROR", validated.error);
      }

      const result = await mmsRepository.withWriteLock((db) => {
        if (!Array.isArray(db.quizLeaderboard)) db.quizLeaderboard = [];
        const entry: QuizLeaderboardEntry = {
          entryId: `QZ-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
          ...validated.sanitized,
          createdAt: new Date().toISOString(),
        };
        db.quizLeaderboard.push(entry);
        const sortedAll = sortQuizLeaderboard(db.quizLeaderboard);
        db.quizLeaderboard = sortedAll.slice(0, 150);
        const rank =
          db.quizLeaderboard.findIndex((e) => e.entryId === entry.entryId) + 1;
        return {
          entry,
          rank: rank > 0 ? rank : db.quizLeaderboard.length,
          entries: db.quizLeaderboard.slice(0, 30),
          totalPlayers: db.quizLeaderboard.length,
        };
      });

      sendOk(areq, res, "Quiz score recorded on the leaderboard!", result, 201);
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  const visitRateMap = new Map<string, number[]>();
  const VISIT_WINDOW_MS = 15 * 60 * 1000;
  const VISIT_MAX_PER_WINDOW = 30;

  router.get("/public/visits", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      await mmsRepository.ensureHydrated({ allowDuringTestingMode: true });
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      const db = mmsRepository.loadLive();
      const uniqueVisits = Array.isArray(db.publicVisitorHashes)
        ? db.publicVisitorHashes.length
        : 0;
      sendOk(areq, res, "Public unique visit count retrieved", {
        uniqueVisits,
      });
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  const trackVisitSchema = z.object({
    visitorId: z.string().trim().min(8).max(80),
    sourcePath: z.string().trim().max(120).optional().default("/"),
  });

  router.post("/public/visits/track", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      const forwarded = String(req.headers["x-forwarded-for"] || "")
        .split(",")[0]
        .trim();
      const ipKey = forwarded || req.ip || "unknown";
      const nowMs = Date.now();
      const recent = (visitRateMap.get(ipKey) || []).filter(
        (ts) => nowMs - ts < VISIT_WINDOW_MS,
      );
      if (recent.length >= VISIT_MAX_PER_WINDOW) {
        const db = mmsRepository.loadLive();
        return sendOk(areq, res, "Visit count retrieved", {
          uniqueVisits: Array.isArray(db.publicVisitorHashes)
            ? db.publicVisitorHashes.length
            : 0,
          isNewVisitor: false,
          counted: false,
        });
      }
      if (visitRateMap.size > 800) visitRateMap.clear();
      recent.push(nowMs);
      visitRateMap.set(ipKey, recent);

      const parsed = trackVisitSchema.parse(req.body || {});
      const token = normalizeVisitorToken(parsed.visitorId);
      if (!token) {
        return sendErr(
          areq,
          res,
          400,
          "VALIDATION_ERROR",
          "Invalid visitor token format.",
        );
      }

      const visitorHash = crypto
        .createHash("sha256")
        .update(`mentorium-public-visit:${token}`)
        .digest("hex")
        .slice(0, 32);

      const result = await mmsRepository.withWriteLock((db) => {
        if (!Array.isArray(db.publicVisitorHashes)) db.publicVisitorHashes = [];
        return recordUniquePublicVisitorHash(
          db.publicVisitorHashes,
          visitorHash,
          parsed.sourcePath,
        );
      });

      sendOk(areq, res, "Public website visit tracked", result);
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  // ======================= PUBLIC EXAM & PREPARATION HUB =======================
  const examTrackEnum = z.enum(["class68", "ssc", "hsc", "admission"]);

  const examRegisterSchema = z.object({
    fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(80),
    identifier: z.string().trim().min(10, "Enter a valid 11-digit mobile number").max(24),
    password: z.string().min(6, "Password must be at least 6 characters").max(72),
    targetTrack: examTrackEnum.default("ssc"),
    institutionName: z.string().trim().max(100).optional(),
  });

  const examLoginSchema = z.object({
    identifier: z.string().trim().min(10, "Enter a valid 11-digit mobile number").max(24),
    password: z.string().min(1).max(72),
  });

  const examAttemptSchema = z.object({
    mode: z.enum(["model", "custom", "mistakes", "chapter-drill"]),
    modelTestId: z.string().trim().max(64).optional(),
    titleBn: z.string().trim().min(1).max(120),
    titleEn: z.string().trim().min(1).max(120),
    track: z.enum(["class68", "ssc", "hsc", "admission", "all"]),
    negativeMarking: z.union([z.literal(0), z.literal(0.25), z.literal(0.5)]),
    questionIds: z.array(z.string().trim().min(1).max(40)).min(1).max(80),
    answers: z.record(z.string(), z.number().int().min(0).max(3)),
    durationSeconds: z.coerce.number().int().min(1).max(14400),
  });

  const extractExamProfile = (req: Request) => {
    const authHeader = req.headers.authorization;
    const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!bearer) return null;
    return examHubService.verifyExamToken(bearer);
  };

  router.post("/public/exam/register", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      await mmsRepository.ensureHydrated({ allowDuringTestingMode: true });
      const parsed = examRegisterSchema.parse(req.body || {});
      const result = await examHubService.registerLearner({
        fullName: parsed.fullName,
        identifier: parsed.identifier,
        password: parsed.password,
        targetTrack: parsed.targetTrack,
        institutionName: parsed.institutionName,
      });
      sendOk(areq, res, "Exam Hub account created", result, 201);
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  router.post("/public/exam/login", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      await mmsRepository.ensureHydrated({ allowDuringTestingMode: true });
      const parsed = examLoginSchema.parse(req.body || {});
      const result = await examHubService.loginLearner({
        identifier: parsed.identifier,
        password: parsed.password,
      });
      sendOk(areq, res, "Signed in to Exam Hub", result);
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  router.get("/public/exam/me", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      await mmsRepository.ensureHydrated({ allowDuringTestingMode: true });
      const profile = extractExamProfile(req);
      if (!profile) {
        return sendErr(
          areq,
          res,
          401,
          "AUTH_REQUIRED",
          "Please sign in to access your Exam Hub profile.",
        );
      }
      sendOk(areq, res, "Exam Hub profile retrieved", { profile });
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  router.patch("/public/exam/profile", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      await mmsRepository.ensureHydrated({ allowDuringTestingMode: true });
      const profile = extractExamProfile(req);
      if (!profile) {
        return sendErr(areq, res, 401, "AUTH_REQUIRED", "Sign in required.");
      }
      const parsed = z
        .object({
          targetTrack: examTrackEnum.optional(),
          institutionName: z.string().trim().max(100).optional(),
          fullName: z.string().trim().min(2).max(80).optional(),
        })
        .parse(req.body || {});
      const updated = await examHubService.updateProfile(profile.accountId, parsed);
      sendOk(areq, res, "Profile updated", { profile: updated });
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  router.post("/public/exam/attempts", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      await mmsRepository.ensureHydrated({ allowDuringTestingMode: true });
      const profile = extractExamProfile(req);
      if (!profile) {
        return sendErr(
          areq,
          res,
          401,
          "AUTH_REQUIRED",
          "Sign in to save your exam attempt and update your leaderboard rank.",
        );
      }
      const parsed = examAttemptSchema.parse(req.body || {});
      const result = await examHubService.submitAttempt(profile.accountId, {
        mode: parsed.mode,
        modelTestId: parsed.modelTestId,
        titleBn: parsed.titleBn,
        titleEn: parsed.titleEn,
        track: parsed.track,
        negativeMarking: parsed.negativeMarking,
        questionIds: parsed.questionIds,
        answers: parsed.answers,
        durationSeconds: parsed.durationSeconds,
      });
      sendOk(areq, res, "Exam graded and saved", result, 201);
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  router.post("/public/exam/bookmarks/toggle", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      await mmsRepository.ensureHydrated({ allowDuringTestingMode: true });
      const profile = extractExamProfile(req);
      if (!profile) {
        return sendErr(areq, res, 401, "AUTH_REQUIRED", "Sign in to bookmark questions.");
      }
      const parsed = z.object({ questionId: z.string().trim().min(1).max(40) }).parse(req.body || {});
      const result = await examHubService.toggleBookmark(profile.accountId, parsed.questionId);
      sendOk(areq, res, "Bookmark updated", result);
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  router.get("/public/exam/leaderboard", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      await mmsRepository.ensureHydrated({ allowDuringTestingMode: true });
      const rawTrack = String(req.query.track || "all").trim();
      const validTrack =
        rawTrack === "class68" ||
        rawTrack === "ssc" ||
        rawTrack === "hsc" ||
        rawTrack === "admission"
          ? rawTrack
          : "all";
      const result = examHubService.getLeaderboard(validTrack);
      sendOk(areq, res, "Exam leaderboard retrieved", result);
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  router.get("/auth/bootstrap-status", (req, res) => {
    const areq = req as AuthenticatedRequest;
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : undefined;
    const cookieToken = !bearerToken
      ? parseCookieHeader(req.headers.cookie, SESSION_COOKIE_NAME)
      : undefined;
    const activeUser = authService.verifySession(bearerToken || cookieToken);
    sendOk(areq, res, "Bootstrap status retrieved", {
      ...authService.getBootstrapStatus(),
      user: activeUser,
    });
  });

  const bootstrapSchema = z.object({
    fullName: z
      .string()
      .min(2, "Full name must be at least 2 characters")
      .max(120),
    email: z.string().email("Enter a valid email address"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128),
  });

  router.post("/auth/bootstrap", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      const parsed = bootstrapSchema.parse(req.body);
      const result = await authService.bootstrapSuperAdmin({
        ...parsed,
        requestId: areq.requestId,
      });
      setSessionCookie(req, res, result.token);
      sendOk(
        areq,
        res,
        "Super Administrator account created and signed in.",
        result,
        201,
      );
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  const loginSchema = z.object({
    email: z.string().email("Valid email required"),
    password: z.string().min(1, "Password is required"),
  });

  router.post("/auth/login", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      const parsed = loginSchema.parse(req.body);
      const result = await authService.login({
        email: parsed.email,
        password: parsed.password,
        ip: req.ip || "unknown",
        requestId: areq.requestId,
      });
      setSessionCookie(req, res, result.token);
      sendOk(areq, res, "Signed in successfully", result);
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  const studentLoginSchema = z.object({
    studentId: z.string().trim().min(3, "Student ID is required").max(32),
    password: z.string().min(1, "Password is required").max(128),
  });

  router.post("/auth/student-login", async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      const parsed = studentLoginSchema.parse(req.body);
      const result = await authService.loginStudent({
        studentId: parsed.studentId,
        password: parsed.password,
        ip: req.ip || "unknown",
        requestId: areq.requestId,
      });
      setSessionCookie(req, res, result.token);
      sendOk(areq, res, "Signed in to Student Portal successfully", result);
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  router.post("/auth/logout", requireAuth, (req, res) => {
    const areq = req as AuthenticatedRequest;
    authService.logout(areq.token);
    clearSessionCookie(req, res);
    sendOk(areq, res, "Signed out successfully", { loggedOut: true });
  });

  router.get("/auth/me", requireAuth, (req, res) => {
    const areq = req as AuthenticatedRequest;
    sendOk(areq, res, "Authenticated user profile", { user: areq.user });
  });

  router.patch("/auth/language", requireAuth, async (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      const { language } = z
        .object({ language: z.enum(["en", "bn"]) })
        .parse(req.body);
      const user = await authService.updateLanguage(
        areq.user!.userId,
        language,
      );
      sendOk(areq, res, "Language preference saved", { user });
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  // ======================= DASHBOARD =======================
  router.get(
    "/reports/dashboard",
    requireAuth,
    requireAnyPermission([
      "dashboard.view",
      "reports.academic",
      "reports.financial",
      "reports.attendance",
    ]),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const summary = mmsService.getDashboard(areq.user!);
        sendOk(areq, res, "Dashboard data retrieved", summary);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  // ======================= STUDENTS =======================
  router.get(
    "/students",
    requireAuth,
    requirePermission("students.read"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      const list = mmsService.listStudents(areq.user!, {
        search: String(req.query.search || ""),
        className: String(req.query.className || "ALL"),
        batchId: String(req.query.batchId || "ALL"),
        status: String(req.query.status || "ALL"),
      });
      sendOk(areq, res, "Students listed", { students: list });
    },
  );

  router.get(
    "/students/:id",
    requireAuth,
    requirePermission("students.read"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const detail = mmsService.getStudentDetail(
          areq.user!,
          String(req.params.id),
        );
        sendOk(areq, res, "Student profile retrieved", detail);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/students",
    requireAuth,
    requirePermission("students.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = createStudentPayloadSchema.parse(req.body);
        const created = await mmsService.createStudent(
          areq.user!,
          normalizeNewStudentInput(parsed),
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Student ${created.student.studentId} registered successfully.`,
          created,
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.get(
    "/students/:id/portal-account",
    requireAuth,
    requirePermission("students.read"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      const summary = authService.getStudentPortalAccountSummary(
        String(req.params.id),
      );
      sendOk(areq, res, "Student portal account status retrieved", {
        account: summary,
      });
    },
  );

  router.post(
    "/students/:id/portal-password",
    requireAuth,
    requirePermission("students.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            password: z
              .string()
              .trim()
              .min(6, "Password must be at least 6 characters")
              .max(64)
              .optional()
              .or(z.literal("")),
            autoGenerate: z.boolean().optional().default(false),
            status: z.enum(["Active", "Disabled"]).optional(),
          })
          .parse(req.body || {});
        const result = await authService.setStudentPortalPassword(
          areq.user!,
          String(req.params.id),
          {
            password: parsed.password || undefined,
            autoGenerate: parsed.autoGenerate,
            status: parsed.status,
          },
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          result.issuedPassword
            ? `Portal password updated for ${req.params.id}.`
            : `Portal access status updated for ${req.params.id}.`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/students/:id",
    requireAuth,
    requirePermission("students.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = updateStudentPayloadSchema.parse(req.body);
        const hasOverrideField = Object.prototype.hasOwnProperty.call(
          req.body || {},
          "monthlyFeeOverride",
        );
        const { monthlyFeeOverride, ...restParsed } = parsed;
        const patch: Partial<
          Omit<Student, "internalId" | "studentId" | "createdAt">
        > = {
          ...restParsed,
          ...(hasOverrideField
            ? {
                monthlyFeeOverride:
                  monthlyFeeOverride === null ? undefined : monthlyFeeOverride,
              }
            : {}),
        };
        const updated = await mmsService.updateStudent(
          areq.user!,
          String(req.params.id),
          patch,
          areq.requestId,
        );
        sendOk(areq, res, "Student profile updated", { student: updated });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/students/:id/status",
    requireAuth,
    requirePermission("students.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { status } = z
          .object({
            status: z.enum([
              "Active",
              "Inactive",
              "Suspended",
              "Completed",
              "Withdrawn",
            ]),
          })
          .parse(req.body);
        const updated = await mmsService.updateStudentStatus(
          areq.user!,
          String(req.params.id),
          status,
          areq.requestId,
        );
        sendOk(areq, res, "Student status updated", { student: updated });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  // ======================= TEACHERS & STAFF =======================
  router.get(
    "/teachers",
    requireAuth,
    requirePermission("teachers.read"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      sendOk(
        areq,
        res,
        "Teachers and staff retrieved",
        mmsService.listTeachersAndStaff(),
      );
    },
  );

  router.get(
    "/teachers/:id",
    requireAuth,
    requirePermission("teachers.read"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const detail = mmsService.getTeacherDetail(
          areq.user!,
          String(req.params.id),
        );
        sendOk(areq, res, "Teacher profile retrieved", detail);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  const createTeacherSchema = z.object({
    fullName: z.string().min(2),
    dateOfBirth: z.string().optional(),
    phone: z.string().min(8),
    whatsapp: z.string().min(8),
    email: z.string().email().optional().or(z.literal("")),
    address: z.string().optional(),
    qualification: z.string().min(2),
    specialization: z.string().min(2),
    subjectIds: z.array(z.string()).default([]),
    courseIds: z.array(z.string()).default([]),
    batchIds: z.array(z.string()).default([]),
    joiningDate: z.string().min(8),
    status: z
      .enum(["Active", "Inactive", "Suspended", "Resigned", "Archived"])
      .default("Active"),
    compensationCategory: z.enum(["FIXED_SALARY", "REVENUE_SHARING"]),
    fixedSalary: z.coerce.number().min(0).default(0),
    revenueSharePercent: z.coerce.number().default(66),
    mentoriumSharePercent: z.coerce.number().default(33),
    charitySharePercent: z.coerce.number().default(1),
    effectiveDate: z.string().min(8),
    remarks: z.string().optional(),
  });

  const updateTeacherSchema = createTeacherSchema.partial();

  router.post(
    "/teachers",
    requireAuth,
    requirePermission("teachers.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = createTeacherSchema.parse(req.body);
        const created = await mmsService.createTeacher(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Teacher ${created.teacher.teacherId} registered successfully.`,
          created,
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/teachers/:id",
    requireAuth,
    requirePermission("teachers.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = updateTeacherSchema.parse(req.body);
        const updated = await mmsService.updateTeacher(
          areq.user!,
          String(req.params.id),
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "Teacher profile updated successfully", {
          teacher: updated,
        });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/teachers/:id/status",
    requireAuth,
    requirePermission("teachers.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { status } = z
          .object({
            status: z.enum([
              "Active",
              "Inactive",
              "Suspended",
              "Resigned",
              "Archived",
            ]),
          })
          .parse(req.body);
        const updated = await mmsService.updateTeacherStatus(
          areq.user!,
          String(req.params.id),
          status,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Teacher ${updated.teacherId} status updated to ${updated.status}`,
          { teacher: updated },
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  const createStaffSchema = z.object({
    fullName: z.string().min(2),
    phone: z.string().min(8),
    designation: z.string().min(2),
    joiningDate: z.string().min(8),
    status: z
      .enum(["Active", "Inactive", "Suspended", "Resigned"])
      .default("Active"),
    monthlySalary: z.coerce.number().min(0).default(0),
    attendanceEligible: z.boolean().default(true),
  });

  router.post(
    "/staff",
    requireAuth,
    requirePermission("staff.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = createStaffSchema.parse(req.body);
        const created = await mmsService.createStaff(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Staff ${created.staff.staffId} registered successfully.`,
          created,
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/staff/:id/status",
    requireAuth,
    requirePermission("staff.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { status } = z
          .object({
            status: z.enum(["Active", "Inactive", "Suspended", "Resigned"]),
          })
          .parse(req.body);
        const updated = await mmsService.updateStaffStatus(
          areq.user!,
          String(req.params.id),
          status,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Staff ${updated.staffId} status updated to ${updated.status}`,
          { staff: updated },
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/teachers/salary-payment",
    requireAuth,
    requirePermission("finance.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            teacherId: z.string().min(1),
            period: z.string().regex(/^\d{4}-\d{2}$/),
            amount: z.coerce.number().positive(),
            paymentMethod: z
              .enum([
                "Cash",
                "Bank Transfer",
                "Mobile Financial Services",
                "Other",
              ])
              .optional(),
            referenceNo: z.string().optional(),
          })
          .parse(req.body);
        const record = await mmsService.recordTeacherSalaryPayment(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Teacher salary payment recorded (${record.receiptNumber}).`,
          { salary: record },
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  // ======================= ACADEMICS =======================
  router.get(
    "/academics",
    requireAuth,
    requirePermission("academics.read"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      sendOk(
        areq,
        res,
        "Academic structures retrieved",
        mmsService.getAcademics(areq.user!),
      );
    },
  );

  const courseSchema = z.object({
    name: z.string().min(2),
    category: z.string().min(2),
    academicLevel: z.string().min(2),
    defaultFee: z.coerce.number().min(0),
    subjectIds: z.array(z.string()).default([]),
    teacherIds: z.array(z.string()).default([]),
    description: z.string().optional(),
    status: z.enum(["Active", "Inactive"]).default("Active"),
  });

  router.post(
    "/courses",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = courseSchema.parse(req.body);
        const course = await mmsService.createCourse(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "Course created successfully", { course }, 201);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/courses/:id",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = courseSchema.partial().parse(req.body);
        const course = await mmsService.updateCourse(
          areq.user!,
          String(req.params.id),
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "Course updated successfully", { course });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/courses/:id",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.deleteCourse(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(areq, res, "Course deleted successfully", result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/courses/:id/teachers",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { teacherId } = z
          .object({ teacherId: z.string().min(1) })
          .parse(req.body);
        const course = await mmsService.assignTeacherToCourse(
          areq.user!,
          String(req.params.id),
          teacherId,
          areq.requestId,
        );
        sendOk(areq, res, "Teacher assigned to course", { course });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/courses/:id/teachers/:teacherId",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const course = await mmsService.removeTeacherFromCourse(
          areq.user!,
          String(req.params.id),
          String(req.params.teacherId),
          areq.requestId,
        );
        sendOk(areq, res, "Teacher removed from course", { course });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  const subjectSchema = z.object({
    code: z.string().trim().min(2).max(16),
    name: z.string().trim().min(2),
    className: z.string().trim().max(60).optional(),
    category: z.string().trim().min(2),
    academicLevels: z.array(z.string()).optional(),
    courseIds: z.array(z.string()).default([]),
    defaultSubjectFee: z.coerce.number().min(0).default(800),
    status: z.enum(["Active", "Inactive"]).default("Active"),
  });

  router.post(
    "/subjects",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = subjectSchema.parse(req.body);
        const normalizedClass =
          parsed.className?.trim() ||
          parsed.academicLevels?.[0] ||
          "All Classes";
        const subject = await mmsService.createSubject(
          areq.user!,
          {
            ...parsed,
            className: normalizedClass,
            academicLevels:
              parsed.academicLevels && parsed.academicLevels.length > 0
                ? parsed.academicLevels
                : [normalizedClass],
          },
          areq.requestId,
        );
        sendOk(areq, res, "Subject created successfully", { subject }, 201);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/subjects/bulk",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            subjects: z.array(subjectSchema).min(1).max(50),
          })
          .parse(req.body);
        const normalized = parsed.subjects.map((item) => {
          const normalizedClass =
            item.className?.trim() || item.academicLevels?.[0] || "All Classes";
          return {
            ...item,
            className: normalizedClass,
            academicLevels:
              item.academicLevels && item.academicLevels.length > 0
                ? item.academicLevels
                : [normalizedClass],
          };
        });
        const result = await mmsService.createSubjectsBulk(
          areq.user!,
          normalized,
          areq.requestId,
        );
        const skippedText =
          result.skippedCodes.length > 0
            ? ` (${result.skippedCodes.length} duplicate skipped)`
            : "";
        sendOk(
          areq,
          res,
          `${result.created.length} subject${result.created.length === 1 ? "" : "s"} added${skippedText}`,
          result,
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/subjects/:id",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = subjectSchema.partial().parse(req.body);
        const patch = { ...parsed };
        if (
          parsed.className !== undefined &&
          parsed.academicLevels === undefined
        ) {
          const cls = parsed.className.trim() || "All Classes";
          patch.className = cls;
          patch.academicLevels = [cls];
        }
        const subject = await mmsService.updateSubject(
          areq.user!,
          String(req.params.id),
          patch,
          areq.requestId,
        );
        sendOk(areq, res, "Subject updated successfully", { subject });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/subjects/:id",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.deleteSubject(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(areq, res, "Subject deleted successfully", result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  const batchSubjectConfigSchema = z.object({
    subjectId: z.string().min(1),
    teacherId: z
      .string()
      .optional()
      .or(z.literal(""))
      .transform((v) => (v ? v : undefined)),
    monthlyFee: z.coerce.number().min(0).optional(),
  });

  const batchSchema = z.object({
    name: z.string().min(2),
    category: z.enum([
      "Regular Batch",
      "Specialized Batch",
      "Subject-Specific Batch",
      "Examination Preparation Batch",
      "Private Batch",
      "Custom Batch",
    ]),
    sessionId: z.string().default("SES-2026"),
    courseId: z.string().default(""),
    className: z.string().min(1),
    subjectIds: z.array(z.string()).default([]),
    subjectConfigs: z.array(batchSubjectConfigSchema).optional(),
    teacherIds: z.array(z.string()).default([]),
    schedule: z.string().min(2),
    startDate: z.string().min(8),
    endDate: z.string().optional(),
    feeType: z
      .enum([
        "FLAT_MONTHLY",
        "PER_SUBJECT",
        "BATCH_BASED",
        "COURSE_BASED",
        "CUSTOM",
        "ONE_TIME",
      ])
      .default("BATCH_BASED"),
    monthlyFee: z.coerce.number().min(0),
    visibility: z.enum(["PUBLIC", "PRIVATE"]).default("PUBLIC"),
    revenueSharingEnabled: z.boolean().default(true),
    revenueTeacherId: z.string().optional(),
    customRevenueShareEnabled: z.boolean().optional(),
    teacherSharePercent: z.coerce.number().min(0).max(100).optional(),
    mentoriumSharePercent: z.coerce.number().min(0).max(100).optional(),
    charitySharePercent: z.coerce.number().min(0).max(100).optional(),
    status: z.enum(["Active", "Inactive", "Completed"]).default("Active"),
  });

  const validateCustomBatchSplit = (data: {
    customRevenueShareEnabled?: boolean;
    teacherSharePercent?: number;
    mentoriumSharePercent?: number;
    charitySharePercent?: number;
  }) => {
    if (!data.customRevenueShareEnabled) return;
    const t = Number(data.teacherSharePercent);
    const m = Number(data.mentoriumSharePercent);
    const c = Number(data.charitySharePercent);
    if (!Number.isFinite(t) || !Number.isFinite(m) || !Number.isFinite(c)) {
      throw new z.ZodError([
        {
          code: "custom",
          path: ["teacherSharePercent"],
          message:
            "Provide valid Teacher %, Mentorium %, and Charity % when custom revenue sharing is enabled.",
        },
      ]);
    }
    if (Math.abs(t + m + c - 100) > 0.01) {
      throw new z.ZodError([
        {
          code: "custom",
          path: ["teacherSharePercent"],
          message: `Custom revenue share percentages must total exactly 100% (currently ${Math.round((t + m + c) * 100) / 100}%).`,
        },
      ]);
    }
  };

  router.post(
    "/batches",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = batchSchema.parse(req.body);
        validateCustomBatchSplit(parsed);
        const batch = await mmsService.createBatch(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "Batch created successfully", { batch }, 201);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/batches/:id",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = batchSchema.partial().parse(req.body);
        validateCustomBatchSplit(parsed);
        const batch = await mmsService.updateBatch(
          areq.user!,
          String(req.params.id),
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "Batch updated successfully", { batch });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/batches/:id",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.deleteBatch(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(areq, res, "Batch deleted successfully", result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/batches/:id/teachers",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            teacherId: z.string().min(1),
            setAsRevenueTeacher: z.boolean().optional().default(false),
          })
          .parse(req.body);
        const batch = await mmsService.assignTeacherToBatch(
          areq.user!,
          String(req.params.id),
          parsed.teacherId,
          parsed.setAsRevenueTeacher,
          areq.requestId,
        );
        sendOk(areq, res, "Teacher assigned to batch", { batch });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/batches/:id/teachers/:teacherId",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const batch = await mmsService.removeTeacherFromBatch(
          areq.user!,
          String(req.params.id),
          String(req.params.teacherId),
          areq.requestId,
        );
        sendOk(areq, res, "Teacher removed from batch", { batch });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  const enrollmentEntrySchema = z.object({
    studentId: z.string().min(1),
    enrollmentMode: z
      .enum(["COMPLETE_BATCH", "SUBJECT_WISE"])
      .default("COMPLETE_BATCH"),
    subjectIds: z.array(z.string()).optional(),
    customFeeAmount: z.union([z.coerce.number().min(0), z.null()]).optional(),
  });

  router.post(
    "/enrollments",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = enrollmentEntrySchema
          .extend({
            batchId: z.string().min(1),
            transferFromBatchId: z.string().optional(),
          })
          .parse(req.body);
        const enrollment = await mmsService.assignStudentToBatch(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          "Student batch enrollment updated",
          { enrollment },
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/enrollments/bulk",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            batchId: z.string().min(1),
            entries: z.array(enrollmentEntrySchema).min(1).max(100),
          })
          .parse(req.body);
        const result = await mmsService.bulkEnrollStudents(
          areq.user!,
          parsed,
          areq.requestId,
        );
        const skippedText =
          result.skippedStudentIds.length > 0
            ? ` (${result.skippedStudentIds.length} already enrolled skipped)`
            : "";
        sendOk(
          areq,
          res,
          `${result.enrolled.length} student${result.enrolled.length === 1 ? "" : "s"} enrolled successfully${skippedText}`,
          result,
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  // ======================= FINANCE & FEES =======================
  router.get(
    "/finance/overview",
    requireAuth,
    requirePermission("finance.read"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      sendOk(
        areq,
        res,
        "Financial records retrieved",
        mmsService.getFinanceOverview(),
      );
    },
  );

  const feeStructureSchema = z.object({
    name: z.string().min(2),
    feeType: z.enum([
      "FLAT_MONTHLY",
      "PER_SUBJECT",
      "BATCH_BASED",
      "COURSE_BASED",
      "CUSTOM",
      "ONE_TIME",
    ]),
    scope: z.enum(["STUDENT", "BATCH", "SUBJECT", "COURSE", "SESSION"]),
    targetId: z.string().optional(),
    amount: z.coerce.number().min(0),
    description: z.string().optional(),
    status: z.enum(["Active", "Inactive"]).default("Active"),
  });

  router.post(
    "/fee-structures",
    requireAuth,
    requirePermission("finance.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = feeStructureSchema.parse(req.body);
        const created = await mmsService.createFeeStructure(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          "Fee structure created",
          { feeStructure: created },
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/fee-structures/:id",
    requireAuth,
    requirePermission("finance.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = feeStructureSchema.partial().parse(req.body);
        const updated = await mmsService.updateFeeStructure(
          areq.user!,
          String(req.params.id),
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "Fee structure updated successfully", {
          feeStructure: updated,
        });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/fee-structures/:id",
    requireAuth,
    requirePermission("finance.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.deleteFeeStructure(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(areq, res, "Fee structure deleted successfully", result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/obligations/:id",
    requireAuth,
    requirePermission("finance.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            principalAmount: z.coerce.number().min(0),
            discountAmount: z.coerce.number().min(0).default(0),
            waiverAmount: z.coerce.number().min(0).default(0),
            reason: z
              .string()
              .min(3, "Please provide a brief adjustment reason"),
          })
          .parse(req.body);
        const updated = await mmsService.updateFeeObligation(
          areq.user!,
          String(req.params.id),
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Fee obligation ${updated.obligationId} updated successfully`,
          { obligation: updated },
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/obligations/:id",
    requireAuth,
    requireSuperAdmin,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const removed = await mmsService.deleteFeeObligation(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Fee obligation ${removed.deletedObligationId} deleted successfully.`,
          removed,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/obligations/delete-period",
    requireAuth,
    requireSuperAdmin,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            billingMonth: z.coerce.number().int().min(1).max(12),
            billingYear: z.coerce.number().int().min(2024).max(2035),
            includePaid: z.boolean().optional().default(false),
          })
          .parse(req.body);
        const result = await mmsService.deleteObligationsByPeriod(
          areq.user!,
          parsed,
          areq.requestId,
        );
        const skippedMsg =
          result.skippedPaidCount > 0
            ? ` (${result.skippedPaidCount} paid kept)`
            : "";
        sendOk(
          areq,
          res,
          `Deleted ${result.deletedCount} obligation${result.deletedCount === 1 ? "" : "s"}${skippedMsg}.`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/monthly-fees/generate",
    requireAuth,
    requirePermission("finance.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            billingMonth: z.coerce.number().int().min(1).max(12),
            billingYear: z.coerce.number().int().min(2024).max(2035),
          })
          .parse(req.body);
        const result = await mmsService.generateMonthlyObligations(
          areq.user!,
          parsed,
          areq.requestId,
        );
        const refreshMsg =
          result.refreshedCount > 0
            ? `, ${result.refreshedCount} unpaid updated`
            : "";
        sendOk(
          areq,
          res,
          `Generated ${result.createdCount} obligations${refreshMsg} (${result.skippedCount} existing skipped).`,
          result,
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/payments",
    requireAuth,
    requirePermission("payments.collect"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            obligationId: z.string().min(1),
            principalPaid: z.coerce.number().min(0),
            finePaid: z.coerce.number().min(0).default(0),
            paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            paymentMethod: z.enum([
              "Cash",
              "Bank Transfer",
              "Mobile Financial Services",
              "Other",
            ]),
            referenceNo: z.string().optional(),
            remarks: z.string().optional(),
            idempotencyKey: z.string().optional(),
          })
          .parse(req.body);
        const result = await mmsService.recordPayment(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Payment ${result.payment.paymentId} recorded successfully.`,
          result,
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/payments/:id/reverse",
    requireAuth,
    requirePermission("payments.reverse"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { reason } = z
          .object({ reason: z.string().min(3) })
          .parse(req.body);
        const result = await mmsService.reversePayment(
          areq.user!,
          String(req.params.id),
          reason,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          "Payment reversed with traceable audit entries.",
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/payments/:id",
    requireAuth,
    requireSuperAdmin,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.deletePayment(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Payment ${result.deletedPaymentId} deleted and obligation balance recalculated.`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/late-fines/calculate",
    requireAuth,
    requirePermission("fines.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            evaluationDate: z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/)
              .optional(),
          })
          .parse(req.body || {});
        const result = await mmsService.recalculateDailyFines(
          areq.user!,
          parsed.evaluationDate,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Daily fines evaluated (${result.newFineEntries} new, ${result.duplicatesPrevented} duplicate entries prevented).`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/payment-applications",
    requireAuth,
    requirePermission("applications.review"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            obligationId: z.string().min(1),
            referenceNumber: z.string().optional(),
            reason: z.string().min(3),
            submissionDate: z.string().optional(),
          })
          .parse(req.body);
        const result = await mmsService.submitPaymentApplication(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          "Delay application recorded. Fine remains provisional until approved.",
          result,
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/payment-applications/:id",
    requireAuth,
    requirePermission("applications.review"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            reviewStatus: z.enum([
              "Not Submitted",
              "Submitted",
              "Under Review",
              "Approved",
              "Rejected",
            ]),
            adminComments: z.string().optional(),
          })
          .parse(req.body);
        const result = await mmsService.reviewPaymentApplication(
          areq.user!,
          String(req.params.id),
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "Application status updated.", result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/payment-applications/:id",
    requireAuth,
    requireSuperAdmin,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.deletePaymentApplication(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Delay application ${result.deletedApplicationId} deleted.`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/fine-exemptions",
    requireAuth,
    requirePermission("exemptions.approve"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            obligationId: z.string().min(1),
            applicationId: z.string().optional(),
            decision: z.enum(["APPROVE_FULL", "APPROVE_PARTIAL", "REJECT"]),
            exemptionAmount: z.coerce.number().min(0).optional(),
            approvedPeriod: z.string().optional(),
            reason: z.string().min(3),
          })
          .parse(req.body);
        const result = await mmsService.decideFineExemption(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          "Fine exemption decision recorded and audited.",
          result,
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/fine-exemptions/:id",
    requireAuth,
    requireSuperAdmin,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.deleteFineExemption(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Fine exemption ${result.deletedExemptionId} deleted and fine recalculated.`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/settlements/:id/pay",
    requireAuth,
    requirePermission("settlements.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            amount: z.coerce.number().positive(),
            paymentMethod: z.enum([
              "Cash",
              "Bank Transfer",
              "Mobile Financial Services",
              "Other",
            ]),
            referenceNo: z.string().optional(),
            remarks: z.string().optional(),
          })
          .parse(req.body);
        const result = await mmsService.payTeacherSettlement(
          areq.user!,
          String(req.params.id),
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "Teacher settlement disbursement recorded.", {
          settlement: result,
        });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/teacher-payroll/generate",
    requireAuth,
    requirePermission("settlements.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            billingMonth: z.coerce.number().int().min(1).max(12),
            billingYear: z.coerce.number().int().min(2020).max(2100),
          })
          .parse(req.body);
        const result = await mmsService.generateMonthlyTeacherPayroll(
          areq.user!,
          parsed,
          areq.requestId,
        );
        const totalFixedReady =
          result.fixedSalaryCreated +
          result.fixedSalaryRefreshed +
          result.skippedFixedExisting;
        const totalRevReady =
          result.revenueSettlementCreated + result.revenueSettlementRefreshed;
        sendOk(
          areq,
          res,
          `Teacher payroll ready for ${result.period}: ${totalFixedReady} fixed-salary and ${totalRevReady} 66% revenue-share statement(s).`,
          result,
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/teacher-payroll/salaries/:id/pay",
    requireAuth,
    requirePermission("settlements.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            amount: z.coerce.number().positive(),
            paymentMethod: z.enum([
              "Cash",
              "Bank Transfer",
              "Mobile Financial Services",
              "Other",
            ]),
            referenceNo: z.string().optional(),
            remarks: z.string().optional(),
          })
          .parse(req.body);
        const salary = await mmsService.payTeacherSalaryById(
          areq.user!,
          String(req.params.id),
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "Teacher salary disbursement recorded.", { salary });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/teacher-payroll/salaries/:id",
    requireAuth,
    requireSuperAdmin,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.deleteTeacherSalary(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Teacher salary record ${result.deletedSalaryId} deleted.`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/settlements/:id",
    requireAuth,
    requireSuperAdmin,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.deleteTeacherSettlement(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Teacher settlement ${result.deletedSettlementId} deleted.`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/teacher-payroll/delete-period",
    requireAuth,
    requireSuperAdmin,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            billingMonth: z.coerce.number().int().min(1).max(12),
            billingYear: z.coerce.number().int().min(2020).max(2100),
            includePaid: z.boolean().optional(),
          })
          .parse(req.body);
        const result = await mmsService.deleteTeacherPayrollByPeriod(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Deleted ${result.deletedSalaries} fixed-salary and ${result.deletedSettlements} settlement record(s) for ${result.period}${result.skippedPaid > 0 ? ` (${result.skippedPaid} paid skipped)` : ""}.`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/charity/disburse",
    requireAuth,
    requirePermission("charity.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            amount: z.coerce.number().positive(),
            beneficiary: z.string().min(2),
            purpose: z.string().min(3),
            date: z.string().optional(),
          })
          .parse(req.body);
        const entry = await mmsService.recordCharityDisbursement(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "Charity disbursement recorded.", { entry }, 201);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  // ======================= INSTITUTIONAL EXPENSES =======================
  const expenseSchema = z.object({
    title: z
      .string()
      .trim()
      .min(2, "Expense title must be at least 2 characters")
      .max(160),
    category: z.enum([
      "Rent",
      "Utilities",
      "Internet",
      "Printing & Stationery",
      "Marketing",
      "Maintenance",
      "Staff Welfare",
      "Equipment",
      "Other",
    ]),
    amount: z.coerce
      .number()
      .finite()
      .positive("Amount must be greater than zero")
      .max(100_000_000),
    paidAmount: z.coerce
      .number()
      .finite()
      .min(0, "Paid amount cannot be negative")
      .max(100_000_000)
      .optional(),
    expenseDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format"),
    billingMonth: z.coerce.number().int().min(1).max(12),
    billingYear: z.coerce.number().int().min(2020).max(2040),
    paymentMethod: z.enum([
      "Cash",
      "Bank Transfer",
      "Mobile Financial Services",
      "Other",
    ]),
    paidTo: z.string().trim().max(120).optional().or(z.literal("")),
    referenceNo: z.string().trim().max(80).optional().or(z.literal("")),
    notes: z.string().trim().max(400).optional().or(z.literal("")),
  });

  const expenseDuePaymentSchema = z.object({
    amount: z.coerce
      .number()
      .finite()
      .positive("Payment amount must be greater than zero")
      .max(100_000_000),
    paymentDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format"),
    paymentMethod: z.enum([
      "Cash",
      "Bank Transfer",
      "Mobile Financial Services",
      "Other",
    ]),
    referenceNo: z.string().trim().max(80).optional().or(z.literal("")),
    notes: z.string().trim().max(400).optional().or(z.literal("")),
  });

  router.get(
    "/expenses",
    requireAuth,
    requireAnyPermission(["expenses.read", "finance.read"]),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      const billingMonth = req.query.billingMonth
        ? Number(req.query.billingMonth)
        : undefined;
      const billingYear = req.query.billingYear
        ? Number(req.query.billingYear)
        : undefined;
      const category =
        typeof req.query.category === "string" ? req.query.category : undefined;
      const expenses = mmsService.listExpenses({
        billingMonth: Number.isFinite(billingMonth) ? billingMonth : undefined,
        billingYear: Number.isFinite(billingYear) ? billingYear : undefined,
        category,
      });
      sendOk(areq, res, "Institutional expenses retrieved", { expenses });
    },
  );

  router.post(
    "/expenses",
    requireAuth,
    requireAnyPermission(["expenses.write", "finance.write"]),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = expenseSchema.parse(req.body);
        const expense = await mmsService.createExpense(
          areq.user!,
          {
            ...parsed,
            paidTo: parsed.paidTo || undefined,
            referenceNo: parsed.referenceNo || undefined,
            notes: parsed.notes || undefined,
          },
          areq.requestId,
        );
        const dueNote =
          expense.dueAmount && expense.dueAmount > 0
            ? ` (Paid ৳${expense.paidAmount ?? 0}, Due ৳${expense.dueAmount})`
            : "";
        sendOk(
          areq,
          res,
          `Expense "${expense.title}" recorded (৳${expense.amount})${dueNote}.`,
          { expense },
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/expenses/:id",
    requireAuth,
    requireAnyPermission(["expenses.write", "finance.write"]),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = expenseSchema.partial().parse(req.body);
        const expense = await mmsService.updateExpense(
          areq.user!,
          String(req.params.id),
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, `Expense "${expense.title}" updated.`, { expense });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/expenses/:id/payments",
    requireAuth,
    requireAnyPermission(["expenses.write", "finance.write"]),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = expenseDuePaymentSchema.parse(req.body);
        const result = await mmsService.recordExpenseDuePayment(
          areq.user!,
          String(req.params.id),
          {
            ...parsed,
            referenceNo: parsed.referenceNo || undefined,
            notes: parsed.notes || undefined,
          },
          areq.requestId,
        );
        const remaining = result.expense.dueAmount ?? 0;
        sendOk(
          areq,
          res,
          remaining <= 0
            ? `Due cleared! Paid ৳${result.appliedAmount} toward "${result.expense.title}".`
            : `Recorded ৳${result.appliedAmount} due payment for "${result.expense.title}". Remaining due: ৳${remaining}.`,
          result,
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/expenses/:id",
    requireAuth,
    requireAnyPermission(["expenses.write", "finance.write"]),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.deleteExpense(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(areq, res, `Expense "${result.title}" deleted.`, result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  // ======================= QR & NFC ATTENDANCE =======================
  router.get(
    "/attendance",
    requireAuth,
    requirePermission("attendance.read"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      const date =
        typeof req.query.date === "string" && req.query.date
          ? req.query.date
          : undefined;
      sendOk(
        areq,
        res,
        "Attendance records retrieved",
        mmsService.getAttendanceData(date),
      );
    },
  );

  const executeAttendanceScan = async (
    req: AuthenticatedRequest,
    res: Response,
  ) => {
    const areq = req;
    try {
      const normalized = normalizeMachineScanPayload(req.body);
      const parsed = z
        .object({
          tokenValue: z.string().trim().min(2).max(200).optional(),
          cardUid: z.string().trim().min(4).max(64).optional(),
          eventType: z.enum(["ENTRY", "EXIT", "AUTO"]).default("AUTO"),
          scanMethod: z.enum(["QR", "NFC", "MANUAL"]).optional(),
          deviceReference: z.string().trim().max(120).optional(),
        })
        .refine((v) => Boolean(v.tokenValue || v.cardUid), {
          message: "Provide either a QR token or an NFC card UID.",
        })
        .parse(normalized);

      const result = await mmsService.scanQrAttendance(
        areq.user!,
        parsed,
        areq.requestId,
      );
      const methodBadge = result.scanMethod === "NFC" ? "NFC Card" : "QR";
      const message = result.duplicateIgnored
        ? result.notice ||
          `${result.resolvedEventType} already recorded moments ago for ${result.session.personName}.`
        : `${result.resolvedEventType} recorded via ${methodBadge} for ${result.session.personName} (${result.session.personId}).`;
      sendOk(areq, res, message, result, result.duplicateIgnored ? 200 : 201);
    } catch (err) {
      handleError(areq, res, err);
    }
  };

  router.post(
    "/attendance/scan",
    requireNfcCompanionOrAuth,
    async (req, res) => {
      await executeAttendanceScan(req as AuthenticatedRequest, res);
    },
  );

  router.post("/nfc/scan", requireNfcCompanionOrAuth, async (req, res) => {
    await executeAttendanceScan(req as AuthenticatedRequest, res);
  });

  // ======================= NFC CARD & SAMSUNG S24 COMPANION BRIDGE =======================
  router.post(
    "/nfc/companion/session",
    requireAuth,
    requirePermission("attendance.scan"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      const issued = authService.issueNfcCompanionBridgeToken(areq.user!);
      sendOk(
        areq,
        res,
        "Scoped Mobile NFC Companion bridge session created (valid for 2 hours).",
        {
          bridgeToken: issued.bridgeToken,
          expiresAt: issued.expiresAt,
          companionPath: "/nfc-companion",
          operatorName: areq.user!.fullName,
          operatorRole: areq.user!.role,
        },
      );
    },
  );

  router.post(
    "/nfc/companion/heartbeat",
    requireNfcCompanionOrAuth,
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            deviceLabel: z.string().trim().max(80).optional(),
            webNfcReady: z.boolean().optional(),
          })
          .parse(req.body || {});
        const status = mmsService.recordNfcCompanionHeartbeat(
          areq.user!,
          parsed,
        );
        sendOk(areq, res, "Companion heartbeat recorded", {
          ...status,
          operatorName: areq.user!.fullName,
          operatorRole: areq.user!.role,
        });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.get("/nfc/companion/status", requireNfcCompanionOrAuth, (req, res) => {
    const areq = req as AuthenticatedRequest;
    const status = mmsService.getNfcCompanionStatus();
    sendOk(areq, res, "NFC companion status retrieved", {
      ...status,
      operatorName: areq.user!.fullName,
      operatorRole: areq.user!.role,
    });
  });

  router.get("/nfc/cards", requireNfcCompanionOrAuth, (req, res) => {
    const areq = req as AuthenticatedRequest;
    const personId =
      typeof req.query.personId === "string" && req.query.personId.trim()
        ? req.query.personId.trim()
        : undefined;
    const cards = mmsService.listNfcCards(personId);
    sendOk(areq, res, "NFC card bindings retrieved", {
      cards,
      activeCard: personId
        ? cards.find((c) => c.status === "Active") || null
        : undefined,
    });
  });

  router.post(
    "/nfc/cards/link",
    requireNfcCompanionOrAuth,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const body = (
          req.body && typeof req.body === "object" ? req.body : {}
        ) as Record<string, unknown>;
        const rawUid = String(
          body.cardUid ?? body.card_uid ?? body.uid ?? "",
        ).trim();
        const parsed = z
          .object({
            personId: z.string().trim().min(2).max(40),
            personType: z.enum(["STUDENT", "TEACHER", "STAFF"]),
            cardUid: z.string().trim().min(4).max(64),
            cardType: z
              .enum(["MIFARE_CLASSIC_1K", "NTAG", "USB_RFID", "OTHER"])
              .optional(),
            writeVerified: z.boolean().optional(),
            label: z.string().trim().max(80).optional(),
            forceReassign: z.boolean().optional(),
          })
          .parse({ ...body, cardUid: rawUid });
        const result = await mmsService.linkNfcCard(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `NFC card (${result.nfcCard.cardUid}) linked to ${result.nfcCard.personName}.`,
          result,
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/nfc/cards/:nfcCardId",
    requireAuth,
    requireAnyPermission(["attendance.scan", "students.write"]),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const revoked = await mmsService.revokeNfcCard(
          areq.user!,
          String(req.params.nfcCardId),
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `NFC card (${revoked.cardUid}) unlinked from ${revoked.personName}.`,
          { nfcCard: revoked },
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/nfc/pairing/request",
    requireAuth,
    requireAnyPermission(["attendance.scan", "students.write"]),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            personId: z.string().trim().min(2).max(40),
            personType: z.enum(["STUDENT", "TEACHER", "STAFF"]),
            subtitle: z.string().trim().max(120).optional(),
          })
          .parse(req.body);
        const result = await mmsService.createNfcPairingRequest(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Waiting for phone tap to register NFC card for ${result.pairing.personName}.`,
          result,
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.get("/nfc/pairing/pending", requireNfcCompanionOrAuth, (req, res) => {
    const areq = req as AuthenticatedRequest;
    const data = mmsService.getPendingNfcPairingRequests();
    sendOk(areq, res, "Pending NFC pairing requests retrieved", data);
  });

  router.get(
    "/nfc/pairing/:pairingId",
    requireNfcCompanionOrAuth,
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      const data = mmsService.getNfcPairingRequestStatus(
        String(req.params.pairingId),
      );
      sendOk(areq, res, "NFC pairing request status retrieved", data);
    },
  );

  router.post(
    "/nfc/pairing/:pairingId/complete",
    requireNfcCompanionOrAuth,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const body = (
          req.body && typeof req.body === "object" ? req.body : {}
        ) as Record<string, unknown>;
        const rawUid = String(
          body.cardUid ?? body.card_uid ?? body.uid ?? "",
        ).trim();
        const parsed = z
          .object({
            cardUid: z.string().trim().min(4).max(64),
            cardType: z
              .enum(["MIFARE_CLASSIC_1K", "NTAG", "USB_RFID", "OTHER"])
              .optional(),
            writeVerified: z.boolean().optional(),
            forceReassign: z.boolean().optional(),
            note: z.string().trim().max(200).optional(),
          })
          .parse({ ...body, cardUid: rawUid });
        const result = await mmsService.completeNfcPairingRequest(
          areq.user!,
          String(req.params.pairingId),
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `NFC card (${result.nfcCard?.cardUid || parsed.cardUid}) registered for ${result.pairing.personName}!`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/nfc/pairing/:pairingId/cancel",
    requireNfcCompanionOrAuth,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const pairing = await mmsService.cancelNfcPairingRequest(
          areq.user!,
          String(req.params.pairingId),
          areq.requestId,
        );
        sendOk(areq, res, "NFC pairing request cancelled.", { pairing });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/qr/:personId/regenerate",
    requireAuth,
    requirePermission("students.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { personType } = z
          .object({ personType: z.enum(["STUDENT", "TEACHER", "STAFF"]) })
          .parse(req.body);
        const token = await mmsService.regenerateQrToken(
          areq.user!,
          String(req.params.personId),
          personType,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          "Previous QR token revoked and new opaque token issued.",
          { qrToken: token },
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/attendance/manual",
    requireAuth,
    requirePermission("attendance.correct"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        if (areq.user?.role !== "SUPER_ADMIN") {
          return sendErr(
            areq,
            res,
            403,
            "ACCESS_DENIED",
            "Only Super Administrator can record custom attendance.",
          );
        }
        const parsed = z
          .object({
            personType: z.enum(["STUDENT", "TEACHER", "STAFF"]),
            personId: z.string().trim().min(2),
            date: z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format"),
            entryTime: z
              .string()
              .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Use 24-hour HH:mm format")
              .optional()
              .or(z.literal("")),
            exitTime: z
              .string()
              .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Use 24-hour HH:mm format")
              .optional()
              .or(z.literal("")),
            status: z.enum([
              "Present",
              "Absent",
              "Late",
              "Left Early",
              "Incomplete Session",
              "Excused",
            ]),
            reason: z
              .string()
              .trim()
              .min(3, "Please provide a brief reason (min 3 characters)")
              .max(300),
          })
          .parse(req.body);

        const result = await mmsService.recordCustomAttendance(
          areq.user!,
          {
            ...parsed,
            entryTime: parsed.entryTime || undefined,
            exitTime: parsed.exitTime || undefined,
          },
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          result.updatedExisting
            ? `Custom attendance updated for ${result.session.personName} (${result.session.date}).`
            : `Custom attendance recorded for ${result.session.personName} (${result.session.date}).`,
          result,
          result.updatedExisting ? 200 : 201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/attendance/:id",
    requireAuth,
    requirePermission("attendance.correct"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            status: z.enum([
              "Present",
              "Absent",
              "Late",
              "Left Early",
              "Incomplete Session",
              "Excused",
            ]),
            entryTime: z
              .string()
              .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Use 24-hour HH:mm format")
              .optional()
              .or(z.literal("")),
            exitTime: z
              .string()
              .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Use 24-hour HH:mm format")
              .optional()
              .or(z.literal("")),
            clearExit: z.boolean().optional(),
            exitTimestamp: z.string().optional(),
            correctionReason: z
              .string()
              .trim()
              .min(3, "Please provide an audit reason")
              .max(300),
          })
          .parse(req.body);
        const updated = await mmsService.correctAttendanceSession(
          areq.user!,
          String(req.params.id),
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "Attendance session updated and logged.", {
          session: updated,
        });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/attendance/:id",
    requireAuth,
    requireSuperAdmin,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const removed = await mmsService.deleteAttendanceSession(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Attendance record ${removed.deletedAttendanceId} deleted.`,
          removed,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  // ======================= GOOGLE SHEETS INTEGRATION =======================
  router.get(
    "/integrations/google/status",
    requireAuth,
    requirePermission("sheets.manage"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      sendOk(
        areq,
        res,
        "Google Sheets sync status retrieved",
        mmsService.getGoogleSyncStatus(),
      );
    },
  );

  router.get(
    "/integrations/google/script-template",
    requireAuth,
    requirePermission("sheets.manage"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        sendOk(
          areq,
          res,
          "Apps Script template loaded",
          mmsService.getAppsScriptTemplate(),
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/integrations/google/config",
    requireAuth,
    requirePermission("sheets.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            webAppUrl: z.string().max(600).optional(),
            autoSyncEnabled: z.boolean().optional(),
            disconnect: z.boolean().optional(),
          })
          .parse(req.body || {});
        const status = await mmsService.saveGoogleSyncConfig(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          parsed.disconnect
            ? "Google Sheets disconnected"
            : "Google Apps Script settings saved",
          status,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/integrations/google/test",
    requireAuth,
    requirePermission("sheets.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({ webAppUrl: z.string().max(600).optional() })
          .parse(req.body || {});
        const result = await mmsService.testGoogleSyncConnection(
          areq.user!,
          parsed.webAppUrl,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Connected to "${result.ping?.spreadsheetName || "Google Sheet"}" (${result.ping?.ownerEmail || "Institutional Account"})`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/integrations/google/push",
    requireAuth,
    requirePermission("sheets.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.pushFullSnapshotToGoogleSheets(
          areq.user!,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Synced ${result.sync?.syncedSheets ?? 27} sheets (${result.sync?.totalRows ?? 0} rows) to Google Sheets`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/integrations/google/pull",
    requireAuth,
    requirePermission("sheets.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.pullStateFromGoogleSheets(
          areq.user!,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Restored ${result.pulled.studentCount} students & ${result.pulled.paymentCount} payments from Google Sheet`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/integrations/google/backup-drive",
    requireAuth,
    requirePermission("sheets.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.createGoogleDriveBackup(
          areq.user!,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Google Drive backup created: ${result.backup.fileName}`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/integrations/google/retry",
    requireAuth,
    requirePermission("sheets.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { syncLogId } = z
          .object({ syncLogId: z.string().optional() })
          .parse(req.body || {});
        const result = await mmsService.retryGoogleSync(
          areq.user!,
          syncLogId,
          areq.requestId,
        );
        sendOk(areq, res, "Sync retry processed", result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  // ======================= SYSTEM, USERS, ROLES, AUDIT, BACKUPS =======================
  router.get(
    "/system/users",
    requireAuth,
    requirePermission("users.manage"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      sendOk(areq, res, "System users retrieved", {
        users: authService.listUsers(),
      });
    },
  );

  router.post(
    "/system/users",
    requireAuth,
    requireSuperAdmin,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            fullName: z.string().min(2),
            email: z.string().email(),
            password: z.string().min(8),
            role: z.enum(["SUPER_ADMIN", "ADMIN", "ATTENDANCE_OPERATOR"]),
            allowedTabs: z
              .array(
                z
                  .string()
                  .refine(
                    (id) => isValidTabId(id),
                    "Invalid MMS tab identifier",
                  ),
              )
              .max(50)
              .optional(),
          })
          .parse(req.body);
        const user = await authService.createUser(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "User account created", { user }, 201);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/system/users/:id/access",
    requireAuth,
    requireSuperAdmin,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            role: z
              .enum(["SUPER_ADMIN", "ADMIN", "ATTENDANCE_OPERATOR"])
              .optional(),
            allowedTabs: z
              .array(
                z
                  .string()
                  .refine(
                    (id) => isValidTabId(id),
                    "Invalid MMS tab identifier",
                  ),
              )
              .max(50)
              .nullable()
              .optional(),
          })
          .parse(req.body);
        const user = await authService.updateUserAccess(
          areq.user!,
          String(req.params.id),
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "User tab access updated", { user });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/system/users/:id/status",
    requireAuth,
    requireSuperAdmin,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { status } = z
          .object({ status: z.enum(["Active", "Inactive"]) })
          .parse(req.body);
        const user = await authService.toggleUserStatus(
          areq.user!,
          String(req.params.id),
          status,
          areq.requestId,
        );
        sendOk(areq, res, "User account status updated", { user });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.get(
    "/system/roles",
    requireAuth,
    requirePermission("roles.view"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      sendOk(areq, res, "Role permission matrix retrieved", {
        roles: ROLE_PERMISSIONS,
      });
    },
  );

  router.get(
    "/system/overview",
    requireAuth,
    requirePermission("audit.read"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      sendOk(
        areq,
        res,
        "System overview retrieved",
        mmsService.getSettingsAndSystem(),
      );
    },
  );

  router.patch(
    "/system/settings",
    requireAuth,
    requirePermission("settings.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            institutionNameEn: z.string().min(2).optional(),
            institutionNameBn: z.string().min(2).optional(),
            defaultLanguage: z.enum(["en", "bn"]).optional(),
            dailyLateFineBdt: z.coerce.number().min(0).optional(),
            ownerTeacherId: z.string().trim().max(40).optional(),
            googleIntegrationMode: z
              .enum([
                "LOCAL_STORAGE_ADAPTER",
                "APPS_SCRIPT_HTML_SERVICE",
                "APPS_SCRIPT_WEB_APP",
              ])
              .optional(),
            demoMode: z.boolean().optional(),
          })
          .parse(req.body);
        const updated = await mmsService.updateSettings(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "System settings updated", { settings: updated });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  // ======================= PUBLIC WEBSITE CMS & ADMISSION INQUIRIES (ADMIN) =======================
  const admissionOfferSchema = z.object({
    offerId: z.string().trim().max(40).optional(),
    titleEn: z.string().trim().min(2, "English title required").max(140),
    titleBn: z.string().trim().min(2, "Bangla title required").max(140),
    descriptionEn: z
      .string()
      .trim()
      .min(2, "English description required")
      .max(500),
    descriptionBn: z
      .string()
      .trim()
      .min(2, "Bangla description required")
      .max(500),
    labelEn: z.string().trim().max(40).optional().or(z.literal("")),
    labelBn: z.string().trim().max(40).optional().or(z.literal("")),
    validUntil: z.string().trim().max(80).optional().or(z.literal("")),
    active: z.boolean(),
    createdAt: z.string().optional(),
  });

  const websiteSettingsPatchSchema = z.object({
    taglineEn: z.string().trim().min(4).max(240).optional(),
    taglineBn: z.string().trim().min(4).max(240).optional(),
    aboutEn: z.string().trim().min(10).max(1200).optional(),
    aboutBn: z.string().trim().min(10).max(1200).optional(),
    helplinePhone: z.string().trim().min(6).max(32).optional(),
    secondaryPhone: z.string().trim().max(32).optional().or(z.literal("")),
    whatsappNumber: z.string().trim().min(6).max(32).optional(),
    email: z
      .string()
      .trim()
      .email("Enter a valid email")
      .optional()
      .or(z.literal("")),
    addressEn: z.string().trim().min(4).max(240).optional(),
    addressBn: z.string().trim().min(4).max(240).optional(),
    officeHoursEn: z.string().trim().min(4).max(160).optional(),
    officeHoursBn: z.string().trim().min(4).max(160).optional(),
    noticeBannerEnabled: z.boolean().optional(),
    noticeBannerEn: z.string().trim().max(260).optional().or(z.literal("")),
    noticeBannerBn: z.string().trim().max(260).optional().or(z.literal("")),
    offers: z.array(admissionOfferSchema).max(25).optional(),
  });

  router.get(
    "/system/website",
    requireAuth,
    requirePermission("communication.manage"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      sendOk(areq, res, "Website CMS settings retrieved", {
        website: mmsService.getWebsiteSettings(),
      });
    },
  );

  router.patch(
    "/system/website",
    requireAuth,
    requirePermission("communication.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = websiteSettingsPatchSchema.parse(req.body || {});
        const updated = await mmsService.updateWebsiteSettings(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "Public website content & offers updated.", {
          website: updated,
        });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.get(
    "/inquiries",
    requireAuth,
    requirePermission("communication.manage"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      const status =
        typeof req.query.status === "string" ? req.query.status : undefined;
      const search =
        typeof req.query.search === "string" ? req.query.search : undefined;
      const inquiries = mmsService.listAdmissionInquiries({ status, search });
      sendOk(areq, res, "Admission inquiries retrieved", { inquiries });
    },
  );

  router.get(
    "/exam-hub/learners",
    requireAuth,
    requirePermission("communication.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        await mmsRepository.ensureHydrated({ allowDuringTestingMode: true });
        const search =
          typeof req.query.search === "string" ? req.query.search : undefined;
        const rawTrack =
          typeof req.query.track === "string" ? req.query.track.trim() : "all";
        const track =
          rawTrack === "class68" ||
          rawTrack === "ssc" ||
          rawTrack === "hsc" ||
          rawTrack === "admission"
            ? rawTrack
            : "all";
        const learners = examHubService.listRegisteredLearnersForAdmin({
          search,
          track,
        });
        sendOk(areq, res, "Exam Hub registered learners retrieved", { learners });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/inquiries/:id",
    requireAuth,
    requirePermission("communication.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            status: z
              .enum(["New", "Contacted", "Visited", "Admitted", "Closed"])
              .optional(),
            notes: z.string().trim().max(500).optional().or(z.literal("")),
          })
          .parse(req.body || {});
        const inquiry = await mmsService.updateAdmissionInquiry(
          areq.user!,
          String(req.params.id),
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, `Inquiry ${inquiry.inquiryId} updated.`, { inquiry });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/inquiries/:id",
    requireAuth,
    requirePermission("communication.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.deleteAdmissionInquiry(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Inquiry ${result.deletedInquiryId} deleted.`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.get(
    "/system/testing-mode",
    requireAuth,
    requireSuperAdmin,
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      sendOk(
        areq,
        res,
        "Testing mode status retrieved",
        mmsService.getTestingModeStatus(),
      );
    },
  );

  router.post(
    "/system/testing-mode",
    requireAuth,
    requireSuperAdmin,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
        const status = await mmsService.setTestingMode(
          areq.user!,
          enabled,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          enabled
            ? 'Testing Mode activated! Full website now shows isolated "_Demo" data cloned from your records.'
            : "Testing Mode deactivated. Returned cleanly to Live Production data.",
          status,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/system/testing-mode/reset",
    requireAuth,
    requireSuperAdmin,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const status = await mmsService.resetTestingModeSandbox(
          areq.user!,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          'Testing Mode sandbox refreshed from your latest live records with "_Demo" labels.',
          status,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/system/clear-demo-data",
    requireAuth,
    requirePermission("settings.manage"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            confirmText: z.literal("CLEAR DEMO DATA"),
          })
          .parse(req.body || {});
        void parsed;
        const result = await mmsService.clearDemoData(
          areq.user!,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          result.googleSheetsCleared
            ? "All demo data cleared and synced to your Google Sheet. Ready for live records!"
            : "All demo data cleared. ID counters reset to MIE-S001 — ready for live records!",
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/system/backups",
    requireAuth,
    requirePermission("backups.manage"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const backup = mmsService.createBackup(areq.user!, areq.requestId);
        sendOk(areq, res, "Verified backup snapshot created.", { backup }, 201);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/system/backups/:id/restore",
    requireAuth,
    requirePermission("backups.manage"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = mmsService.restoreBackup(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          "Backup restored safely (pre-restore safety copy retained).",
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  // ─── DRAG-AND-DROP SERIAL REORDERING ──────────────────────────────────────────
  const reorderIdsSchema = z.object({
    orderedIds: z.array(z.string().min(1)).min(1).max(2000),
  });

  router.post(
    "/students/reorder",
    requireAuth,
    requirePermission("students.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { orderedIds } = reorderIdsSchema.parse(req.body);
        const result = await mmsService.reorderStudents(
          areq.user!,
          orderedIds,
          areq.requestId,
        );
        const msg =
          result.renumberedCount > 0
            ? `Student serial updated: ${result.renumberedCount} ID${result.renumberedCount === 1 ? "" : "s"} & QR code${result.regeneratedQrCount === 1 ? "" : "s"} automatically updated.`
            : "Student order saved.";
        sendOk(areq, res, msg, result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/teachers/reorder",
    requireAuth,
    requirePermission("teachers.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { orderedIds } = reorderIdsSchema.parse(req.body);
        const result = await mmsService.reorderTeachers(
          areq.user!,
          orderedIds,
          areq.requestId,
        );
        const msg =
          result.renumberedCount > 0
            ? `Teacher serial updated: ${result.renumberedCount} ID${result.renumberedCount === 1 ? "" : "s"} & QR code${result.regeneratedQrCount === 1 ? "" : "s"} automatically updated.`
            : "Teacher order saved.";
        sendOk(areq, res, msg, result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/staff/reorder",
    requireAuth,
    requirePermission("staff.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { orderedIds } = reorderIdsSchema.parse(req.body);
        const result = await mmsService.reorderStaff(
          areq.user!,
          orderedIds,
          areq.requestId,
        );
        const msg =
          result.renumberedCount > 0
            ? `Staff serial updated: ${result.renumberedCount} ID${result.renumberedCount === 1 ? "" : "s"} & QR code${result.regeneratedQrCount === 1 ? "" : "s"} automatically updated.`
            : "Staff order saved.";
        sendOk(areq, res, msg, result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/courses/reorder",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { orderedIds } = reorderIdsSchema.parse(req.body);
        const result = await mmsService.reorderCollection(
          areq.user!,
          "courses",
          orderedIds,
          areq.requestId,
        );
        sendOk(areq, res, "Course serial order saved.", result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/subjects/reorder",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { orderedIds } = reorderIdsSchema.parse(req.body);
        const result = await mmsService.reorderCollection(
          areq.user!,
          "subjects",
          orderedIds,
          areq.requestId,
        );
        sendOk(areq, res, "Subject serial order saved.", result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/batches/reorder",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { orderedIds } = reorderIdsSchema.parse(req.body);
        const result = await mmsService.reorderCollection(
          areq.user!,
          "batches",
          orderedIds,
          areq.requestId,
        );
        sendOk(areq, res, "Batch card order saved.", result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/enrollments/reorder",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { orderedIds } = reorderIdsSchema.parse(req.body);
        const result = await mmsService.reorderCollection(
          areq.user!,
          "enrollments",
          orderedIds,
          areq.requestId,
        );
        sendOk(areq, res, "Enrollment order saved.", result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/finance/fee-structures/reorder",
    requireAuth,
    requirePermission("finance.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const { orderedIds } = reorderIdsSchema.parse(req.body);
        const result = await mmsService.reorderCollection(
          areq.user!,
          "feeStructures",
          orderedIds,
          areq.requestId,
        );
        sendOk(areq, res, "Fee structure order saved.", result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  // ======================= ACADEMIC REPORT GENERATOR & EXAMS =======================
  router.get(
    "/academics/exams",
    requireAuth,
    requirePermission("academics.read"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      sendOk(
        areq,
        res,
        "Academic exam reports data retrieved",
        mmsService.getAcademicReportsData(areq.user!),
      );
    },
  );

  const examSchema = z.object({
    title: z.string().trim().min(2, "Exam title is required").max(140),
    examType: z.enum(["WEEKLY", "MONTHLY", "MODEL_TEST"]),
    className: z.string().trim().min(1, "Class is required").max(60),
    batchId: z.string().optional().or(z.literal("")),
    subjectId: z.string().optional().or(z.literal("")),
    examDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format"),
    totalMarks: z.coerce
      .number()
      .positive("Total marks must be positive")
      .max(1000),
    passMarks: z.coerce.number().min(0).max(1000).optional(),
    remarks: z.string().max(400).optional(),
  });

  router.post(
    "/academics/exams",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = examSchema.parse(req.body);
        const exam = await mmsService.createExam(
          areq.user!,
          {
            ...parsed,
            batchId: parsed.batchId || undefined,
            subjectId: parsed.subjectId || undefined,
          },
          areq.requestId,
        );
        sendOk(areq, res, `Exam "${exam.title}" created.`, { exam }, 201);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/academics/exams/:id",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = examSchema.partial().parse(req.body);
        const exam = await mmsService.updateExam(
          areq.user!,
          String(req.params.id),
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "Exam updated.", { exam });
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/academics/exams/:id",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.deleteExam(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(areq, res, "Exam deleted.", result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.put(
    "/academics/exams/:id/scores",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            entries: z
              .array(
                z.object({
                  studentId: z.string().min(1),
                  obtainedMarks: z.coerce.number().min(0).default(0),
                  absent: z.boolean().optional().default(false),
                  remarks: z.string().max(240).optional(),
                }),
              )
              .min(1)
              .max(500),
          })
          .parse(req.body);
        const result = await mmsService.saveExamScores(
          areq.user!,
          String(req.params.id),
          parsed.entries,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Saved marks for ${parsed.entries.length} student(s).`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  // ======================= CLASS ROUTINE BUILDER =======================
  router.get(
    "/academics/routines",
    requireAuth,
    requirePermission("academics.read"),
    (req, res) => {
      const areq = req as AuthenticatedRequest;
      sendOk(
        areq,
        res,
        "Class routines retrieved",
        mmsService.getClassRoutines(areq.user!),
      );
    },
  );

  const routineSlotSchema = z.object({
    batchId: z.string().min(1, "Batch is required"),
    className: z.string().trim().max(60).optional(),
    subjectMode: z.enum(["SUBJECT_WISE", "AS_PER_REQUIRED"]).optional(),
    subjectId: z.string().trim().optional().or(z.literal("")),
    teacherId: z.string().optional().or(z.literal("")),
    substituteForTeacherId: z.string().optional().or(z.literal("")),
    isMergedClass: z.boolean().optional(),
    mergedBatchIds: z.array(z.string().min(1)).max(12).optional(),
    dayOfWeek: z.enum([
      "Saturday",
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
    ]),
    startTime: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM 24-hour format"),
    endTime: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM 24-hour format"),
    room: z.string().max(60).optional(),
    notes: z.string().max(240).optional(),
  });

  router.post(
    "/academics/routines",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = routineSlotSchema.parse(req.body);
        const result = await mmsService.createRoutineSlot(
          areq.user!,
          {
            ...parsed,
            subjectId: parsed.subjectId || "",
            teacherId: parsed.teacherId || undefined,
            substituteForTeacherId: parsed.substituteForTeacherId || undefined,
          },
          areq.requestId,
        );
        sendOk(areq, res, "Class routine slot added.", result, 201);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.patch(
    "/academics/routines/:id",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = routineSlotSchema.partial().parse(req.body);
        const result = await mmsService.updateRoutineSlot(
          areq.user!,
          String(req.params.id),
          parsed,
          areq.requestId,
        );
        sendOk(areq, res, "Class routine slot updated.", result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/academics/routines/:id",
    requireAuth,
    requirePermission("academics.write"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.deleteRoutineSlot(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(areq, res, "Class routine slot deleted.", result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  // ======================= ADMIN REVIEW OF STUDENT PAYMENT REQUESTS =======================
  router.patch(
    "/finance/student-payment-requests/:id",
    requireAuth,
    requirePermission("payments.collect"),
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            decision: z.enum(["APPROVE", "REJECT"]),
            reviewNote: z.string().max(300).optional(),
          })
          .parse(req.body);
        const updated = await mmsService.reviewStudentPaymentRequest(
          areq.user!,
          String(req.params.id),
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          parsed.decision === "APPROVE"
            ? `Payment request approved and official receipt ${updated.paymentId} issued.`
            : "Payment request rejected.",
          { request: updated },
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.delete(
    "/finance/student-payment-requests/:id",
    requireAuth,
    requireSuperAdmin,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const result = await mmsService.deleteStudentPaymentRequest(
          areq.user!,
          String(req.params.id),
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Student payment submission ${result.deletedRequestId} deleted.`,
          result,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  // ======================= STUDENT PORTAL (STRICTLY SELF-SCOPED) =======================
  router.get("/student-portal/me", requireAuth, requireStudent, (req, res) => {
    const areq = req as AuthenticatedRequest;
    try {
      const payload = mmsService.getStudentPortalDashboard(areq.user!);
      sendOk(areq, res, "Student portal data retrieved", payload);
    } catch (err) {
      handleError(areq, res, err);
    }
  });

  router.post(
    "/student-portal/payments",
    requireAuth,
    requireStudent,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            obligationId: z.string().min(1),
            amount: z.coerce.number().positive(),
            paymentMethod: z.enum([
              "Mobile Financial Services",
              "Bank Transfer",
              "Cash",
              "Other",
            ]),
            providerName: z.string().max(40).optional(),
            senderAccount: z.string().max(40).optional(),
            transactionId: z
              .string()
              .trim()
              .min(4, "Transaction ID must be at least 4 characters")
              .max(80),
            note: z.string().max(240).optional(),
          })
          .parse(req.body);
        const record = await mmsService.submitStudentPaymentRequest(
          areq.user!,
          parsed,
          areq.requestId,
        );
        sendOk(
          areq,
          res,
          `Payment submission ${record.requestId} sent for verification.`,
          { request: record },
          201,
        );
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.post(
    "/student-portal/change-password",
    requireAuth,
    requireStudent,
    async (req, res) => {
      const areq = req as AuthenticatedRequest;
      try {
        const parsed = z
          .object({
            currentPassword: z.string().min(1, "Current password is required"),
            newPassword: z
              .string()
              .trim()
              .min(6, "New password must be at least 6 characters")
              .max(64),
          })
          .parse(req.body);
        const result = await authService.changeOwnStudentPassword(
          areq.user!,
          parsed.currentPassword,
          parsed.newPassword,
          areq.requestId,
        );
        sendOk(areq, res, "Password updated successfully.", result);
      } catch (err) {
        handleError(areq, res, err);
      }
    },
  );

  router.use((req, res) => {
    const areq = req as AuthenticatedRequest;
    sendErr(
      areq,
      res,
      404,
      "RECORD_NOT_FOUND",
      `API endpoint not found: ${req.method} ${req.originalUrl}`,
    );
  });

  return router;
}
