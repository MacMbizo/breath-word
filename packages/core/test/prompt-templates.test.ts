// FR-204 (offline mode) — deterministic, zero-AI prayer prompt templates.
//
// Asserts the offline generator is pure/offline (no I/O), mirrors the `C1 §4.1`
// `PRAYER_PROMPT` response shape, and enforces the B6 privacy guardrail: personal context is
// never included unless `includeUserNotes === true`, and is always clipped to 500 chars.

import { describe, expect, it } from 'vitest';

import type { PrayerCategory } from '../src/domain/types';
import {
  MAX_USER_CONTEXT_CHARS,
  generatePrayerPrompt,
  openingPrayer,
  PRAYER_FOCUS_DEFAULT,
  PRAYER_FOCUS_MAX,
  signalOpeningPrayer,
  withPrayerFocus,
  type PrayerPromptRequest,
  type PromptFramework,
} from '../src/prayer/prompt-templates';

function request(overrides: Partial<PrayerPromptRequest> = {}): PrayerPromptRequest {
  return {
    framework: 'ACTS',
    category: 'ANXIETY',
    passageReference: 'Philippians 4:6-7',
    passageText: 'Be anxious for nothing, but in everything, by prayer and petition, with thanksgiving, present your requests to God.',
    includeUserNotes: false,
    ...overrides,
  };
}

describe('generatePrayerPrompt shape (FR-204 / C1 §4.1)', () => {
  it('returns the PRAYER_PROMPT response shape with staged sections', () => {
    const prompt = generatePrayerPrompt(request());

    expect(prompt.mode).toBe('PRAYER_PROMPT');
    expect(prompt.source).toBe('OFFLINE_TEMPLATE');
    expect(prompt.prayerText).toContain('Philippians 4:6-7');
    expect(prompt.sections.map((section) => section.stage)).toEqual([
      'Adoration',
      'Confession',
      'Thanksgiving',
      'Supplication',
    ]);
    for (const section of prompt.sections) {
      expect(section.prompt.length).toBeGreaterThan(0);
    }
  });

  it('produces the canonical stage set for each framework', () => {
    const stages: Record<PromptFramework, string[]> = {
      LECTIO_DIVINA: ['Lectio', 'Meditatio', 'Oratio', 'Contemplatio'],
      THREE_RS: ['Rejoice', 'Repent', 'Request'],
      ACTS: ['Adoration', 'Confession', 'Thanksgiving', 'Supplication'],
      BREATH: ['Inhale', 'Exhale'],
    };

    for (const [framework, expected] of Object.entries(stages)) {
      const prompt = generatePrayerPrompt(request({ framework: framework as PromptFramework }));
      expect(prompt.sections.map((section) => section.stage)).toEqual(expected);
    }
  });

  it('is deterministic and synchronous — identical inputs, identical output, no promises', () => {
    const req = request({ framework: 'LECTIO_DIVINA', includeUserNotes: true, optionalUserContext: 'I am worried about work.' });
    const first = generatePrayerPrompt(req);
    const second = generatePrayerPrompt(req);

    expect(second).toEqual(first);
    expect(first).not.toBeInstanceOf(Promise);
  });

  it('embeds an optional literary-genre framing when supplied', () => {
    const withGenre = generatePrayerPrompt(request({ genre: 'GOSPEL' })).prayerText;
    const withoutGenre = generatePrayerPrompt(request()).prayerText;

    expect(withGenre).toContain('as the good news of Jesus');
    expect(withoutGenre).not.toContain('as the good news of Jesus');
  });
});

describe('generatePrayerPrompt privacy guardrail (B6 / C1 §4.1)', () => {
  it('never includes personal context when includeUserNotes is false', () => {
    const prompt = generatePrayerPrompt(
      request({ includeUserNotes: false, optionalUserContext: 'My secret worry about money.' }),
    );

    const flat = `${prompt.prayerText} ${prompt.sections.map((section) => section.prompt).join(' ')}`;
    expect(flat).not.toContain('secret worry');
  });

  it('includes personal context only when includeUserNotes is true', () => {
    const prompt = generatePrayerPrompt(
      request({ includeUserNotes: true, optionalUserContext: 'My secret worry about money.' }),
    );

    const flat = `${prompt.prayerText} ${prompt.sections.map((section) => section.prompt).join(' ')}`;
    expect(flat).toContain('My secret worry about money.');
  });

  it('clips the personal context to 500 characters', () => {
    const long = 'x'.repeat(MAX_USER_CONTEXT_CHARS + 200);
    const prompt = generatePrayerPrompt(request({ includeUserNotes: true, optionalUserContext: long }));

    const section = prompt.sections.find((candidate) => candidate.prompt.includes('Bring this before Him'));
    expect(section).toBeDefined();
    const embedded = section!.prompt.split('Bring this before Him: ')[1]!.replace(/\.$/, '');
    expect(embedded.replace('…', '')).toHaveLength(MAX_USER_CONTEXT_CHARS);
  });

  it('treats blank or absent context as null even when includeUserNotes is true', () => {
    const blank = generatePrayerPrompt(request({ includeUserNotes: true, optionalUserContext: '   ' }));
    const absent = generatePrayerPrompt(request({ includeUserNotes: true }));

    expect(blank).toEqual(generatePrayerPrompt(request({ includeUserNotes: false })));
    expect(absent).toEqual(generatePrayerPrompt(request({ includeUserNotes: false })));
  });

  it('covers every prayer category with its own framing', () => {
    const categories: PrayerCategory[] = [
      'ANXIETY',
      'GUIDANCE',
      'THANKSGIVING',
      'FAMILY',
      'FINANCE',
      'HEALING',
      'CUSTOM',
    ];
    const texts = categories.map(
      (category) => generatePrayerPrompt(request({ category })).sections[1]!.prompt,
    );
    expect(new Set(texts).size).toBe(categories.length);
  });
});

