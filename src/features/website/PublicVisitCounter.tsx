import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Globe, Users } from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import { isPublicWebsiteVisitPath } from '../../lib/publicVisitTracker';

interface PublicVisitCounterProps {
  lang: 'bn' | 'en';
}

const VISITOR_STORAGE_KEY = 'mentorium_public_visitor_id';

function getOrCreatePublicVisitorId(): string {
  try {
    const existing = window.localStorage.getItem(VISITOR_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `pub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(VISITOR_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `pub_${Date.now().toString(36)}_fallback`;
  }
}

function toBanglaDigits(num: number): string {
  const digits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return num
    .toLocaleString('en-US')
    .replace(/\d/g, (d) => digits[Number(d)] ?? d);
}

/**
 * Animated bottom-left Unique Public Website Visit Counter.
 * Mounted EXCLUSIVELY on PublicWebsitePage — NEVER runs on MMS / admin / portal routes.
 */
export const PublicVisitCounter: React.FC<PublicVisitCounterProps> = ({ lang }) => {
  const [targetCount, setTargetCount] = useState<number | null>(null);
  const [displayCount, setDisplayCount] = useState(0);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let active = true;
    const path = window.location.pathname || '/';
    // Double-guard: never record MMS or portal paths
    if (!isPublicWebsiteVisitPath(path)) return;

    const visitorId = getOrCreatePublicVisitorId();
    apiRequest<{ uniqueVisits: number; isNewVisitor: boolean; counted: boolean }>(
      '/public/visits/track',
      {
        method: 'POST',
        body: { visitorId, sourcePath: path },
      }
    )
      .then((res) => {
        if (active && typeof res.data?.uniqueVisits === 'number') {
          setTargetCount(res.data.uniqueVisits);
        }
      })
      .catch(() => {
        // Fallback read-only GET if track call was transient
        apiRequest<{ uniqueVisits: number }>('/public/visits')
          .then((res) => {
            if (active && typeof res.data?.uniqueVisits === 'number') {
              setTargetCount(res.data.uniqueVisits);
            }
          })
          .catch(() => {});
      });

    return () => {
      active = false;
    };
  }, []);

  // Smooth eased odometer count-up animation whenever targetCount loads/updates
  useEffect(() => {
    if (targetCount === null) return;
    const startVal = displayCount;
    const endVal = targetCount;
    if (startVal === endVal) return;

    const durationMs = 750;
    const startTs = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const t = Math.min(1, (now - startTs) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayCount(Math.round(startVal + (endVal - startVal) * eased));
      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetCount]);

  if (targetCount === null) return null;

  const formattedNumber =
    lang === 'bn' ? toBanglaDigits(displayCount) : displayCount.toLocaleString('en-US');

  return (
    <motion.div
      data-testid="public-visit-counter"
      data-unique-visits={targetCount}
      initial={{ opacity: 0, y: 24, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 22 }}
      className="fixed bottom-[76px] left-3 z-40 md:bottom-5 md:left-5"
    >
      <motion.button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        onMouseEnter={() => setExpanded(true)}
        onMouseLeave={() => setExpanded(false)}
        whileHover={{ y: -2, scale: 1.02 }}
        whileTap={{ scale: 0.97 }}
        aria-label={
          lang === 'bn'
            ? `পাবলিক ওয়েবসাইট ইউনিক ভিজিট: ${targetCount}`
            : `Public website unique visits: ${targetCount}`
        }
        className="group flex items-center gap-2.5 rounded-2xl border border-[#111827]/12 bg-white px-3.5 py-2 text-left shadow-[0_14px_34px_-12px_rgba(17,24,39,0.28)] transition-colors hover:border-[#4F46E5]/35"
      >
        <motion.div
          animate={{ rotate: [0, 8, -8, 0] }}
          transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#4F46E5] to-[#FF5A36] text-white shadow-sm"
        >
          <Globe className="h-4 w-4" />
        </motion.div>

        <div className="leading-tight">
          <div className="flex items-baseline gap-1.5">
            <span
              data-testid="public-visit-count-value"
              className="font-mono text-sm font-extrabold text-[#111827] tabular-nums"
            >
              {formattedNumber}
            </span>
            <span className="text-[11px] font-bold text-[#4B5563]">
              {lang === 'bn' ? 'ইউনিক ভিজিট' : 'Unique Visits'}
            </span>
          </div>
          {expanded && (
            <motion.p
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              className="mt-0.5 flex items-center gap-1 text-[10px] font-semibold text-[#6B7280]"
            >
              <Users className="h-3 w-3 text-[#4F46E5]" />
              <span>
                {lang === 'bn' ? 'শুধু পাবলিক ওয়েবসাইট ভিজিট' : 'Public website visitors only'}
              </span>
            </motion.p>
          )}
        </div>
      </motion.button>
    </motion.div>
  );
};
