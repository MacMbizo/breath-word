// FR-204 (offline mode) — deterministic, zero-AI prayer prompt generator.
//
// Produces the SAME response shape the P4 `ai-gateway` returns for `mode: "PRAYER_PROMPT"`
// (C1 §4.1) so the AI upgrade is a backend swap, not a UI rewrite. Everything here is pure,
// synchronous and offline — no network, no clock, no randomness — so it works with airplane
// mode on (FR-204 acceptance criterion).
//
// Privacy guardrail (B6 / C1 §4.1): decrypted personal context may only shape the prompt when
// `includeUserNotes === true`; otherwise `optionalUserContext` is ignored entirely and never
// appears in the output.

import type { PrayerCategory, PrayerFramework, SignalCategory, SignalPartRole, SignalParty } from '../domain/types';

/** One labelled part of a split verse, as the card showed it (D1 §4.7). */
export interface PrayerSignalPart {
  readonly party: SignalParty;
  readonly role: SignalPartRole;
  /** "God", "You", "His people", "When"… */
  readonly label: string;
  /** Exactly as the reader's translation has it. */
  readonly text: string;
}

/**
 * FR-504 — praying a Scripture Signal: the kind of word it is, the parts the card showed (who is
 * asked, what God does) and the owner-approved "For me" reading. Shapes the prayer; never invents
 * scripture.
 */
export interface PrayerSignal {
  readonly category: SignalCategory;
  readonly parts?: readonly PrayerSignalPart[];
  /** The approved "For me" line ("God promises to…"), turned into the prayer's first words. */
  readonly reading?: string;
  /** The owner-approved first line of the opening prayer, written for this passage. It comes before any rule. */
  readonly opening?: string;
  /** Its own last sentence, where the shared ending does not fit (in Job 22 it is not God who speaks). */
  readonly closing?: string;
  /** The passage in the reader's translation: quoted in the opening prayer when nothing was written for it. */
  readonly verse?: string;
  /**
   * What the reader brings to this prayer, in their own words ("my son's exams"). It fills the blank in
   * the opening prayer on this device and is never stored; a generated prompt uses it only when
   * `includeUserNotes` is true (B6).
   */
  readonly focus?: string;
}

/** The opening prayer reads "I bring You this day" until the reader says what they bring. */
export const PRAYER_FOCUS_DEFAULT = 'this day';
export const PRAYER_FOCUS_CHOICES: readonly string[] = [
  PRAYER_FOCUS_DEFAULT,
  'this decision',
  'my family',
  'my work',
  'my worries',
  'my health',
  'my needs',
];
export const PRAYER_FOCUS_MAX = 60;

/** The signal with the reader's words in the blank; empty words (or the default) leave it as it was written. */
export function withPrayerFocus(signal: PrayerSignal, words: string | undefined): PrayerSignal {
  const rest: { -readonly [K in keyof PrayerSignal]: PrayerSignal[K] } = { ...signal };
  delete rest.focus;
  const focus = (words ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, PRAYER_FOCUS_MAX)
    .replace(/[\s.,;:!?]+$/, '');
  return focus === '' || focus === PRAYER_FOCUS_DEFAULT ? rest : { ...rest, focus };
}

/** The four guided engines that generate prompts; the FR-203 rotation deck has none. */
export type PromptFramework = Exclude<PrayerFramework, 'DECK'>;

/** Coarse literary genre from the `books` pack (`B4 §4.2`); tunes the framing sentence only. */
export type LiteraryGenre =
  | 'LAW'
  | 'HISTORY'
  | 'POETRY_WISDOM'
  | 'PROPHECY'
  | 'GOSPEL'
  | 'ACTS_EPISTLE'
  | 'APOCALYPTIC';

/** Max personal-context characters that may ever reach a prompt (C1 §4.1). */
export const MAX_USER_CONTEXT_CHARS = 500;

