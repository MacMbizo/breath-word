// FR-205 guided prayer engines (mobile) + FR-204 offline prompt generator (2026-12-03 redesign).
//
// 3-Act Sanctuary flow:
//   1. Prepare   — clean Passage Anchor card (tucked drawer for quick picks or custom reference),
//                  tappable Opening Prayer blank, 4 pattern cards, heart focus strip.
//   2. Sanctuary — distraction-free stage stepper + 2px progress thread, collapsible Scripture
//                  anchor, whisper-quiet headphones ambience popover, BreathRing for Breath Prayer.
//   3. Reflect & Amen — optional vault-encrypted reflection (preserved on error) + calm non-streak
//                       completion benediction.
// Zero SQL and zero hard-coded hex values (AGENTS.md rules 1 & 6).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  PRAYER_PASSAGES,
  currentTextSource,
  generatePrayerPrompt,
  isAppError,
  readPassageText,
  withPrayerFocus,
  type AmbientTrackId,
  type PrayerCategory,
  type PrayerPassage,
  type PrayerPrompt,
  type PrayerSignal,
  type PromptFramework,
} from '@breath-and-word/core';
import { FONT_FACES, FONT_SIZES, LINE_HEIGHTS, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { BreathRing } from './BreathRing';
import { useCoreRuntime } from './CoreRuntime';
import { Icon } from './nav/Icon';
import { OpeningPrayer } from './reader/OpeningPrayer';
import { ErrorStateCard, OfflineBanner } from './ui/ScreenState';
import { useCoreStore } from './useCoreStore';
import { makeStyles, useTheme } from '../theme/ThemeProvider';

type PrayerAct = 'prepare' | 'sanctuary' | 'reflect' | 'amen';

const FRAMEWORKS: readonly {
  readonly key: PromptFramework;
  readonly label: string;
  readonly posture: string;
  readonly meta: string;
}[] = [
  { key: 'LECTIO_DIVINA', label: 'Lectio Divina', posture: 'Read, meditate, pray, rest', meta: '4 stages · ~5 min' },
  { key: 'ACTS', label: 'ACTS', posture: 'Adoration, confession, thanks, petition', meta: '4 stages · ~5 min' },
  { key: 'THREE_RS', label: 'Three Rs', posture: 'Rejoice, repent, request', meta: '3 stages · ~3 min' },
  { key: 'BREATH', label: 'Breath Prayer', posture: 'Slow paced breath with Scripture', meta: 'Breath ring · ~3 min' },
];

const CATEGORIES: readonly { key: PrayerCategory; label: string }[] = [
  { key: 'ANXIETY', label: 'Anxiety' },
  { key: 'GUIDANCE', label: 'Guidance' },
  { key: 'THANKSGIVING', label: 'Thanksgiving' },
  { key: 'FAMILY', label: 'Family' },
  { key: 'FINANCE', label: 'Finance' },
  { key: 'HEALING', label: 'Healing' },
  { key: 'CUSTOM', label: 'Other' },
];

const AMBIENT_OPTIONS: readonly { readonly id: AmbientTrackId; readonly label: string }[] = [
  { id: 'none', label: 'Silence' },
  { id: 'rain', label: 'Soft Rain' },
  { id: 'piano', label: 'Soft Piano' },
  { id: 'pad', label: 'Warm Pad' },
];

const VOLUME_PRESETS: readonly { readonly value: number; readonly label: string }[] = [
  { value: 0.25, label: 'Low' },
  { value: 0.5, label: 'Soft' },
  { value: 0.8, label: 'Full' },
];

export interface EngineScreenProps {
  /** FR-504 — open already praying this passage ("Pray this promise" from a signal card). */
  readonly initialReference?: string;
  readonly initialText?: string;
  /** The kind of signal being prayed (and its your-part / his-promise halves). */
  readonly signal?: PrayerSignal;
}

export function EngineScreen({ initialReference, initialText, signal }: EngineScreenProps = {}) {
  const styles = useStyles();
  const { colors: THEME } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const runtime = useCoreRuntime();

  const { ambientTrack, ambientVolume, setAmbientTrack } = useCoreStore(runtime.stores.audio);

  const [userId, setUserId] = useState<string | null>(null);
  const [act, setAct] = useState<PrayerAct>('prepare');
  const [framework, setFramework] = useState<PromptFramework>('LECTIO_DIVINA');
  const [category, setCategory] = useState<PrayerCategory>('ANXIETY');
  /** The offered passage whose words to read; `null` once the reader brings their own. */
  const [pick, setPick] = useState<PrayerPassage | null>(
    initialReference === undefined && initialText === undefined ? PRAYER_PASSAGES[0] : null,
  );
  const [reference, setReference] = useState(initialReference ?? PRAYER_PASSAGES[0].reference);
  const [passageText, setPassageText] = useState(initialText ?? '');
  /** The translation the words were read from; `null` for words the reader typed or brought. */
  const [translationCode, setTranslationCode] = useState<string | null>(null);
  const [wordsMissing, setWordsMissing] = useState(false);
  const [passageDrawerOpen, setPassageDrawerOpen] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);
  const [anchorExpanded, setAnchorExpanded] = useState(false);
  const [stageOpeningExpanded, setStageOpeningExpanded] = useState(false);
  const [stageNoteExpanded, setStageNoteExpanded] = useState(false);
  const [ambientOpen, setAmbientOpen] = useState(false);
  const [journal, setJournal] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [saving, setSaving] = useState(false);
  /** Why the session was not recorded (the vault may be locked); the journal stays on screen. */
  const [saveError, setSaveError] = useState<string | null>(null);
  const startedAt = useRef<number | null>(null);

  useEffect(() => {
    void runtime.repositories.identity.getOrCreateCurrentUserId().then(setUserId);
  }, [runtime]);

  // The signal shapes the prayer only while the reader is still praying that same passage.
  const praying = signal !== undefined && reference === initialReference && passageText === (initialText ?? '') ? signal : undefined;
  /** FR-504 — what the reader brings, carried in from the card and still theirs to change. */
  const [focus, setFocus] = useState(signal?.focus ?? '');

  useEffect(() => {
    if (pick === null) return;
    let current = true;
    void (async () => {
      const source = await currentTextSource(runtime.stores.reader);
      const words = await readPassageText(runtime.repositories.reader, pick, source);
      if (!current) return;
      setPassageText(words ?? '');
      setTranslationCode(words === null ? null : (source?.translationCode ?? null));
      setWordsMissing(words === null);
    })();
    return () => {
      current = false;
    };
  }, [runtime, pick]);

  const choosePassage = (passage: PrayerPassage) => {
    setReference(passage.reference);
    setCategory(passage.category);
    setPassageText('');
    setTranslationCode(null);
    setWordsMissing(false);
    // A copy, so choosing the same passage again reads its words again.
    setPick({ ...passage });
    setPassageDrawerOpen(false);
  };

  const editPassageText = (text: string) => {
    setPick(null);
    setTranslationCode(null);
    setWordsMissing(false);
    setPassageText(text);
  };

  const editReference = (next: string) => {
    // Words read for one reference must not stand under another.
    if (pick !== null || passageText === initialText) editPassageText('');
    setReference(next);
  };

  const prompt: PrayerPrompt = useMemo(
    () =>
      generatePrayerPrompt({
        framework,
        category,
        passageReference: reference.trim() === '' ? 'this passage' : reference.trim(),
        passageText,
        // Privacy guardrail (B6 / C1 §4.1): personal notes are never included unless opted in.
        includeUserNotes: false,
        ...(praying !== undefined ? { signal: praying } : {}),
      }),
    [framework, category, reference, passageText, praying],
  );

  const sections = prompt.sections;
  const activeFw = FRAMEWORKS.find((f) => f.key === framework) ?? FRAMEWORKS[0]!;
  const activeStage = sections[stageIndex] ?? sections[0];
  const nextStage = sections[stageIndex + 1];
  const isLastStage = stageIndex >= sections.length - 1;
  const ambientActive = ambientTrack !== 'none';

  const beginSanctuary = useCallback(() => {
    setStageIndex(0);
    setAnchorExpanded(false);
    setStageOpeningExpanded(false);
    setStageNoteExpanded(false);
    setAmbientOpen(false);
    setSaveError(null);
    startedAt.current = Date.now();
    setAct('sanctuary');
  }, []);

  const restart = useCallback(() => {
    setStageIndex(0);
    setJournal('');
    setSaveError(null);
    setAmbientOpen(false);
    setAct('prepare');
  }, []);

  const finish = useCallback(
    async (withJournal: boolean) => {
      const elapsed =
        startedAt.current === null ? 0 : Math.max(0, Math.round((Date.now() - startedAt.current) / 1000));
      setElapsedSeconds(elapsed);
      if (userId === null) {
        setAct('amen');
        return;
      }
      const note = withJournal ? journal.trim() : '';
      if (!withJournal) setJournal('');
      setSaving(true);
      setSaveError(null);
      try {
        await runtime.repositories.prayerEngine.logSession({
          userId,
          framework,
          durationSeconds: elapsed,
          ...(note === '' ? {} : { journal: note }),
        });
        setAct('amen');
      } catch (err) {
        setSaveError(isAppError(err) ? err.userMessage : 'This session could not be saved. Please try again.');
      } finally {
        setSaving(false);
      }
    },
    [userId, framework, journal, runtime],
  );

  const ambienceTrigger = (
    <Pressable
      onPress={() => setAmbientOpen((prev) => !prev)}
      accessibilityRole="button"
      accessibilityState={{ expanded: ambientOpen }}
      accessibilityLabel={ambientActive ? 'Prayer ambience active. Open controls' : 'Open prayer ambience'}
      style={[styles.ambienceBtn, !ambientActive && !ambientOpen && styles.subtleTrigger]}
    >
      <Icon name="headphones" size={18} color={ambientActive || ambientOpen ? THEME.accent.primary : THEME.text.secondary} />
      {ambientActive && <View style={styles.activeDot} />}
    </Pressable>
  );

  const ambiencePopover = ambientOpen ? (
    <>
      <Pressable style={styles.popoverBackdrop} onPress={() => setAmbientOpen(false)} accessibilityLabel="Close ambience menu" />
      <View style={styles.ambientPopover}>
        <View style={styles.popoverHeader}>
          <Text style={styles.popoverTitle}>PRAYER AMBIENCE</Text>
          <Pressable onPress={() => setAmbientOpen(false)} accessibilityRole="button" accessibilityLabel="Close">
            <Icon name="close" size={14} color={THEME.text.secondary} />
          </Pressable>
        </View>
        <View style={styles.ambientGrid}>
          {AMBIENT_OPTIONS.map((opt) => {
            const on = ambientTrack === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => void setAmbientTrack(opt.id, ambientVolume)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                style={[styles.ambientOption, on && styles.ambientOptionOn]}
              >
                <Text style={[styles.ambientOptionText, on && styles.ambientOptionTextOn]}>{opt.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {ambientActive && (
          <View style={styles.volumeRow}>
            <Text style={styles.volumeLabel}>Level</Text>
            <View style={styles.volumePills}>
              {VOLUME_PRESETS.map((preset) => {
                const near = Math.abs(ambientVolume - preset.value) < 0.12;
                return (
                  <Pressable
                    key={preset.label}
                    onPress={() => void setAmbientTrack(ambientTrack, preset.value)}
                    accessibilityRole="button"
                    style={[styles.volumePill, near && styles.volumePillOn]}
                  >
                    <Text style={[styles.volumePillText, near && styles.volumePillTextOn]}>{preset.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
      </View>
    </>
  ) : null;

  // ACT 2: SANCTUARY (Distraction-Free Active Prayer)
  if (act === 'sanctuary') {
    const progressPct = Math.round(((stageIndex + 1) / Math.max(1, sections.length)) * 100);
    return (
      <View style={styles.root}>
        {/* 2px Progress Thread */}
        <View style={styles.progressTrack} pointerEvents="none">
          <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
        </View>

        {/* Minimal Sanctuary Top Bar */}
        <View style={styles.sanctuaryHeader}>
          <Pressable
            onPress={() => {
              setAmbientOpen(false);
              setAct('prepare');
            }}
            accessibilityRole="button"
            accessibilityLabel="End guided prayer and return to setup"
            style={styles.endBtn}
          >
            <Icon name="back" size={16} color={THEME.text.secondary} />
            <Text style={styles.endBtnText}>End</Text>
          </Pressable>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stepper}>
            {sections.map((section, idx) => {
              const active = idx === stageIndex;
              const done = idx < stageIndex;
              return (
                <Pressable
                  key={section.stage}
                  onPress={() => setStageIndex(idx)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={[styles.stepPill, active && styles.stepPillOn]}
                >
                  <Text
                    style={[
                      styles.stepPillText,
                      active && styles.stepPillTextOn,
                      !active && done && styles.stepPillDone,
                    ]}
                  >
                    {section.stage}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {ambienceTrigger}
        </View>

        {ambiencePopover}

        <ScrollView
          contentContainerStyle={[styles.sanctuaryContent, { paddingBottom: insets.bottom + SPACING.xxl }]}
          keyboardShouldPersistTaps="handled"
        >
          {/* Collapsible Scripture Anchor Pill */}
          <View>
            <Pressable
              onPress={() => setAnchorExpanded((prev) => !prev)}
              accessibilityRole="button"
              accessibilityState={{ expanded: anchorExpanded }}
              style={styles.anchorPill}
            >
              <Icon name="read" size={13} color={THEME.accent.primary} />
              <Text style={styles.anchorPillText}>{reference.trim() === '' ? 'This passage' : reference.trim()}</Text>
              <Text style={styles.anchorPillCaret}>{anchorExpanded ? '▴' : '▾'}</Text>
            </Pressable>
            {anchorExpanded && passageText.trim() !== '' && (
              <View style={styles.anchorBody}>
                <Text style={styles.anchorBodyText}>{passageText.trim()}</Text>
              </View>
            )}
          </View>

          {framework === 'BREATH' ? (
            <View style={styles.breathSanctuary}>
              <BreathRing />
              {activeStage !== undefined && (
                <Text style={styles.breathCueText}>{activeStage.prompt}</Text>
              )}
            </View>
          ) : (
            <View style={styles.stageSurface}>
              <Text style={styles.stageEyebrow}>
                {`${activeFw.label.toUpperCase()} · STAGE ${stageIndex + 1} OF ${sections.length}`}
              </Text>
              <Text style={styles.stageTitle}>{activeStage?.stage ?? ''}</Text>
              <Text style={styles.stagePrompt}>{activeStage?.prompt ?? ''}</Text>

              <View style={styles.stageToggles}>
                {praying !== undefined && (
                  <Pressable
                    onPress={() => setStageOpeningExpanded((prev) => !prev)}
                    accessibilityRole="button"
                    style={styles.quietChip}
                  >
                    <Text style={styles.quietChipText}>
                      {stageOpeningExpanded ? 'Hide opening prayer' : 'A prayer to begin'}
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => setStageNoteExpanded((prev) => !prev)}
                  accessibilityRole="button"
                  style={styles.quietChip}
                >
                  <Icon name="journal" size={13} color={THEME.text.secondary} />
                  <Text style={styles.quietChipText}>
                    {stageNoteExpanded ? 'Hide note' : 'Jot a quiet thought'}
                  </Text>
                </Pressable>
              </View>

              {stageOpeningExpanded && praying !== undefined && (
                <OpeningPrayer signal={withPrayerFocus(praying, focus)} reference={reference} onFocus={setFocus} />
              )}

              {stageNoteExpanded && (
                <TextInput
                  value={journal}
                  onChangeText={setJournal}
                  multiline
                  placeholder="What is the Lord bringing to mind? (Encrypted on save)"
                  placeholderTextColor={THEME.text.secondary}
                  style={[styles.input, styles.multiline]}
                />
              )}
            </View>
          )}
        </ScrollView>

        <View style={[styles.sanctuaryFooter, { paddingBottom: Math.max(SPACING.md, insets.bottom) }]}>
          <Pressable
            onPress={() => setStageIndex((value) => Math.max(0, value - 1))}
            disabled={stageIndex === 0}
            accessibilityRole="button"
            style={[styles.secondaryButton, stageIndex === 0 && styles.disabled]}
          >
            <Text style={styles.secondaryButtonText}>Back</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              if (isLastStage) setAct('reflect');
              else setStageIndex((value) => value + 1);
            }}
            accessibilityRole="button"
            style={[styles.primaryButton, styles.footerNextBtn]}
          >
            <Text style={styles.primaryButtonText}>
              {isLastStage ? 'Finish & reflect →' : `Next: ${nextStage?.stage ?? ''} →`}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  // ACT 3A: REFLECT (Optional Private Encrypted Reflection)
  if (act === 'reflect') {
    return (
      <View style={styles.root}>
        <ScrollView
          contentContainerStyle={[styles.centerContent, { paddingBottom: insets.bottom + SPACING.xxl }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.reflectCard}>
            <View style={styles.reflectHeader}>
              <Text style={styles.stageEyebrow}>REFLECT</Text>
              <View style={styles.lockRow}>
                <Icon name="lock" size={12} color={THEME.accent.primary} />
                <Text style={styles.lockLabel}>Encrypted in your vault</Text>
              </View>
            </View>
            <Text style={styles.reflectTitle}>Before you close</Text>
            <Text style={styles.muted}>
              {`Optional — leave a brief sentence of what you noticed or prayed over ${reference.trim() === '' ? 'this passage' : reference.trim()}.`}
            </Text>

            <TextInput
              value={journal}
              onChangeText={setJournal}
              multiline
              placeholder="What did you notice or pray?"
              placeholderTextColor={THEME.text.secondary}
              style={[styles.input, styles.multiline]}
            />

            {saveError !== null && (
              <ErrorStateCard
                title="Couldn’t save yet"
                body={`${saveError} Your note stays safely on screen.`}
                retryLabel="Try saving again"
                onRetry={() => void finish(true)}
              />
            )}

            <Pressable
              onPress={() => void finish(true)}
              disabled={saving}
              accessibilityRole="button"
              style={[styles.primaryButton, saving && styles.disabled]}
            >
              <Text style={styles.primaryButtonText}>
                {saving ? 'Saving…' : journal.trim() === '' ? 'Finish session' : 'Finish & save encrypted note'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void finish(false)}
              disabled={saving}
              accessibilityRole="button"
              style={styles.subtleLinkBtn}
            >
              <Text style={styles.subtleLinkText}>Close without writing</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    );
  }

  // ACT 3B: AMEN (Calm Anti-Guilt Benediction)
  if (act === 'amen') {
    const mins = Math.max(1, Math.round(elapsedSeconds / 60));
    return (
      <View style={styles.root}>
        <ScrollView contentContainerStyle={[styles.centerContent, { paddingBottom: insets.bottom + SPACING.xxl }]}>
          <View style={styles.amenCard}>
            <View style={styles.amenBadge}>
              <Icon name="check" size={22} color={THEME.accent.onWash} />
            </View>
            <Text style={styles.stageEyebrow}>AMEN</Text>
            <Text style={styles.amenTitle}>Session recorded</Text>
            <Text style={styles.amenBody}>
              Your session has been logged. There is no streak to lose here — simply return whenever you are ready.
            </Text>

            <View style={styles.summaryPills}>
              <View style={styles.summaryPill}>
                <Text style={styles.summaryPillText}>{`${mins} min · ${activeFw.label}`}</Text>
              </View>
              <View style={styles.summaryPill}>
                <Text style={styles.summaryPillText}>{reference.trim() === '' ? 'This passage' : reference.trim()}</Text>
              </View>
              {journal.trim() !== '' && (
                <View style={styles.summaryPillWash}>
                  <Icon name="lock" size={11} color={THEME.accent.onWash} />
                  <Text style={styles.summaryPillWashText}>Note encrypted</Text>
                </View>
              )}
            </View>

            <View style={styles.amenActions}>
              <Pressable onPress={restart} accessibilityRole="button" style={styles.primaryButton}>
                <Text style={styles.primaryButtonText}>Pray again</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push('/promises')}
                accessibilityRole="button"
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryButtonText}>Explore promises</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  // ACT 1: PREPARE (Unhurried Setup)
  return (
    <View style={styles.root}>
      {ambiencePopover}
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + SPACING.xxl }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.prepareHeader}>
          <View style={styles.prepareTitleWrap}>
            <View style={styles.eyebrowRow}>
              <Icon name="pray" size={14} color={THEME.accent.primary} />
              <Text style={styles.eyebrowText}>GUIDED PRAYER</Text>
            </View>
            <Text accessibilityRole="header" style={styles.title}>
              Come slowly
            </Text>
          </View>
          {ambienceTrigger}
        </View>

        <OfflineBanner />

        {/* Passage Anchor Card with tucked Change Passage Drawer */}
        <View style={styles.passageCard}>
          <View style={styles.passageTopRow}>
            <Text style={styles.passageEyebrow}>
              {`PASSAGE · ${reference.trim() === '' ? 'THIS PASSAGE' : reference.trim().toUpperCase()}${translationCode === null ? '' : ` · ${translationCode}`}`}
            </Text>
            <Pressable
              onPress={() => setPassageDrawerOpen((prev) => !prev)}
              accessibilityRole="button"
              accessibilityState={{ expanded: passageDrawerOpen }}
              style={styles.changePassageBtn}
            >
              <Text style={styles.changePassageText}>
                {passageDrawerOpen ? 'Done ▴' : 'Change passage ▾'}
              </Text>
            </Pressable>
          </View>
          <Text style={styles.passageExcerpt} numberOfLines={passageDrawerOpen ? undefined : 4}>
            {wordsMissing
              ? 'No installed Bible has this passage. Add one from the Library, or enter the words yourself.'
              : passageText}
          </Text>

          {passageDrawerOpen && (
            <View style={styles.passageDrawer}>
              <Text style={styles.drawerHint}>Quick picks</Text>
              <View style={styles.chipRow}>
                {PRAYER_PASSAGES.map((qp) => {
                  const active = qp.reference === reference;
                  return (
                    <Pressable
                      key={qp.reference}
                      onPress={() => choosePassage(qp)}
                      accessibilityRole="button"
                      style={[styles.smallChip, active && styles.smallChipOn]}
                    >
                      <Text style={[styles.smallChipText, active && styles.smallChipTextOn]}>{qp.reference}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.drawerHint}>Or enter your own</Text>
              <TextInput
                value={reference}
                onChangeText={editReference}
                placeholder="e.g. Romans 8:28"
                placeholderTextColor={THEME.text.secondary}
                style={styles.input}
              />
              <TextInput
                value={passageText}
                onChangeText={editPassageText}
                multiline
                placeholder="Paste the verses you are praying through"
                placeholderTextColor={THEME.text.secondary}
                style={[styles.input, styles.multiline]}
              />
            </View>
          )}
        </View>

        {praying !== undefined && (
          <OpeningPrayer signal={withPrayerFocus(praying, focus)} reference={reference} onFocus={setFocus} />
        )}

        {/* 4 Tactile Pattern Cards */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionLabel}>CHOOSE A PATTERN</Text>
          <View style={styles.patternList}>
            {FRAMEWORKS.map((entry) => {
              const selected = entry.key === framework;
              return (
                <Pressable
                  key={entry.key}
                  onPress={() => setFramework(entry.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  style={[styles.patternCard, selected && styles.patternCardOn]}
                >
                  <View style={styles.patternCopy}>
                    <View style={styles.patternTitleRow}>
                      <Text style={styles.patternTitle}>{entry.label}</Text>
                      <Text style={styles.patternMeta}>{entry.meta}</Text>
                    </View>
                    <Text style={styles.patternPosture}>{entry.posture}</Text>
                  </View>
                  <View style={[styles.radioCircle, selected && styles.radioCircleOn]}>
                    {selected && <Icon name="check" size={12} color={THEME.text.onAccent} />}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Heart Focus Strip */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionLabel}>WHAT ARE YOU BRINGING?</Text>
          <View style={styles.chipRow}>
            {CATEGORIES.map((option) => {
              const selected = option.key === category;
              return (
                <Pressable
                  key={option.key}
                  onPress={() => setCategory(option.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  style={[styles.chip, selected && styles.chipActive]}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextActive]}>{option.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Pressable onPress={beginSanctuary} accessibilityRole="button" style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>{`Begin ${activeFw.label}`}</Text>
        </Pressable>

        <View style={styles.offlineFooter}>
          <Icon name="lock" size={12} color={THEME.text.secondary} />
          <Text style={styles.offlineNote}>
            Offline on your device — nothing leaves your vault.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c, t) => ({
  root: { flex: 1, backgroundColor: c.bg.canvas },
  content: { gap: SPACING.lg, padding: SPACING.xl },
  centerContent: { flexGrow: 1, justifyContent: 'center', padding: SPACING.xl },
  prepareHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: SPACING.sm },
  prepareTitleWrap: { gap: 2, flex: 1 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  eyebrowText: {
    fontFamily: t.fonts.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 1.1,
    color: c.accent.primary,
  },
  title: {
    fontFamily: t.fonts.display.semibold,
    fontSize: 36,
    lineHeight: 40,
    color: c.text.primary,
  },
  ambienceBtn: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.pill,
  },
  subtleTrigger: { opacity: 0.45 },
  activeDot: {
    position: 'absolute',
    right: 10,
    top: 10,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: c.accent.primary,
  },
  popoverBackdrop: {
    position: 'absolute',
    inset: 0,
    zIndex: 18,
    backgroundColor: 'transparent',
  },
  ambientPopover: {
    position: 'absolute',
    top: 56,
    right: SPACING.xl,
    width: 248,
    zIndex: 20,
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: c.border.strong,
    backgroundColor: c.bg.surface,
    shadowColor: c.shadow,
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  popoverHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  popoverTitle: {
    fontFamily: t.fonts.ui.semibold,
    fontSize: 11,
    letterSpacing: 1,
    color: c.text.secondary,
  },
  ambientGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  ambientOption: {
    width: '48%',
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.canvas,
  },
  ambientOptionOn: { backgroundColor: c.accent.wash, borderColor: c.accent.primary },
  ambientOptionText: { fontFamily: t.fonts.ui.medium, fontSize: 12, color: c.text.primary },
  ambientOptionTextOn: { fontFamily: t.fonts.ui.semibold, color: c.accent.onWash },
  volumeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: c.border.subtle,
  },
  volumeLabel: { fontFamily: t.fonts.ui.medium, fontSize: 12, color: c.text.secondary },
  volumePills: { flexDirection: 'row', gap: SPACING.xxs + 2 },
  volumePill: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.canvas,
  },
  volumePillOn: { backgroundColor: c.accent.primary, borderColor: c.accent.primary },
  volumePillText: { fontFamily: t.fonts.ui.medium, fontSize: 11, color: c.text.secondary },
  volumePillTextOn: { color: c.text.onAccent, fontFamily: t.fonts.ui.semibold },
  passageCard: {
    gap: SPACING.sm,
    padding: SPACING.lg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  passageTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  passageEyebrow: {
    flexShrink: 1,
    fontFamily: t.fonts.ui.semibold,
    fontSize: 11,
    letterSpacing: 0.9,
    color: c.text.secondary,
  },
  changePassageBtn: {
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.elevated,
  },
  changePassageText: { fontFamily: t.fonts.ui.medium, fontSize: 11.5, color: c.text.primary },
  passageExcerpt: {
    fontFamily: t.fonts.scripture.regular,
    fontSize: FONT_SIZES.uiMd,
    lineHeight: FONT_SIZES.uiMd * 1.55,
    color: c.text.primary,
  },
  passageDrawer: {
    gap: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: c.border.subtle,
  },
  drawerHint: { fontFamily: t.fonts.ui.semibold, fontSize: 11, color: c.text.secondary },
  smallChip: {
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.canvas,
  },
  smallChipOn: { backgroundColor: c.accent.wash, borderColor: c.accent.primary },
  smallChipText: { fontFamily: t.fonts.ui.medium, fontSize: 12, color: c.text.primary },
  smallChipTextOn: { fontFamily: t.fonts.ui.semibold, color: c.accent.onWash },
  sectionBlock: { gap: SPACING.sm },
  sectionLabel: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: 11,
    letterSpacing: 1,
    color: c.text.secondary,
  },
  patternList: { gap: SPACING.xs + 2 },
  patternCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    padding: SPACING.md + 2,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  patternCardOn: { borderWidth: 1.5, borderColor: c.accent.primary },
  patternCopy: { flex: 1, gap: 2 },
  patternTitleRow: { flexDirection: 'row', alignItems: 'baseline', gap: SPACING.xs },
  patternTitle: { fontFamily: t.fonts.display.semibold, fontSize: 21, color: c.text.primary },
  patternMeta: { fontFamily: t.fonts.ui.regular, fontSize: 11, color: c.text.secondary },
  patternPosture: { fontFamily: t.fonts.ui.regular, fontSize: 12.5, color: c.text.secondary },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: c.border.strong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleOn: { backgroundColor: c.accent.primary, borderColor: c.accent.primary },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs + 2 },
  chip: {
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: SPACING.md + 2,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  chipActive: { backgroundColor: c.accent.primary, borderColor: c.accent.primary },
  chipText: { fontFamily: FONT_FACES.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.secondary },
  chipTextActive: { fontFamily: FONT_FACES.ui.semibold, color: c.text.onAccent },
  input: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.canvas,
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    color: c.text.primary,
  },
  multiline: { minHeight: 92, textAlignVertical: 'top' },
  offlineFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.xs },
  offlineNote: { fontFamily: FONT_FACES.ui.regular, fontSize: FONT_SIZES.uiXs, color: c.text.secondary },
  progressTrack: { height: 2, width: '100%', backgroundColor: c.border.subtle },
  progressFill: { height: 2, backgroundColor: c.accent.primary },
  sanctuaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderBottomWidth: 1,
    borderBottomColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  endBtn: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACING.xs,
  },
  endBtnText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.secondary },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: SPACING.xs },
  stepPill: { paddingHorizontal: SPACING.sm + 2, paddingVertical: 5, borderRadius: RADII.pill },
  stepPillOn: { backgroundColor: c.accent.wash },
  stepPillText: { fontFamily: t.fonts.ui.medium, fontSize: 11.5, color: c.text.secondary },
  stepPillTextOn: { fontFamily: t.fonts.ui.semibold, color: c.accent.onWash },
  stepPillDone: { color: c.accent.primary },
  sanctuaryContent: { padding: SPACING.xl, gap: SPACING.lg },
  anchorPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 1,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  anchorPillText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiXs, color: c.text.primary },
  anchorPillCaret: { fontFamily: t.fonts.ui.regular, fontSize: 11, color: c.text.secondary },
  anchorBody: {
    marginTop: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  anchorBodyText: {
    fontFamily: t.fonts.scripture.regular,
    fontSize: FONT_SIZES.uiMd,
    lineHeight: FONT_SIZES.uiMd * 1.55,
    color: c.text.primary,
  },
  breathSanctuary: { gap: SPACING.md, alignItems: 'center' },
  breathCueText: {
    fontFamily: t.fonts.scripture.italic,
    fontSize: FONT_SIZES.uiMd,
    lineHeight: FONT_SIZES.uiMd * 1.5,
    color: c.text.secondary,
    textAlign: 'center',
    paddingHorizontal: SPACING.md,
  },
  stageSurface: { gap: SPACING.md },
  stageEyebrow: {
    fontFamily: t.fonts.ui.semibold,
    fontSize: 11,
    letterSpacing: 1.1,
    color: c.accent.primary,
  },
  stageTitle: { fontFamily: t.fonts.display.semibold, fontSize: 36, lineHeight: 40, color: c.text.primary },
  stagePrompt: {
    fontFamily: FONT_FACES.scripture.regular,
    fontSize: FONT_SIZES.scriptureDefault + 1,
    lineHeight: (FONT_SIZES.scriptureDefault + 1) * LINE_HEIGHTS.scripture,
    color: c.text.primary,
  },
  stageToggles: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, paddingTop: SPACING.xs },
  quietChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    minHeight: 36,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  quietChipText: { fontFamily: t.fonts.ui.medium, fontSize: 12, color: c.text.secondary },
  sanctuaryFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  footerNextBtn: { flex: 1 },
  reflectCard: {
    gap: SPACING.md,
    padding: SPACING.xl,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  reflectHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  lockLabel: { fontFamily: t.fonts.ui.regular, fontSize: 11.5, color: c.text.secondary },
  reflectTitle: { fontFamily: t.fonts.display.semibold, fontSize: 30, lineHeight: 34, color: c.text.primary },
  subtleLinkBtn: { minHeight: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  subtleLinkText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.secondary },
  amenCard: {
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.xl,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.surface,
  },
  amenBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: c.accent.wash,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amenTitle: { fontFamily: t.fonts.display.semibold, fontSize: 32, lineHeight: 36, color: c.text.primary, textAlign: 'center' },
  amenBody: {
    fontFamily: t.fonts.scripture.regular,
    fontSize: FONT_SIZES.uiMd,
    lineHeight: FONT_SIZES.uiMd * 1.55,
    color: c.text.secondary,
    textAlign: 'center',
  },
  summaryPills: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: SPACING.xs },
  summaryPill: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xxs + 2,
    borderRadius: RADII.pill,
    backgroundColor: c.bg.elevated,
  },
  summaryPillText: { fontFamily: t.fonts.ui.medium, fontSize: 12, color: c.text.primary },
  summaryPillWash: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xxs + 2,
    borderRadius: RADII.pill,
    backgroundColor: c.accent.wash,
  },
  summaryPillWashText: { fontFamily: t.fonts.ui.semibold, fontSize: 12, color: c.accent.onWash },
  amenActions: { width: '100%', gap: SPACING.sm, paddingTop: SPACING.xs },
  muted: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    lineHeight: FONT_SIZES.uiSm * LINE_HEIGHTS.ui,
    color: c.text.secondary,
  },
  primaryButton: {
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
    borderRadius: RADII.pill,
    backgroundColor: c.accent.primary,
  },
  primaryButtonText: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiSm,
    color: c.text.onAccent,
  },
  secondaryButton: {
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: c.border.subtle,
    backgroundColor: c.bg.elevated,
  },
  secondaryButtonText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiSm,
    color: c.text.primary,
  },
  disabled: { opacity: 0.4 },
}));
