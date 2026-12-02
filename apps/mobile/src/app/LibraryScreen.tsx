// FR-105 Content Pack Manager (mobile) — redesigned with human pack names grouped under
// Translations and Study & Signals, Remove confirmation sheet, and 6-point states.
// Zero SQL here (AGENTS.md rule 1).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';

import { useRouter } from 'expo-router';

import {
  describePack,
  formatByteSize,
  parsePackManifest,
  type InstalledPack,
  type ManifestPackEntry,
  type PackDisplayGroup,
  type PackManifest,
} from '@breath-and-word/core';
import { FONT_FACES, FONT_SIZES, LINE_HEIGHTS, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { packDownloadUrl, packManifestUrl } from '../config/pack-server';
import { makeStyles, useTheme } from '../theme/ThemeProvider';
import { useCoreRuntime } from './CoreRuntime';
import { useNavClearance } from './nav/FloatingNav';
import { Icon } from './nav/Icon';
import { EmptyStateCard, ErrorStateCard, OfflineBanner, SkeletonCard } from './ui/ScreenState';
import { Sheet } from './ui/Sheet';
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
  readonly description: string;
  readonly sizeLabel: string;
  readonly installed?: InstalledPack;
  readonly entry?: ManifestPackEntry;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function LibraryScreen() {
  const styles = useStyles();
  const { colors: THEME } = useTheme();
  const router = useRouter();
  const clearance = useNavClearance();
  const runtime = useCoreRuntime();
  const packs = runtime.stores.packs;
  const { installed, storageBytes, status, error, progress } = useCoreStore(packs);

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
    void packs.getState().refresh();
    void loadCatalogue();
  }, [packs, loadCatalogue]);

  const runPackAction = useCallback(
    async (entry: ManifestPackEntry, action: 'install' | 'update') => {
      setBusyPackId(entry.packId);
      const resolved: ManifestPackEntry = { ...entry, downloadUrl: packDownloadUrl(entry) };
      try {
        if (action === 'install') {
          await packs.getState().install(resolved);
        } else {
          await packs.getState().update(resolved);
        }
      } finally {
        setBusyPackId(null);
      }
    },
    [packs],
  );

  const confirmAndRemove = useCallback(async () => {
    if (confirmRemove === null) return;
    const targetId = confirmRemove.packId;
    setConfirmRemove(null);
    setBusyPackId(targetId);
    try {
      await packs.getState().remove(targetId);
    } finally {
      setBusyPackId(null);
    }
  }, [confirmRemove, packs]);

  const rows = useMemo<LibraryRow[]>(() => {
    const byId = new Map<string, LibraryRow>();
    for (const pack of installed) {
      const info = describePack(pack.packId, pack.packType);
      const sizeLabel = formatByteSize(pack.fileSizeBytes);
      byId.set(pack.packId, {
        packId: pack.packId,
        group: info.group,
        title: info.title,
        description: `${info.description} · ${sizeLabel}`,
        sizeLabel,
        installed: pack,
      });
    }
    for (const entry of manifest?.packs ?? []) {
      const existing = byId.get(entry.packId);
      const info = describePack(entry.packId, entry.packType);
      const sizeLabel = formatByteSize(entry.uncompressedBytes);
      byId.set(entry.packId, {
        packId: entry.packId,
        group: info.group,
        title: info.title,
        description: `${info.description} · ${existing?.installed ? formatByteSize(existing.installed.fileSizeBytes) : sizeLabel}`,
        sizeLabel: existing?.installed ? formatByteSize(existing.installed.fileSizeBytes) : sizeLabel,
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
    <View style={styles.root}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: clearance }]}>
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <Text accessibilityRole="header" style={styles.title}>
              Library
            </Text>
            <Text style={styles.countBadge}>
              {`${installed.length} on device`}
            </Text>
          </View>
          <View style={styles.subtitleRow}>
            <Text style={styles.subtitle}>
              {`Offline storage · ${formatByteSize(storageBytes)} · SHA-256 verified`}
            </Text>
            <Pressable
              disabled={busy || loadingCatalogue}
              onPress={() => void loadCatalogue()}
              accessibilityRole="button"
              style={styles.refreshBtn}
            >
              <Text style={styles.refreshText}>{loadingCatalogue ? 'Checking…' : 'Refresh'}</Text>
            </Pressable>
          </View>
        </View>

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
            onRetry={() => void packs.getState().refresh()}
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
          <View style={styles.progressRow}>
            <Text style={styles.muted}>
              {`${PHASE_LABELS[progress.phase] ?? progress.phase} ${activeProgressInfo?.title ?? progress.packId} · ${Math.round(fraction * 100)}%`}
            </Text>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${fraction * 100}%` }]} />
            </View>
          </View>
        )}

        {(status === 'loading' || loadingCatalogue) && rows.length === 0 ? (
          <View style={styles.stack}>
            <SkeletonCard variant="row" />
            <SkeletonCard variant="row" />
            <SkeletonCard variant="row" />
          </View>
        ) : rows.length === 0 ? (
          <EmptyStateCard
            icon="library"
            title="No packs available yet"
            body="Start or refresh the catalogue to download Bibles and study resources for offline reading."
            actionLabel="Retry catalogue"
            onAction={() => void loadCatalogue()}
          />
        ) : (
          GROUPS.map((group) => {
            const groupRows = rows.filter((row) => row.group === group);
            if (groupRows.length === 0) return null;
            return (
              <View key={group} style={styles.group}>
                <Text style={styles.groupTitle}>{group.toUpperCase()}</Text>
                {groupRows.map((row) => {
                  const hasUpdate =
                    row.installed !== undefined &&
                    row.entry !== undefined &&
                    row.installed.contentVersion !== row.entry.contentVersion;
                  const isBusy = busyPackId === row.packId;
                  return (
                    <View key={row.packId} style={styles.card}>
                      <View style={styles.cardBody}>
                        <Text numberOfLines={1} style={styles.packName}>
                          {row.title}
                        </Text>
                        <Text style={styles.packDesc}>{row.description}</Text>
                      </View>
                      {isBusy ? (
                        <ActivityIndicator color={THEME.accent.primary} />
                      ) : hasUpdate && row.entry !== undefined ? (
                        <Pressable
                          disabled={busy}
                          onPress={() => void runPackAction(row.entry!, 'update')}
                          accessibilityRole="button"
                          accessibilityLabel={`Update ${row.title} to v${row.entry.contentVersion}`}
                          style={styles.installBtn}
                        >
                          <Text style={styles.installBtnText}>{`Update v${row.entry.contentVersion}`}</Text>
                        </Pressable>
                      ) : row.installed !== undefined ? (
                        <Pressable
                          disabled={busy}
                          onPress={() => setConfirmRemove(row)}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${row.title}`}
                          style={styles.removeBtn}
                        >
                          <Text style={styles.removeBtnText}>Remove</Text>
                        </Pressable>
                      ) : row.entry !== undefined ? (
                        <Pressable
                          disabled={busy}
                          onPress={() => void runPackAction(row.entry!, 'install')}
                          accessibilityRole="button"
                          accessibilityLabel={`Install ${row.title}`}
                          style={styles.installBtn}
                        >
                          <Text style={styles.installBtnText}>Install</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            );
          })
        )}

        <View style={styles.more}>
          <Text style={styles.groupTitle}>MORE</Text>
          <Pressable
            onPress={() => router.push('/account')}
            accessibilityRole="link"
            style={styles.moreRow}
          >
            <Text style={styles.moreText}>Account & sync</Text>
            <Icon name="chevronRight" size={16} color={THEME.text.secondary} />
          </Pressable>
          {__DEV__ && (
            <Pressable
              onPress={() => router.push('/diagnostics')}
              accessibilityRole="link"
              style={styles.moreRow}
            >
              <Text style={styles.moreText}>Developer diagnostics</Text>
              <Icon name="chevronRight" size={16} color={THEME.text.secondary} />
            </Pressable>
          )}
        </View>
      </ScrollView>

      <Sheet
        visible={confirmRemove !== null}
        title={confirmRemove !== null ? `Remove ${confirmRemove.title}?` : ''}
        onClose={() => setConfirmRemove(null)}
      >
        <View style={styles.confirmBody}>
          <Text style={styles.confirmText}>
            {`This frees ${confirmRemove?.sizeLabel ?? 'storage'} on your device. Your notes, highlights, and prayers remain untouched.`}
          </Text>
          <View style={styles.confirmActions}>
            <Pressable
              onPress={() => setConfirmRemove(null)}
              accessibilityRole="button"
              style={[styles.removeBtn, styles.confirmBtn]}
            >
              <Text style={styles.removeBtnText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => void confirmAndRemove()}
              accessibilityRole="button"
              style={[styles.dangerBtn, styles.confirmBtn]}
            >
              <Text style={styles.dangerBtnText}>Remove pack</Text>
            </Pressable>
          </View>
        </View>
      </Sheet>
    </View>
  );
}

