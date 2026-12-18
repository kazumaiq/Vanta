import React, { memo } from "react";
import { X } from "lucide-react";
import { useUiStore } from "../store/ui.ts";
import { useT } from "../lib/i18n.ts";

export function GoogleMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function LanguageSwitcher() {
  const { locale, setLocale } = useT();
  return (
    <div
      role="group"
      aria-label="Language"
      className="inline-flex items-center rounded-lg border border-[#262632] bg-[#101016] p-0.5 text-[11px] font-medium"
    >
      <button
        type="button"
        onClick={() => setLocale("ru")}
        aria-pressed={locale === "ru"}
        className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
          locale === "ru" ? "bg-[#22222d] text-[#f4f4f6]" : "text-[#8b8b96] hover:text-[#e4e4e7]"
        }`}
      >
        RU
      </button>
      <button
        type="button"
        onClick={() => setLocale("en")}
        aria-pressed={locale === "en"}
        className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
          locale === "en" ? "bg-[#22222d] text-[#f4f4f6]" : "text-[#8b8b96] hover:text-[#e4e4e7]"
        }`}
      >
        EN
      </button>
    </div>
  );
}

export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="vanta-tile" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#17171c" />
          <stop offset="1" stopColor="#0c0c0f" />
        </linearGradient>
        <linearGradient
          id="vanta-mark"
          x1="0"
          y1="17"
          x2="0"
          y2="50"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#c4b5fd" />
          <stop offset="1" stopColor="#7c3aed" />
        </linearGradient>
      </defs>
      <rect
        x="0.5"
        y="0.5"
        width="63"
        height="63"
        rx="14.7"
        fill="url(#vanta-tile)"
        stroke="#2c2c34"
      />
      <polygon
        points="12.8,17.28 22.72,17.28 32,40.64 41.28,17.28 51.2,17.28 36.16,49.92 27.84,49.92"
        fill="url(#vanta-mark)"
      />
    </svg>
  );
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
}

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  ...props
}: ButtonProps) {
  const variants = {
    primary:
      "bg-gradient-to-b from-violet-500 to-violet-600 text-white hover:from-violet-400 hover:to-violet-600 border border-violet-400/35 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.22),0_4px_16px_-4px_rgba(124,58,237,0.55)] disabled:opacity-50",
    secondary:
      "bg-[#14141b] text-[#f4f4f6] hover:bg-[#1b1b25] border border-white/[0.09] hover:border-white/[0.16] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] disabled:opacity-50",
    ghost:
      "bg-transparent text-[#a1a1aa] hover:text-[#f4f4f6] hover:bg-white/[0.05] border border-transparent disabled:opacity-50",
    danger:
      "bg-red-500/12 text-red-300 hover:bg-red-500/20 border border-red-500/30 disabled:opacity-50",
  };
  const sizes = {
    sm: "h-8 px-3 text-xs rounded-lg gap-1.5",
    md: "h-10 px-4 text-sm rounded-lg gap-2",
    lg: "h-11 px-5 text-sm rounded-xl gap-2",
  };

  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center font-medium transition-all duration-150 active:scale-[0.985] cursor-pointer disabled:cursor-not-allowed disabled:active:scale-100 ${variants[variant]} ${sizes[size]} ${className}`}
    />
  );
}

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={`rounded-2xl vanta-surface ${className}`}>{children}</div>;
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "online" | "warning" | "danger" | "accent";
}) {
  const styles = {
    neutral: "bg-white/[0.04] text-[#9a9aa6] border-white/[0.08]",
    online: "bg-emerald-500/10 text-emerald-300 border-emerald-500/25",
    warning: "bg-amber-500/10 text-amber-300 border-amber-500/25",
    danger: "bg-red-500/10 text-red-300 border-red-500/25",
    accent: "bg-violet-500/12 text-violet-200 border-violet-500/30",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide ${styles[tone]}`}
    >
      {tone === "online" && (
        <span className="relative flex h-1.5 w-1.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60" />
          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400" />
        </span>
      )}
      {children}
    </span>
  );
}

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export function Input({ label, error, id, className = "", ...props }: InputProps) {
  const inputId = id ?? props.name;
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-medium text-[#a1a1aa]">
          {label}
        </label>
      )}
      <input
        id={inputId}
        {...props}
        className={`w-full h-10 rounded-lg bg-[#0d0d10] border px-3 text-sm text-[#f4f4f6] placeholder:text-[#52525b] transition-colors focus:border-violet-500 focus:outline-none ${
          error ? "border-red-500/60" : "border-[#26262e]"
        } ${className}`}
      />
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#121216] border border-[#272730] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 id="modal-title" className="text-base font-semibold text-[#f4f4f6]">
              {title}
            </h2>
            {description && <p className="mt-1 text-xs text-[#a1a1aa]">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[#71717a] hover:text-[#f4f4f6] hover:bg-[#1c1c23]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center rounded-2xl border border-dashed border-[#272730] bg-[#0e0e11] px-6 py-14">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#17171c] border border-[#272730] text-[#a1a1aa]">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-[#f4f4f6]">{title}</h3>
      <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#a1a1aa]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export const MetricBar = memo(function MetricBar({
  label,
  valueText,
  percent,
}: {
  label: string;
  valueText: string;
  percent: number;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const barColor =
    clamped >= 90
      ? "bg-gradient-to-r from-red-500 to-rose-400"
      : clamped >= 75
        ? "bg-gradient-to-r from-amber-500 to-amber-300"
        : "bg-gradient-to-r from-violet-600 to-violet-400";
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[#8e8e9a]">{label}</span>
        <span className="font-mono tabular-nums text-[#e4e4e7]">{valueText}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${barColor}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
});

/**
 * Lightweight zero-dependency SVG area chart for real-time telemetry.
 */
export const SparklineChart = memo(function SparklineChart({
  values,
  max = 100,
  height = 140,
  stroke = "#8b5cf6",
  label,
}: {
  values: number[];
  max?: number;
  height?: number;
  stroke?: string;
  label: string;
}) {
  const width = 560;
  const padY = 8;
  const usableH = height - padY * 2;
  const safeVals = values.length > 0 ? values : [0];
  const stepX = safeVals.length > 1 ? width / (safeVals.length - 1) : width;

  const points = safeVals.map((v, i) => {
    const x = safeVals.length > 1 ? i * stepX : width;
    const y = padY + usableH - (Math.max(0, Math.min(max, v)) / (max || 1)) * usableH;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const linePath =
    safeVals.length === 1
      ? `M 0,${points[0]!.split(",")[1]} L ${width},${points[0]!.split(",")[1]}`
      : `M ${points.join(" L ")}`;
  const areaPath = `${linePath} L ${width},${height} L 0,${height} Z`;
  const gradId = `grad-${label.replace(/[^a-z0-9]/gi, "")}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto block"
      role="img"
      aria-label={label}
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.01" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((r) => (
        <line
          key={r}
          x1="0"
          x2={width}
          y1={padY + usableH * r}
          y2={padY + usableH * r}
          stroke="#222229"
          strokeDasharray="3 4"
        />
      ))}
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
});

export function ToastViewport() {
  const { toasts, dismissToast } = useUiStore();
  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 right-4 z-50 flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm shadow-xl bg-[#141419] ${
            t.tone === "danger"
              ? "border-red-500/40 text-red-100"
              : t.tone === "success"
                ? "border-emerald-500/35 text-emerald-50"
                : "border-[#2a2a34] text-[#f4f4f6]"
          }`}
        >
          <div>
            <p className="font-medium text-xs">{t.title}</p>
            {t.description && <p className="mt-0.5 text-xs text-[#a1a1aa]">{t.description}</p>}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss notification"
            className="text-[#71717a] hover:text-[#f4f4f6]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
