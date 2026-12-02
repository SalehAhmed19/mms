import React, { useRef, useState } from 'react';
import { motion, useReducedMotion, useScroll, useSpring } from 'motion/react';

export function ScrollProgressBar() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 32,
    restDelta: 0.001,
  });

  return (
    <motion.div
      aria-hidden="true"
      className="fixed top-0 left-0 right-0 z-50 h-[3px] origin-left bg-gradient-to-r from-[#FF5A36] via-[#FFB800] to-[#2952FF]"
      style={{ scaleX }}
    />
  );
}

interface TiltCardProps {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
  glowColor?: string;
}

export function TiltCard({
  children,
  className = '',
  maxTilt = 7,
  glowColor = 'rgba(41, 82, 255, 0.12)',
}: TiltCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const prefersReduced = useReducedMotion();
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReduced || e.pointerType === 'touch') return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const ry = (px - 0.5) * maxTilt * 2;
    const rx = (0.5 - py) * maxTilt * 2;
    setTilt({ rx, ry, gx: px * 100, gy: py * 100, active: true });
  };

  const handlePointerLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  };

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative"
      style={{ perspective: '1000px' }}
    >
      <motion.div
        animate={{
          rotateX: prefersReduced ? 0 : tilt.rx,
          rotateY: prefersReduced ? 0 : tilt.ry,
          y: tilt.active && !prefersReduced ? -4 : 0,
        }}
        transition={{ type: 'spring', stiffness: 320, damping: 26, mass: 0.6 }}
        style={{ transformStyle: 'preserve-3d' }}
        className={`relative overflow-hidden ${className}`}
      >
        {!prefersReduced && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-300"
            style={{
              opacity: tilt.active ? 1 : 0,
              background: `radial-gradient(280px circle at ${tilt.gx}% ${tilt.gy}%, ${glowColor}, transparent 70%)`,
            }}
          />
        )}
        <div className="relative z-10 h-full">{children}</div>
      </motion.div>
    </div>
  );
}

export function AnimatedAccentUnderline({ className = '' }: { className?: string }) {
  const prefersReduced = useReducedMotion();

  return (
    <svg
      viewBox="0 0 280 20"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    >
      <defs>
        <linearGradient id="mentoriumBrush" x1="0" y1="0" x2="280" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF5A36" />
          <stop offset="52%" stopColor="#FFB800" />
          <stop offset="100%" stopColor="#2952FF" />
        </linearGradient>
      </defs>
      <motion.path
        d="M6 14C66 4 148 3 274 11"
        stroke="url(#mentoriumBrush)"
        strokeWidth="6"
        strokeLinecap="round"
        initial={prefersReduced ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.9, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
      />
    </svg>
  );
}

export type AcademicEmblemKind = 'science' | 'ict' | 'math' | 'foundation';

export function AcademicSvgIllustration({
  kind,
  className = 'h-12 w-12',
}: {
  kind: AcademicEmblemKind;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();

  if (kind === 'science') {
    return (
      <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
        <rect x="4" y="4" width="56" height="56" rx="18" fill="#FFF0EB" />
        <motion.g
          style={{ originX: '32px', originY: '32px' }}
          animate={prefersReduced ? undefined : { rotate: 360 }}
          transition={{ duration: 18, repeat: Infinity, ease: 'linear' }}
        >
          <ellipse cx="32" cy="32" rx="19" ry="8" stroke="#FF5A36" strokeWidth="2.4" />
          <ellipse
            cx="32"
            cy="32"
            rx="19"
            ry="8"
            stroke="#2952FF"
            strokeWidth="2.4"
            transform="rotate(60 32 32)"
          />
          <ellipse
            cx="32"
            cy="32"
            rx="19"
            ry="8"
            stroke="#FFB800"
            strokeWidth="2.4"
            transform="rotate(120 32 32)"
          />
        </motion.g>
        <circle cx="32" cy="32" r="5" fill="#FF5A36" />
      </svg>
    );
  }

  if (kind === 'ict') {
    return (
      <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
        <rect x="4" y="4" width="56" height="56" rx="18" fill="#EEF3FF" />
        <motion.path
          d="M24 22L14 32L24 42"
          stroke="#2952FF"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          animate={prefersReduced ? undefined : { x: [-1.5, 1.5, -1.5] }}
          transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.path
          d="M40 22L50 32L40 42"
          stroke="#7C3AED"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          animate={prefersReduced ? undefined : { x: [1.5, -1.5, 1.5] }}
          transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
        />
        <path d="M35 19L29 45" stroke="#FF5A36" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }

  if (kind === 'math') {
    return (
      <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
        <rect x="4" y="4" width="56" height="56" rx="18" fill="#FFF8E1" />
        <motion.polygon
          points="32,14 49,44 15,44"
          stroke="#D97706"
          strokeWidth="2.8"
          strokeLinejoin="round"
          fill="#FFE599"
          fillOpacity="0.45"
          animate={prefersReduced ? undefined : { y: [-2, 2, -2] }}
          transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut' }}
        />
        <circle cx="32" cy="34" r="4.5" fill="#2952FF" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="4" width="56" height="56" rx="18" fill="#E8FBF3" />
      <motion.g
        animate={prefersReduced ? undefined : { y: [-1.8, 1.8, -1.8] }}
        transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
      >
        <path
          d="M15 24C21 21 27 21 32 25C37 21 43 21 49 24V44C43 41 37 41 32 45C27 41 21 41 15 44V24Z"
          fill="#00A878"
          fillOpacity="0.16"
          stroke="#00A878"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        <path d="M32 25V45" stroke="#00A878" strokeWidth="2.4" strokeLinecap="round" />
      </motion.g>
      <circle cx="44" cy="18" r="4" fill="#FFB800" />
    </svg>
  );
}

interface RevealSectionProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

export function RevealSection({ children, className = '', delay = 0 }: RevealSectionProps) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      initial={prefersReduced ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{ duration: 0.52, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