export interface PrayerPromptRequest {
  readonly framework: PromptFramework;
  readonly category: PrayerCategory;
  /** Human reference, e.g. `"Philippians 4:6-7"`. */
  readonly passageReference: string;
  /** The captured verse text the user is praying through. */
  readonly passageText: string;
  readonly genre?: LiteraryGenre;
  /** Privacy gate: personal context is only honoured when this is `true`. */
  readonly includeUserNotes: boolean;
  /** Decrypted personal note (≤500 chars); ignored unless `includeUserNotes === true`. */
  readonly optionalUserContext?: string | null;
  /** FR-504 — set when praying from a signal card ("Pray this promise"). */
  readonly signal?: PrayerSignal;
}

/** One stage of a guided flow — mirrors `C1`'s `sections[]` element. */
export interface PrayerPromptSection {
  readonly stage: string;
  readonly prompt: string;
}

/** Mirrors the `C1 §4.1` `PRAYER_PROMPT` response, minus the model/quota fields. */
export interface PrayerPrompt {
  readonly mode: 'PRAYER_PROMPT';
  readonly source: 'OFFLINE_TEMPLATE';
  readonly prayerText: string;
  readonly sections: readonly PrayerPromptSection[];
}

const CATEGORY_NOUN: Record<PrayerCategory, string> = {
  ANXIETY: 'your anxiety and the peace that guards your heart',
  GUIDANCE: 'your need for clear guidance',
  THANKSGIVING: 'your gratitude to God',
  FAMILY: 'the people you love',
  FINANCE: 'your financial pressures',
  HEALING: 'your need for healing',
  CUSTOM: 'this burden you are carrying',
};

const GENRE_FRAMING: Record<LiteraryGenre, string> = {
  LAW: "as God's covenant instruction",
  HISTORY: "as God's hand at work among His people",
  POETRY_WISDOM: 'as a prayer of the heart',
  PROPHECY: "as God's word to a waiting people",
  GOSPEL: 'as the good news of Jesus',
  ACTS_EPISTLE: 'as apostolic teaching for the church',
  APOCALYPTIC: 'as hope for the end of all things',
};

/**
 * Generate a structured, offline prayer prompt (FR-204). Pure and deterministic: identical
 * inputs always produce identical output, with no I/O of any kind.
 */
export function generatePrayerPrompt(request: PrayerPromptRequest): PrayerPrompt {
  const reference = request.passageReference.trim();
  const excerpt = clip(request.passageText.trim(), 120);
  const categoryNoun = CATEGORY_NOUN[request.category];
  const framing = request.genre === undefined ? null : GENRE_FRAMING[request.genre];
  const context = resolveUserContext(request);
  const quote = excerpt === '' ? reference : `"${excerpt}" (${reference})`;

  if (request.signal !== undefined) {
    const signal = request.includeUserNotes ? request.signal : withPrayerFocus(request.signal, undefined);
    const sections = SIGNAL_SECTIONS[request.framework]({ quote, reference, context, signal });
    return { mode: 'PRAYER_PROMPT', source: 'OFFLINE_TEMPLATE', prayerText: signalPrayerText(signal, reference, context), sections };
  }

  const sections = FRAMEWORK_SECTIONS[request.framework]({ categoryNoun, framing, quote, context, reference });

  return {
    mode: 'PRAYER_PROMPT',
    source: 'OFFLINE_TEMPLATE',
    prayerText: buildPrayerText({ categoryNoun, framing, reference, context }),
    sections,
  };
}

// ---------------------------------------------------------------------------
// FR-504 — praying a promise, command, warning or wisdom (A2 §4.5): thanksgiving and claiming for a
// promise, surrender and help to obey for a command, confession and protection for a warning, and
// asking for understanding for wisdom.
// ---------------------------------------------------------------------------

interface SignalContext {
  readonly reference: string;
  readonly quote: string;
  readonly context: string | null;
  readonly signal: PrayerSignal;
}

