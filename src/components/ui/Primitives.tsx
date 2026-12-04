import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export function Panel({
  id,
  children,
  className = '',
}: {
  id?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      id={id}
      className={`bg-[#0F172A] border border-slate-800/80 rounded-lg ${className}`}
    >
      {children}
    </div>
  );
}

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-800/80">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-100 text-balance">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-1 text-sm text-slate-400 max-w-3xl">{subtitle}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0 flex items-center gap-3">{action}</div> : null}
    </div>
  );
}

export function InlineMeta({ items }: { items: Array<string | number | null | undefined> }) {
  const valid = items.filter((item) => item !== null && item !== undefined && item !== '');
  if (valid.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 tabular-nums">
      {valid.map((item, index) => (
        <React.Fragment key={`${String(item)}-${index}`}>
          {index > 0 ? <span aria-hidden="true" className="text-slate-600">·</span> : null}
          <span>{item}</span>
        </React.Fragment>
      ))}
    </div>
  );
}

export function StatStrip({
  stats,
}: {
  stats: Array<{ label: string; value: string | number; hint?: string; tone?: 'cyan' | 'green' | 'neutral' }>;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-800/80 rounded-lg bg-[#0F172A] divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80">
      {stats.map((stat) => {
        const valueColor =
          stat.tone === 'cyan'
            ? 'text-cyan-400'
            : stat.tone === 'green'
              ? 'text-emerald-400'
              : 'text-slate-100';
        return (
          <div key={stat.label} className="p-5">
            <div className="text-xs font-medium text-slate-400">{stat.label}</div>
            <div className={`mt-2 text-2xl font-semibold tabular-nums font-mono ${valueColor}`}>
              {stat.value}
            </div>
            {stat.hint ? <div className="mt-1 text-xs text-slate-500">{stat.hint}</div> : null}
          </div>
        );
      })}
    </div>
  );
}

export function LoadingBlock({ rows = 4 }: { rows?: number }) {
  return (
    <div className="border border-slate-800/80 rounded-lg bg-[#0F172A] divide-y divide-slate-800/70" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="p-5 flex items-center justify-between gap-4">
          <div className="space-y-2 flex-1">
            <div className="h-4 w-1/3 bg-slate-800/80 rounded" />
            <div className="h-3 w-2/3 bg-slate-800/50 rounded" />
          </div>
          <div className="h-8 w-24 bg-slate-800/60 rounded" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="border border-slate-800/80 rounded-lg bg-[#0F172A] p-8 text-center">
      <h3 className="text-base font-medium text-slate-200">{title}</h3>
      <p className="mt-1.5 text-sm text-slate-400 max-w-md mx-auto">{description}</p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 px-4 py-2 text-sm font-medium rounded-md bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export function FeedbackBanner({
  type,
  message,
  onDismiss,
}: {
  type: 'error' | 'success' | 'info';
  message: string;
  onDismiss?: () => void;
}) {
  const styles =
    type === 'error'
      ? 'bg-red-950/50 border-red-800/70 text-red-200'
      : type === 'success'
        ? 'bg-emerald-950/50 border-emerald-800/70 text-emerald-200'
        : 'bg-cyan-950/50 border-cyan-800/70 text-cyan-200';

  const Icon = type === 'error' ? AlertTriangle : type === 'success' ? CheckCircle2 : Info;

  return (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 px-4 py-3 rounded-lg border text-sm ${styles}`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="w-4 h-4 mt-0.5 shrink-0" />
        <span>{message}</span>
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="p-0.5 rounded hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      ) : null}
    </div>
  );
}

export function DifficultyText({ level }: { level: 'Beginner' | 'Intermediate' | 'Advanced' }) {
  const color =
    level === 'Beginner'
      ? 'text-emerald-400'
      : level === 'Intermediate'
        ? 'text-cyan-400'
        : 'text-amber-400';
  return <span className={`font-medium ${color}`}>{level}</span>;
}

export function roleLabel(role: string): string {
  switch (role) {
    case 'super_admin':
      return 'Super Administrator';
    case 'admin':
      return 'Administrator';
    case 'instructor':
      return 'Instructor';
    default:
      return 'Student';
  }
}