describe('FR-504 signal prayers', () => {
  const base = {
    framework: 'ACTS' as const,
    category: 'GUIDANCE' as const,
    passageReference: 'Proverbs 3:6',
    passageText: 'In all thy ways acknowledge him, and he shall direct thy paths.',
    includeUserNotes: false,
  };
  const parts = [
    { party: 'HUMAN', role: 'TRUST', label: 'You', text: 'In all thy ways acknowledge him,' },
    { party: 'GOD', role: 'WILL_DO', label: 'God', text: 'and he shall direct thy paths.' },
  ] as const;

  it('prays a promise with its parts, quoting each exactly under God-centred labels', () => {
    const prompt = generatePrayerPrompt({ ...base, signal: { category: 'PROMISE', parts } });
    expect(prompt.sections.map((s) => s.stage)).toEqual(['Adoration', 'Confession', 'Thanksgiving', 'Supplication']);
    expect(prompt.sections[1]?.prompt).toContain('What God asks: "In all thy ways acknowledge him".');
    expect(prompt.sections[2]?.prompt).toBe('What God will do: "he shall direct thy paths". Thank Him that He will.');
    expect(prompt.prayerText).toContain('You ask of me: "In all thy ways acknowledge him." And You promise: "he shall direct thy paths."');
  });

  it('names who was asked, and never calls God\'s finished work the reader\'s part', () => {
    const chron = generatePrayerPrompt({
      ...base,
      signal: {
        category: 'PROMISE',
        parts: [
          { party: 'HUMAN', role: 'DO', label: 'His people', text: 'If my people … turn from their wicked ways;' },
          { party: 'GOD', role: 'WILL_DO', label: 'God', text: 'then will I hear from heaven' },
        ],
      },
    });
    expect(chron.sections[1]?.prompt).toContain('What God asks of Your people:');
    expect(chron.prayerText).toContain('You ask of Your people:');
    const romans = generatePrayerPrompt({
      ...base,
      signal: {
        category: 'PROMISE',
        parts: [
          { party: 'GOD', role: 'HAS_DONE', label: 'God', text: 'we were reconciled to God by the death of his Son,' },
          { party: 'GOD', role: 'WILL_DO', label: 'God', text: 'we shall be saved by his life.' },
        ],
      },
    });
    expect(romans.prayerText).toContain('You have done it: "we were reconciled to God by the death of his Son."');
    expect(romans.prayerText).not.toContain('You ask of');
  });

  it('opens with the approved "For me" reading, addressed to God', () => {
    const reading =
      'God promises to hear from heaven, forgive our sin, and heal our land, if we who are called by His name humble ourselves, pray, seek His face, and turn from our wicked ways.';
    expect(signalOpeningPrayer({ category: 'PROMISE', parts, reading }, '2 Chronicles 7:14')).toMatch(
      /^Lord, You promised to hear from heaven, forgive our sin, and heal our land, if we who are called by Your name humble ourselves, pray, seek Your face, and turn from our wicked ways\. I bring You this day and take You at Your word\./,
    );
  });

  it.each([
    ['God calls even His wandering people to return: He will not look on us in anger, for He is merciful.', 'Lord, You call even Your wandering people to return: You will not look on us in anger, for You are merciful.'],
    ["God's anger is not His last word: He invites even those who resist Him.", 'Lord, Your anger is not Your last word: You invite even those who resist You.'],
    ['God promises to establish my plans as I trust in Him, for He weighs my motives.', 'Lord, You promised to establish my plans as I trust in You, for You weigh my motives.'],
    ['God promises mercy to anyone who returns to Him; He has spoken.', 'Lord, You promise mercy to anyone who returns to You; You have spoken.'],
    ['God takes no pleasure in death (33:11): turn to Him.', 'Lord, You take no pleasure in death: turn to You.'],
    ['God reconciled me to Himself.', 'Lord, You reconciled me to Yourself.'],
    ["These are Eliphaz's words to Job.", 'Gracious Father, I come to You with Job 22:23.'],
    ['Jesus promises that as I remain in Him, I can ask.', 'Gracious Father, I come to You with Job 22:23.'],
    ['God, who sends rain to everyone, invites us to ask Him.', 'Faithful Father, You have spoken a promise in Job 22:23, and You keep every word You speak.'],
  ])('turns a reading to God in good grammar, or leaves it alone: %s', (reading, address) => {
    expect(openingPrayer({ category: 'PROMISE', reading }, 'Job 22:23').before).toBe(`${address} I bring You `);
  });

  it('opens with the line written for the passage before any rule', () => {
    const signal = { category: 'PROMISE', parts, reading: 'God promises to guide me.', verse: 'A verse.', opening: 'Father, You give wisdom.' } as const;
    expect(openingPrayer(signal, 'James 1:5').before).toBe('Father, You give wisdom. I bring You ');
    expect(openingPrayer(withPrayerFocus(signal, 'my work'), 'James 1:5')).toMatchObject({ before: 'Father, You give wisdom. I bring You ', focus: 'my work' });
  });

  it('ends with its own sentence where the shared ending does not fit', () => {
    const signal = { category: 'PROMISE', opening: 'Almighty God, I turn to You.', closing: 'Keep me close to You.' } as const;
    expect(signalOpeningPrayer(withPrayerFocus(signal, 'my work'), 'Job 22:23')).toBe('Almighty God, I turn to You. I bring You my work. Keep me close to You.');
  });

  it('prays the words of a passage that has no line of its own', () => {
    const before = (category: 'PROMISE' | 'COMMAND' | 'WARNING' | 'WISDOM', verse: string) => openingPrayer({ category, verse }, 'John 1:1').before;
    expect(before('PROMISE', 'Casting all your care upon him; for he careth for you.')).toBe(
      'Faithful Father, Your word says in John 1:1: "Casting all your care upon him; for he careth for you." I bring You ',
    );
    expect(before('PROMISE', 'He said, “Come to me,')).toContain(`"He said, 'Come to me."`);
    expect(before('COMMAND', 'Love one another:')).toBe('Lord, You show me Your way in John 1:1: "Love one another." I want to walk in it. I bring You ');
    const long = before('WARNING', `${'a word or two, '.repeat(12)}and then the rest ${'runs on '.repeat(20)}`);
    expect(long).toMatch(/a word or two…" I bring You $/);
    expect(before('WISDOM', 'x '.repeat(300))).toMatch(/x…" I bring You $/);
  });

  it('fills the blank with what the reader brings, and keeps it out of generated prompts without consent', () => {
    const signal = withPrayerFocus({ category: 'PROMISE', parts }, "  my son's\n exams. ");
    expect(signal.focus).toBe("my son's exams");
    expect(openingPrayer(signal, 'Proverbs 3:6').focus).toBe("my son's exams");
    expect(signalOpeningPrayer(signal, 'Proverbs 3:6')).toContain("I bring You my son's exams and take You at Your word.");
    expect(generatePrayerPrompt({ ...base, signal }).prayerText).toContain('I bring You this day and');
    expect(generatePrayerPrompt({ ...base, includeUserNotes: true, signal }).prayerText).toContain("my son's exams");
    expect(withPrayerFocus(signal, ' ')).not.toHaveProperty('focus');
    expect(withPrayerFocus(signal, PRAYER_FOCUS_DEFAULT)).not.toHaveProperty('focus');
    expect(withPrayerFocus(signal, 'x'.repeat(200)).focus).toHaveLength(PRAYER_FOCUS_MAX);
  });

  it('shapes each kind of signal differently and stays deterministic', () => {
    const kinds = (['PROMISE', 'COMMAND', 'WARNING', 'WISDOM'] as const).map(
      (category) => generatePrayerPrompt({ ...base, framework: 'THREE_RS', signal: { category } }).sections[1]?.prompt,
    );
    expect(new Set(kinds).size).toBe(4);
    expect(signalOpeningPrayer({ category: 'COMMAND' }, 'John 13:34')).toBe(signalOpeningPrayer({ category: 'COMMAND' }, 'John 13:34'));
    expect(signalOpeningPrayer({ category: 'WARNING' }, 'Deuteronomy 28:15-68')).toMatch(/^Holy Father, You warn me in Deuteronomy 28:15-68/);
  });

  it('ignores a condition on anything but a promise, and never leaks notes without consent', () => {
    const command = generatePrayerPrompt({ ...base, signal: { category: 'COMMAND', parts } });
    expect(command.prayerText).not.toContain('You ask of');
    const gated = generatePrayerPrompt({ ...base, optionalUserContext: 'private', signal: { category: 'PROMISE' } });
    expect(JSON.stringify(gated)).not.toContain('private');
  });
});
