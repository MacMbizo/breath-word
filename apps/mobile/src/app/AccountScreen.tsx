// FR-206 / C4 §4.1 — Account & sync surface (mobile) — redesigned with trust disclosure,
// clear field labels, red-letter error alerts, and 6-point offline states. Zero SQL (AGENTS.md rule 1).

import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { FONT_FACES, FONT_SIZES, LINE_HEIGHTS, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { makeStyles, useTheme } from '../theme/ThemeProvider';
import { useCoreRuntime } from './CoreRuntime';
import { useNavClearance } from './nav/FloatingNav';
import { Icon } from './nav/Icon';
import { OfflineBanner } from './ui/ScreenState';
import { useCoreStore } from './useCoreStore';

export function AccountScreen() {
  const styles = useStyles();
  const { colors: THEME } = useTheme();
  const clearance = useNavClearance();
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
    <View style={styles.root}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: clearance }]}>
        <Text accessibilityRole="header" style={styles.title}>
          Account & Sync
        </Text>

        <OfflineBanner />

        {!configured && (
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>OFFLINE GUEST MODE</Text>
            <Text style={styles.body}>
              This build keeps everything on your device. Sign-in and cross-device sync are not set up
              here, so your notes, highlights and prayers stay private and local.
            </Text>
            <TrustDisclosure />
          </View>
        )}

        {configured && signedIn && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionLabel}>SIGNED IN</Text>
              <View style={styles.syncPill}>
                <Text style={styles.syncPillText}>{syncLabel}</Text>
              </View>
            </View>
            <Text style={styles.body}>{session?.email ?? session?.userId ?? 'Your account'}</Text>
            {lastMigration !== null && (
              <Text style={styles.muted}>
                {`Linked ${lastMigration.totalMigrated} ${
                  lastMigration.totalMigrated === 1 ? 'item' : 'items'
                } from this device to your account.`}
              </Text>
            )}
            {upgrading && <Text style={styles.notice}>Finishing your upgrade…</Text>}
            <TrustDisclosure />
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void store.getState().signOut()}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Sign out</Text>
            </Pressable>
          </View>
        )}

        {configured && !signedIn && (
          <View style={styles.card}>
            <View style={styles.modeWrap} accessibilityRole="tablist">
              {(
                [
                  ['signIn', 'Sign in'],
                  ['signUp', 'Create account'],
                ] as const
              ).map(([value, label]) => {
                const active = mode === value;
                return (
                  <Pressable
                    key={value}
                    disabled={busy}
                    onPress={() => setMode(value)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    style={[styles.modeChip, active && styles.modeChipActive]}
                  >
                    <Text style={[styles.modeChipText, active && styles.modeChipTextActive]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.cardHeaderText}>
              <Text style={styles.cardHeading}>
                {mode === 'signIn' ? 'Sync across your devices' : 'Save everything you already started'}
              </Text>
              <Text style={styles.muted}>
                Everything you already created on this device stays — signing in links it with zero data loss.
              </Text>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Email</Text>
              <TextInput
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
                inputMode="email"
                keyboardType="email-address"
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={THEME.text.secondary}
                accessibilityLabel="Email address"
                style={styles.input}
                value={email}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Password</Text>
              <TextInput
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={THEME.text.secondary}
                secureTextEntry
                accessibilityLabel="Password"
                style={styles.input}
                value={password}
              />
              <Text style={passwordTooShort ? styles.helperError : styles.helper}>
                {passwordTooShort
                  ? 'Password must be at least 6 characters.'
                  : 'At least 6 characters · Used only for account sign-in'}
              </Text>
            </View>

            {error !== null && (
              <View accessibilityRole="alert" style={styles.errorBox}>
                <Icon name="alert" size={15} color={THEME.text.redLetter} />
                <Text style={styles.errorText}>{error.userMessage}</Text>
              </View>
            )}

            <TrustDisclosure />

            <Pressable
              accessibilityRole="button"
              disabled={!canSubmit}
              onPress={submit}
              style={[styles.primaryButton, canSubmit ? null : styles.disabled]}
            >
              <Text style={styles.primaryButtonText}>
                {busy ? 'Working…' : mode === 'signIn' ? 'Sign in & sync' : 'Create account & sync'}
              </Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function TrustDisclosure() {
  const styles = useStyles();
  const { colors: THEME } = useTheme();
  return (
    <View style={styles.trustBox}>
      <Icon name="lock" size={14} color={THEME.accent.primary} />
      <Text style={styles.trustText}>
        Private notes and testimonies are encrypted on your device (e2ee:v1) before sync. Zero tracking, zero ads.
      </Text>
    </View>
  );
}

const useStyles = makeStyles((THEME) => ({
  root: { flex: 1, backgroundColor: THEME.bg.canvas },
  content: {
    gap: SPACING.lg,
    padding: SPACING.xl,
  },
  title: {
    fontFamily: FONT_FACES.display.medium,
    fontSize: 34,
    color: THEME.text.primary,
  },
  card: {
    gap: SPACING.md,
    padding: SPACING.xl,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.surface,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionLabel: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiXs,
    letterSpacing: 1,
    color: THEME.text.secondary,
  },
  syncPill: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xxs,
    borderRadius: RADII.pill,
    backgroundColor: THEME.accent.wash,
  },
  syncPillText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.accent.onWash,
  },
  modeWrap: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.sunken,
  },
  modeChip: {
    flex: 1,
    minHeight: 38,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeChipActive: { backgroundColor: THEME.bg.surface },
  modeChipText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  modeChipTextActive: { color: THEME.text.primary },
  cardHeaderText: { gap: SPACING.xxs },
  cardHeading: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiMd,
    color: THEME.text.primary,
  },
  body: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiMd,
    lineHeight: FONT_SIZES.uiMd * LINE_HEIGHTS.ui,
    color: THEME.text.primary,
  },
  muted: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    lineHeight: FONT_SIZES.uiXs * LINE_HEIGHTS.ui,
    color: THEME.text.secondary,
  },
  field: { gap: SPACING.xxs },
  fieldLabel: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  helper: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.secondary,
  },
  helperError: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.redLetter,
  },
  notice: {
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.accent.primary,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: THEME.text.redLetter,
    backgroundColor: THEME.bg.surface,
  },
  errorText: {
    flex: 1,
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    color: THEME.text.redLetter,
  },
  trustBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.xs,
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
    backgroundColor: THEME.bg.sunken,
  },
  trustText: {
    flex: 1,
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiXs,
    lineHeight: FONT_SIZES.uiXs * LINE_HEIGHTS.ui,
    color: THEME.text.secondary,
  },
  input: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: THEME.border.strong,
    backgroundColor: THEME.bg.canvas,
    fontFamily: FONT_FACES.ui.regular,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.primary,
  },
  primaryButton: {
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
    borderRadius: RADII.pill,
    backgroundColor: THEME.accent.primary,
  },
  primaryButtonText: {
    fontFamily: FONT_FACES.ui.semibold,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.onAccent,
  },
  secondaryButton: {
    minHeight: MIN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: THEME.border.subtle,
  },
  secondaryButtonText: {
    fontFamily: FONT_FACES.ui.medium,
    fontSize: FONT_SIZES.uiSm,
    color: THEME.text.primary,
  },
  disabled: { opacity: 0.45 },
}));
