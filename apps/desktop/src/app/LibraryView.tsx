// FR-105 library (desktop) — redesigned with human pack names grouped under Translations and
// Study & Signals, Remove confirmation dialog, and 6-point states. Zero SQL (AGENTS.md rule 1).

import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  describePack,
  formatByteSize,
  parsePackManifest,
  type InstalledPack,
  type ManifestPackEntry,
  type PackDisplayGroup,
  type PackManifest,
} from '@breath-and-word/core';

import { packDownloadUrl, packManifestUrl } from '../config/pack-catalogue';
import { useCoreRuntime } from './CoreRuntime';
import { EmptyStateCard, ErrorStateCard, OfflineBanner, SkeletonCard } from './ui/ScreenState';
import { useCoreStore } from './useCoreStore';

const PHASE_LABELS: Record<string, string> = {
  downloading: 'Downloading',
  verifying: 'Verifying',
  extracting: 'Extracting',
  attaching: 'Attaching',
};

const GROUPS: readonly PackDisplayGroup[] = ['Translations', 'Study & Signals'];

interface LibraryRow {
  readonly packId: string;
  readonly group: PackDisplayGroup;
  readonly title: string;
  readonly badge: string;
  readonly description: string;
  readonly sizeLabel: string;
  readonly installed?: InstalledPack;
  readonly entry?: ManifestPackEntry;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function LibraryView() {
  const { stores } = useCoreRuntime();
  const { installed, storageBytes, status, error, progress } = useCoreStore(stores.packs);

  const [manifest, setManifest] = useState<PackManifest | null>(null);
  const [catalogueError, setCatalogueError] = useState<string | null>(null);
  const [loadingCatalogue, setLoadingCatalogue] = useState(false);
  const [busyPackId, setBusyPackId] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<LibraryRow | null>(null);

  const loadCatalogue = useCallback(async () => {
    setLoadingCatalogue(true);
    setCatalogueError(null);
    try {
      const response = await fetch(packManifestUrl());
      if (!response.ok) {
        throw new Error(`manifest request failed: HTTP ${response.status}`);
      }
      setManifest(parsePackManifest(await response.json()));
    } catch (cause) {
      setManifest(null);
      setCatalogueError(describeError(cause));
    } finally {
      setLoadingCatalogue(false);
    }
  }, []);

  useEffect(() => {
    void stores.packs.getState().refresh();
    void loadCatalogue();
  }, [stores, loadCatalogue]);

  useEffect(() => {
    if (confirmRemove === null) return undefined;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setConfirmRemove(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmRemove]);

  const runPackAction = useCallback(
    async (entry: ManifestPackEntry, action: 'install' | 'update') => {
      setBusyPackId(entry.packId);
      const resolved: ManifestPackEntry = { ...entry, downloadUrl: packDownloadUrl(entry) };
      try {
        if (action === 'install') {
          await stores.packs.getState().install(resolved);
        } else {
          await stores.packs.getState().update(resolved);
        }
      } finally {
        setBusyPackId(null);
      }
    },
    [stores],
  );

  const confirmAndRemove = useCallback(async () => {
    if (confirmRemove === null) return;
    const targetId = confirmRemove.packId;
    setConfirmRemove(null);
    setBusyPackId(targetId);
    try {
      await stores.packs.getState().remove(targetId);
    } finally {
      setBusyPackId(null);
    }
  }, [confirmRemove, stores]);

  const rows = useMemo<LibraryRow[]>(() => {
    const byId = new Map<string, LibraryRow>();
    for (const pack of installed) {
      const info = describePack(pack.packId, pack.packType);
      const sizeLabel = formatByteSize(pack.fileSizeBytes);
      byId.set(pack.packId, {
        packId: pack.packId,
        group: info.group,
        title: info.title,
        badge: info.badge,
        description: `${info.description} · ${sizeLabel}`,
        sizeLabel,
        installed: pack,
      });
    }
    for (const entry of manifest?.packs ?? []) {
      const existing = byId.get(entry.packId);
      const info = describePack(entry.packId, entry.packType);
      const sizeLabel = existing?.installed
        ? formatByteSize(existing.installed.fileSizeBytes)
        : formatByteSize(entry.uncompressedBytes);
      byId.set(entry.packId, {
        packId: entry.packId,
        group: info.group,
        title: info.title,
        badge: info.badge,
        description: `${info.description} · ${sizeLabel}`,
        sizeLabel,
        installed: existing?.installed,
        entry,
      });
    }
    return [...byId.values()];
  }, [installed, manifest]);

  const busy = busyPackId !== null || status === 'loading';
  const fraction =
    progress !== null && progress.totalBytes > 0
      ? Math.min(1, progress.receivedBytes / progress.totalBytes)
      : 0;
  const activeProgressInfo = progress !== null ? describePack(progress.packId, 'TRANSLATION') : null;

  return (
    <section className="mx-auto flex h-full max-w-4xl flex-col gap-md overflow-hidden py-sm">
      <header className="flex flex-wrap items-baseline justify-between gap-md">
        <div>
          <h2 className="font-display text-4xl font-normal text-ink-primary">Library</h2>
          <p className="font-ui text-uiXs text-ink-secondary">
            {`${formatByteSize(storageBytes)} offline · ${installed.length} installed · SHA-256 verified`}
          </p>
        </div>
        <button
          type="button"
          disabled={busy || loadingCatalogue}
          onClick={() => void loadCatalogue()}
          className="rounded-pill border border-hairline bg-elevated px-lg py-xs font-ui text-uiXs font-medium text-ink-primary transition hover:border-accent disabled:opacity-40"
        >
          {loadingCatalogue ? 'Checking…' : 'Refresh catalogue'}
        </button>
      </header>

      <OfflineBanner
        forceVisible={catalogueError !== null}
        message={
          catalogueError !== null
            ? `Catalogue unreachable · Your ${installed.length} installed pack${installed.length === 1 ? '' : 's'} still work offline`
            : undefined
        }
      />

      {error !== null && (
        <ErrorStateCard
          title="Pack action could not finish"
          body={error.userMessage}
          retryLabel="Refresh library"
          onRetry={() => void stores.packs.getState().refresh()}
        />
      )}

      {catalogueError !== null && (
        <ErrorStateCard
          title="Couldn’t reach the catalogue"
          body={`Your ${installed.length} installed pack${installed.length === 1 ? '' : 's'} still work offline (${catalogueError}).`}
          retryLabel="Retry catalogue"
          onRetry={() => void loadCatalogue()}
        />
      )}

      {progress !== null && progress.packId === busyPackId && (
        <div className="flex flex-col gap-xs rounded-lg border border-hairline bg-surface p-md">
          <span className="font-ui text-uiXs text-ink-secondary">
            {`${PHASE_LABELS[progress.phase] ?? progress.phase} ${activeProgressInfo?.title ?? progress.packId} · ${Math.round(
              fraction * 100,
            )}%`}
          </span>
          <div className="h-1.5 overflow-hidden rounded-pill bg-elevated">
            <div className="h-full bg-accent" style={{ width: `${fraction * 100}%` }} />
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto pr-xs">
        {(status === 'loading' || loadingCatalogue) && rows.length === 0 ? (
          <div className="grid grid-cols-1 gap-sm md:grid-cols-2">
            <SkeletonCard variant="row" />
            <SkeletonCard variant="row" />
            <SkeletonCard variant="row" />
            <SkeletonCard variant="row" />
          </div>
        ) : rows.length === 0 ? (
          <EmptyStateCard
            icon="library"
            title="No packs available yet"
            body="Start or refresh the catalogue to download Bibles and study resources for offline reading."
            actionLabel="Retry catalogue"
            onAction={() => void loadCatalogue()}
          />
        ) : (
          <div className="flex flex-col gap-lg pb-lg">
            {GROUPS.map((group) => {
              const groupRows = rows.filter((row) => row.group === group);
              if (groupRows.length === 0) return null;
              return (
                <div key={group} className="flex flex-col gap-sm">
                  <h3 className="font-ui text-uiXs font-semibold uppercase tracking-wider text-ink-secondary">
                    {group}
                  </h3>
                  <div className="grid grid-cols-1 gap-sm md:grid-cols-2">
                    {groupRows.map((row) => {
                      const hasUpdate =
                        row.installed !== undefined &&
                        row.entry !== undefined &&
                        row.installed.contentVersion !== row.entry.contentVersion;
                      const isBusy = busyPackId === row.packId;
                      return (
                        <article
                          key={row.packId}
                          className="flex flex-col justify-between gap-md rounded-lg border border-hairline bg-surface p-lg"
                        >
                          <div className="flex flex-col gap-xxs">
                            <div className="flex items-center justify-between gap-sm">
                              <span className="font-ui text-uiSm font-semibold text-ink-primary">
                                {row.title}
                              </span>
                              <span className="font-ui text-uiXs font-semibold uppercase tracking-wider text-ink-secondary">
                                {row.badge}
                              </span>
                            </div>
                            <p className="font-ui text-uiXs leading-relaxed text-ink-secondary">
                              {row.description}
                            </p>
                          </div>
                          <div className="flex justify-end">
                            {isBusy ? (
                              <span className="font-ui text-uiXs text-ink-secondary">Working…</span>
                            ) : hasUpdate && row.entry !== undefined ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void runPackAction(row.entry!, 'update')}
                                className="rounded-pill border border-accent bg-accent-wash px-lg py-xs font-ui text-uiXs font-semibold text-accent-on-wash transition hover:opacity-90 disabled:opacity-40"
                              >
                                {`Update v${row.entry.contentVersion}`}
                              </button>
                            ) : row.installed !== undefined ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmRemove(row)}
                                className="rounded-pill border border-hairline bg-elevated px-lg py-xs font-ui text-uiXs font-medium text-ink-secondary transition hover:text-ink-primary disabled:opacity-40"
                              >
                                Remove
                              </button>
                            ) : row.entry !== undefined ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void runPackAction(row.entry!, 'install')}
                                className="rounded-pill border border-accent bg-accent-wash px-lg py-xs font-ui text-uiXs font-semibold text-accent-on-wash transition hover:opacity-90 disabled:opacity-40"
                              >
                                Install
                              </button>
                            ) : null}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {confirmRemove !== null && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center p-lg backdrop-blur-sm"
          style={{ backgroundColor: 'color-mix(in srgb, var(--bw-bg-canvas) 78%, transparent)' }}
          role="dialog"
          aria-modal="true"
          aria-label={`Remove ${confirmRemove.title}`}
          onClick={() => setConfirmRemove(null)}
        >
          <div
            className="flex w-full max-w-md flex-col gap-md rounded-lg border border-hairline-strong bg-surface p-xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-3xl font-normal text-ink-primary">
              {`Remove ${confirmRemove.title}?`}
            </h3>
            <p className="font-ui text-uiSm leading-relaxed text-ink-secondary">
              {`This frees ${confirmRemove.sizeLabel} on your device. Your notes, highlights, and prayers remain untouched.`}
            </p>
            <div className="flex justify-end gap-sm pt-xs">
              <button
                type="button"
                onClick={() => setConfirmRemove(null)}
                className="rounded-pill border border-hairline bg-elevated px-lg py-sm font-ui text-uiSm font-medium text-ink-primary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmAndRemove()}
                className="rounded-pill bg-ink-red px-lg py-sm font-ui text-uiSm font-semibold text-ink-on-accent"
              >
                Remove pack
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
