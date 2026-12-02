// FR-206 / C4 §4.1 — Account & sync surface (desktop) — redesigned with trust disclosure,
// labeled fields, red-letter errors, and offline states. Zero SQL (AGENTS.md rule 1).

import { useState } from 'react';

import { useCoreRuntime } from './CoreRuntime';
import { Icon } from './shell/Icon';
import { OfflineBanner } from './ui/ScreenState';
import { useCoreStore } from './useCoreStore';

const SECTION_LABEL = 'font-ui text-uiXs font-semibold uppercase tracking-wider text-ink-secondary';
const CARD = 'flex flex-col gap-md rounded-lg border border-hairline bg-surface p-xl';
const INPUT =
  'rounded-md border border-hairline-strong bg-canvas px-md py-sm font-ui text-uiSm text-ink-primary outline-none focus:border-accent';
const PRIMARY =
  'w-full rounded-pill bg-accent px-xl py-sm font-ui text-uiSm font-semibold text-ink-on-accent transition hover:opacity-90 disabled:opacity-40';
const OUTLINE =
  'self-start rounded-pill border border-hairline bg-elevated px-lg py-sm font-ui text-uiSm text-ink-primary transition hover:border-accent disabled:opacity-40';

export function AccountView() {
  const runtime = useCoreRuntime();
  const store = runtime.stores.account;
  const { configured, signedIn, session, upgrading, status, error, lastMigration } =
    useCoreStore(store);
  const sync = useCoreStore(runtime.stores.sync);

  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const busy = upgrading || status === 'loading';
  const passwordTooShort = mode === 'signUp' && password.length > 0 && password.length < 6;
  const canSubmit = email.trim().length > 0 && password.length > 0 && !passwordTooShort && !busy;

  function submit() {
    const trimmed = email.trim();
    if (mode === 'signIn') {
      void store.getState().signIn(trimmed, password);
    } else {
      void store.getState().signUp(trimmed, password);
    }
  }

  const syncLabel = sync.uploading || sync.downloading ? 'Syncing…' : sync.offline ? 'Offline' : 'Synced';

  return (
    <section className="mx-auto flex h-full max-w-2xl flex-col gap-md overflow-y-auto py-sm">
      <h2 className="font-display text-4xl font-normal text-ink-primary">Account &amp; Sync</h2>

      <OfflineBanner />

      {!configured && (
        <div className={CARD}>
          <span className={SECTION_LABEL}>Offline Guest Mode</span>
          <p className="font-ui text-uiMd leading-relaxed text-ink-primary">
            This build keeps everything on your device. Sign-in and cross-device sync are not set up
            here, so your notes, highlights and prayers stay private and local.
          </p>
          <TrustDisclosure />
        </div>
      )}

      {configured && signedIn && (
        <div className={CARD}>
          <div className="flex items-center justify-between gap-sm">
            <span className={SECTION_LABEL}>Signed in</span>
            <span className="rounded-pill bg-accent-wash px-md py-xxs font-ui text-uiXs font-medium text-accent-on-wash">
              {syncLabel}
            </span>
          </div>
          <p className="font-ui text-uiMd text-ink-primary">
            {session?.email ?? session?.userId ?? 'Your account'}
          </p>
          {lastMigration !== null && (
            <p className="font-ui text-uiSm text-ink-secondary">
              {`Linked ${lastMigration.totalMigrated} ${
                lastMigration.totalMigrated === 1 ? 'item' : 'items'
              } from this device to your account.`}
            </p>
          )}
          {upgrading && <p className="font-ui text-uiSm text-accent">Finishing your upgrade…</p>}
          <TrustDisclosure />
          <button
            type="button"
            disabled={busy}
            onClick={() => void store.getState().signOut()}
            className={OUTLINE}
          >
            Sign out
          </button>
        </div>
      )}

      {configured && !signedIn && (
        <div className={CARD}>
          <div
            role="tablist"
            aria-label="Account action"
            className="grid grid-cols-2 rounded-pill border border-hairline bg-sunken p-xxs"
          >
            {(
              [
                ['signIn', 'Sign in'],
                ['signUp', 'Create account'],
              ] as const
            ).map(([value, label]) => {
              const active = mode === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  disabled={busy}
                  onClick={() => setMode(value)}
                  className={`rounded-pill py-xs font-ui text-uiXs font-medium transition ${
                    active ? 'bg-surface text-ink-primary shadow-sm' : 'text-ink-secondary'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-xxs">
            <h3 className="font-ui text-uiMd font-semibold text-ink-primary">
              {mode === 'signIn' ? 'Sync across your devices' : 'Save everything you already started'}
            </h3>
            <p className="font-ui text-uiXs leading-relaxed text-ink-secondary">
              Everything you already saved on this device migrates seamlessly with zero data loss.
            </p>
          </div>

          <label className="flex flex-col gap-xxs">
            <span className="font-ui text-uiXs font-medium text-ink-secondary">Email</span>
            <input
              type="email"
              autoComplete="email"
              disabled={busy}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              value={email}
              className={INPUT}
            />
          </label>

          <label className="flex flex-col gap-xxs">
            <span className="font-ui text-uiXs font-medium text-ink-secondary">Password</span>
            <input
              type="password"
              autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
              disabled={busy}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              value={password}
              className={INPUT}
            />
            <span className={`font-ui text-uiXs ${passwordTooShort ? 'text-ink-red' : 'text-ink-secondary'}`}>
              {passwordTooShort
                ? 'Password must be at least 6 characters.'
                : 'At least 6 characters · Used only for account sign-in'}
            </span>
          </label>

          {error !== null && (
            <div
              role="alert"
              className="flex items-center gap-xs rounded-md border border-ink-red bg-surface p-md font-ui text-uiXs text-ink-red"
            >
              <Icon name="alert" size={14} className="shrink-0 text-ink-red" />
              <span>{error.userMessage}</span>
            </div>
          )}

          <TrustDisclosure />

          <button type="button" disabled={!canSubmit} onClick={submit} className={PRIMARY}>
            {busy ? 'Working…' : mode === 'signIn' ? 'Sign in & sync' : 'Create account & sync'}
          </button>
        </div>
      )}
    </section>
  );
}

function TrustDisclosure() {
  return (
    <div className="flex items-start gap-xs rounded-md border border-hairline bg-sunken p-md font-ui text-uiXs leading-relaxed text-ink-secondary">
      <Icon name="lock" size={14} className="mt-xxs shrink-0 text-accent" />
      <span>
        Private notes and testimonies are encrypted on your device (e2ee:v1) before sync. Zero tracking, zero ads.
      </span>
    </div>
  );
}
