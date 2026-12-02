// FR-507 — the Truth Chain, mobile (D1 §4.8): the open passage with its condition and promise, then a
// thread of linked passages, each naming the list it comes from. A link opens the next passage here; Back
// (the button or the phone's own) returns along the trail. "Read in its chapter" keeps the trail, and the
// reader offers the way back to it.
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, Text, View } from 'react-native';

import { useFocusEffect, useRouter } from 'expo-router';

import { CHAIN_FIRST_LINKS, personalMarkName, type ChainLink } from '@breath-and-word/core';
import { FONT_SIZES, MIN_TOUCH_TARGET, RADII, SPACING } from '@breath-and-word/tokens';

import { makeStyles, useTheme } from '../theme/ThemeProvider';

import { useCoreRuntime } from './CoreRuntime';
import { useNavClearance } from './nav/FloatingNav';
import { Icon } from './nav/Icon';
import { PersonalSign } from './reader/PersonalMarks';
import { SIGNAL_LABELS, SignalSign } from './reader/SignalSign';
import { useCoreStore } from './useCoreStore';

export function TruthChainScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { stores } = useCoreRuntime();
  const clearance = useNavClearance();
  const { trail, chain, error } = useCoreStore(stores.truthChain);
  const { marks } = useCoreStore(stores.personalSignals);
  const { location } = useCoreStore(stores.reader);
  const [all, setAll] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const source = location === null ? undefined : { packId: location.packId, translationCode: location.translationCode };
  const stop = trail[trail.length - 1];
  const previous = trail[trail.length - 2];

  useEffect(() => {
    setAll(false);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [trail]);

  const back = () => {
    if (previous !== undefined) {
      void stores.truthChain.getState().back(source);
      return;
    }
    stores.truthChain.getState().close();
    if (router.canGoBack()) router.back();
    else router.replace('/read');
  };
  const backRef = useRef(back);
  backRef.current = back;
  // Another translation, or a pack installed while the chain stayed open.
  const packId = location?.packId;
  const translationCode = location?.translationCode;
  useFocusEffect(
    useCallback(() => {
      if (packId !== undefined && translationCode !== undefined) void stores.truthChain.getState().refresh({ packId, translationCode });
    }, [stores, packId, translationCode]),
  );
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        backRef.current();
        return true;
      });
      return () => subscription.remove();
    }, []),
  );

  const own = stop === undefined ? [] : marks.filter((mark) => mark.startVerseId <= stop.endVerseId && mark.endVerseId >= stop.startVerseId);
  const links = chain === null ? [] : all ? chain.links : chain.links.slice(0, CHAIN_FIRST_LINKS);

  return (
    <ScrollView ref={scroll} style={styles.root} contentContainerStyle={[styles.content, { paddingBottom: clearance }]}>
      <Pressable onPress={back} accessibilityRole="button" style={styles.back}>
        <Icon name="back" size={18} color={colors.text.primary} />
        <Text style={styles.backText}>{previous === undefined ? 'Back' : `Back to ${previous.passageReference}`}</Text>
      </Pressable>
      <Text style={styles.kicker}>Truth Chain</Text>
      {stop === undefined ? (
        <Text style={styles.muted}>Open a promise while you read, then choose Linked passages.</Text>
      ) : (
        <Text accessibilityRole="header" style={styles.title}>
          {stop.passageReference}
        </Text>
      )}
      {error !== null && (
        <Text accessibilityRole="alert" style={styles.body}>
          {error.userMessage}
        </Text>
      )}
      {stop !== undefined && chain === null && error === null && <ActivityIndicator color={colors.accent.primary} />}

      {chain !== null && (
        <>
          <View style={styles.card}>
            {chain.categories.length > 0 && (
              <View style={styles.signs}>
                {chain.categories.map((category) => (
                  <View key={category} style={styles.sign}>
                    <SignalSign category={category} size={16} />
                    <Text style={styles.signText}>{SIGNAL_LABELS[category].one}</Text>
                  </View>
                ))}
              </View>
            )}
            {chain.parts.length > 0 ? (
              chain.parts.map((part, i) => (
                <View key={i} style={styles.part}>
                  <View style={styles.party}>
                    <Text style={[styles.partyName, { color: part.party === 'GOD' ? colors.signal.promise : colors.signal.command }]}>{part.label}</Text>
                    {part.roleLabel !== '' && <Text style={styles.small}>{part.roleLabel}</Text>}
                  </View>
                  <Text style={[styles.verse, styles.fill]}>{part.text}</Text>
                </View>
              ))
            ) : (
              <Text style={styles.verse} numberOfLines={12}>
                {chain.text ?? 'This translation does not have these words.'}
              </Text>
            )}
            {chain.credit !== null && <Text style={styles.small}>{chain.credit}</Text>}
            {own.map((mark) => (
              <View key={mark.id} style={styles.mark}>
                <PersonalSign category={mark.category} size={22} />
                <View style={styles.fill}>
                  <Text style={styles.reference}>{personalMarkName(mark)}</Text>
                  {mark.note !== null && <Text style={styles.body}>{mark.note}</Text>}
                </View>
              </View>
            ))}
            {chain.text !== null && (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/prayer-engines',
                    params: {
                      reference: chain.passageReference,
                      text: chain.text ?? '',
                      ...(chain.prayerSignal === undefined ? {} : { signal: JSON.stringify(chain.prayerSignal) }),
                    },
                  })
                }
                accessibilityRole="button"
                style={styles.primary}
              >
                <Text style={styles.primaryText}>{chain.prayerSignal?.category === 'PROMISE' ? 'Pray this promise' : 'Pray this'}</Text>
              </Pressable>
            )}
            {source !== undefined && (
              <Pressable
                onPress={() => {
                  void stores.reader.getState().openVerse(source, chain.startVerseId);
                  router.dismissTo('/read');
                }}
                accessibilityRole="button"
                style={styles.secondary}
              >
                <Text style={styles.secondaryText}>Read in its chapter</Text>
              </Pressable>
            )}
          </View>

          <Text style={styles.section}>Linked passages</Text>
          {!chain.linksAvailable && (
            <>
              <Text style={styles.muted}>Download the Passage Guide & Factbook pack from Library to see linked passages.</Text>
              <Pressable onPress={() => router.navigate('/library')} accessibilityRole="button" style={styles.secondary}>
                <Text style={styles.secondaryText}>Open Library</Text>
              </Pressable>
            </>
          )}
          {chain.linksAvailable && chain.links.length === 0 && <Text style={styles.muted}>No passages are linked to this one.</Text>}
          {links.length > 0 && (
            <View style={styles.thread}>
              {links.map((link) => (
                <LinkRow key={`${link.startVerseId}-${link.endVerseId}`} link={link} onPress={() => void stores.truthChain.getState().follow(link, source)} />
              ))}
            </View>
          )}
          {!all && chain.links.length > CHAIN_FIRST_LINKS && (
            <Pressable onPress={() => setAll(true)} accessibilityRole="button" style={styles.more}>
              <Text style={styles.moreText}>{`Show ${chain.links.length - CHAIN_FIRST_LINKS} more`}</Text>
            </Pressable>
          )}
        </>
      )}
    </ScrollView>
  );
}

