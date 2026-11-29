import type { Subject } from '../types/mms';

export interface SubjectPreset {
  name: string;
  codePrefix: string;
  category: string;
}

export const COMMON_SUBJECT_PRESETS: SubjectPreset[] = [
  { name: 'Mathematics', codePrefix: 'MATH', category: 'General' },
  { name: 'Science', codePrefix: 'SCI', category: 'Science' },
  { name: 'English', codePrefix: 'ENG', category: 'Language' },
  { name: 'Bangla', codePrefix: 'BAN', category: 'Language' },
  { name: 'Physics', codePrefix: 'PHY', category: 'Science' },
  { name: 'Chemistry', codePrefix: 'CHE', category: 'Science' },
  { name: 'Biology', codePrefix: 'BIO', category: 'Science' },
  { name: 'Higher Mathematics', codePrefix: 'HMATH', category: 'Science' },
  { name: 'ICT', codePrefix: 'ICT', category: 'Technology' },
  { name: 'Accounting', codePrefix: 'ACC', category: 'Commerce' },
  { name: 'Finance & Banking', codePrefix: 'FIN', category: 'Commerce' },
  { name: 'Business Studies', codePrefix: 'BUS', category: 'Commerce' },
  { name: 'Bangladesh & Global Studies', codePrefix: 'BGS', category: 'General' },
  { name: 'Economics', codePrefix: 'ECO', category: 'Humanities' },
];

export const COMMON_CLASS_OPTIONS: string[] = [
  'Class 6',
  'Class 7',
  'Class 8',
  'Class 9',
  'Class 10 (SSC)',
  'HSC 1st Year',
  'HSC 2nd Year',
  'O Level',
  'A Level',
  'Admission',
  'All Classes',
];

/**
 * Resolves the display class label for a subject, remaining backwards-compatible
 * with older records that only stored `academicLevels`.
 */
export function resolveSubjectClassName(
  subject: Pick<Subject, 'className' | 'academicLevels'> | undefined | null
): string {
  if (!subject) return 'All Classes';
  const explicit = subject.className?.trim();
  if (explicit) return explicit;
  const fromLevels = subject.academicLevels?.find((l) => Boolean(l && l.trim()))?.trim();
  return fromLevels || 'All Classes';
}

/**
 * Formats a compact, readable suffix from a class label for institutional subject codes.
 * Examples:
 *  - "Class 8" -> "C8"
 *  - "Class 10 (SSC)" -> "C10"
 *  - "Class 9 (EV)" -> "C9EV"
 *  - "HSC 1st Year" / "Class 11 (HSC 1st Year)" -> "H1"
 *  - "HSC 2nd Year" / "Class 12 (HSC 2nd Year)" -> "H2"
 *  - "O Level" -> "OL"
 *  - "A Level" -> "AL"
 *  - "Admission" -> "ADM"
 *  - "All Classes" / "" -> "GEN"
 */
export function buildClassCodeSuffix(className?: string): string {
  const raw = (className || '').trim();
  if (!raw || /^all\s*classes$/i.test(raw) || /^general$/i.test(raw)) return 'GEN';

  const lower = raw.toLowerCase();
  if (/hsc.*1|1st\s*year|class\s*11\b/.test(lower)) return 'H1';
  if (/hsc.*2|2nd\s*year|class\s*12\b/.test(lower)) return 'H2';
  if (/o[\s-]*level/.test(lower)) return 'OL';
  if (/a[\s-]*level/.test(lower)) return 'AL';
  if (/admission|varsity|medical|engineering/.test(lower)) return 'ADM';

  const classMatch = raw.match(/class\s*(\d{1,2})(?:\s*\(([^)]+)\))?/i);
  if (classMatch) {
    const num = classMatch[1];
    const tagRaw = (classMatch[2] || '').trim();
    if (tagRaw && !/^(ssc|hsc|jsc|pec)$/i.test(tagRaw)) {
      const tagSlug = tagRaw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 3);
      return `C${num}${tagSlug}`;
    }
    return `C${num}`;
  }

  const cleaned = raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return (cleaned || 'GEN').slice(0, 5);
}

/**
 * Infers a clean uppercase prefix from a subject name using common presets first,
 * then deterministic alphanumeric initials/prefix fallback.
 */
