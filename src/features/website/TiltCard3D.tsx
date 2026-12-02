import React, { useRef } from 'react';
import { motion, useMotionTemplate, useMotionValue, useSpring } from 'motion/react';

interface TiltCard3DProps {
  children: React.ReactNode;
  className?: string;
  glowColor?: string;
  maxTilt?: number;
}

/**
 * Interactive 3D perspective card with silky spring tilt & pointer specular sheen.
 * Automatically stays calm on coarse touch pointers and respects prefers-reduced-motion.
 */
export function TiltCard3D({
  children,
  className = '',
  glowColor = 'rgba(255, 90, 54, 0.14)',
  maxTilt = 6,
}: TiltCard3DProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const glowX = useMotionValue(50);
  const glowY = useMotionValue(50);
  const glowOpacity = useMotionValue(0);

  const rotateX = useSpring(rawX, { stiffness: 260, damping: 22, mass: 0.6 });
  const rotateY = useSpring(rawY, { stiffness: 260, damping: 22, mass: 0.6 });
  const smoothGlowOpacity = useSpring(glowOpacity, { stiffness: 240, damping: 26 });

  const sheenBackground = useMotionTemplate`radial-gradient(280px circle at ${glowX}% ${glowY}%, ${glowColor}, transparent 72%)`;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    rawY.set((px - 0.5) * 2 * maxTilt);
    rawX.set(-(py - 0.5) * 2 * maxTilt);
    glowX.set(px * 100);
    glowY.set(py * 100);
    glowOpacity.set(1);
  };

  const handlePointerLeave = () => {
    rawX.set(0);
    rawY.set(0);
    glowOpacity.set(0);
  };

  return (
    <div style={{ perspective: 1000 }} className="h-full">
      <motion.div
        ref={cardRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={{
          rotateX,
          rotateY,
          transformStyle: 'preserve-3d',
        }}
        className={`relative h-full will-change-transform ${className}`}
      >
        <motion.div
          aria-hidden="true"
          style={{
            background: sheenBackground,
            opacity: smoothGlowOpacity,
          }}
          className="pointer-events-none absolute inset-0 z-10 rounded-[inherit]"
        />
        {children}
      </motion.div>
    </div>
  );
}
