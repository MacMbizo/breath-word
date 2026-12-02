# D1: Design System & Motion Tokens (`packages/tokens`)

**Document ID:** `D1`  
**Version:** `1.3.7`  
**Status:** `Approved`  
**Owner:** Founder / Design  
**Last Updated:** `2026-12-02`  
**Related Docs:** `A1`, `B3`, `B7`, `B8` (`ADR-001`), `D3`

## Purpose & Scope

Defines the visual identity, 3-theme color palette (Parchment · Selah · Lamplight), sacred editorial typography (including Hebrew RTL & polytonic Greek), spacing scale, inductive highlight semantics, and shared 120Hz animation spring presets exported from `packages/tokens` to both `apps/mobile` and `apps/desktop`.

## Audience

Developer and AI coding partner styling React Native (Expo) and Tailwind CSS (Tauri/Web). **No hard-coded hex values or arbitrary animation durations inside UI components—import strictly from `@breath-and-word/tokens`.**

## Body

### 4.1 Aesthetic Direction: "Sacred Editorial Calm"

- Feels like a finely bound linen study Bible merged with an atmospheric evening prayer sanctuary—**zero** neon gamification, noisy streak flames, or cluttered toolbars.
- High typographic craft: generous line heights (`1.65–1.8`), optimal measure (`60–68ch` centered column on iPad/Desktop), delicate verse superscripts, and tactile, unhurried spring physics.

### 4.2 Three Semantic Themes (`packages/tokens/src/colors.ts`) — design round 2026-11-28

Chosen by the founder from three explored directions (design canvas rows D/E): **Parchment** (warm day page, from "Vellum"), **Selah** (the calm theme: cool, airy, quiet ornament — the default for new installs) and **Lamplight** (night study). "Lamplight when my device is dark" (on by default) follows the OS colour scheme. The previous Daylight/Midnight/Sanctuary themes are retired; a stored retired name falls back to the default.

Every theme carries the same **colour roles**, so screens never branch on the theme:

| Role | Used for | Parchment | Selah | Lamplight |
| --- | --- | :---: | :---: | :---: |
| `bg.canvas` | page | `#F4EEE3` | `#F7F7F4` | `#12100E` |
| `bg.surface` | cards, sheets, floating study card | `#FBF8F2` | `#FFFFFF` | `#1F1B17` |
| `bg.elevated` | chips, passage pill, secondary buttons | `#EBE2D3` | `#ECEEE9` | `#2A2520` |
| `bg.sunken` | segmented tracks, wells | `#EFE7DA` | `#F0F2EE` | `#15120F` |
| `text.primary` | body | `#2A211A` | `#1E2320` | `#EDE6DA` |
| `text.secondary` | secondary text | `#6B5A49` | `#5D6660` | `#A89D8E` |
| `text.verseNum` | verse numbers | `#7A2E24` | `#5F6B65` | `#E8806B` |
| `text.redLetter` | words of Christ | `#8C2B20` | `#9A3B2E` | `#E8806B` |
| `text.onAccent` | text on an accent fill | `#FFFFFF` | `#FFFFFF` | `#12100E` |
| `accent.primary` | **the one interactive colour** | `#3E6B5E` *(sage)* | `#3E6B5E` *(sage)* | `#E0A458` *(amber)* |
| `accent.wash` / `onWash` | tapped / selected word | `#D6E3DC` / `#1F3A32` | `#D6E6DF` / `#1F3A32` | `#E0A458` / `#12100E` |
| `accent.rubric` | **rubrics only**: chapter numeral, wordmark "&" | `#7A2E24` *(oxblood)* | `#3E6B5E` | `#E8806B` *(coral)* |
| `border.subtle` / `strong` | hairlines | `#DCCFB9` / `#C9B79C` | `#E2E5E1` / `#CBD1CC` | `#2B2621` / `#3A332B` |
| `nav.*` | floating pill nav (bg · icon · active bg · active icon) | `#2A211A` · `#D9CCB6` · `#3E6B5E` · `#FFFFFF` | `#1E2320` · `#C9D3CE` · `#3E6B5E` · `#FFFFFF` | `#2A2520` · `#C9BEAF` · `#E0A458` · `#12100E` |

