// FR-106 (mobile) — Ambient Audio Mini-Player docked under the reader: chapter narration (when the
// pack carries an audio edition) with 0.8–2.0× speed, an independent ambient bed with its own volume,
// and a sleep timer that fades both streams out. The reader marks the verse being narrated.
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { MAX_PLAYBACK_RATE, MIN_PLAYBACK_RATE, type AmbientTrackId } from '@breath-and-word/core';
import { SPACING } from '@breath-and-word/tokens';

import { useCoreRuntime } from './CoreRuntime';
import { useTheme } from '../theme/ThemeProvider';
import { Icon } from './nav/Icon';

import { useStudy } from './study/studyStyles';
import { useCoreStore } from './useCoreStore';

const AMBIENT: readonly { readonly id: AmbientTrackId; readonly label: string }[] = [
  { id: 'none', label: 'Off' },
  { id: 'rain', label: 'Rain' },
  { id: 'piano', label: 'Piano' },
  { id: 'pad', label: 'Pad' },
];
const RATES = [0.8, 1, 1.25, 1.5, 2].filter((r) => r >= MIN_PLAYBACK_RATE && r <= MAX_PLAYBACK_RATE);
const SLEEP: readonly (number | null)[] = [null, 15, 30, 60];
const VOLUME_STEP = 0.1;

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (next: number) => void }) {
  const study = useStudy();
  return (
    <View style={study.row} accessibilityLabel={`${label} ${Math.round(value * 100)} percent`}>
      <Text style={study.muted}>{label}</Text>
      <Pressable
        onPress={() => onChange(Math.max(0, value - VOLUME_STEP))}
        accessibilityRole="button"
        accessibilityLabel={`${label} quieter`}
        style={study.button}
      >
        <Text style={study.buttonText}>−</Text>
      </Pressable>
      <Text style={study.muted}>{`${Math.round(value * 100)}%`}</Text>
      <Pressable
        onPress={() => onChange(Math.min(1, value + VOLUME_STEP))}
        accessibilityRole="button"
        accessibilityLabel={`${label} louder`}
        style={study.button}
      >
        <Text style={study.buttonText}>+</Text>
      </Pressable>
    </View>
  );
}

export interface AudioMiniPlayerProps {
  readonly packId: string;
  readonly translationCode: string;
  readonly bookNumber: number;
  readonly chapter: number;
  readonly reference: string;
  /** Render as a rounded floating bar (above the pill nav) instead of a docked strip. */
  readonly floating?: boolean;
  /** Render only as an on-demand popover toggled by the subtle header trigger. */
  readonly popover?: boolean;
  readonly open?: boolean;
  readonly onClose?: () => void;
}