/** The heart of each kind of prayer, in the words a guided stage can use. */
const SIGNAL_RESPONSE: Record<SignalCategory, { thank: string; ask: string; rest: string; release: string }> = {
  PROMISE: {
    thank: 'Thank God that He has promised this and that He keeps His word.',
    ask: 'Ask Him to fulfil this promise in your life today, and tell Him where you most need it.',
    rest: 'Rest in His faithfulness: the One who promised is faithful.',
    release: 'your doubt that He will keep His word',
  },
  COMMAND: {
    thank: 'Thank God that His commands are for your good.',
    ask: 'Ask for grace to obey: name one place today where you will live this out.',
    rest: 'Rest in His help: what He asks of you, He gives strength to do.',
    release: 'your resistance and your own way',
  },
  WARNING: {
    thank: 'Thank God that He warns those He loves.',
    ask: 'Confess where you have drifted toward this, and ask Him to guard your steps.',
    rest: 'Rest in His mercy: He forgives and restores those who turn to Him.',
    release: 'the path He is warning you away from',
  },
  WISDOM: {
    thank: 'Thank God that He gives wisdom generously to those who ask.',
    ask: 'Ask Him for understanding to live this out in the choices in front of you.',
    rest: 'Rest in His guidance: He will make your way plain.',
    release: 'your reliance on your own understanding',
  },
};

const tidyPart = (text: string): string =>
  clip(text.trim(), 140)
    .replace(/^(and|so|then)\s+/i, '')
    .replace(/[.,;:]\s*$/, '');

/** Who a human part was spoken to, as the prayer names it. */
function askedOf(label: string): string {
  if (label === 'You') return 'me';
  if (label === 'His people') return 'Your people';
  return label.charAt(0).toLowerCase() + label.slice(1);
}

/**
 * For a promise with parts: what God asks (of whom), then what He will do or has done. Labels are
 * God-centred ("What God asks", "What God will do"), so no part of His is ever called the reader's.
 */
function conditionSteps(signal: PrayerSignal): { yourPart: string; hisPromise: string } | null {
  const parts = signal.parts ?? [];
  if (signal.category !== 'PROMISE' || parts.length < 2) return null;
  const human = parts.filter((p) => p.party === 'HUMAN');
  const god = parts.filter((p) => p.party === 'GOD');
  if (god.length === 0) return null;
  const quote = (list: readonly PrayerSignalPart[]): string => list.map((p) => `"${tidyPart(p.text)}"`).join(' ');
  const done = god.filter((p) => p.role === 'HAS_DONE');
  const will = god.filter((p) => p.role !== 'HAS_DONE');
  const asks = human.filter((p) => p.role !== 'WHEN');
  const when = human.filter((p) => p.role === 'WHEN');
  const first =
    asks.length > 0
      ? `What God asks${asks[0]!.label === 'You' ? '' : ` of ${askedOf(asks[0]!.label)}`}: ${quote(asks)}.`
      : when.length > 0
        ? `When ${quote(when)}.`
        : `What God has done: ${quote(done)}.`;
  const promise = will.length > 0 ? will : done;
  return { yourPart: first, hisPromise: `What God will do: ${quote(promise)}. Thank Him that He will.` };
}