`packages/tokens/test/contrast.test.ts` asserts WCAG 2.2 AA for 15 role pairs in every theme (45 checks); a palette change that breaks one fails the gate.

**Layout principles (same round):** mobile uses a floating pill navigation (Read · Pray · Journal · Library) and a floating word card above it; desktop uses a collapsible side panel (wordmark, navigation, translation · compare · focus, theme picker) and a floating study card that collapses to a tool strip (with an inline quick look for tapped words). Panel state, theme, word view (Card · Interlinear), text size and the last passage are device-local preferences (`workspace_state.appearance`, never synced).

### 4.3 Inductive Observation Highlight Palette (WCAG AA Safe Over All 3 Themes)

| Symbol Tag (`B4`) | Meaning | Light/Parchment Wash | Dark/Sanctuary Wash | Symbolic Margin Badge |
| --- | --- | :---: | :---: | :---: |
| `KEY_TERM` | Repeated theme/word | `#FEF08A` (45%) | `#CA8A04` (32%) | Diamond `◇` |
| `GOD_REF` | Father / Christ / Spirit | `#DDD6FE` (50%) | `#7C3AED` (32%) | Triangle `△` |
| `TRANSITION` | *Therefore, because, but* | `#BBF7D0` (48%) | `#16A34A` (30%) | Arrow `↳` |
| `PROMISE` | Covenant / assurance | `#BAE6FD` (48%) | `#0284C7` (32%) | Star `✦` |
| `COMMAND` | Imperative / obedience | `#FECACA` (48%) | `#DC2626` (30%) | Check `✓` |

### 4.4 Typography & Original-Language Font Stack (`packages/tokens/src/typography.ts`)

| Role | Font Family | Size Scale | Line Height | Notes |
| --- | --- | :---: | :---: | --- |
| **Scripture Body** | `Literata` *(toggleable to `Inter` Sans)* | `16–28px` (user setting, default `19px`) | `1.72` (`1.82` in Selah) | Optical sizing, crisp italics. |
| **Chapter numeral** | `Cormorant Garamond` SemiBold (desktop, `font-variant-numeric: lining-nums`); `Literata` Medium on mobile | `58–72px` | `1.05` | Coloured `accent.rubric`. Mobile uses Literata because the bundled Cormorant build's old-style "1" reads as "I" and Android ignores `lnum`. |
| **Display & wordmark** | `Cormorant Garamond` | `27–44px` | `1.1` | Hub titles, "Breath & Word" wordmark (rubric "&"). |
| **Section Headings** | `Literata` Italic | `1× body` | `1.35` | Inline in the verse flow. |
| **UI Chrome & Controls** | `Inter` 400 / 500 / 600 | `12 / 14 / 16 / 20px` | `1.4` | React Native selects weights by face name (`FONT_FACES`), not `fontWeight`. |
| **Hebrew / Aramaic** | `Noto Serif Hebrew` | `1.35× body` | `1.9` | **Mandatory `direction: rtl` + `unicode-bidi: isolate`** (mobile: RLI…PDI isolates). Replaces `SBL Hebrew`, whose licence does not permit app bundling. |
| **Polytonic Greek** | `Gentium Book Plus` | `1.15× body` | `1.75` | Full breathing marks, accents, and iota subscripts. |

All five families are SIL OFL and **bundled** (never fetched at runtime): desktop via `@fontsource/*`, mobile via `@expo-google-fonts/*` per-weight imports loaded at boot (`apps/mobile/src/theme/fonts.ts`).

### 4.5 Shared Animation & Spring Physics (`packages/tokens/src/motion.ts`)

