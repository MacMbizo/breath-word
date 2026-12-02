// Shared 6-Point State primitives for desktop views (Offline, Skeleton Loading, Empty, Error + Retry, Undo).
// Uses Tailwind token classes bound to CSS variables from @breath-and-word/tokens (AGENTS.md rule 6).

import { useEffect, useState } from 'react';

import { useCoreRuntime } from '../CoreRuntime';
import { Icon, type IconName } from '../shell/Icon';
import { useCoreStore } from '../useCoreStore';

/** Subtle status pill shown when the browser is offline, sync is disconnected, or forced. */
export function OfflineBanner({
  forceVisible = false,
  message = 'Offline · Everything on your device still works',
}: {
  readonly forceVisible?: boolean;
  readonly message?: string;
}) {
  const { stores } = useCoreRuntime();
  const account = useCoreStore(stores.account);
  const sync = useCoreStore(stores.sync);
  const [browserOnline, setBrowserOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const visible = forceVisible || !browserOnline || (account.configured && sync.offline);
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-center gap-xs rounded-pill border border-hairline-strong bg-elevated px-md py-xs font-ui text-uiXs font-medium text-ink-secondary"
    >
      <Icon name="wifiOff" size={14} className="text-accent" />
      <span>{message}</span>
    </div>
  );
}

/** Accessible loading skeleton card honoring `prefers-reduced-motion` via `motion-safe:animate-pulse`. */
export function SkeletonCard({
  lines = 3,
  variant = 'card',
}: {
  readonly lines?: number;
  readonly variant?: 'card' | 'row';
}) {
  if (variant === 'row') {
    return (
      <div
        aria-hidden="true"
        className="flex items-center justify-between gap-md rounded-lg border border-hairline bg-surface p-lg"
      >
        <div className="flex flex-1 flex-col gap-xs">
          <div className="h-3.5 w-3/5 rounded-pill bg-elevated motion-safe:animate-pulse" />
          <div className="h-3 w-4/5 rounded-pill bg-elevated motion-safe:animate-pulse" />
        </div>
        <div className="h-9 w-20 rounded-pill bg-elevated motion-safe:animate-pulse" />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="flex flex-col gap-sm rounded-lg border border-hairline bg-surface p-lg"
    >
      {Array.from({ length: Math.max(1, lines) }, (_, idx) => (
        <div
          key={idx}
          className={`h-3 rounded-pill bg-elevated motion-safe:animate-pulse ${
            idx === 0 ? 'w-1/3' : idx === lines - 1 ? 'w-3/4' : 'w-full'
          }`}
        />
      ))}
    </div>
  );
}

/** Editorial empty-state card with crisp monochrome glyph and guided primary CTA. */
export function EmptyStateCard({
  icon,
  title,
  body,
  actionLabel,
  onAction,
  tone = 'default',
}: {
  readonly icon: IconName;
  readonly title: string;
  readonly body: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
  readonly tone?: 'default' | 'wash';
}) {
  return (
    <div className="flex flex-col items-center gap-md rounded-lg border border-hairline bg-surface p-xl text-center">
      <div
        className={`flex h-11 w-11 items-center justify-center rounded-full ${
          tone === 'wash' ? 'bg-accent-wash' : 'bg-elevated'
        }`}
      >
        <Icon name={icon} size={20} className="text-accent" />
      </div>
      <h3 className="font-display text-3xl font-normal text-ink-primary">{title}</h3>
      <p className="max-w-md font-ui text-uiSm leading-relaxed text-ink-secondary">{body}</p>
      {actionLabel !== undefined && onAction !== undefined && (
        <button
          type="button"
          onClick={onAction}
          className="rounded-pill bg-accent px-xl py-sm font-ui text-uiSm font-medium text-ink-on-accent transition hover:opacity-90"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/** Bordered error-recovery card using semantic red-letter ink and an optional retry CTA. */
export function ErrorStateCard({
  title,
  body,
  retryLabel = 'Try again',
  onRetry,
}: {
  readonly title: string;
  readonly body: string;
  readonly retryLabel?: string;
  readonly onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-sm rounded-lg border border-ink-red bg-surface p-lg"
    >
      <div className="flex items-center gap-xs font-ui text-uiSm font-semibold text-ink-red">
        <Icon name="alert" size={16} className="text-ink-red" />
        <span>{title}</span>
      </div>
      <p className="font-ui text-uiSm leading-relaxed text-ink-secondary">{body}</p>
      {onRetry !== undefined && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-pill bg-accent px-lg py-xs font-ui text-uiSm font-medium text-ink-on-accent transition hover:opacity-90"
        >
          {retryLabel}
        </button>
      )}
    </div>
  );
}

/** Floating Undo toast fixed in the bottom-right corner; auto-dismisses after 5.5s. */
export function UndoToast({
  label,
  onUndo,
  onDismiss,
}: {
  readonly label: string;
  readonly onUndo: () => void;
  readonly onDismiss: () => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 5500);
    return () => window.clearTimeout(timer);
  }, [label, onDismiss]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-6 right-6 z-40 flex max-w-md items-center justify-between gap-md rounded-pill border border-hairline-strong bg-surface px-lg py-sm shadow-lg"
    >
      <span className="truncate font-ui text-uiSm font-medium text-ink-primary">{label}</span>
      <button
        type="button"
        onClick={onUndo}
        className="shrink-0 font-ui text-uiSm font-semibold text-accent underline underline-offset-4 hover:opacity-80"
      >
        Undo
      </button>
    </div>
  );
}
