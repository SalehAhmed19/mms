import React from 'react';
import { useLocation } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Info, Loader2, X, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/utils';
import { useAuth } from '../../contexts/AuthContext';
import { getGuideByPathname, type BilingualGuide } from '../../lib/featureGuides';
import { PageGuideBadge } from './HelpTooltip';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold transition-colors duration-150 rounded-[8px] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4263EB] focus-visible:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';

  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'bg-[#4263EB] text-white hover:bg-[#3451C7] active:bg-[#2B44B0]',
    secondary: 'bg-[#EEF2FF] text-[#4263EB] hover:bg-[#E0E7FF]',
    outline: 'bg-white text-[#172033] border border-[#E7EBF2] hover:bg-[#F8FAFC]',
    ghost: 'bg-transparent text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#172033]',
    danger: 'bg-[#D94848] text-white hover:bg-[#BE3A3A]',
  };

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'h-8 px-3 text-[13px]',
    md: 'h-10 px-4 text-[14px]',
    lg: 'h-11 px-5 text-[14px]',
    icon: 'h-9 w-9 p-0',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(base, variants[variant], sizes[size], className)}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({
  className,
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'bg-white border border-[#E7EBF2] rounded-[12px] shadow-[0_1px_2px_rgba(16,24,40,0.03)]',
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  guide,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  guide?: BilingualGuide;
}) {
  const location = useLocation();
  const resolvedGuide = guide ?? getGuideByPathname(location.pathname);

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="text-[24px] sm:text-[26px] font-bold tracking-[-0.02em] text-[#243B64] leading-tight">
            {title}
          </h1>
          <PageGuideBadge guide={resolvedGuide} />
        </div>
        {description && (
          <p className="text-[14px] text-[#64748B] mt-1 leading-relaxed">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  error,
  helperText,
  required,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  helperText?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={htmlFor}
        className="block text-[13px] font-medium text-[#172033]"
      >
        {label}
        {required && <span className="text-[#D94848] ml-0.5">*</span>}
      </label>
      {children}
      {error ? (
        <p className="text-[12px] text-[#D94848]" role="alert">
          {error}
        </p>
      ) : helperText ? (
        <p className="text-[12px] text-[#64748B]">{helperText}</p>
      ) : null}
    </div>
  );
}

export const inputClass =
  'w-full h-10 px-3 text-[14px] text-[#172033] bg-white border border-[#E7EBF2] rounded-[8px] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#4263EB]/25 focus:border-[#4263EB] transition-colors disabled:bg-[#F8FAFC] disabled:text-[#64748B]';

export const selectClass =
  'w-full h-10 px-3 text-[14px] text-[#172033] bg-white border border-[#E7EBF2] rounded-[8px] focus:outline-none focus:ring-2 focus:ring-[#4263EB]/25 focus:border-[#4263EB] transition-colors';

export const textareaClass =
  'w-full px-3 py-2 text-[14px] text-[#172033] bg-white border border-[#E7EBF2] rounded-[8px] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#4263EB]/25 focus:border-[#4263EB] transition-colors';

type SemanticTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const STATUS_TONE_MAP: Record<string, SemanticTone> = {
  Active: 'success',
  Paid: 'success',
  Approved: 'success',
  Settled: 'success',
  Present: 'success',
  Synced: 'success',
  Verified: 'success',
  Completed: 'info',
  Waived: 'info',
  Excused: 'info',
  Submitted: 'info',
  Processing: 'info',
  Partial: 'warning',
  'Partially Paid': 'warning',
  'Partially Settled': 'warning',
  Pending: 'warning',
  'Under Review': 'warning',
  Late: 'warning',
  'Incomplete Session': 'warning',
  'Retry Scheduled': 'warning',
  Provisional: 'warning',
  Overdue: 'danger',
  Rejected: 'danger',
  Failed: 'danger',
  Suspended: 'danger',
  Withdrawn: 'danger',
  Resigned: 'danger',
  Absent: 'danger',
  Reversed: 'danger',
  Unpaid: 'neutral',
  Inactive: 'neutral',
  Archived: 'neutral',
  'Not Submitted': 'neutral',
  'Not Applicable': 'neutral',
  Refunded: 'neutral',
  Adjusted: 'info',
};

const TONE_STYLES: Record<SemanticTone, string> = {
  success: 'bg-[#EAF8F1] text-[#15966A]',
  warning: 'bg-[#FFF6E5] text-[#D99020]',
  danger: 'bg-[#FFF0F0] text-[#D94848]',
  info: 'bg-[#EEF5FF] text-[#3978D6]',
  neutral: 'bg-[#F1F5F9] text-[#64748B]',
};

/**
 * Semantic status indicator per UI Spec §2.1 & §5 (always communicates state via explicit text label + semantic color).
 */
export function StatusBadge({
  status,
  tone,
  className,
}: {
  status: string;
  tone?: SemanticTone;
  className?: string;
}) {
  const { t } = useTranslation();
  const resolvedTone = tone ?? STATUS_TONE_MAP[status] ?? 'neutral';
  const translated = t(`statuses.${status}`, { defaultValue: status });

  return (
    <span
      className={cn(
        'inline-flex items-center px-2.5 py-0.5 rounded-full text-[12px] font-semibold leading-5 whitespace-nowrap',
        TONE_STYLES[resolvedTone],
        className
      )}
    >
      {translated}
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  size = 'md',
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (!open) return null;

  const widths = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#172033]/40"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={cn(
          'w-full bg-white rounded-[16px] border border-[#E7EBF2] shadow-xl max-h-[92vh] flex flex-col overflow-hidden',
          widths[size]
        )}
      >
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-[#E7EBF2] shrink-0">
          <div>
            <h2 className="text-[17px] font-semibold text-[#243B64]">{title}</h2>
            {description && <p className="text-[13px] text-[#64748B] mt-0.5">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="h-8 w-8 rounded-[8px] flex items-center justify-center text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#172033] cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-5 sm:px-6 py-4 sm:py-5 overflow-y-auto flex-1">{children}</div>
        {footer && (
          <div className="px-5 sm:px-6 py-3.5 border-t border-[#E7EBF2] bg-[#F8FAFC] shrink-0 no-print">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6">
      <p className="text-[15px] font-semibold text-[#172033]">{title}</p>
      {description && <p className="text-[13px] text-[#64748B] mt-1 max-w-md">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-4">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 bg-[#F1F5F9] rounded-[8px] animate-pulse" />
      ))}
    </div>
  );
}

export function AccessRestrictedPanel() {
  const { t } = useTranslation();
  return (
    <Card className="p-8 text-center max-w-lg mx-auto my-12">
      <AlertTriangle className="h-9 w-9 text-[#D99020] mx-auto mb-3" />
      <h2 className="text-[18px] font-semibold text-[#243B64]">{t('common.restricted')}</h2>
      <p className="text-[14px] text-[#64748B] mt-1.5">{t('common.restrictedDesc')}</p>
    </Card>
  );
}

export function ToastHost() {
  const { toasts, dismissToast } = useAuth();
  if (toasts.length === 0) return null;

  const iconMap = {
    success: <CheckCircle2 className="h-4 w-4 text-[#15966A] shrink-0 mt-0.5" />,
    error: <AlertCircle className="h-4 w-4 text-[#D94848] shrink-0 mt-0.5" />,
    warning: <AlertTriangle className="h-4 w-4 text-[#D99020] shrink-0 mt-0.5" />,
    info: <Info className="h-4 w-4 text-[#3978D6] shrink-0 mt-0.5" />,
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none no-print">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="pointer-events-auto flex items-start gap-3 bg-white border border-[#E7EBF2] rounded-[12px] p-3.5 shadow-lg"
        >
          {iconMap[toast.variant]}
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-semibold text-[#172033]">{toast.title}</p>
            {toast.description && (
              <p className="text-[12px] text-[#64748B] mt-0.5">{toast.description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
            className="text-[#94A3B8] hover:text-[#172033] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