export function AudioMiniPlayer({
  packId,
  translationCode,
  bookNumber,
  chapter,
  reference,
  floating = false,
  popover = false,
  open = true,
  onClose,
}: AudioMiniPlayerProps) {
  const study = useStudy();
  const { colors: THEME } = useTheme();
  const { stores } = useCoreRuntime();
  const audio = useCoreStore(stores.audio);
  const [expanded, setExpanded] = useState(popover);

  useEffect(() => {
    let live = true;
    void (async () => {
      await stores.audio.getState().loadEditions(packId, translationCode);
      const edition = stores.audio.getState().activeEdition;
      if (!live || edition === null) return;
      await stores.audio.getState().loadChapter({
        translationPackId: packId,
        editionId: edition.editionId,
        bookNumber,
        chapter,
        title: reference,
        subtitle: edition.narratorName,
      });
    })();
    return () => {
      live = false;
    };
  }, [stores, packId, translationCode, bookNumber, chapter, reference]);

  const hasNarration = audio.activeChapter !== null;
  const canPlay = hasNarration || audio.ambientTrack !== 'none';
  const audioStore = stores.audio.getState();
  // Choosing an ambience is itself the "play" gesture: start it straight away, and stop when the
  // reader picks "No ambience" with nothing else playing.
  const chooseAmbience = async (track: AmbientTrackId) => {
    await stores.audio.getState().setAmbientTrack(track);
    const now = stores.audio.getState();
    if (track !== 'none' && !now.isPlaying) await now.play();
    if (track === 'none' && !hasNarration && now.isPlaying) await now.pause();
  };

  if (popover && !open) return null;

  return (
    <View
      style={
        floating || popover
          ? {
              gap: SPACING.sm,
              paddingHorizontal: SPACING.lg,
              paddingVertical: SPACING.md,
              borderRadius: 22,
              borderWidth: 1,
              borderColor: THEME.border.strong,
              backgroundColor: THEME.bg.surface,
              shadowColor: THEME.shadow,
              shadowOpacity: 0.14,
              shadowRadius: 14,
              shadowOffset: { width: 0, height: 6 },
              elevation: 8,
            }
          : {
              gap: SPACING.sm,
              paddingHorizontal: SPACING.xl,
              paddingVertical: SPACING.sm,
              borderTopWidth: 1,
              borderTopColor: THEME.border.subtle,
              backgroundColor: THEME.bg.surface,
            }
      }
      accessibilityLabel="Audio and ambience"
    >
      <View style={[study.row, { justifyContent: 'space-between' }]}>
        <Pressable
          disabled={!canPlay}
          onPress={() => void (audio.isPlaying ? audioStore.pause() : audioStore.play())}
          accessibilityRole="button"
          style={[study.primaryButton, !canPlay && study.disabled]}
        >
          <Text style={study.primaryButtonText}>{audio.isPlaying ? 'Pause' : 'Play'}</Text>
        </Pressable>
        <Text style={[study.muted, { flex: 1 }]} numberOfLines={1}>
          {hasNarration ? `${reference} · ${audio.activeEdition?.narratorName ?? ''}` : 'Reading ambience'}
        </Text>
        {popover && onClose !== undefined ? (
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close audio controls"
            style={study.button}
          >
            <Icon name="close" size={16} color={THEME.text.secondary} />
          </Pressable>
        ) : (
          <Pressable
            onPress={() => setExpanded((isOpen) => !isOpen)}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            accessibilityLabel="Audio settings"
            style={study.button}
          >
            <Text style={study.buttonText}>{expanded ? 'Less' : 'Mixer'}</Text>
          </Pressable>
        )}
      </View>

      {(popover || expanded) && (
        <View style={{ gap: SPACING.sm }}>
          <View style={study.wrap}>
            {AMBIENT.map((track) => (
              <Pressable
                key={track.id}
                onPress={() => void chooseAmbience(track.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: audio.ambientTrack === track.id }}
                accessibilityLabel={`Ambience ${track.label}`}
                style={[study.chip, audio.ambientTrack === track.id && study.chipActive]}
              >
                <Text style={study.chipText}>{track.label}</Text>
              </Pressable>
            ))}
          </View>
          {audio.ambientTrack !== 'none' && (
            <Stepper
              label="Ambience"
              value={audio.ambientVolume}
              onChange={(v) => void audioStore.setAmbientTrack(audio.ambientTrack, v)}
            />
          )}
          {hasNarration && (
            <>
              <Stepper label="Voice" value={audio.narrationVolume} onChange={(v) => void audioStore.setNarrationVolume(v)} />
              <View style={study.wrap}>
                {RATES.map((rate) => (
                  <Pressable
                    key={rate}
                    onPress={() => void audioStore.setPlaybackRate(rate)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: audio.playbackRate === rate }}
                    accessibilityLabel={`Speed ${rate}`}
                    style={[study.chip, audio.playbackRate === rate && study.chipActive]}
                  >
                    <Text style={study.chipText}>{`${rate}×`}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
          <View style={study.wrap}>
            {SLEEP.map((minutes) => (
              <Pressable
                key={minutes ?? 'off'}
                onPress={() => void audioStore.setSleepTimer(minutes)}
                accessibilityRole="button"
                accessibilityState={{ selected: audio.sleepTimerMinutes === minutes }}
                style={[study.chip, audio.sleepTimerMinutes === minutes && study.chipActive]}
              >
                <Text style={study.chipText}>{minutes === null ? 'No sleep timer' : `Sleep ${minutes} min`}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
      {audio.error !== null && (
        <Text accessibilityRole="alert" style={study.error}>
          {audio.error.userMessage}
        </Text>
      )}
    </View>
  );
}