```typescript
export const MOTION_SPRINGS = {
  /** Tap-to-Capture floating bar, popover reveals */
  snappy: { stiffness: 420, damping: 32, mass: 0.8 },
  /** Bottom sheets, morphology drawer, parallel compare */
  sheet: { stiffness: 300, damping: 34, mass: 1.0 },
  /** Prayer Deck card swipe settle, Focus Mode chrome fade */
  gentle: { stiffness: 180, damping: 26, mass: 1.0 },
} as const;

export const BREATH_EASING = {
  /** Smooth sine-in-out curve for 120Hz inhale (2-4s) and exhale (4-6s) expansion */
  bezier: [0.37, 0, 0.63, 1] as const,
  minScale: 0.62,
  maxScale: 1.0,
  holdPauseMs: 400,
} as const;
```

### 4.6 Core Component Inventory (Shared Semantics Across Mobile & Desktop)

`VerseBlock`, `ParallelColumnSync`, `FloatingCaptureBar`, `PrayerPoolCard`, `SwipePrayerDeck`, `BreathRingCanvas`, `MorphologyInspector`, `InductiveToolbar`, `SkiaInkCanvas`, `AmbientAudioMiniPlayer`, `VaultUnlockSheet`, `GroundedCitationPill`.

### 4.7 Scripture Signals (`FR-501`–`FR-507`) — design round 2026-11-28

Canvas: https://claude.ai/artifact/UjW6NYcCWGryuyZAeWkkdR (boards A–F). The owner liked all three on-page treatments, so
they ship as **three depths of one system**, all drawn from the same `study_signals` data:

1. **Read — quiet margin signs (board A, default).** A small sign in the verse gutter. A promise with a condition gets
   a dotted underline under the condition ("your part") and a solid underline under the promise.
2. **Look closer — labelled card (boards B + D).** Tapping a signed verse opens its card: category label, "Your part" /
   "His promise" split, "A prayer to begin", **Pray this promise** (primary), Keep in a pool, Linked passages, and the
   source compilation's name.
3. **Search — focus pills (board C).** The Signals button reveals pills with chapter counts (Promises · Commands ·
   Warnings · Wisdom) plus named collections; choosing one lights that category and dims the rest of the chapter.

Reading settings gain **Signals style: Quiet (A) · Labelled (B: every signed verse in its soft wash) · Only mine** (hides the curated layer)**.**
**Long ranges (owner, 2026-11-29):** sources such as Nave sometimes list a long passage (e.g. Deut 28:15–68).
In **Quiet** style only the first verse of a range longer than 3 verses gets the sign; the card shows the whole range.
Labelled style and the focus pills show every verse.
**Collections (`FR-502`):** the pill row ends in a quiet link: "Collections", or with a category focused "Promises in Romans · 60".
The Collections page lists the open book's categories, then the named collections; choosing a passage opens the reader on that verse.
**Pools (owner, 2026-12-02):** the app's pool names are only suggestions; wherever a verse is kept, "Name your own" sits beside them.
**The reader's own marks (`FR-506`, as built):** the same signs cut out of a **filled seal**; a mark the reader names carries a
quill on the accent colour. Curated signs stay outlines, so shape tells the layers apart. One seal shows per verse, below at
most one curated sign. Tapping an empty margin (desktop: the + that appears when pointing at a verse), "Mark it" on the word
card, or "Add your own mark" at the foot of a signal card opens the sheet: "What is this verse to you?", a name of their own,
and a note. Collections › Your marks lists them all.
Prayer surfaces: "Promises for when I'm…" (board E) and Today's promise + promises you kept (board F).

| Category | Sign (meaningful, not generic) | Selah | Parchment | Lamplight |
| --- | --- | --- | --- | --- |
| Promise | Rainbow arc — the covenant sign | `#8A5D0C` | `#80560A` | `#E8B96A` |
| Command | Two stone tablets | `#3E6B5E` | `#3E6B5E` | `#8CC5B0` |
| Warning | Shofar — the watchman's horn | `#9A3B2E` | `#8C2B20` | `#EE9580` |
| Wisdom | Oil lamp | `#4B5A8A` | `#45527F` | `#AEB9E8` |

Rules: meaning is never colour alone (sign + label); washes are the category colour at 9–10 % (light) / 13–14 % (dark);
the dimmed text in focus mode must still pass 4.5:1; focus-mode dimming respects Reduced Motion (no fade, instant);
the curated layer can be hidden and personal signals (`FR-506`) are styled distinctly. Colours above are mockup values —
add them to `packages/tokens` as `signal.*` roles and extend the contrast test before use.

