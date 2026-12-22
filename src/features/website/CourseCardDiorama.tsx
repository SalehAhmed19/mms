import React, { useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import { Sparkles } from 'lucide-react';
import {
  createBurstParticles,
  type CourseDioramaTheme,
  type SparkParticleSpec,
} from '../../lib/courseThemes';

interface CourseCardDioramaProps {
  theme: CourseDioramaTheme;
  lang: 'bn' | 'en';
  courseName: string;
  size?: 'default' | 'compact';
}

interface ActiveBurst {
  burstKey: number;
  x: number;
  y: number;
  particles: SparkParticleSpec[];
}

const STAGE_STYLES: Record<
  CourseDioramaTheme,
  { bg: string; accent: string; badgeTextBn: string; badgeTextEn: string }
> = {
  science: {
    bg: 'radial-gradient(circle at 22% 25%, rgba(255,90,54,0.18), transparent 55%), radial-gradient(circle at 78% 75%, rgba(16,185,129,0.2), transparent 56%), linear-gradient(135deg, #FFF5F2 0%, #ECFDF5 100%)',
    accent: '#FF5A36',
    badgeTextBn: 'ট্যাপ করুন · রিঅ্যাকশন!',
    badgeTextEn: 'Tap · Trigger Reaction!',
  },
  ict: {
    bg: 'radial-gradient(circle at 24% 28%, rgba(99,102,241,0.22), transparent 54%), radial-gradient(circle at 80% 76%, rgba(6,182,212,0.2), transparent 54%), linear-gradient(135deg, #EEF2FF 0%, #ECFEFF 100%)',
    accent: '#6366F1',
    badgeTextBn: 'ট্যাপ করুন · কিউব ফ্লিপ!',
    badgeTextEn: 'Tap · Flip 3D Cube!',
  },
  math: {
    bg: 'radial-gradient(circle at 24% 24%, rgba(245,158,11,0.22), transparent 55%), radial-gradient(circle at 78% 78%, rgba(236,72,153,0.16), transparent 54%), linear-gradient(135deg, #FFFBEB 0%, #FDF2F8 100%)',
    accent: '#F59E0B',
    badgeTextBn: 'ট্যাপ করুন · জ্যামিতি মজা!',
    badgeTextEn: 'Tap · Morph Geometry!',
  },
  exam: {
    bg: 'radial-gradient(circle at 26% 24%, rgba(16,185,129,0.2), transparent 54%), radial-gradient(circle at 78% 72%, rgba(245,158,11,0.22), transparent 54%), linear-gradient(135deg, #ECFDF5 0%, #FFFBEB 100%)',
    accent: '#059669',
    badgeTextBn: 'ট্যাপ করুন · রকেট লঞ্চ!',
    badgeTextEn: 'Tap · Launch Rocket!',
  },
  language: {
    bg: 'radial-gradient(circle at 24% 28%, rgba(236,72,153,0.18), transparent 55%), radial-gradient(circle at 76% 74%, rgba(139,92,246,0.18), transparent 55%), linear-gradient(135deg, #FDF2F8 0%, #F5F3FF 100%)',
    accent: '#EC4899',
    badgeTextBn: 'ট্যাপ করুন · ফ্লাইট লুপ!',
    badgeTextEn: 'Tap · Fly Paper Plane!',
  },
  medical: {
    bg: 'radial-gradient(circle at 22% 24%, rgba(225,29,72,0.18), transparent 55%), radial-gradient(circle at 78% 76%, rgba(20,184,166,0.22), transparent 55%), linear-gradient(135deg, #FFF1F2 0%, #F0FDFA 100%)',
    accent: '#E11D48',
    badgeTextBn: 'ট্যাপ করুন · ডিএনএ পালস!',
    badgeTextEn: 'Tap · Pulse DNA Helix!',
  },
};

/**
 * Playable 3D/2D Interactive Mini-Stage embedded at the top of every Active Course & Exam Card.
 * Features cursor-driven 3D depth parallax, continuous ambient 2D/3D choreography,
 * and click/tap physics reactions with themed particle bursts.
 */
export function CourseCardDiorama({
  theme,
  lang,
  courseName,
  size = 'default',
}: CourseCardDioramaProps) {
  const uid = useId().replace(/:/g, '');
  const dotsPatternId = `dots-${theme}-${uid}`;
  const flaskGradId = `flaskLiquid-${uid}`;
  const mathWaveGradId = `mathWave-${uid}`;
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [tapCount, setTapCount] = useState(0);
  const [isTurbo, setIsTurbo] = useState(false);
  const [burst, setBurst] = useState<ActiveBurst | null>(null);
  const turboTimerRef = useRef<number | null>(null);

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const smoothX = useSpring(mouseX, { stiffness: 190, damping: 20 });
  const smoothY = useSpring(mouseY, { stiffness: 190, damping: 20 });

  // Multi-depth parallax layers for true 3D diorama box depth
  const backX = useTransform(smoothX, [-1, 1], [6, -6]);
  const backY = useTransform(smoothY, [-1, 1], [5, -5]);
  const midX = useTransform(smoothX, [-1, 1], [-8, 8]);
  const midY = useTransform(smoothY, [-1, 1], [-6, 6]);
  const frontX = useTransform(smoothX, [-1, 1], [-15, 15]);
  const frontY = useTransform(smoothY, [-1, 1], [-11, 11]);
  const cubeRotateY = useTransform(smoothX, [-1, 1], [-28, 28]);
  const cubeRotateX = useTransform(smoothY, [-1, 1], [22, -22]);

  const styleMeta = STAGE_STYLES[theme];

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    mouseX.set(nx);
    mouseY.set(ny);
  };

  const handlePointerLeave = () => {
    mouseX.set(0);
    mouseY.set(0);
  };

  const triggerPlayReaction = (clientX?: number, clientY?: number) => {
    const el = stageRef.current;
    let x = 140;
    let y = 78;
    if (el) {
      const rect = el.getBoundingClientRect();
      if (typeof clientX === 'number' && typeof clientY === 'number') {
        x = Math.max(24, Math.min(rect.width - 24, clientX - rect.left));
        y = Math.max(24, Math.min(rect.height - 24, clientY - rect.top));
      } else {
        x = rect.width / 2;
        y = rect.height / 2;
      }
    }

    const nextCount = tapCount + 1;
    setTapCount(nextCount);
    setIsTurbo(true);
    setBurst({
      burstKey: nextCount,
      x,
      y,
      particles: createBurstParticles(theme, nextCount, 10),
    });

    if (turboTimerRef.current) {
      window.clearTimeout(turboTimerRef.current);
    }
    turboTimerRef.current = window.setTimeout(() => {
      setIsTurbo(false);
    }, 950);
  };

  return (
    <div
      ref={stageRef}
      role="button"
      tabIndex={0}
      aria-label={`${courseName} — ${lang === 'bn' ? styleMeta.badgeTextBn : styleMeta.badgeTextEn}`}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onClick={(e) => triggerPlayReaction(e.clientX, e.clientY)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerPlayReaction();
        }
      }}
      style={{ background: styleMeta.bg, perspective: 700 }}
      className={`group/stage relative w-full cursor-pointer select-none overflow-hidden border-b border-[#111827]/[0.06] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6366F1] ${
        size === 'compact' ? 'h-32' : 'h-44'
      }`}
    >
      {/* Subtle 2D grid dots background depth layer */}
      <motion.div
        aria-hidden="true"
        style={{ x: backX, y: backY }}
        className="pointer-events-none absolute -inset-4 opacity-45"
      >
        <svg className="h-full w-full" width="100%" height="100%">
          <defs>
            <pattern id={dotsPatternId} width="22" height="22" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.2" fill={styleMeta.accent} fillOpacity="0.24" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${dotsPatternId})`} />
        </svg>
      </motion.div>

      {/* THEME 1: SCIENCE — 3D Orbital Bohr Atom + Bubbling Lab Flask */}
      {theme === 'science' && (
        <div className="relative flex h-full w-full items-center justify-center">
          {/* 3D CSS Perspective Orbital Bohr Atom */}
          <motion.div
            style={{ x: midX, y: midY, transformStyle: 'preserve-3d' }}
            animate={isTurbo ? { scale: [1, 1.15, 1], rotateZ: [0, 24, 0] } : { y: [0, -5, 0] }}
            transition={{ duration: isTurbo ? 0.65 : 3.6, repeat: isTurbo ? 0 : Infinity, ease: 'easeInOut' }}
            className="relative mr-7 flex h-28 w-28 items-center justify-center"
          >
            {/* Glowing Nucleus */}
            <motion.div
              animate={{ scale: isTurbo ? [1, 1.35, 1] : [1, 1.09, 1] }}
              transition={{ duration: isTurbo ? 0.45 : 2.2, repeat: Infinity }}
              className="h-7 w-7 rounded-full bg-gradient-to-br from-[#FF5A36] to-[#F59E0B] shadow-[0_0_18px_rgba(255,90,54,0.55)]"
            />
            {/* Ring 1 — tilted 3D orbit */}
            <div
              style={{ transform: 'rotateX(68deg) rotateY(22deg)', transformStyle: 'preserve-3d' }}
              className="pointer-events-none absolute inset-0"
            >
              <motion.div
                animate={{ rotateZ: 360 }}
                transition={{ duration: isTurbo ? 1.1 : 5.5, repeat: Infinity, ease: 'linear' }}
                className="h-full w-full rounded-full border-[3px] border-[#FF5A36]/80"
              >
                <span className="absolute -top-1.5 left-1/2 h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-[#FF5A36] shadow-sm" />
              </motion.div>
            </div>
            {/* Ring 2 — tilted 3D orbit */}
            <div
              style={{ transform: 'rotateX(68deg) rotateY(-46deg)', transformStyle: 'preserve-3d' }}
              className="pointer-events-none absolute inset-0"
            >
              <motion.div
                animate={{ rotateZ: -360 }}
                transition={{ duration: isTurbo ? 0.9 : 4.6, repeat: Infinity, ease: 'linear' }}
                className="h-full w-full rounded-full border-[3px] border-[#06B6D4]/85"
              >
                <span className="absolute -bottom-1.5 left-1/2 h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-[#06B6D4] shadow-sm" />
              </motion.div>
            </div>
            {/* Ring 3 — tilted 3D orbit */}
            <div
              style={{ transform: 'rotateX(68deg) rotateY(82deg)', transformStyle: 'preserve-3d' }}
              className="pointer-events-none absolute inset-1"
            >
              <motion.div
                animate={{ rotateZ: 360 }}
                transition={{ duration: isTurbo ? 1.3 : 6.4, repeat: Infinity, ease: 'linear' }}
                className="h-full w-full rounded-full border-[3px] border-[#6366F1]/75"
              >
                <span className="absolute right-0 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-[#6366F1] shadow-sm" />
              </motion.div>
            </div>
          </motion.div>

          {/* Animated Bubbling Chemistry Flask */}
          <motion.div
            style={{ x: frontX, y: frontY }}
            animate={
              isTurbo
                ? { rotate: [0, -10, 10, -5, 0], y: [0, -10, 0] }
                : { rotate: [-2, 2, -2], y: [0, -4, 0] }
            }
            transition={{ duration: isTurbo ? 0.65 : 3.2, repeat: isTurbo ? 0 : Infinity, ease: 'easeInOut' }}
            className="relative"
          >
            <svg viewBox="0 0 92 108" className="h-24 w-20 drop-shadow-[0_10px_14px_rgba(16,185,129,0.2)]">
              {/* Rising animated bubbles (pure GPU transform: y/scale/opacity — zero SVG attribute errors) */}
              <motion.circle
                cx="42"
                cy="62"
                r="4"
                fill="#10B981"
                animate={{ y: [0, -46], opacity: [0, 1, 0], scale: [0.75, 1.2, 0.55] }}
                transition={{ duration: isTurbo ? 0.6 : 2.1, repeat: Infinity, ease: 'easeOut' }}
              />
              <motion.circle
                cx="52"
                cy="66"
                r="3.5"
                fill="#F59E0B"
                animate={{ y: [0, -52], opacity: [0, 1, 0], scale: [0.8, 1.15, 0.5] }}
                transition={{ duration: isTurbo ? 0.55 : 2.4, repeat: Infinity, delay: 0.45, ease: 'easeOut' }}
              />
              <motion.circle
                cx="47"
                cy="58"
                r="2.8"
                fill="#FF5A36"
                animate={{ y: [0, -48], opacity: [0, 1, 0], scale: [0.8, 1.2, 0.5] }}
                transition={{ duration: isTurbo ? 0.5 : 1.9, repeat: Infinity, delay: 0.85, ease: 'easeOut' }}
              />
              {/* Flask glass body */}
              <path
                d="M36 22 H56 V40 L76 82 C79 88 75 96 67 96 H25 C17 96 13 88 16 82 L36 40 Z"
                fill="#FFFFFF"
                fillOpacity="0.9"
                stroke="#1E293B"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              {/* Liquid inside flask */}
              <path
                d="M23 70 Q36 64 46 70 T69 70 L74 82 C76 87 72 93 66 93 H26 C20 93 16 87 18 82 Z"
                fill={`url(#${flaskGradId})`}
              />
              {/* Flask rim */}
              <rect x="32" y="16" width="28" height="7" rx="3.5" fill="#1E293B" />
              {/* Shine */}
              <path d="M27 78 L36 56" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
              <defs>
                <linearGradient id={flaskGradId} x1="18" y1="68" x2="74" y2="93" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#10B981" />
                  <stop offset="100%" stopColor="#06B6D4" />
                </linearGradient>
              </defs>
            </svg>
          </motion.div>
        </div>
      )}

      {/* THEME 2: ICT — True 6-Faced Rotating CSS 3D Code Cube + Glowing Circuit Traces */}
      {theme === 'ict' && (
        <div className="relative flex h-full w-full items-center justify-center">
          {/* Animated Glowing Circuit Board SVG Layer */}
          <motion.svg
            style={{ x: midX, y: midY }}
            viewBox="0 0 320 160"
            fill="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <motion.path
              d="M18 42 H82 L106 66 H134"
              stroke="#6366F1"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeOpacity="0.45"
              strokeDasharray="8 6"
              animate={{ strokeDashoffset: [0, -42] }}
              transition={{ duration: isTurbo ? 0.8 : 4, repeat: Infinity, ease: 'linear' }}
            />
            <motion.path
              d="M302 118 H238 L214 94 H186"
              stroke="#06B6D4"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeOpacity="0.55"
              strokeDasharray="8 6"
              animate={{ strokeDashoffset: [0, 42] }}
              transition={{ duration: isTurbo ? 0.8 : 3.6, repeat: Infinity, ease: 'linear' }}
            />
            <motion.path
              d="M28 122 H92 L114 100"
              stroke="#EC4899"
              strokeWidth="2"
              strokeLinecap="round"
              strokeOpacity="0.4"
            />
            <motion.path
              d="M292 38 H228 L206 60"
              stroke="#8B5CF6"
              strokeWidth="2"
              strokeLinecap="round"
              strokeOpacity="0.4"
            />
            <circle cx="18" cy="42" r="4" fill="#6366F1" />
            <circle cx="302" cy="118" r="4" fill="#06B6D4" />
            <circle cx="28" cy="122" r="3.5" fill="#EC4899" />
            <circle cx="292" cy="38" r="3.5" fill="#8B5CF6" />
          </motion.svg>

          {/* Floating Code Chips */}
          <motion.div
            style={{ x: frontX, y: frontY }}
            animate={{ y: [0, -6, 0] }}
            transition={{ duration: 3.1, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute left-7 top-7 rounded-xl border border-[#6366F1]/25 bg-white/90 px-2.5 py-1 font-mono text-[11px] font-bold text-[#4F46E5] shadow-xs"
          >
            0101
          </motion.div>
          <motion.div
            style={{ x: midX, y: frontY }}
            animate={{ y: [0, 6, 0] }}
            transition={{ duration: 3.5, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute bottom-11 right-6 rounded-xl border border-[#06B6D4]/30 bg-white/90 px-2.5 py-1 font-mono text-[11px] font-bold text-[#0891B2] shadow-xs"
          >
            {'{ code }'}
          </motion.div>

          {/* True 6-Faced CSS 3D Spinning Cube */}
          <motion.div style={{ x: frontX, y: frontY, rotateX: cubeRotateX, rotateY: cubeRotateY, transformStyle: 'preserve-3d' }}>
            <motion.div
              animate={{
                rotateX: isTurbo ? [20, 380] : [18, 378],
                rotateY: isTurbo ? [25, 425] : [25, 385],
                scale: isTurbo ? [1, 1.2, 1] : 1,
              }}
              transition={{
                rotateX: { duration: isTurbo ? 1.1 : 11, repeat: Infinity, ease: 'linear' },
                rotateY: { duration: isTurbo ? 0.9 : 8.5, repeat: Infinity, ease: 'linear' },
                scale: { duration: 0.55 },
              }}
              style={{ transformStyle: 'preserve-3d' }}
              className="relative h-16 w-16"
            >
              {[
                { label: '</>', tf: 'translateZ(32px)', bg: 'from-[#6366F1] to-[#4F46E5]' },
                { label: '01', tf: 'rotateY(180deg) translateZ(32px)', bg: 'from-[#06B6D4] to-[#0891B2]' },
                { label: '{ }', tf: 'rotateY(90deg) translateZ(32px)', bg: 'from-[#8B5CF6] to-[#7C3AED]' },
                { label: 'λ', tf: 'rotateY(-90deg) translateZ(32px)', bg: 'from-[#EC4899] to-[#DB2777]' },
                { label: '⚡', tf: 'rotateX(90deg) translateZ(32px)', bg: 'from-[#F59E0B] to-[#EA580C]' },
                { label: 'AI', tf: 'rotateX(-90deg) translateZ(32px)', bg: 'from-[#10B981] to-[#059669]' },
              ].map((face) => (
                <div
                  key={face.label}
                  style={{ transform: face.tf }}
                  className={`absolute inset-0 flex items-center justify-center rounded-xl border border-white/55 bg-gradient-to-br ${face.bg} font-mono text-base font-extrabold text-white shadow-md opacity-95`}
                >
                  {face.label}
                </div>
              ))}
            </motion.div>
          </motion.div>
        </div>
      )}

      {/* THEME 3: MATH — 3D Floating Geometric Polyhedra + Morphing Sine Wave */}
      {theme === 'math' && (
        <div className="relative flex h-full w-full items-center justify-center">
          {/* Animated 2D Mathematical Sine Curve */}
          <motion.svg
            style={{ x: midX, y: midY }}
            viewBox="0 0 320 140"
            fill="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <motion.path
              d="M-10 86 Q 35 28, 80 86 T 170 86 T 260 86 T 340 86"
              stroke={`url(#${mathWaveGradId})`}
              strokeWidth="4"
              strokeLinecap="round"
              style={{ transformOrigin: '160px 86px' }}
              animate={
                isTurbo
                  ? { scaleY: [1, -1.15, 1] }
                  : { x: [0, -24, 0], scaleY: 1 }
              }
              transition={{ duration: isTurbo ? 0.65 : 5, repeat: isTurbo ? 0 : Infinity, ease: 'easeInOut' }}
            />
            <defs>
              <linearGradient id={mathWaveGradId} x1="0" y1="0" x2="320" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#F59E0B" />
                <stop offset="50%" stopColor="#FF5A36" />
                <stop offset="100%" stopColor="#6366F1" />
              </linearGradient>
            </defs>
          </motion.svg>

          {/* 3D Floating Geometric Trio */}
          <motion.div
            style={{ x: frontX, y: frontY }}
            className="relative flex items-center gap-6"
          >
            {/* Spinning 3D-shaded Coral Prism */}
            <motion.div
              animate={
                isTurbo
                  ? { rotate: [0, 360], scale: [1, 1.24, 1] }
                  : { y: [0, -8, 0], rotate: [-6, 6, -6] }
              }
              transition={{ duration: isTurbo ? 0.75 : 3.4, repeat: isTurbo ? 0 : Infinity, ease: 'easeInOut' }}
            >
              <svg viewBox="0 0 64 64" className="h-14 w-14 drop-shadow-[0_10px_14px_rgba(255,90,54,0.28)]">
                <polygon points="32,6 58,52 32,44" fill="#FF5A36" />
                <polygon points="32,6 6,52 32,44" fill="#FF8A5B" />
                <polygon points="6,52 58,52 32,44" fill="#C83516" />
              </svg>
            </motion.div>

            {/* Central Golden Pi Medallion */}
            <motion.div
              animate={
                isTurbo
                  ? { rotateY: [0, 360], scale: [1, 1.22, 1] }
                  : { y: [0, 6, 0], rotateZ: [0, 5, 0, -5, 0] }
              }
              transition={{ duration: isTurbo ? 0.7 : 4.2, repeat: isTurbo ? 0 : Infinity, ease: 'easeInOut' }}
              className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F59E0B] via-[#F97316] to-[#FF5A36] text-3xl font-black text-white shadow-[0_14px_24px_-8px_rgba(245,158,11,0.6)] ring-4 ring-white/80"
            >
              π
            </motion.div>

            {/* Emerald Isometric Cube */}
            <motion.div
              animate={
                isTurbo
                  ? { rotate: [0, -360], scale: [1, 1.22, 1] }
                  : { y: [0, -7, 0], rotate: [8, -8, 8] }
              }
              transition={{ duration: isTurbo ? 0.8 : 3.8, repeat: isTurbo ? 0 : Infinity, ease: 'easeInOut' }}
            >
              <svg viewBox="0 0 64 64" className="h-14 w-14 drop-shadow-[0_10px_14px_rgba(16,185,129,0.26)]">
                <polygon points="32,6 56,20 32,34 8,20" fill="#34D399" />
                <polygon points="8,20 32,34 32,58 8,44" fill="#059669" />
                <polygon points="56,20 32,34 32,58 56,44" fill="#10B981" />
              </svg>
            </motion.div>
          </motion.div>
        </div>
      )}

      {/* THEME 4: EXAM / SPECIAL PREP — Interactive Launching Academic Rocket & Star Orbit */}
      {theme === 'exam' && (
        <div className="relative flex h-full w-full items-center justify-center">
          {/* Twinkling Background Stars */}
          <motion.div style={{ x: midX, y: midY }} className="pointer-events-none absolute inset-0">
            {[
              { left: '16%', top: '22%', size: 12, color: '#F59E0B', delay: 0 },
              { left: '80%', top: '20%', size: 15, color: '#FF5A36', delay: 0.5 },
              { left: '24%', top: '72%', size: 10, color: '#6366F1', delay: 0.9 },
              { left: '76%', top: '68%', size: 12, color: '#10B981', delay: 0.3 },
            ].map((star, idx) => (
              <motion.svg
                key={idx}
                viewBox="0 0 24 24"
                style={{ left: star.left, top: star.top, width: star.size, height: star.size }}
                animate={{ scale: [0.8, 1.3, 0.8], opacity: [0.55, 1, 0.55], rotate: [0, 20, 0] }}
                transition={{ duration: 2.4, delay: star.delay, repeat: Infinity }}
                className="absolute"
              >
                <path
                  d="M12 2L14.7 9.3L22 12L14.7 14.7L12 22L9.3 14.7L2 12L9.3 9.3Z"
                  fill={star.color}
                />
              </motion.svg>
            ))}
          </motion.div>

          {/* Orbit Ring behind Rocket */}
          <motion.div
            style={{ x: midX, y: midY, transform: 'rotateX(65deg) rotateZ(-14deg)' }}
            className="pointer-events-none absolute h-28 w-44 rounded-full border-2 border-dashed border-[#059669]/35"
          />

          {/* Interactive Rocket */}
          <motion.div
            style={{ x: frontX, y: frontY }}
            animate={
              isTurbo
                ? { y: [0, -34, 8, 0], scale: [1, 1.15, 0.96, 1], rotate: [-12, -2, -12] }
                : { y: [0, -9, 0], rotate: [-12, -8, -12] }
            }
            transition={{ duration: isTurbo ? 0.85 : 2.8, repeat: isTurbo ? 0 : Infinity, ease: 'easeInOut' }}
            className="relative"
          >
            <svg viewBox="0 0 96 108" className="h-28 w-24 drop-shadow-[0_14px_18px_rgba(5,150,105,0.24)]">
              {/* Thruster Flame */}
              <motion.path
                d="M48 76 C56 84 54 98 48 104 C42 98 40 84 48 76 Z"
                fill="#F59E0B"
                animate={{ scaleY: isTurbo ? [1, 1.55, 1.1] : [0.88, 1.18, 0.88] }}
                style={{ originX: '48px', originY: '76px' }}
                transition={{ duration: isTurbo ? 0.2 : 0.45, repeat: Infinity }}
              />
              <motion.path
                d="M48 78 C52 84 51 92 48 96 C45 92 44 84 48 78 Z"
                fill="#FF5A36"
                animate={{ scaleY: [0.85, 1.25, 0.85] }}
                style={{ originX: '48px', originY: '78px' }}
                transition={{ duration: 0.35, repeat: Infinity }}
              />
              {/* Left & Right Fins */}
              <path d="M31 54 L16 74 L33 70 Z" fill="#FF5A36" />
              <path d="M65 54 L80 74 L63 70 Z" fill="#FF5A36" />
              {/* Main Rocket Hull */}
              <path
                d="M48 10 C62 22 68 44 64 72 H32 C28 44 34 22 48 10 Z"
                fill="#FFFFFF"
                stroke="#111827"
                strokeWidth="2.8"
                strokeLinejoin="round"
              />
              {/* Nose Cone */}
              <path d="M48 10 C55 17 60 24 62 31 H34 C36 24 41 17 48 10 Z" fill="#059669" />
              {/* Cabin Window */}
              <circle cx="48" cy="48" r="10" fill="#6366F1" stroke="#FFFFFF" strokeWidth="3" />
              <circle cx="45" cy="45" r="3" fill="#FFFFFF" opacity="0.7" />
              {/* Booster Base */}
              <rect x="36" y="72" width="24" height="6" rx="3" fill="#111827" />
            </svg>
          </motion.div>
        </div>
      )}

      {/* THEME 5: LANGUAGE / GENERAL — Magic Open Book + Looping Paper Plane */}
      {theme === 'language' && (
        <div className="relative flex h-full w-full items-center justify-center">
          {/* Dashed Flight Loop */}
          <motion.svg
            style={{ x: midX, y: midY }}
            viewBox="0 0 320 150"
            fill="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <path
              d="M48 112 C 95 26, 215 18, 266 64"
              stroke="#EC4899"
              strokeOpacity="0.35"
              strokeWidth="2.5"
              strokeDasharray="6 6"
            />
          </motion.svg>

          {/* Animated Open Storybook */}
          <motion.div
            style={{ x: midX, y: frontY }}
            animate={isTurbo ? { scale: [1, 1.12, 1], y: [0, -8, 0] } : { y: [0, -4, 0] }}
            transition={{ duration: isTurbo ? 0.6 : 3.2, repeat: isTurbo ? 0 : Infinity, ease: 'easeInOut' }}
            className="mt-6"
          >
            <svg viewBox="0 0 128 84" className="h-20 w-32 drop-shadow-[0_12px_16px_rgba(236,72,153,0.2)]">
              <path d="M12 18 Q40 8 64 22 V72 Q40 58 12 68 Z" fill="#FFFFFF" stroke="#EC4899" strokeWidth="3" />
              <path d="M116 18 Q88 8 64 22 V72 Q88 58 116 68 Z" fill="#FFFDF8" stroke="#8B5CF6" strokeWidth="3" />
              <line x1="24" y1="34" x2="52" y2="38" stroke="#F472B6" strokeWidth="3" strokeLinecap="round" />
              <line x1="24" y1="46" x2="50" y2="50" stroke="#F472B6" strokeWidth="3" strokeLinecap="round" opacity="0.6" />
              <line x1="76" y1="38" x2="104" y2="34" stroke="#8B5CF6" strokeWidth="3" strokeLinecap="round" />
              <line x1="78" y1="50" x2="104" y2="46" stroke="#8B5CF6" strokeWidth="3" strokeLinecap="round" opacity="0.6" />
            </svg>
          </motion.div>

          {/* Soaring Origami Paper Plane */}
          <motion.div
            style={{ x: frontX, y: frontY }}
            animate={
              isTurbo
                ? { x: [0, 36, -24, 0], y: [-14, -36, -6, -14], rotate: [0, 360] }
                : { x: [-12, 18, -12], y: [-24, -36, -24], rotate: [-6, 8, -6] }
            }
            transition={{ duration: isTurbo ? 0.85 : 3.8, repeat: isTurbo ? 0 : Infinity, ease: 'easeInOut' }}
            className="absolute right-12 top-11"
          >
            <svg viewBox="0 0 48 48" className="h-11 w-11 drop-shadow-md">
              <polygon points="44,6 4,22 22,28" fill="#FF5A36" />
              <polygon points="44,6 22,28 28,44" fill="#F59E0B" />
              <polygon points="22,28 19,39 27,32" fill="#C83516" />
            </svg>
          </motion.div>
        </div>
      )}

      {/* THEME 6: MEDICAL / BIOLOGY — 3D Twisting DNA Double Helix + Live ECG Pulse + Medical Emblem */}
      {theme === 'medical' && (
        <div className="relative flex h-full w-full items-center justify-center gap-6">
          {/* Animated Background ECG Heartbeat Line */}
          <motion.svg
            style={{ x: midX, y: midY }}
            viewBox="0 0 320 140"
            fill="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <motion.path
              d="M0 78 H70 L84 78 L96 42 L110 108 L124 60 L134 78 H192 L206 78 L218 48 L230 102 L242 64 L252 78 H320"
              stroke="#E11D48"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeOpacity="0.32"
              strokeDasharray="16 8"
              animate={{ strokeDashoffset: [0, -72] }}
              transition={{ duration: isTurbo ? 0.9 : 3.8, repeat: Infinity, ease: 'linear' }}
            />
          </motion.svg>

          {/* 3D Rotating DNA Double Helix Stack */}
          <motion.div
            style={{ x: midX, y: midY, transformStyle: 'preserve-3d' }}
            animate={isTurbo ? { scale: [1, 1.15, 1] } : { y: [0, -4, 0] }}
            transition={{ duration: isTurbo ? 0.65 : 3.4, repeat: isTurbo ? 0 : Infinity, ease: 'easeInOut' }}
            className="relative flex h-28 w-24 flex-col justify-between py-1"
          >
            {[0, 1, 2, 3, 4, 5].map((rung) => (
              <motion.div
                key={rung}
                animate={{
                  rotateY: isTurbo ? [rung * 36, rung * 36 + 360] : [rung * 36, rung * 36 + 360],
                }}
                transition={{
                  duration: isTurbo ? 1.1 : 4.8,
                  repeat: Infinity,
                  ease: 'linear',
                }}
                style={{ transformStyle: 'preserve-3d' }}
                className="relative flex h-3.5 w-full items-center justify-between"
              >
                <span className="h-3.5 w-3.5 rounded-full bg-gradient-to-br from-[#E11D48] to-[#FB7185] shadow-sm" />
                <span className="h-[2.5px] flex-1 bg-gradient-to-r from-[#E11D48]/60 via-[#94A3B8]/50 to-[#14B8A6]/60" />
                <span className="h-3.5 w-3.5 rounded-full bg-gradient-to-br from-[#14B8A6] to-[#0EA5E9] shadow-sm" />
              </motion.div>
            ))}
          </motion.div>

          {/* 3D Floating Medical Shield Emblem */}
          <motion.div
            style={{ x: frontX, y: frontY, rotateX: cubeRotateX, rotateY: cubeRotateY, transformStyle: 'preserve-3d' }}
            animate={
              isTurbo
                ? { scale: [1, 1.24, 0.96, 1], rotateZ: [0, -10, 10, 0] }
                : { y: [0, -7, 0], scale: [1, 1.04, 1] }
            }
            transition={{ duration: isTurbo ? 0.7 : 2.8, repeat: isTurbo ? 0 : Infinity, ease: 'easeInOut' }}
            className="relative flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-[#E11D48] via-[#F43F5E] to-[#FB7185] shadow-[0_16px_28px_-8px_rgba(225,29,72,0.52)] ring-4 ring-white/85"
          >
            <svg viewBox="0 0 48 48" className="h-11 w-11 text-white drop-shadow-xs">
              <rect x="19" y="8" width="10" height="32" rx="3" fill="currentColor" />
              <rect x="8" y="19" width="32" height="10" rx="3" fill="currentColor" />
            </svg>
            <motion.span
              animate={{ scale: [1, 1.45, 1], opacity: [0.55, 0, 0.55] }}
              transition={{ duration: isTurbo ? 0.55 : 2.1, repeat: Infinity }}
              className="pointer-events-none absolute -inset-1.5 rounded-2xl border-2 border-[#E11D48]/50"
            />
          </motion.div>
        </div>
      )}

      {/* Interactive Radial Particle Burst Layer */}
      <AnimatePresence>
        {burst && (
          <div
            key={burst.burstKey}
            style={{ left: burst.x, top: burst.y }}
            className="pointer-events-none absolute z-20"
          >
            {burst.particles.map((p) => (
              <motion.span
                key={p.id}
                initial={{ x: 0, y: 0, scale: 0.3, opacity: 1, rotate: 0 }}
                animate={{
                  x: p.dx,
                  y: p.dy,
                  scale: [0.5, p.scale * 1.15, 0],
                  opacity: [1, 1, 0],
                  rotate: p.rotate,
                }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                style={{ color: p.color }}
                className="absolute -translate-x-1/2 -translate-y-1/2 font-mono text-sm font-black drop-shadow-xs"
              >
                {p.symbol}
              </motion.span>
            ))}
          </div>
        )}
      </AnimatePresence>

      {/* Playful Minimal Corner Interaction Prompt */}
      <div className="pointer-events-none absolute bottom-2.5 right-3 z-10 flex items-center gap-1 rounded-full bg-white/88 px-2.5 py-1 text-[10px] font-bold text-[#374151] shadow-xs transition-transform duration-200 group-hover/stage:scale-105">
        <Sparkles className="h-3 w-3" style={{ color: styleMeta.accent }} />
        <span>
          {tapCount > 0
            ? lang === 'bn'
              ? `আবার ট্যাপ! ×${tapCount}`
              : `Tap again! ×${tapCount}`
            : lang === 'bn'
              ? styleMeta.badgeTextBn
              : styleMeta.badgeTextEn}
        </span>
      </div>
    </div>
  );
}