const useStyles = makeStyles((THEME) => ({
  root: { flex: 1, backgroundColor: THEME.bg.canvas },
  content: { padding: SPACING.xl, gap: SPACING.md },
  header: { gap: SPACING.xs },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: FONT_FACES.display.medium,
    fontSize: 36,
    color: THEME.text.primary,
  },
  countBadge: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  subtitle: {
    flex: 1,
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  refreshBtn: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
  },
  refreshText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.accent.primary,
  },
  stack: { gap: SPACING.sm },
  group: { gap: SPACING.sm, marginTop: SPACING.xs },
  groupTitle: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 1.1,
    color: THEME.text.secondary,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
  },
  cardBody: { flex: 1, gap: SPACING.xxs },
  packName: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.primary,
  },
  packDesc: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    lineHeight: FONT_SIZES.uiXs * LINE_HEIGHTS.ui,
    color: THEME.text.secondary,
  },
  muted: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  progressRow: { gap: SPACING.xs },
  progressTrack: {
    height: SPACING.xs,
    borderRadius: RADII.sm,
    backgroundColor: THEME.bg.elevated,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: THEME.accent.primary },
  installBtn: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.accent.primary,
    backgroundColor: THEME.accent.wash,
  },
  installBtnText: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.accent.onWash,
  },
  removeBtn: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.elevated,
  },
  removeBtnText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.primary,
  },
  dangerBtn: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: THEME.text.redLetter,
  },
  dangerBtnText: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.onAccent,
  },
  confirmBody: { gap: SPACING.lg },
  confirmText: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    lineHeight: FONT_SIZES.uiSm * LINE_HEIGHTS.ui,
    color: THEME.text.secondary,
  },
  confirmActions: { flexDirection: 'row', gap: SPACING.sm },
  confirmBtn: { flex: 1 },
  more: { gap: SPACING.xs, marginTop: SPACING.lg },
  moreRow: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
  },
  moreText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.primary,
  },
}));
