import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { ONBOARDING_TOUR_STEPS } from '../../lib/featureGuides';
import { Button } from '../ui/primitives';

export const TOUR_STORAGE_KEY = 'mms_onboarding_tour_v1';

interface GuidedTourProps {
  open: boolean;
  onClose: (reason: 'completed' | 'skipped') => void;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const CARD_WIDTH = 380;
const CARD_HEIGHT_EST = 260;
const SPOTLIGHT_PAD = 6;

export function GuidedTour({ open, onClose }: GuidedTourProps) {
  const { language } = useAuth();
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState({ w: 1440, h: 900 });

  const totalSteps = ONBOARDING_TOUR_STEPS.length;
  const step = ONBOARDING_TOUR_STEPS[stepIndex] || ONBOARDING_TOUR_STEPS[0];
  const copy = step[language];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === totalSteps - 1;

  // Reset to step 0 each time the tour opens
  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open]);

  const measureTarget = useCallback(() => {
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    if (!step.targetSelector) {
      setTargetRect(null);
      return;
    }
    const el = document.querySelector(step.targetSelector) as HTMLElement | null;
    if (!el) {
      setTargetRect(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    // Skip hidden/off-screen elements (e.g., hidden desktop sidebar on narrow mobile)
    if (rect.width === 0 || rect.height === 0) {
      setTargetRect(null);
      return;
    }
    // Scroll target into view gently inside scrollable containers like sidebar
    if (rect.top < 20 || rect.bottom > window.innerHeight - 20) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setTargetRect({
      top: Math.max(8, rect.top - SPOTLIGHT_PAD),
      left: Math.max(8, rect.left - SPOTLIGHT_PAD),
      width: rect.width + SPOTLIGHT_PAD * 2,
      height: Math.min(rect.height + SPOTLIGHT_PAD * 2, window.innerHeight - 24),
    });
  }, [step.targetSelector]);

  useLayoutEffect(() => {
    if (!open) return;
    measureTarget();
    const timer = window.setTimeout(measureTarget, 220);
    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [open, stepIndex, measureTarget]);

  const handleNext = useCallback(() => {
    if (isLast) {
      onClose('completed');
    } else {
      setStepIndex((i) => Math.min(totalSteps - 1, i + 1));
    }
  }, [isLast, onClose, totalSteps]);

  const handleBack = useCallback(() => {
    setStepIndex((i) => Math.max(0, i - 1));
  }, []);

  // Keyboard shortcuts: Escape to skip, Right/Enter for next, Left for back
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose('skipped');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, handleNext, handleBack]);

  if (typeof document === 'undefined') return null;

  // Compute responsive card coordinates next to spotlight (or centered when no target)
  const cardWidth = Math.min(CARD_WIDTH, viewport.w - 32);
  let cardTop = Math.max(24, (viewport.h - CARD_HEIGHT_EST) / 2);
  let cardLeft = Math.max(16, (viewport.w - cardWidth) / 2);

  if (targetRect && step.placement !== 'center') {
    const gap = 18;
    if (step.placement === 'right' && targetRect.left + targetRect.width + gap + cardWidth <= viewport.w - 16) {
      cardLeft = targetRect.left + targetRect.width + gap;
      cardTop = Math.max(
        20,
        Math.min(targetRect.top, viewport.h - CARD_HEIGHT_EST - 24)
      );
    } else if (step.placement === 'bottom' && targetRect.top + targetRect.height + gap + CARD_HEIGHT_EST <= viewport.h - 16) {
      cardTop = targetRect.top + targetRect.height + gap;
      cardLeft = Math.max(
        16,
        Math.min(
          targetRect.left + targetRect.width - cardWidth,
          viewport.w - cardWidth - 16
        )
      );
    } else if (targetRect.left - gap - cardWidth >= 16) {
      cardLeft = targetRect.left - gap - cardWidth;
      cardTop = Math.max(
        20,
        Math.min(targetRect.top, viewport.h - CARD_HEIGHT_EST - 24)
      );
    }
  }

  const progressPct = ((stepIndex + 1) / totalSteps) * 100;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="guided-tour-root"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="fixed inset-0 z-[80] no-print"
          role="dialog"
          aria-modal="true"
          aria-label={language === 'bn' ? 'ওয়েবসাইট ওভারভিউ টিউটোরিয়াল' : 'Interactive Platform Walkthrough'}
        >
          {/* Dimmed backdrop when no spotlight target (centered intro) */}
          {!targetRect && (
            <div
              className="fixed inset-0 bg-[#0F172A]/56"
              onClick={() => onClose('skipped')}
            />
          )}

          {/* Lightweight SVG Spotlight Cutout when targeting a live DOM region */}
          {targetRect && (
            <>
              <svg
                className="fixed inset-0 w-full h-full cursor-pointer"
                onClick={() => onClose('skipped')}
                aria-hidden="true"
              >
                <defs>
                  <mask id="mms-tour-spotlight-mask">
                    <rect x="0" y="0" width="100%" height="100%" fill="white" />
                    <rect
                      x={targetRect.left}
                      y={targetRect.top}
                      width={targetRect.width}
                      height={targetRect.height}
                      rx="12"
                      ry="12"
                      fill="black"
                    />
                  </mask>
                </defs>
                <rect
                  x="0"
                  y="0"
                  width="100%"
                  height="100%"
                  fill="rgba(15, 23, 42, 0.56)"
                  mask="url(#mms-tour-spotlight-mask)"
                />
              </svg>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{
                  opacity: 1,
                  top: targetRect.top,
                  left: targetRect.left,
                  width: targetRect.width,
                  height: targetRect.height,
                }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                style={{ position: 'fixed' }}
                className="rounded-[12px] ring-2 ring-[#4263EB] shadow-[0_0_0_4px_rgba(66,99,235,0.22)] pointer-events-none"
              />
            </>
          )}

          {/* Animated Walkthrough Card */}
          <motion.div
            key={step.id}
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            style={{
              position: 'fixed',
              top: cardTop,
              left: cardLeft,
              width: cardWidth,
            }}
            className="z-[85] bg-white rounded-[16px] border border-[#E7EBF2] shadow-[0_24px_60px_rgba(15,23,42,0.28)] overflow-hidden"
          >
            {/* Top progress bar */}
            <div className="h-1 w-full bg-[#EEF2FF]">
              <motion.div
                className="h-full bg-[#4263EB]"
                initial={false}
                animate={{ width: `${progressPct}%` }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              />
            </div>

            <div className="p-5">
              {/* Header row */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-9 w-9 rounded-[10px] bg-[#EEF2FF] text-[#4263EB] flex items-center justify-center shrink-0">
                    {isFirst ? (
                      <Sparkles className="h-4.5 w-4.5" />
                    ) : isLast ? (
                      <CheckCircle2 className="h-4.5 w-4.5" />
                    ) : (
                      <Compass className="h-4.5 w-4.5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[#4263EB] tracking-wide">
                      {copy.kicker}
                    </div>
                    <h2 className="text-[16px] font-bold text-[#243B64] leading-snug">
                      {copy.title}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onClose('skipped')}
                  aria-label={language === 'bn' ? 'টিউটোরিয়াল বন্ধ করুন' : 'Close tour'}
                  className="h-7 w-7 rounded-[8px] flex items-center justify-center text-[#94A3B8] hover:text-[#172033] hover:bg-[#F1F5F9] transition-colors cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Description */}
              <p className="mt-3 text-[13.5px] text-[#334155] leading-relaxed">
                {copy.description}
              </p>

              {/* Actionable How-To Tip */}
              <div className="mt-3 p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E7EBF2] text-[12.5px] text-[#243B64] leading-relaxed">
                <span className="font-semibold text-[#4263EB]">
                  {language === 'bn' ? 'কীভাবে শুরু করবেন: ' : 'How to use: '}
                </span>
                {copy.howTo}
              </div>

              {/* Step dots + Controls */}
              <div className="mt-4 pt-3.5 border-t border-[#E7EBF2] flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onClose('skipped')}
                    className="text-[12.5px] font-medium text-[#64748B] hover:text-[#172033] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {language === 'bn' ? 'স্কিপ করুন' : 'Skip Tour'}
                  </button>
                  <div className="hidden sm:flex items-center gap-1" aria-label="Tour progress">
                    {ONBOARDING_TOUR_STEPS.map((s, idx) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setStepIndex(idx)}
                        aria-label={`Step ${idx + 1}`}
                        className={`h-1.5 rounded-full transition-all cursor-pointer ${
                          idx === stepIndex
                            ? 'w-5 bg-[#4263EB]'
                            : idx < stepIndex
                            ? 'w-1.5 bg-[#93C5FD]'
                            : 'w-1.5 bg-[#CBD5E1]'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!isFirst && (
                    <Button variant="outline" size="sm" onClick={handleBack}>
                      <ArrowLeft className="h-3.5 w-3.5" />
                      {language === 'bn' ? 'পেছনে' : 'Back'}
                    </Button>
                  )}
                  <Button size="sm" onClick={handleNext}>
                    {isLast ? (
                      <>
                        {language === 'bn' ? 'শুরু করুন' : 'Finish Tour'}
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        {language === 'bn' ? 'পরবর্তী' : 'Next'}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