function LinkRow({ link, onPress }: { link: ChainLink; onPress: () => void }) {
  const styles = useStyles();
  const kinds = link.categories.map((category) => SIGNAL_LABELS[category].one).join(', ');
  return (
    <View>
      <View style={styles.bead} />
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${link.passageReference}. ${kinds === '' ? '' : `${kinds}. `}${link.text ?? ''} From ${link.sourceName}`}
        style={({ pressed }) => [styles.link, pressed && styles.pressed]}
      >
        <View style={styles.linkTop}>
          <Text style={[styles.reference, styles.fill]}>{link.passageReference}</Text>
          {link.categories.map((category) => (
            <SignalSign key={category} category={category} size={16} />
          ))}
        </View>
        {link.text !== null && (
          <Text style={styles.linkText} numberOfLines={4}>
            {link.text}
          </Text>
        )}
        <Text style={styles.small}>{link.sourceName}</Text>
      </Pressable>
    </View>
  );
}

const BEAD = 12;

const useStyles = makeStyles((c, t) => ({
  root: { flex: 1, backgroundColor: c.bg.canvas },
  content: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.md, gap: SPACING.md },
  fill: { flex: 1 },
  back: {
    minHeight: MIN_TOUCH_TARGET,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: c.bg.elevated,
  },
  backText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm, color: c.text.primary },
  kicker: { marginTop: SPACING.sm, fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, letterSpacing: 1.2, textTransform: 'uppercase', color: c.accent.primary },
  // Literata: Cormorant's old-style "1" reads as a Roman "I" in a reference.
  title: { fontFamily: t.fonts.scripture.medium, fontSize: 30, lineHeight: 40, color: c.text.primary },
  body: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm, lineHeight: FONT_SIZES.uiSm * 1.45, color: c.text.primary },
  muted: { fontFamily: t.fonts.ui.regular, fontSize: FONT_SIZES.uiSm, lineHeight: FONT_SIZES.uiSm * 1.5, color: c.text.secondary },
  small: { fontFamily: t.fonts.ui.regular, fontSize: 12, color: c.text.secondary },
  card: { gap: SPACING.md, padding: SPACING.lg, borderRadius: 20, borderWidth: 1, borderColor: c.border.subtle, backgroundColor: c.bg.surface },
  signs: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  sign: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  signText: { fontFamily: t.fonts.ui.medium, fontSize: 12, color: c.text.primary },
  part: { flexDirection: 'row', gap: SPACING.md },
  party: { width: 84, paddingTop: 3, gap: 2 },
  partyName: { fontFamily: t.fonts.scripture.medium, fontSize: FONT_SIZES.uiSm + 1 },
  verse: { fontFamily: t.fonts.scripture.regular, fontSize: FONT_SIZES.uiMd + 1, lineHeight: (FONT_SIZES.uiMd + 1) * 1.55, color: c.text.primary },
  mark: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm, padding: SPACING.md, borderRadius: 14, backgroundColor: c.bg.sunken },
  reference: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm + 1, color: c.text.primary },
  primary: { minHeight: MIN_TOUCH_TARGET + 4, alignItems: 'center', justifyContent: 'center', borderRadius: RADII.pill, backgroundColor: c.accent.primary },
  primaryText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiMd, color: c.text.onAccent },
  secondary: { minHeight: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center', borderRadius: RADII.pill, backgroundColor: c.bg.elevated },
  secondaryText: { fontFamily: t.fonts.ui.medium, fontSize: FONT_SIZES.uiSm + 1, color: c.text.primary },
  section: { marginTop: SPACING.sm, fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiXs, letterSpacing: 1.2, textTransform: 'uppercase', color: c.text.secondary },
  thread: { marginLeft: BEAD / 2, paddingLeft: SPACING.lg, gap: SPACING.sm, borderLeftWidth: 1.5, borderLeftColor: c.accent.primary },
  bead: {
    position: 'absolute',
    left: -SPACING.lg - BEAD / 2 - 0.75,
    top: SPACING.lg,
    width: BEAD,
    height: BEAD,
    borderRadius: BEAD / 2,
    borderWidth: 2,
    borderColor: c.accent.primary,
    backgroundColor: c.bg.canvas,
  },
  link: { gap: SPACING.xs, padding: SPACING.md, borderRadius: 16, borderWidth: 1, borderColor: c.border.subtle, backgroundColor: c.bg.surface },
  pressed: { backgroundColor: c.bg.elevated },
  linkTop: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  linkText: { fontFamily: t.fonts.scripture.regular, fontSize: FONT_SIZES.uiSm + 1, lineHeight: (FONT_SIZES.uiSm + 1) * 1.5, color: c.text.primary },
  more: { minHeight: MIN_TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  moreText: { fontFamily: t.fonts.ui.semibold, fontSize: FONT_SIZES.uiSm, color: c.accent.primary },
}));
