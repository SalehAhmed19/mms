import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn, formatBdt } from '../../lib/utils';

interface PrivacyBlurContextValue {
  resetVersion: number;
  revealedCount: number;
  registerRevealChange: (delta: number) => void;
  hideAllAmounts: () => void;
}

const PrivacyBlurContext = createContext<PrivacyBlurContextValue>({
  resetVersion: 0,
  revealedCount: 0,
  registerRevealChange: () => {},
  hideAllAmounts: () => {},
});

export function PrivacyBlurProvider({ children }: { children: React.ReactNode }) {
  const [resetVersion, setResetVersion] = useState(0);
  const [revealedCount, setRevealedCount] = useState(0);

  const registerRevealChange = useCallback((delta: number) => {
    setRevealedCount((prev) => Math.max(0, prev + delta));
  }, []);

  const hideAllAmounts = useCallback(() => {
    setResetVersion((v) => v + 1);
    setRevealedCount(0);
  }, []);

  return (
    <PrivacyBlurContext.Provider
      value={{ resetVersion, revealedCount, registerRevealChange, hideAllAmounts }}
    >
      {children}
    </PrivacyBlurContext.Provider>
  );
}

export function usePrivacyBlur() {
  return useContext(PrivacyBlurContext);
}

export interface SensitiveAmountProps {
  amount?: number;
  withDecimals?: boolean;
  prefix?: string;
  suffix?: string;
  size?: 'sm' | 'md' | 'lg' | 'kpi';
  className?: string;
  label?: string;
  children?: React.ReactNode;
}

/**
 * Privacy-first tap-to-reveal monetary display for Teacher salaries & Student fees.
 * Renders beautifully blurred by default so shoulder-surfers cannot read private
 * financial figures on open screens; tapping smoothly reveals/re-blurs the figure.
 */
export function SensitiveAmount({
  amount,
  withDecimals = false,
  prefix = '',
  suffix = '',
  size = 'md',
  className,
  label,
  children,
}: SensitiveAmountProps) {
  const { resetVersion, registerRevealChange } = usePrivacyBlur();
  const [revealed, setRevealed] = useState(false);
  const revealedRef = useRef(false);

  // Re-blur automatically whenever global Hide All is triggered
  useEffect(() => {
    if (resetVersion > 0 && revealedRef.current) {
      revealedRef.current = false;
      setRevealed(false);
    }
  }, [resetVersion]);

  // Clean up revealed count if this component unmounts while revealed
  useEffect(() => {
    return () => {
      if (revealedRef.current) {
        registerRevealChange(-1);
        revealedRef.current = false;
      }
    };
  }, [registerRevealChange]);

  const toggleReveal = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const next = !revealed;
    revealedRef.current = next;
    setRevealed(next);
    registerRevealChange(next ? 1 : -1);
  };

  const formattedContent =
    children !== undefined
      ? children
      : `${prefix}${formatBdt(amount ?? 0, withDecimals)}${suffix}`;

  const sizeStyles: Record<NonNullable<SensitiveAmountProps['size']>, string> = {
    sm: 'px-1.5 py-0.5 rounded-[6px] gap-1',
    md: 'px-2 py-0.5 rounded-[7px] gap-1.5',
    lg: 'px-2.5 py-1 rounded-[8px] gap-2',
    kpi: 'px-2.5 py-1 rounded-[9px] gap-2',
  };

  const blurClass =
    size === 'kpi'
      ? 'blur-[8px]'
      : size === 'lg'
        ? 'blur-[7px]'
        : 'blur-[6px]';

  const iconSizeClass = size === 'kpi' || size === 'lg' ? 'h-4 w-4' : 'h-3.5 w-3.5';

  return (
    <button
      type="button"
      onClick={toggleReveal}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      aria-pressed={revealed}
      aria-label={
        revealed
          ? `${label || 'Amount'} revealed. Tap to hide.`
          : `${label || 'Amount'} hidden for privacy. Tap to reveal.`
      }
      title={revealed ? 'Tap to hide amount' : 'Tap to reveal amount'}
      data-sensitive-amount="true"
      data-revealed={revealed ? 'true' : 'false'}
      className={cn(
        'sensitive-amount-shell group inline-flex items-center align-baseline max-w-full border transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4263EB] focus-visible:ring-offset-1',
        sizeStyles[size],
        revealed
          ? 'bg-[#EEF2FF]/70 hover:bg-[#E0E7FF]/80 border-[#C7D2FE]/90'
          : 'bg-[#F1F5F9]/90 hover:bg-[#E6ECF5] border-[#DCE3EE] hover:border-[#C7D2FE]',
        className
      )}
    >
      <span
        className={cn(
          'sensitive-amount-value tabular-nums transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] whitespace-nowrap',
          revealed ? 'blur-0 opacity-100 select-text' : `${blurClass} opacity-75 select-none`
        )}
      >
        {formattedContent}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          'sensitive-amount-icon no-print inline-flex items-center justify-center shrink-0 transition-all duration-200',
          revealed
            ? 'text-[#4263EB]/65 group-hover:text-[#4263EB]'
            : 'text-[#64748B] group-hover:text-[#4263EB] group-hover:scale-110'
        )}
      >
        {revealed ? (
          <EyeOff className={iconSizeClass} />
        ) : (
          <Eye className={iconSizeClass} />
        )}
      </span>
    </button>
  );
}