const SIGNAL_SECTIONS: Record<PromptFramework, (ctx: SignalContext) => PrayerPromptSection[]> = {
  LECTIO_DIVINA: (ctx) => {
    const steps = conditionSteps(ctx.signal);
    const r = SIGNAL_RESPONSE[ctx.signal.category];
    return [
      { stage: 'Lectio', prompt: `Read ${ctx.quote} slowly, listening for the word that is meant for you today.` },
      { stage: 'Meditatio', prompt: steps === null ? r.thank : `${steps.yourPart} Ask for grace to do it. ${steps.hisPromise}` },
      { stage: 'Oratio', prompt: withContext(r.ask, ctx.context) },
      { stage: 'Contemplatio', prompt: r.rest },
    ];
  },
  THREE_RS: (ctx) => {
    const r = SIGNAL_RESPONSE[ctx.signal.category];
    const steps = conditionSteps(ctx.signal);
    return [
      { stage: 'Rejoice', prompt: `Rejoice in ${ctx.quote}. ${r.thank}` },
      { stage: 'Repent', prompt: steps === null ? `Repent of ${r.release}.` : `${steps.yourPart} Repent where you have not.` },
      { stage: 'Request', prompt: withContext(steps === null ? r.ask : `${steps.hisPromise} ${r.ask}`, ctx.context) },
    ];
  },
  ACTS: (ctx) => {
    const r = SIGNAL_RESPONSE[ctx.signal.category];
    const steps = conditionSteps(ctx.signal);
    return [
      { stage: 'Adoration', prompt: `Adore God as the One who speaks in ${ctx.reference}.` },
      { stage: 'Confession', prompt: steps === null ? `Confess ${r.release}.` : `${steps.yourPart} Confess where you have fallen short of it.` },
      { stage: 'Thanksgiving', prompt: steps === null ? r.thank : steps.hisPromise },
      { stage: 'Supplication', prompt: withContext(r.ask, ctx.context) },
    ];
  },
  BREATH: (ctx) => [
    { stage: 'Inhale', prompt: `Breathe in slowly, receiving ${ctx.quote}.` },
    { stage: 'Exhale', prompt: `Breathe out slowly, releasing ${SIGNAL_RESPONSE[ctx.signal.category].release} to God.` },
  ],
};

/** The opening for a passage with no line of its own: it prays the passage's own words, quoted exactly. */
const SIGNAL_OPENING: Record<SignalCategory, (reference: string, quote: string | null) => string> = {
  PROMISE: (ref, quote) =>
    quote === null
      ? `Faithful Father, You have spoken a promise in ${ref}, and You keep every word You speak.`
      : `Faithful Father, Your word says in ${ref}: ${quote}`,
  COMMAND: (ref, quote) =>
    quote === null ? `Lord, You have shown me Your way in ${ref}. I want to walk in it.` : `Lord, You show me Your way in ${ref}: ${quote} I want to walk in it.`,
  WARNING: (ref, quote) =>
    quote === null ? `Holy Father, You warn me in ${ref} because You love me.` : `Holy Father, because You love me, You warn me in ${ref}: ${quote}`,
  WISDOM: (ref, quote) =>
    quote === null ? `Father of lights, You give wisdom in ${ref} to all who ask.` : `Father of lights, You give wisdom to all who ask, and Your word says in ${ref}: ${quote}`,
};

const VERSE_QUOTE_MAX = 220;