**Who is speaking, to whom, and what it means for me (owner decisions 2026-11-29).** Canvas:
https://claude.ai/artifact/CZv54EhXpnY8ULMm79J4dL (boards: model, Option A, Option B, Relevance). "Your part / His
promise" is replaced by **parties and roles**, because some verses are God speaking to His people or about a nation
(Jer 18:8, 2 Chr 7:14), and some are all God's work (Rom 5:10). "Their part" was rejected: it is not reverent and could
be read as God's.

- **Parties:** the human party (named "You", "His people", "A nation"… from the passage) and **God, always named
  "God"**. Human roles: *to do · to say · to trust · to believe*, or **When** (a circumstance, Ps 27:10). God's roles:
  *will do · has done · has said*.
- **The card (board "Relevance", combining A and B):** **It says** — a ledger, party name in the margin with its role
  beneath, the verse part beside it, and the specific asks and acts as chips when a part lists three or more;
  **Then** — the context line, who spoke, through whom, to whom ("God, to Solomon, by night, after the temple was
  dedicated"); **For me** — the verse turned toward the reader in the first person, God's part first and the condition
  after, marked "A Breath & Word reading of the verse, not Scripture text". Pray this promise opens from that line
  ("Lord, You promised to hear from heaven…"). The context line shows on whole-verse cards too ("Spoken").
- **Reach**, shown not assumed, set per passage: **Direct** (spoken to every reader), **Shared** (to His people then,
  prayed by His people now; "we/our"), **A truth about God** (spoken about others; what it shows of Him reaches the
  reader).
- **Who writes "For me":** Claude writes each line in a working session (owner decision 2026-11-29, revising "rules
  draft"), reading the verse inside its passage (`based_on`), God's part first, no added doctrine, and saying who spoke
  when it is not God (Job 22 is Eliphaz). **Only lines the owner approves ship** (`tools/pack-builder/data/
  signal-readings.csv`; `drafted_by` = rule · claude · owner). The app itself runs no AI. Mis-splits are dropped by a
  reviewed override list.

### 4.8 Reference mockup v2 (adopted 2026-11-28)

[`mockups/breath-and-word-editorial-mockups-v2.html`](mockups/breath-and-word-editorial-mockups-v2.html) (made in
Antigravity from boards A–F of §4.7 and the owner's reference images) is the **primary visual reference for Phase 4**.
Open it in a browser; it has a 5-screen mobile board, a desktop/iPad studio view, theme switches and a greyscale check.

Adopted from it:
- **Quiet Page / Study Cards** switch on the reader (= the Signals style setting, placed on the page).
- **Count chips under the chapter numeral** (All · N, then each sign with its count) as the category filter.
- **Tappable blank in "A prayer to begin"** ("I acknowledge you in [this decision ✎] today") so the prayer becomes the
  reader's own in one tap; "Type own" for free text.
  As built: every opening prayer says "I bring You [this day]", a whole prayer even if the blank is never touched. Tapping it
  offers this decision, my family, my work, my worries, my health, my needs, or the reader's own words (60 characters), all in
  view rather than cycling. The same prayer opens the guided session with those words, which are never stored. The first
  words are the owner-approved line for that passage; else its "For me" reading turned to God ("You call…"), when it opens with
  God; else the passage's own words, quoted exactly ("Faithful Father, Your word says in James 1:5: …").
- **Desktop/iPad:** side rail → reading page → promise card in a third column.
- **Truth Chain** as a vertical thread from the anchor verse to linked passages, each naming its source. As built: opened by
  "Linked passages" on a signal card or on the card of the reader's own mark. The open passage comes first, with its condition
  and promise when the sentence is split, its source credit and the reader's own marks; then the six strongest links and
  "Show more" (24 at most), each with its words, its curated signs and "OpenBible.info". On desktop it is the third column and
  the page follows each link; on mobile it is its own screen, "Read in its chapter" keeps the trail, and a pill over the reader
  leads back. Back (and the phone's own Back) returns along the trail.
- **References as titles** use lining figures: Cormorant's old-style "1" reads as a Roman "I" ("I John"). Android ignores that
  font feature, so mobile sets such titles in Literata.
- **Unfolding Story:** era timeline (Genesis → Exodus → David → Kings → Exile → Acts), "Written inside this cave"
  markers for psalms placed in their narrative, place pin from `factbook_entities`. As built: sixteen eras; a retelling has a smaller, quieter title; a psalm placed by its title has an
  accent rule at its left and quotes its own title; each date line reads "approx. … (Theographic: event)"; every
  passage is read in place. Mobile starts the list at the reader's passage, with "Before this: …" above.

Not adopted / must change before build:
1. Text attributed to real sources in the mockup is **invented** (the "Faith's Checkbook" reflection, Clarke section
   names, OpenBible vote counts). Real text comes only from the sources.
2. Truth Chain link **types** (Precedent, Contrast, Fruit) are not in OpenBible or TSK data, which are untyped. Show
   untyped links plus the reader's own notes unless a source that types them is found.
3. Unfolding Story dates and order must come from a sourced chronology, shown as approximate.
4. The mockup loads Tailwind from a CDN and hard-codes colours: it is a picture to build from, not code. The apps use
   `@breath-and-word/tokens` only.

## Acceptance / Done Criteria

- All text/background and highlight/text pairings pass WCAG 2.2 AA contrast (`≥4.5:1` normal text, `≥3:1` large text/icons) across all 3 themes (enforced by `packages/tokens/test/contrast.test.ts`).
- Hebrew nikud vowels and Greek polytonic accents render cleanly without clipping on Android, iPadOS, Windows 11, and macOS.
- `packages/tokens` exports both plain TS objects (for Expo RN) and generated CSS custom properties (for Tauri Tailwind).

## Open Questions

- None.

## Assumptions

- `Literata`, `Inter`, `Cormorant Garamond`, `Gentium Book Plus` and `Noto Serif Hebrew` (all SIL OFL) are bundled in app assets — only the weights in `FONT_FACES` on mobile.

## Change Log

- `1.3.7` | `2026-12-02` | Claude | §4.8: where the first words of "A prayer to begin" come from.
- `1.3.6` | `2026-12-02` | Claude | §4.8: the blank in "A prayer to begin" as built.
- `1.3.5` | `2026-12-02` | Claude | §4.8 Truth Chain as built; lining figures for references used as titles.
- `1.3.4` | `2026-12-02` | Claude | §4.7: the reader's own marks; "Off" becomes "Only mine".
- `1.3.3` | `2026-12-02` | Claude | §4.8: Unfolding Story covers the whole Bible; retelling titles.
- `1.3.2` | `2026-12-02` | Claude | §4.8: Unfolding Story as built.
- `1.3.1` | `2026-12-02` | Claude | §4.7: Collections entry points and "Name your own" pools.
- `1.3.0` | `2026-11-28` | Claude | §4.8 adopts the Antigravity editorial mockup v2 (stored in `docs/design/mockups/`) as the Phase 4 visual reference, with four corrections (invented attributions, untyped links, sourced chronology, tokens only).
- `1.2.0` | `2026-11-28` | Claude | §4.7 Scripture Signals: quiet margin signs, labelled card and focus pills as three depths of one system; Signals style setting; category signs and mockup colours.
- `1.1.0` | `2026-11-28` | Claude | Design round 2026-11-28: three themes (Parchment · Selah · Lamplight) with shared colour roles (accent = interactive, rubric = chapter numeral and "&", wash = tapped word, nav = pill), contrast test, Cormorant display face, Noto Serif Hebrew replaces SBL Hebrew, fonts bundled, layout principles (pill nav, floating study card, collapsible panels).
- `1.0.0` | `2026-11-24` | Athena | Complete Sacred Editorial Calm design system, 4 themes, inductive highlight palette, Hebrew/Greek typography, and shared spring/breath motion tokens.

## Traceability

- Upstream: `A1`, `B3`, `B7`, `B8` (`ADR-001`). Downstream: `D3`, `F1`.
