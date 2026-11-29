import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { HelpCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import type { BilingualGuide, FeatureGuideCopy } from '../../lib/featureGuides';
import { cn } from '../../lib/utils';

export type TooltipPlacement = 'right' | 'top' | 'bottom' | 'left';

interface HelpTooltipProps {
  guide?: BilingualGuide;
  content?: FeatureGuideCopy;
  placement?: TooltipPlacement;
  delayMs?: number;
  className?: string;
  children: React.ReactElement;
}

interface Coords {
  top: number;
  left: number;
  resolvedPlacement: TooltipPlacement;
}

const TOOLTIP_WIDTH = 276;
const TOOLTIP_EST_HEIGHT = 128;
const GAP = 10;
const EDGE_PADDING = 12;

export function HelpTooltip({
  guide,
  content,
  placement = 'right',
  delayMs = 200,
  className,
  children,
}: HelpTooltipProps) {
  const { language } = useAuth();
  const tooltipId = useId();
  const triggerRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<Coords | null>(null);

  const copy: FeatureGuideCopy | undefined = content ?? (guide ? guide[language] : undefined);

  const computeCoords = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let resolved: TooltipPlacement = placement;
    if (placement === 'right' && rect.right + GAP + TOOLTIP_WIDTH > vw - EDGE_PADDING) {
      resolved = 'left';
    } else if (placement === 'left' && rect.left - GAP - TOOLTIP_WIDTH < EDGE_PADDING) {
      resolved = 'right';
    } else if (placement === 'top' && rect.top - GAP - TOOLTIP_EST_HEIGHT < EDGE_PADDING) {
      resolved = 'bottom';
    } else if (placement === 'bottom' && rect.bottom + GAP + TOOLTIP_EST_HEIGHT > vh - EDGE_PADDING) {
      resolved = 'top';
    }

    let top = 0;
    let left = 0;

    if (resolved === 'right') {
      left = rect.right + GAP;
      top = rect.top + rect.height / 2 - TOOLTIP_EST_HEIGHT / 2;
    } else if (resolved === 'left') {
      left = rect.left - GAP - TOOLTIP_WIDTH;
      top = rect.top + rect.height / 2 - TOOLTIP_EST_HEIGHT / 2;
    } else if (resolved === 'bottom') {
      left = rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2;
      top = rect.bottom + GAP;
    } else {
      left = rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2;
      top = rect.top - GAP - TOOLTIP_EST_HEIGHT;
    }

    left = Math.max(EDGE_PADDING, Math.min(left, vw - TOOLTIP_WIDTH - EDGE_PADDING));
    top = Math.max(EDGE_PADDING, Math.min(top, vh - TOOLTIP_EST_HEIGHT - EDGE_PADDING));

    setCoords({ top, left, resolvedPlacement: resolved });
  }, [placement]);

  const handleOpen = useCallback(() => {
    if (!copy) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      computeCoords();
      setOpen(true);
    }, delayMs);
  }, [copy, delayMs, computeCoords]);

  const handleClose = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setOpen(false);
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    computeCoords();
    const onScrollOrResize = () => computeCoords();
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, computeCoords]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  if (!copy) {
    return children;
  }

  const whatLabel = language === 'bn' ? 'কাজ' : 'What it does';
  const howLabel = language === 'bn' ? 'কীভাবে করবেন' : 'How to use';

  return (
    <>
      <span
        ref={triggerRef}
        className={cn('inline-flex min-w-0', className)}
        onMouseEnter={handleOpen}
        onMouseLeave={handleClose}
        onFocus={handleOpen}
        onBlur={handleClose}
        onPointerDown={handleClose}
        aria-describedby={open ? tooltipId : undefined}
      >
        {children}
      </span>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && coords && (
              <motion.div
                id={tooltipId}
                role="tooltip"
                initial={{ opacity: 0, scale: 0.96, y: coords.resolvedPlacement === 'top' ? 4 : -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                style={{
                  position: 'fixed',
                  top: coords.top,
                  left: coords.left,
                  width: TOOLTIP_WIDTH,
                }}
                className="z-[70] pointer-events-none rounded-[12px] bg-[#172033] text-white border border-[#2D3D5C] shadow-[0_14px_34px_rgba(15,23,42,0.28)] p-3.5 text-left"
              >
                <div className="text-[12.5px] font-semibold text-white leading-snug">
                  {copy.title}
                </div>
                <p className="mt-1.5 text-[11.5px] text-[#CBD5E1] leading-relaxed">
                  <span className="font-semibold text-[#93C5FD]">{whatLabel}: </span>
                  {copy.what}
                </p>
                <p className="mt-1.5 pt-1.5 border-t border-white/10 text-[11.5px] text-[#E2E8F0] leading-relaxed">
                  <span className="font-semibold text-[#6EE7B7]">{howLabel}: </span>
                  {copy.how}
                </p>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}

/**
 * Unobtrusive "?" icon placed next to page titles so admins can hover or focus
 * to read the current screen's purpose & step-by-step usage anytime.
 */
export function PageGuideBadge({ guide }: { guide?: BilingualGuide }) {
  const { language } = useAuth();
  if (!guide) return null;

  return (
    <HelpTooltip guide={guide} placement="bottom" delayMs={120}>
      <button
        type="button"
        aria-label={language === 'bn' ? 'এই পেইজের কাজ ও ব্যবহারবিধি' : 'Page guide: what this does and how to use'}
        className="inline-flex items-center justify-center h-6 w-6 rounded-full text-[#64748B] hover:text-[#4263EB] hover:bg-[#EEF2FF] transition-colors cursor-help focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4263EB]"
      >
        <HelpCircle className="h-4 w-4" />
      </button>
    </HelpTooltip>
  );
}
