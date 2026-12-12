import { z } from "zod";
import type { Student } from "../types/mms";

const optionalGenderSchema = z
  .union([z.enum(["Male", "Female", "Other"]), z.literal("")])
  .optional()
  .transform((v) => (v === "" ? undefined : v));

const optionalAcademicGroupSchema = z
  .union([
    z.enum(["Science", "Commerce", "Humanities", "General"]),
    z.literal(""),
  ])
  .optional()
  .transform((v) => (v === "" ? undefined : v));

const optionalNonNegativeNumberSchema = z.preprocess(
  (v) => (v === "" || v === null ? undefined : v),
  z.coerce.number().finite().min(0).optional(),
);

const nullableNonNegativeNumberSchema = z.preprocess(
  (v) => (v === "" ? null : v),
  z.union([z.null(), z.coerce.number().finite().min(0)]).optional(),
);

/**
 * Base field definitions without `.default()` so `.partial()` on PATCH updates
 * NEVER overwrites omitted fields with default empty strings.
 */
const studentBaseFieldsSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Student full name must be at least 2 characters")
    .max(120),
  nickname: z.string().trim().max(60).optional(),
  // LCD (16x2) শুধু ASCII দেখাতে পারে — ইংরেজি অক্ষর ও স্পেস, সর্বোচ্চ ১৬ অক্ষর
  nicknameEn: z
    .string()
    .trim()
    .max(16, "English nickname must be at most 16 characters (LCD line)")
    .regex(/^[A-Za-z ]*$/, "English nickname: English letters and spaces only")
    .optional(),
  dateOfBirth: z.string().trim().max(30).optional(),
  gender: optionalGenderSchema,
  bloodGroup: z.string().trim().max(20).optional(),
  presentAddress: z.string().trim().max(300).optional(),
  permanentAddress: z.string().trim().max(300).optional(),
  institution: z.string().trim().max(200).optional(),
  academicLevel: z.string().trim().max(100).optional(),
  currentClass: z.string().trim().max(100).optional(),
  sessionId: z.string().trim().max(50).optional(),
  academicGroup: optionalAcademicGroupSchema,
  courseIds: z.array(z.string().trim().max(100)).max(100).optional(),
  subjectIds: z.array(z.string().trim().max(100)).max(100).optional(),
  batchIds: z.array(z.string().trim().max(100)).max(100).optional(),
  guardianName: z.string().trim().max(120).optional(),
  guardianRelationship: z.string().trim().max(60).optional(),
  guardianPhone: z.string().trim().max(30).optional(),
  guardianSecondaryPhone: z.string().trim().max(30).optional(),
  guardianWhatsapp: z.string().trim().max(30).optional(),
  emergencyContact: z.string().trim().max(30).optional(),
  admissionDate: z.string().trim().max(30).optional(),
  status: z
    .enum(["Active", "Inactive", "Suspended", "Completed", "Withdrawn"])
    .optional(),
  enrollmentMode: z.enum(["COMPLETE_BATCH", "SUBJECT_WISE"]).optional(),
  monthlyFeeOverride: optionalNonNegativeNumberSchema,
  discountType: z.enum(["NONE", "FIXED", "PERCENTAGE"]).optional(),
  discountValue: optionalNonNegativeNumberSchema,
  waiverAmount: optionalNonNegativeNumberSchema,
  scholarshipInfo: z.string().trim().max(200).optional(),
  remarks: z.string().trim().max(500).optional(),
  portalPassword: z.string().trim().min(6).max(64).optional().or(z.literal("")),
});

/**
 * Create Student schema: ONLY `fullName` is required.
 * Every other document/profile field is optional and can be updated later.
 */
export const createStudentPayloadSchema = studentBaseFieldsSchema;

/**
 * Update Student schema: all fields optional (when `fullName` is supplied, it must be >= 2 chars).
 * Keeps `monthlyFeeOverride: null` distinct so callers can explicitly clear an existing override.
 */
export const updateStudentPayloadSchema = studentBaseFieldsSchema
  .omit({ monthlyFeeOverride: true })
  .partial()
  .extend({
    monthlyFeeOverride: nullableNonNegativeNumberSchema,
  });

export type CreateStudentInput = z.infer<typeof createStudentPayloadSchema>;
export type UpdateStudentInput = z.infer<typeof updateStudentPayloadSchema>;

/**
 * Normalizes a validated CreateStudentInput into the full Student persistence payload
 * (guaranteeing safe empty-string defaults for omitted optional fields).
 */
export function normalizeNewStudentInput(parsed: CreateStudentInput): Omit<
  Student,
  "internalId" | "studentId" | "qrTokenId" | "createdAt" | "updatedAt"
> & {
  portalPassword?: string;
} {
  const guardianPhone = parsed.guardianPhone ?? "";
  const guardianWhatsapp = parsed.guardianWhatsapp || guardianPhone;

  return {
    fullName: parsed.fullName,
    nickname: parsed.nickname || undefined,
    nicknameEn: parsed.nicknameEn || undefined,
    dateOfBirth: parsed.dateOfBirth ?? "",
    gender: parsed.gender,
    bloodGroup: parsed.bloodGroup || undefined,
    presentAddress: parsed.presentAddress ?? "",
    permanentAddress: parsed.permanentAddress || undefined,
    institution: parsed.institution ?? "",
    academicLevel: parsed.academicLevel ?? "",
    currentClass: parsed.currentClass ?? "",
    sessionId: parsed.sessionId ?? "",
    academicGroup: parsed.academicGroup ?? "General",
    courseIds: parsed.courseIds ?? [],
    subjectIds: parsed.subjectIds ?? [],
    batchIds: parsed.batchIds ?? [],
    guardianName: parsed.guardianName ?? "",
    guardianRelationship: parsed.guardianRelationship ?? "",
    guardianPhone,
    guardianSecondaryPhone: parsed.guardianSecondaryPhone || undefined,
    guardianWhatsapp,
    emergencyContact: parsed.emergencyContact || undefined,
    admissionDate: parsed.admissionDate ?? "",
    status: parsed.status ?? "Active",
    enrollmentMode: parsed.enrollmentMode,
    monthlyFeeOverride: parsed.monthlyFeeOverride,
    discountType: parsed.discountType ?? "NONE",
    discountValue: parsed.discountValue ?? 0,
    waiverAmount: parsed.waiverAmount ?? 0,
    scholarshipInfo: parsed.scholarshipInfo || undefined,
    remarks: parsed.remarks || undefined,
    portalPassword: parsed.portalPassword || undefined,
  };
}