/** The passage in quotation marks; a long one stops at a pause in the sentence, never inside a phrase if it can. */
function verseQuote(verse: string | undefined): string | null {
  const whole = (verse ?? '').replace(/\s+/g, ' ').trim().replace(/[“”"]/g, "'");
  if (whole === '') return null;
  if (whole.length <= VERSE_QUOTE_MAX) {
    const body = whole.replace(/[,;:]$/, '');
    return `"${body}${/[.?!…]['’)]*$/.test(body) ? '' : '.'}"`;
  }
  const head = whole.slice(0, VERSE_QUOTE_MAX);
  const pause = Math.max(...[...head.matchAll(/[.,;:?!](?=\s)/g)].map((m) => m.index), 0);
  return `"${head.slice(0, pause > 60 ? pause : head.lastIndexOf(' '))}…"`;
}

/** What follows "I bring You [this day]". */
const SIGNAL_CLOSING: Record<SignalCategory, string> = {
  PROMISE: ' and take You at Your word. Let me live in the confidence that You will do what You have said.',
  COMMAND: '. Give me a willing heart and the strength to obey, through Christ who strengthens me.',
  WARNING: '. Turn my feet from every path that leads away from You, and keep me close to You.',
  WISDOM: '. Make me wise in the choices in front of me, and let my life honour You.',
};

/** "calls" → "call", "has" → "have": a verb said of God, said to Him. */
function toSecondPerson(verb: string): string {
  if (verb === 'is') return 'are';
  if (verb === 'has') return 'have';
  if (verb === 'does') return 'do';
  if (/(?:ch|sh|ss|x|zz)es$/.test(verb)) return verb.slice(0, -2);
  if (/[^aeiou]ies$/.test(verb)) return `${verb.slice(0, -3)}y`;
  return verb.endsWith('s') ? verb.slice(0, -1) : verb;
}

/**
 * "God promises to hear…, if we who are called by His name…" → "Lord, You promised to hear…, by Your name…".
 * Only a reading that opens with God as the one who speaks or acts can be turned to Him; for any other
 * (Jesus, a psalmist, Job's friends) this is `null`, because swapping the pronouns would garble it.
 */
function readingAsAddress(reading: string): string | null {
  if (!/^God(?:'s|’s)? [a-z]/.test(reading)) return null;
  const addressed = reading
    .replace(/ \(\d+:\d+\)/g, '') // a verse note for the reader, not for the prayer
    .replace(/^God promises (to|that)\b/, 'You promised $1')
    .replace(/^God(?:'s|’s) /, 'Your ')
    .replace(/^God ([a-z]+)/, (_all, verb: string) => `You ${toSecondPerson(verb)}`)
    .replace(/\bHimself\b/g, 'Yourself')
    .replace(/\bHis\b/g, 'Your')
    .replace(/\bHim\b/g, 'You')
    .replace(/\bHe ([a-z]+)/g, (_all, verb: string) => `You ${toSecondPerson(verb)}`);
  return `Lord, ${addressed}`;
}

/** The words before the blank: the line written for this passage, else its reading turned to God, else its own words. */
function signalAddress(signal: PrayerSignal, reference: string): string {
  const opening = signal.opening?.trim() ?? '';
  if (opening !== '') return opening;
  const reading = signal.reading?.trim() ?? '';
  if (reading !== '') {
    const address = readingAsAddress(reading);
    if (address !== null) return address;
    // Who speaks is not always God (Job 22 is Eliphaz), so the verse is not called His promise here.
    if (!reading.startsWith('God')) return `Gracious Father, I come to You with ${reference}.`;
  }
  // Scripture is quoted exactly as the reader's translation has it, never re-worded into the prayer.
  const parts = signal.category === 'PROMISE' ? (signal.parts ?? []) : [];
  const said = parts.map((p) => {
    const body = clip(p.text, 120)
      .replace(/^(and|so|then)\s+/i, '')
      .replace(/[.;:,]\s*$/, '');
    // A clipped quote already ends in "…"; it takes no full stop of its own.
    const quote = `"${body}${body.endsWith('…') ? '' : '.'}"`;
    if (p.party === 'GOD') {
      return p.role === 'HAS_DONE' ? `You have done it: ${quote}` : p.role === 'HAS_SAID' ? `You have said: ${quote}` : `And You promise: ${quote}`;
    }
    return p.role === 'WHEN' ? `When ${quote}` : `You ask of ${askedOf(p.label)}: ${quote}`;
  });
  if (said.length >= 2) return `Faithful Father, I come to You with ${reference}. ${said.join(' ')}`;
  return SIGNAL_OPENING[signal.category](reference, verseQuote(signal.verse));
}

/** The opening prayer around its blank, so the apps can make the blank something to tap. */
export interface OpeningPrayer {
  readonly before: string;
  readonly focus: string;
  readonly after: string;
}

export function openingPrayer(signal: PrayerSignal, reference: string): OpeningPrayer {
  return {
    before: `${signalAddress(signal, reference)} I bring You `,
    focus: signal.focus ?? PRAYER_FOCUS_DEFAULT,
    after: signal.closing === undefined ? SIGNAL_CLOSING[signal.category] : `. ${signal.closing}`,
  };
}

function signalPrayerText(signal: PrayerSignal, reference: string, context: string | null): string {
  const { before, focus, after } = openingPrayer(signal, reference);
  return withContext(`${before}${focus}${after}`, context);
}

/** FR-504 — the same opening prayer as one text. */
export function signalOpeningPrayer(signal: PrayerSignal, reference: string): string {
  return signalPrayerText(signal, reference, null);
}

interface SectionContext {
  readonly reference: string;
  readonly quote: string;
  readonly categoryNoun: string;
  readonly framing: string | null;
  readonly context: string | null;
}

/** Appends the (already gated) personal context as a final clause when present. */
function withContext(prompt: string, context: string | null): string {
  return context === null ? prompt : `${prompt} Bring this before Him: ${context}.`;
}

const FRAMEWORK_SECTIONS: Record<PromptFramework, (ctx: SectionContext) => PrayerPromptSection[]> = {
  LECTIO_DIVINA: (ctx) => [
    { stage: 'Lectio', prompt: `Read ${ctx.quote} slowly, listening for the word that is meant for you today.` },
    { stage: 'Meditatio', prompt: `Sit with that word and ask what God is saying to you about ${ctx.categoryNoun}.` },
    { stage: 'Oratio', prompt: withContext(`Respond to God in your own words about ${ctx.categoryNoun}.`, ctx.context) },
    { stage: 'Contemplatio', prompt: `Rest quietly in God's presence, trusting Him with ${ctx.categoryNoun}.` },
  ],
  THREE_RS: (ctx) => [
    { stage: 'Rejoice', prompt: `Rejoice that God is near in ${ctx.quote}.` },
    { stage: 'Repent', prompt: `Repent of any way you have carried ${ctx.categoryNoun} in your own strength.` },
    { stage: 'Request', prompt: withContext(`Ask God plainly for His help with ${ctx.categoryNoun}.`, ctx.context) },
  ],
  ACTS: (ctx) => [
    {
      stage: 'Adoration',
      prompt:
        ctx.framing === null
          ? `Adore God as the One who speaks in ${ctx.reference}.`
          : `Adore God, who speaks ${ctx.framing} in ${ctx.reference}.`,
    },
    { stage: 'Confession', prompt: `Confess where ${ctx.categoryNoun} has crowded out your trust in Him.` },
    { stage: 'Thanksgiving', prompt: `Thank God for how ${ctx.quote} reveals His care for you.` },
    { stage: 'Supplication', prompt: withContext(`Place ${ctx.categoryNoun} before Him and ask for His peace.`, ctx.context) },
  ],
  BREATH: (ctx) => [
    { stage: 'Inhale', prompt: `Breathe in slowly, receiving ${ctx.quote}.` },
    { stage: 'Exhale', prompt: `Breathe out slowly, releasing ${ctx.categoryNoun} to God.` },
  ],
};

function buildPrayerText(params: {
  readonly categoryNoun: string;
  readonly framing: string | null;
  readonly reference: string;
  readonly context: string | null;
}): string {
  const lead =
    params.framing === null
      ? `Gracious Father, I come to You with ${params.reference}.`
      : `Gracious Father, I come to You with ${params.reference} ${params.framing}.`;
  return withContext(
    `${lead} You invite me to bring ${params.categoryNoun} to You. Speak to me through Your Word, and let Your peace guard my heart in Christ Jesus.`,
    params.context,
  );
}

/**
 * Resolve the effective personal context. Returns `null` unless the user explicitly included
 * notes, and always clips to `MAX_USER_CONTEXT_CHARS` (C1 §4.1 privacy guardrail).
 */
function resolveUserContext(request: PrayerPromptRequest): string | null {
  if (!request.includeUserNotes) {
    return null;
  }
  const raw = request.optionalUserContext;
  if (raw === undefined || raw === null) {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed === '' ? null : clip(trimmed, MAX_USER_CONTEXT_CHARS);
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max).trimEnd()}…`;
}