export function buildSubjectCodePrefix(subjectName: string): string {
  const trimmed = subjectName.trim();
  if (!trimmed) return '';

  const exactPreset = COMMON_SUBJECT_PRESETS.find(
    (p) => p.name.toLowerCase() === trimmed.toLowerCase()
  );
  if (exactPreset) return exactPreset.codePrefix;

  const lower = trimmed.toLowerCase();
  if (lower.includes('higher') && lower.includes('math')) return 'HMATH';
  if (lower.startsWith('math')) return 'MATH';
  if (lower.includes('general science') || lower === 'science') return 'SCI';
  if (lower.startsWith('english')) return 'ENG';
  if (lower.startsWith('bangla')) return 'BAN';
  if (lower.startsWith('physics')) return 'PHY';
  if (lower.startsWith('chem')) return 'CHE';
  if (lower.startsWith('bio')) return 'BIO';
  if (lower.includes('ict') || lower.includes('information')) return 'ICT';
  if (lower.startsWith('account')) return 'ACC';
  if (lower.startsWith('finance')) return 'FIN';
  if (lower.startsWith('econ')) return 'ECO';

  const words = trimmed
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 1) {
    return words[0].toUpperCase().slice(0, 4);
  }
  const initials = words.map((w) => w[0]).join('').toUpperCase();
  if (initials.length >= 2 && initials.length <= 5) return initials;
  return words[0].toUpperCase().slice(0, 4);
}

/**
 * Generates a unique-pattern institutional subject code from subject name + class.
 * Max length 16 chars (matching backend validation).
 */
export function generateSubjectCode(subjectName: string, className?: string): string {
  const prefix = buildSubjectCodePrefix(subjectName);
  if (!prefix) return '';
  const suffix = buildClassCodeSuffix(className);
  return `${prefix}-${suffix}`.slice(0, 16);
}

/**
 * Suggests a default academic category for a subject name if it matches a common preset.
 */
export function suggestSubjectCategory(subjectName: string, fallback = 'General'): string {
  const trimmed = subjectName.trim().toLowerCase();
  if (!trimmed) return fallback;
  const preset = COMMON_SUBJECT_PRESETS.find(
    (p) => p.name.toLowerCase() === trimmed || trimmed.startsWith(p.name.toLowerCase())
  );
  return preset ? preset.category : fallback;
}

export interface BulkSubjectDraft {
  key: string;
  code: string;
  name: string;
  className: string;
  category: string;
  defaultSubjectFee: number;
  alreadyExists: boolean;
}

/**
 * Builds editable subject drafts for bulk creation:
 * - mode 'BY_CLASS': one class × multiple selected/custom subjects
 * - mode 'ACROSS_CLASSES': one subject × multiple selected classes
 */
export function buildBulkSubjectDrafts(params: {
  mode: 'BY_CLASS' | 'ACROSS_CLASSES';
  className: string;
  selectedClasses: string[];
  subjectName: string;
  selectedSubjects: string[];
  category?: string;
  defaultSubjectFee: number;
  existingCodes: string[];
}): BulkSubjectDraft[] {
  const existingSet = new Set(params.existingCodes.map((c) => c.trim().toUpperCase()));
  const fee = Number.isFinite(params.defaultSubjectFee) && params.defaultSubjectFee >= 0
    ? Math.round(params.defaultSubjectFee)
    : 0;

  if (params.mode === 'BY_CLASS') {
    const cls = params.className.trim() || 'All Classes';
    const seen = new Set<string>();
    const names = params.selectedSubjects
      .map((s) => s.trim())
      .filter((s) => {
        if (!s) return false;
        const lower = s.toLowerCase();
        if (seen.has(lower)) return false;
        seen.add(lower);
        return true;
      });

    return names.map((name) => {
      const code = generateSubjectCode(name, cls);
      const cat = suggestSubjectCategory(name, params.category || 'General');
      return {
        key: `${cls}::${name}`,
        code,
        name,
        className: cls,
        category: cat,
        defaultSubjectFee: fee,
        alreadyExists: existingSet.has(code.toUpperCase()),
      };
    });
  }

  // ACROSS_CLASSES
  const subName = params.subjectName.trim();
  if (!subName) return [];
  const seenCls = new Set<string>();
  const classes = params.selectedClasses
    .map((c) => c.trim())
    .filter((c) => {
      if (!c) return false;
      const lower = c.toLowerCase();
      if (seenCls.has(lower)) return false;
      seenCls.add(lower);
      return true;
    });

  const cat = params.category?.trim() || suggestSubjectCategory(subName, 'General');

  return classes.map((cls) => {
    const code = generateSubjectCode(subName, cls);
    return {
      key: `${cls}::${subName}`,
      code,
      name: subName,
      className: cls,
      category: cat,
      defaultSubjectFee: fee,
      alreadyExists: existingSet.has(code.toUpperCase()),
    };
  });
}
