export type CourseDioramaTheme =
  | 'science'
  | 'ict'
  | 'math'
  | 'exam'
  | 'language'
  | 'medical';

export interface CourseThemeInput {
  name?: string;
  category?: string;
  academicLevel?: string;
  description?: string;
  subjectNames?: string[];
}

export interface SparkParticleSpec {
  id: number;
  dx: number;
  dy: number;
  rotate: number;
  scale: number;
  color: string;
  symbol: string;
}

const THEME_SYMBOLS: Record<CourseDioramaTheme, string[]> = {
  science: ['⚛', '✦', '●', '▲', '★'],
  ict: ['</>', '01', '{ }', '⚡', '★'],
  math: ['π', '∑', '∞', '△', '√'],
  exam: ['★', '✦', '▲', '●', '🏆'],
  language: ['Aa', '✎', '✦', '★', '♪'],
  medical: ['✚', '♥', '✦', '●', '★'],
};

const THEME_COLORS: Record<CourseDioramaTheme, string[]> = {
  science: ['#FF5A36', '#06B6D4', '#10B981', '#F59E0B', '#6366F1'],
  ict: ['#6366F1', '#8B5CF6', '#06B6D4', '#EC4899', '#F59E0B'],
  math: ['#F59E0B', '#FF5A36', '#6366F1', '#10B981', '#EC4899'],
  exam: ['#059669', '#F59E0B', '#FF5A36', '#6366F1', '#0EA5E9'],
  language: ['#EC4899', '#FF5A36', '#8B5CF6', '#10B981', '#F59E0B'],
  medical: ['#E11D48', '#14B8A6', '#0EA5E9', '#F43F5E', '#10B981'],
};

/**
 * Pure deterministic classifier that maps any MMS course record to a rich
 * animated 3D/2D interactive diorama theme based on title, subjects, and category.
 */
function matchThemeFromText(text: string): CourseDioramaTheme | null {
  if (/\b(ict|programming|computer|coding|html|database|digital|logic|software|cyber)\b/.test(text)) {
    return 'ict';
  }
  if (/\b(science|physics|chemistry|biology|biochemistry|lab|experiment|পদার্থ|রসায়ন|জীববিজ্ঞান|বিজ্ঞান)\b/.test(text)) {
    return 'science';
  }
  if (/\b(special|exam|board|preparation|cohort|model test|admission|scholarship|ssc|hsc|বোর্ড|মডেল টেস্ট|প্রস্তুতি|এসএসসি|এইচএসসি)\b/.test(text)) {
    return 'exam';
  }
  if (/\b(humanities|arts|english|bangla|literature|grammar|spoken|language|commerce|মানবিক|ইংরেজি|বাংলা|ব্যবসায়)\b/.test(text)) {
    return 'language';
  }
  if (/\b(math|mathematics|algebra|geometry|calculus|foundation|গণিত|জ্যামিতি)\b/.test(text)) {
    return 'math';
  }
  return null;
}

export function classifyCourseDioramaTheme(
  course: CourseThemeInput,
  fallbackIndex = 0
): CourseDioramaTheme {
  const primaryText = [course.name || '', course.category || ''].join(' ').toLowerCase();
  const primaryMatch = matchThemeFromText(primaryText);
  if (primaryMatch) return primaryMatch;

  // Generic all-subject school batches (e.g. "Class 4 Batch 1", "Class 5 Batch 1", "Class 8 Batch 1")
  // cycle across all 5 colorful 3D/2D dioramas so adjacent cards stay visually diverse and engaging.
  const isBroadMultiSubject = (course.subjectNames || []).length >= 3;
  if (!isBroadMultiSubject) {
    const secondaryText = [
      course.academicLevel || '',
      course.description || '',
      ...(course.subjectNames || []),
    ]
      .join(' ')
      .toLowerCase();
    const secondaryMatch = matchThemeFromText(secondaryText);
    if (secondaryMatch) return secondaryMatch;
  }

  const cycle: CourseDioramaTheme[] = ['math', 'language', 'ict', 'science', 'exam'];
  return cycle[Math.abs(fallbackIndex) % cycle.length];
}

/**
 * Generates deterministic radial burst particle trajectories for tactile click/tap
 * physics feedback inside interactive course dioramas.
 */
export function createBurstParticles(
  theme: CourseDioramaTheme,
  seed: number,
  count = 10
): SparkParticleSpec[] {
  const symbols = THEME_SYMBOLS[theme];
  const colors = THEME_COLORS[theme];
  const safeCount = Math.max(4, Math.min(20, count));
  const out: SparkParticleSpec[] = [];

  for (let i = 0; i < safeCount; i++) {
    const angle = (Math.PI * 2 * i) / safeCount + ((seed % 7) * 0.19);
    const radius = 38 + ((seed * 13 + i * 19) % 34);
    const dx = Math.round(Math.cos(angle) * radius);
    const dy = Math.round(Math.sin(angle) * radius - 14);
    const rotate = ((seed * 29 + i * 53) % 140) - 70;
    const scale = Number((0.8 + (((seed + i * 3) % 5) * 0.1)).toFixed(2));
    out.push({
      id: seed * 100 + i,
      dx,
      dy,
      rotate,
      scale,
      color: colors[(seed + i) % colors.length],
      symbol: symbols[(seed + i) % symbols.length],
    });
  }

  return out;
}
