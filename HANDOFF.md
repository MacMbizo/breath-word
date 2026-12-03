# HANDOFF — Breath & Word

> **Read this first** when resuming work in a fresh session or on a new machine. It is a concise
> orientation, **not** a replacement for the specs. Authoritative specs live in `docs/` — start at
> `docs/G1-index.md`. The living changelog is `docs/G3-changelog.md` (currently `v1.0.78`); the
> requirements register is `docs/G5-requirements-register.md` (currently `1.13.0`).

---

## 1. What this project is

**Breath & Word** — a local-first, privacy-respecting **Bible Study & Scripture Prayer** app.
Monorepo: **pnpm workspaces + Turborepo + strict TypeScript**. One pure-TS core with two UI targets:

- `apps/mobile` — Expo SDK 58 (Android phones + iPadOS), React Native 0.88 + Reanimated + Skia + RNGH 3,
  `react-native-track-player` (narration) + `expo-audio` (ambient bed).
- `apps/desktop` — Tauri v2 + Vite + React 19 (Windows/macOS + web companion), Tailwind + Motion + Dockview.

Build strictly to the **active Phase** (Phase 1 → 2 → 3 → 4). Do **not** implement v1.1 features
(Syntax Trees / Macula, on-device USFM importer, widgets) prematurely. See `docs/product/A3-*.md`.

## 2. Repo layout (canonical tree: `docs/architecture/B3-*.md` §4.1)

```text
breath-word/
├── AGENTS.md                  # non-negotiable engineering contract (see §3)
├── HANDOFF.md                 # this file
├── docs/                      # living spec suite (G1 index, A1..G5) + research docs (§7)
├── supabase/                  # migrations / functions / powersync sync-rules
├── tools/pack-builder/        # Node/TS content-pack ETL (.sqlite + .gz + manifest.json)
│   ├── src/build-pack.ts      #   CLI; dispatches on metadata.packType (TRANSLATION/EXEGESIS/STUDY_REFS)
│   ├── src/pack-common.ts     #   B5 metadata gate, integrity verify, gzip+SHA-256 packaging
│   ├── src/exegesis-pack.ts · src/study-refs-pack.ts
│   ├── src/parse-datasets.ts  #   raw open datasets -> normalized pack source JSON
│   ├── src/datasets/          #   stepbible, openbible, theographic, morphology, reading-plans
│   └── scripts/               #   serve-packs.mjs (:8787), generate-ambient.mjs (WAV loops)
├── packages/
│   ├── tokens/                # design tokens: ONLY source of colors/fonts/spacing/motion
│   └── core/                  # 100% PURE TypeScript (no RN / DOM / Tauri imports)
└── apps/{mobile,desktop}/
```

## 3. Golden rules — `AGENTS.md` (non-negotiable)

1. **Monorepo boundaries:** `packages/core` stays pure TS. UI apps never write raw SQL — queries live
   in `packages/core/src/repositories/`.
2. **Dual-SQLite (`ADR-002`):** static scripture only in read-only packs (`ContentDbAdapter`); synced
   user data in `user_data.sqlite` (PowerSync); local-only state in `local_device.sqlite`. Synced
   tables: UUID v4 `id` PK + soft deletes (`deleted_at`); never hard-`DELETE`.
3. **Prayer pool privacy split:** per-user state only in `prayer_item_user_states`.
4. **Canonical refs:** `BBCCCVVV` ints; Strong's IDs unpadded uppercase (`G26`, `H430`).
5. **E2EE (`ADR-004`):** `e2ee:v1:<iv>:<ct_tag>`, AES-256-GCM, fresh IV, AAD `v1|<table>|<row_id>|<column>`.
   Never persist/log decrypted notes; never send notes to AI unless `includeUserNotes === true`.
6. **UI & a11y:** tokens only (no hex), UI-thread animations with Reduced Motion fallbacks, Hebrew/Aramaic
   wrapped in `dir="rtl"` + `unicode-bidi: isolate` (mobile: RLI/LRI…PDI isolates + `writingDirection`).
7. **Errors & gate:** every thrown error is a canonical C3 `AppError`.
   **Gate: `pnpm turbo lint typecheck test` → must be 13/13** (core 383 tests, pack-builder 130, tokens 71).

## 4. Dev environment

- Windows 11 · PowerShell 5 + Git Bash · Node `v24.19.0` (`node:sqlite` unflagged) · pnpm 9+ · Rust stable (MSVC).
- **Git:** `origin` = <https://github.com/MacMbizo/breath-word.git>, branch `main`. Checkpoint-commit before
  major changes; secret-scan (decode Supabase JWTs) before pushing. `.env.local` files are git-ignored.
- **Scripted patches:** write Python/Node patch scripts to a file first — Bash heredocs mangle backticks and `\b`.
  CRLF files: prefer the Edit tool.
- `tools/pack-builder` CLIs run through **`tsx`**.

## 5. Status snapshot (as of 2026-12-03)

**Start here (2026-12-03, evening):**
- Committed and pushed: the reader redesign, the `v1.0.75` fixes, the `v1.0.76` reminders, the `v1.0.77` icon and the `v1.0.78` Guided Prayer and Promises redesign. The gate is 13/13. The phone runs this build
  and has `core_bsb` 1.1.0.
- **BSB rebuild**, from `tools/pack-builder`: `pnpm exec tsx src/usfm.ts --in sources/bsb/usfm --out sources/bsb/core_bsb.source.json --pack-id
  core_bsb --code BSB --name "Berean Standard Bible" --license CC0-1.0 --attribution "<text>" --version <v>`, then `src/build-pack.ts`,
  then re-point its `downloadUrl`. `node sources/bsb/check.mjs` compares every verse (its pack file name is fixed at 1.1.0). `core_bsb` 1.0.0 is the
  synthetic fixture and must never be served.
- **Reminders:** core plans (`reminder-plan.ts`), `reminders-store` applies, the adapters hand the list to the OS. The daily reminder was seen
  arriving on the phone with the app closed, and a tap opened Today's promise. Not seen: a checkup notification on a device, reminders after a
  phone restart, the new desktop controls on screen.
- **Windows:** the first scheduled toast of an unknown app id is lost, so `notifications.rs` shows one silent toast first. Clicking a toast does
  nothing until the installer registers an activator. `cargo test --test notifications -- --ignored` clears the reminders this PC holds.
- **App icon (`v1.0.77`):** the B&W monogram is in both apps, day and night. Change it with `docs/bw_icons/build_icons.py`, not by hand. Still to see: the Android day/night switch (the owner's Samsung icon theme recolours all icons, so it needs that theme off), the splash screen, the icon on a Windows reminder, and Windows changing mode while the app is open. The Start menu and desktop icon is always the day one.
- Not looked at: the headings and the reader redesign on desktop; paragraph flow, the verse dock and the audio popover on the phone.

**Earlier on 2026-12-03:**
- Nothing is half-built. The gate is 13/13, and all work up to `aee06be` is on `origin/main`. Ask the owner before each push.
- The phone has the current app and `study_signals` 0.11.0 ("facing death" shows 53 promises).
- **Waiting for the owner:**
  1. Desktop: Library > update Scripture Signals to 0.11.0. This needs the pack server (below).
  2. `FR-506`: add an own mark on the phone and see it on the desktop. Then check that Supabase holds only ciphertext, and set `FR-506` to
     Implemented.
  3. Review `docs/integrations/review/signals-parts-review-0.5.1.csv` (113 split verses).
- **Next to build (owner chooses):** the `EXTRAS-SEL` packs (signed off; each needs its `B5` row and a confirmed source), the missing
  circumstances (`SIG-SRC` §4).
- **UI update of 2026-12-03** (`debdb9c`, made outside the Claude session): passage picker (`PassageSheet.tsx`, `PassagePopover.tsx`, core
  `passage-reference.ts`), bar styles, Library names (`pack-metadata.ts`), shared `ui/ScreenState.tsx`, Undo after praying. On the phone,
  the picker, Library, Pray and Guided Prayer were looked at; the other changed screens, themes and reading settings were not.
- **Pack server:** `pnpm --filter @breath-and-word/pack-builder serve:packs` (port 8787). It ran inside the last chat, so start it again.
- **Phone tools** (git-ignored, this PC only): `tools/pack-builder/sources/phone-tools/`. `build-release.sh` builds the APK (and deletes the old
  bundle). `. env.sh` gives `dump`, `tap "<label>"`, `shot <name>` (files land in that folder). Wireless adb drops often: check
  `adb devices`, retry the install, and re-run `adb reverse tcp:8787 tcp:8787`.

**Latest — the blank in "A prayer to begin" (FR-504, 2026-12-02):**
- Core `openingPrayer`, `withPrayerFocus`, `PRAYER_FOCUS_CHOICES` (`prompt-templates.ts`); `OpeningPrayer.tsx` on both apps, used by the
  signal card and by guided prayer. Verified on desktop and the phone; the phone has this build.
- First words of the prayer, in order: the approved line (`tools/pack-builder/data/opening-lines.csv`, pack table `signal_openings`),
  the "For me" reading when it opens with God, the passage's own words (`verseQuote`). Only `approved` rows ship.
- All 1,010 lines are owner-approved: every "Today's promise" and every passage in "Promises for when I'm…" has one, except 21 that open from
  their approved "For me" reading (1 John 1:9). Marks outside those use the reading or the verse's own words. To add more: new `draft`
  rows, a review page, owner approval, `approved`, then a new pack version. Writing rules: top of `opening-lines-draft-5.md`.
- `omit` in `data/circumstances.json` leaves one passage out of one list (Job 3:17-18 from "facing death"); its mark stays.
- `closing` replaces the shared ending where God is not the speaker (Job and his friends, and Matthew 26:33).
- `study_signals` **0.11.0** is in `out/` and on the phone. The desktop app still needs the update from its Library. The rebuild
  command below also takes `--openings data/opening-lines.csv`. This last change was not looked at on desktop.
- Release APK: Gradle does not notice changes in `packages/core` and reuses the old JavaScript. Delete
  `apps/mobile/android/app/build/generated/assets/react/release` before `assembleRelease`.
- Mobile: a sheet with a text field inside a card needs `keyboardShouldPersistTaps="handled"` on every ScrollView around it.

**Earlier the same day — FR-507 Truth Chain done:**
- Verified on desktop (dark and light) and the phone; the phone has this build. Core `truth-chain-store.ts`; desktop
  `TruthChainPanel.tsx`; mobile `TruthChainScreen.tsx` (`/chain`). Opens from a signal card or the reader's own mark card.
  Not checked on the phone: opening it from an own mark.
- `¶` rule: split a verse from the stored text (`readRawPassageText`), then remove the `¶` (`withoutPilcrow`).
- Driving the desktop test copy: start it with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333` and use
  Chrome DevTools Protocol. Look at screenshots, not only page text: one squashed verse was still present in the text.

**Where the 2026-12-02 session stopped — FR-506 personal signals built:**
- The reader's own marks: `PersonalMarks.tsx` (both apps), `MyMarksScreen.tsx` / `MyMarksView.tsx`, store `personal-signals-store.ts`.
- **Done (owner approved):** `0005_personal_signals.sql` is on the hosted project (checked: RLS, publication, PowerSync can read it).
- **Done:** the sync rules are live on PowerSync (Development instance; how to deploy: `S4` §5), so marks may be saved on real devices.
- **Left:** check a mark across two devices and the ciphertext in Supabase, then set `FR-506` to Implemented.
- **Vault fix:** after a restart the vault counted as "off" until its screen was opened, so private notes could be saved in plain
  text (`B6`). Fixed in `vault-repository.ts` (`resolveEnabled`, `sealLeftoverPlaintext`).
- To test on desktop without the live backend: `tauri dev --config` with another `identifier`, and the three
  `VITE_SUPABASE_* / VITE_POWERSYNC_URL` variables set to empty.
- **Next in Phase 4:** the `EXTRAS-SEL` packs, the missing
  circumstances (`SIG-SRC` §4).

**Earlier the same day — FR-508 Unfolding Story built, for the whole Bible:**
- Desktop Read › Unfolding Story (`StoryView.tsx`); mobile `/story` (`StoryScreen.tsx`) from "Go to a passage". Store
  `story-store.ts`. The order is `tools/pack-builder/data/unfolding-story.txt` (its header explains the format);
  the owner left the order to the build's checks. Rules for dates, psalms and places: `SIG-SRC` §4.
- `study_refs` **1.1.0** is in `out/`: every verse exactly once. The build lists every problem in the story file together. Rebuild, from `tools/pack-builder`:
  `pnpm exec tsx src/parse-datasets.ts study-refs --openbible sources/openbible_cross_references.txt --theographic
  sources/theographic --story data/unfolding-story.txt --kjv-pack out/trans_kjv-1.1.0.sqlite --content-version <v>
  --out sources/study_refs.source.json`, then `pnpm exec tsx src/build-pack.ts --source sources/study_refs.source.json
  --out out`, then point its `downloadUrl` in `out/manifest.json` at `http://127.0.0.1:8787`. The sources are git-ignored;
  `sources/theographic/SOURCE.txt` records the commit they came from.
- Verified on desktop and the phone (final APK and pack 1.1.0 installed there).

**Earlier the same day — FR-502 Collections built, FR-503 approved:**
- Desktop Read › Collections (`CollectionsView.tsx`); mobile `/collections` (`CollectionsScreen.tsx`), from the end of the
  chapter pills and from "Go to a passage". Store `passages-store.ts`; the reader jumps with `openVerse` / `focusVerseId`.
- "Name your own" pool in Keep and Capture (`findOrCreatePool`): the app's pools are suggestions (owner).
- `study_signals` **0.7.1** is in `out/`. Full rebuild, from `tools/pack-builder` (`SG=sources/signals`):
  `pnpm exec tsx src/parse-datasets.ts signals --clarke $SG/clarke_whatsaith.html --spurgeon $SG/spurgeon_checkbook.txt
  --nave $SG/naves_bibledata.csv --verses sources/english/KJV.helloao-complete-json.json.gz --commandments
  $SG/commandments_bibledata.csv --condition-pack out/trans_kjv-1.1.0.sqlite --condition-pack out/trans_web-1.1.0.sqlite
  --contexts data/passage-contexts.json --overrides data/signal-parts-overrides.json --readings data/signal-readings.csv
  --openings data/opening-lines.csv --circumstances data/circumstances.json --content-version <v> --out $SG/study_signals.source.json`, then
  `pnpm exec tsx src/build-pack.ts --source $SG/study_signals.source.json --out out`, then point its `downloadUrl` in
  `out/manifest.json` at `http://127.0.0.1:8787`.
- Verified on the phone: collections, the Romans list and filter, the jump to a verse, the "Name your own" field (nothing saved).
  The final APK and pack 0.7.1 are installed there. Desktop dev data gained a "New in the city" pool from testing.

**Earlier the same day — FR-505 "Today's promise" and kept promises built:**
- Mobile: top of the Pray tab (`TodaysPromise.tsx`). Desktop: Pray › Today's promise (`TodayView.tsx`). Shared Keep sheet
  `KeepPromiseSheet.tsx` / `KeepPromiseDialog.tsx`. Session deck: `/prayer-session?source=promises&first=<itemId>`.
- `study_signals` **0.6.1** is in `out/` (fixes the 31 December reflection). Phones and desktops on 0.6.0 show an Update in
  Library. Rebuild command: §5 below plus `--circumstances data/circumstances.json`.
- **Use the owner's phone, not the emulator, for mobile checks** (owner, 2026-12-02). The S25 Ultra is paired over wireless
  debugging; `adb install -r --user 0` keeps its data. The new release APK is installed.
- **The PC's address no longer matters for phone builds:** the APK and `out/manifest.json` use `http://127.0.0.1:8787`, carried
  over wireless debugging by `adb reverse tcp:8787 tcp:8787` (re-run it after each reconnect, with `serve:packs` running).
- Desktop dev data gained a "Promises" pool holding Psalm 16:8, from testing.
- The optional OS reminder was built on 2026-12-03 (`v1.0.76`).

**Earlier (2026-11-30):**

**Where the 2026-11-30 session stopped — FR-503 "Promises for when I'm…" built:**
- `study_signals` **0.6.0** (in `out/`) carries `signal_circumstances` (25) from `data/circumstances.json`
  (add `--circumstances data/circumstances.json` to the parse command). Approved by the
  owner 2026-12-02. Wording, pools or headings change by editing the JSON and rebuilding (bump the content version).
- Screens: mobile `/promises` (top of the Pray hub, `PromisesScreen.tsx`), desktop Pray › "Promises for when I'm…"
  (`PromisesView.tsx`). Chips → promises grouped under Clarke's headings in source order → **Pray this** (guided prayer
  with the signal shape) / **Keep** → **Keep in <pool>** (the circumstance's pool preselected: same category, or for
  Custom the pool named after the circumstance; else "New: <name>" is created private).
- **Desktop verified** in Parchment and Lamplight (afraid, grieving, keep into a new Anxiety pool, pray). This wrote an
  "Anxiety" pool with Deuteronomy 33:12 into the desktop dev data. **Mobile not yet run on a device** (typechecks only).
- `apps/mobile/.expo/types/router.d.ts` (git-ignored, generated) was hand-patched for `/promises`; `expo start`
  regenerates it.

**Earlier (2026-11-29):**

**Phases 1–3 built; Phase 4 (Scripture Signals & Promise Prayer) is the active build.** Everything up to `329c378` is
pushed to `origin/main`; the parties / "For me" work (`G3` v1.0.58) is committed locally — ask the owner before pushing
(each push needs its own approval).

**Owner decisions 2026-11-29:**
- Proverbs 3 signals **verified on the phone** by the owner (0.4.0 pack).
- **Clarke headings → circumstances: approved** for `FR-503` (the mapping table itself still has to be drafted for review).
- **`EXTRAS-SEL` signed off** (1.0.0): build the ~11 English packs; each still needs its `B5` row and a confirmed source.
- **Parties, not "your part / his promise"** (`D1` §4.7, canvas https://claude.ai/artifact/CZv54EhXpnY8ULMm79J4dL):
  the human party is named from the passage ("You", "His people", "A nation"), **God is always "God"** ("Their part" was
  rejected as irreverent). Roles: *to do · to say · to trust · to believe* / *When*; God *will do · has done · has said*.
  The card: **It says** (ledger + chips) · **Then** (who spoke, through whom, to whom) · **For me** (first-person reading,
  God first, condition after, "not Scripture text"). Reach: Direct · Shared · A truth about God.
- **"For me" lines: Claude writes them in session (revised the same day), the owner approves; only approved lines ship. The app runs no AI.**

**Where this session stopped (2026-11-29, evening):**
- **Shipped and pushed** (`origin/main` = `74addf3`; `f967b0a` local): parties & roles, It says · Then · For me cards,
  all **62 "For me" readings written by Claude and approved by the owner**, `study_signals` **0.5.2** (in `out/`).
  Desktop-verified (0.5.0 + preview); the owner reports the new phone build installed and working.
- **Phone:** new release APK (card code + `EXPO_PUBLIC_PACK_MANIFEST_URL=http://192.168.1.5:8787/manifest.json`)
  installed by the owner from `http://192.168.1.5:8787/breath-and-word.apk` (copy of the APK in git-ignored `out/`).
  Wireless adb kept dropping mid-install (`failed to read copy response: EOF`); the browser download is the reliable
  route. **The PC's LAN IP changes** (was .8, now .5): check `ipconfig` before a build, re-point `out/manifest.json`, and
  delete `apps/mobile/android/app/build/generated/assets/react/release` so Gradle re-bundles with the new URL
  (it reuses the old bundle otherwise). Build script recipe: paperRock `breath-word-android-release-build-flaky-dns`.
- **Owner to review next:** `docs/integrations/review/circumstances-draft.md` — 25 circumstances for `FR-503`
  ("Promises for when I'm afraid, grieving, unsure of the way…") from Clarke's headings, each with its prayer pool
  (`tools/pack-builder/data/circumstances.json`, status draft; check with `scripts/circumstances-review.ts`). Four
  questions at the end (wording, small rows, missing circumstances, Custom vs new pool categories). Once approved: write
  `circumstance` onto `signal_headings` in the pack build and build the "Promises for when I'm…" screen.
- Also open: `docs/integrations/review/signals-parts-review-0.5.1.csv` (113 split verses — parties, roles, context) for
  owner review. Readings workflow: `data/signal-readings.csv` (`drafted_by` rule · claude · owner, `based_on`); new
  readings via `scripts/apply-readings.ts <json> data/signal-readings.csv`. Contexts `data/passage-contexts.json`, split
  corrections `data/signal-parts-overrides.json`.
- Rebuild: the parse command below plus `--contexts data/passage-contexts.json --overrides data/signal-parts-overrides.json
  --readings data/signal-readings.csv --content-version <v>`; then re-point the manifest's study_signals `downloadUrl` at
  the LAN server (the builder writes the packs.breathandword.app URL).
- Next after `FR-503`: `FR-505` today's promise + recall of kept promises, the tap-to-fill blank in "A prayer to begin",
  the `EXTRAS-SEL` packs (signed off).

### Running on real devices (2026-11-28)
- **Android phone (S25 Ultra):** the release APK runs there, installed over **wireless debugging** (`adb pair` then
  `adb connect`; the phone's USB port only charges). It is a fresh install, so a Bible must be downloaded from the
  Library first. Release-build recipe for the flaky DNS on this PC is in paperRock (`breath-word-android-release-build-flaky-dns`).
- **iPad:** parked by the owner (2026-12-03) until they have more apps for the App Store; Windows and Android only for now, and no simulator build yet. It needs an EAS cloud build plus a paid Apple Developer account (`apps/mobile/eas.json` has
  development / preview / production profiles). Waiting on the owner.

### New Phase 4 — Scripture Signals & Promise Prayer (owner decision 2026-11-28)
- **This is the heart of the app.** Help believers see the promises, commands and warnings already in Scripture,
  keep those that speak to their circumstances, pray them and recall them. Make it spectacular, not minimal.
- `A2` §4.5 `FR-501`–`FR-507`; `A3` 1.1.0 (old Phase 4 Grounded AI & Studio is now Phase 5).
- **No AI classification.** Curated, attributed compilations only (Clarke's *Precious Bible Promises*, Spurgeon's
  *Faith's Checkbook*, Maimonides' 613, Nave's/Torrey's, Beatitudes, Ten Commandments …) → read-only `study_signals`
  pack (`B4` pack type 5; sources and licences in `SIG-SRC`; owner licence posture in `B5` §4.4: non-commercial /
  individual-use licences are fine, always credited). Nave's and the 613 come via BibleData (CC BY 4.0), so the pack
  is CC-BY-4.0. The 613 are a collection only; a "before and after the cross" study module is a later idea
  (`EXTRAS-FEAT` §8a).
- **Gate waived:** Phase 4 is the active build; finish the Phase 3 device clauses alongside it (`A3` 1.1.1).
- **Visual reference:** `docs/design/mockups/breath-and-word-editorial-mockups-v2.html` (`D1` §4.8) — read its
  "not adopted" list first. `FR-508` Unfolding Story is also in Phase 4.
- **Design chosen** (`D1` §4.7, canvas https://claude.ai/artifact/UjW6NYcCWGryuyZAeWkkdR): quiet margin signs →
  labelled card with "Pray this promise" → focus pills; Signals style setting Quiet · Labelled · Off.
- **Built (2026-11-28):** `study_signals` 0.1.0 from Clarke — `pnpm --filter @breath-and-word/pack-builder exec tsx
  src/parse-datasets.ts signals --clarke sources/signals/clarke_whatsaith.html --spurgeon sources/signals/spurgeon_checkbook.txt
  --nave sources/signals/naves_bibledata.csv --verses sources/english/KJV.helloao-complete-json.json.gz --commandments
  sources/signals/commandments_bibledata.csv --out <json>` then `pack-builder --source <json> --out out` (0.3.0 = 2,686
  signals, 366 daily promises, 5 collections). Source HTML + 1803 OCR live in git-ignored `tools/pack-builder/sources/signals/`.
- **Done 2026-11-29:** signals in the mobile and desktop readers (signs, pills, card, Pray this promise with
  signal-shaped prompts, your-part / his-promise splits). Desktop verified on KJV Proverbs 3. Owner to review
  `docs/integrations/review/signals-conditions-review-0.4.0.csv`. Phone builds point at this PC's pack server
  (`EXPO_PUBLIC_PACK_MANIFEST_URL=http://<PC LAN IP>:8787/manifest.json`, currently 192.168.1.5, `serve:packs`); the local `out/manifest.json`
  was hand-edited to drop the synthetic `core_bsb` fixture and point downloads at that address.
- **Pack 0.4.0** adds the splits: add `--condition-pack out/trans_kjv-1.1.0.sqlite --condition-pack
  out/trans_web-1.1.0.sqlite` to the parse command (writes `<out>.conditions-review.csv`).
- **Code map:** core `repositories/signals-repository.ts`, `signals/marks.ts` (quiet / labelled / focus rules),
  `signals/parts-view.ts` (party labels, role words, chips, `prayerSignalFromCard`, `parsePrayerSignal`),
  `stores/signals-store.ts`, `prayer/prompt-templates.ts` (`signal`, `signalOpeningPrayer`); pack-builder
  `datasets/{references,clarke,spurgeon,nave,commandments,conditions,signal-parts,csv}.ts`, `study-signals-pack.ts`,
  `signals-source.ts`; mobile `ReaderScreen.tsx`, `reader/Signal{Sign,Card}.tsx`, `app/prayer-engines.tsx` params;
  desktop `ReaderView.tsx`, `study/Signal{Sign,Card}.tsx`, `App.tsx` `PrayRequest`, `shell/SidePanel.tsx`.
- **Phase 4 still to build:** `FR-503` "Promises for when I'm…" screen (owner to approve a Clarke heading →
  circumstance mapping); `FR-505` today's promise on the home surface + recall of kept promises; `FR-502` collections
  browse + book-wide lists; `FR-507` Truth Chain (untyped links). Data: full reconciliation of Clarke against the 1803
  scan (Prov 14:19 missing in the 2009 reformat).

### English versions (`EXTRAS-ENG`, `EXTRAS-SEL`, 2026-11-28)
- 105 English versions catalogued with per-source licences in `tools/pack-builder/data/english-bible-versions.json`;
  the 70 public-domain/open texts are stored (git-ignored) in `tools/pack-builder/sources/english/` with a SHA-256
  manifest. Re-fetch: `node tools/pack-builder/scripts/fetch-english-bibles.mjs`.
- `EXTRAS-SEL` proposes building only ~11 English packs: shipped BSB/KJV/WEB, plus ASV, YLT or LSV, BBE, DRA,
  JPS 1917, Geneva 1599, Darby and Brenton. **Waiting on owner sign-off** before any `B5` row or build.
- `docs/integrations/english-bible-versions.md` is generated from the JSON by a Python script that still lives in
  the session scratchpad; move it into `tools/pack-builder/scripts/` before the catalog is regenerated.

### Design round 2026-11-28 (`D1` 1.1.0, canvas https://claude.ai/artifact/GmWvY58mTdAuEXh2wGxRJx rows D/E)
- **Themes:** Parchment (warm day), **Selah** (calm, default), Lamplight (night; follows OS dark mode). Colour *roles*
  in `packages/tokens/src/colors.ts`: `accent.primary` = the only interactive colour, `accent.rubric` = chapter numeral
  and wordmark "&" only, `accent.wash/onWash` = tapped word, `nav.*` = pill. Contrast test guards all pairs.
- **Fonts bundled** (OFL): Literata, Inter, Cormorant Garamond, Gentium Book Plus, Noto Serif Hebrew. Mobile picks faces
  by NAME (`FONT_FACES`), never `fontWeight`.
- **Mobile:** `ThemeProvider` + `makeStyles` everywhere; Expo Router `(tabs)` = Read · Pray · Journal · Library behind
  `FloatingNav` (pill); reader with passage pill, word card (Card/Interlinear), passage + reading-settings sheets.
  Device-verified on the Android emulator.
- **Desktop:** collapsible `SidePanel`, floating `StudyPanel` ↔ `StudyRail`, inline `QuickLook`. Visually verified
  2026-11-28 in all three themes, open and collapsed (only the dev fixture pack is installed on desktop, so word
  taps are not yet exercised there — install `trans_kjv` 1.1.0 to try them). Screenshot helper: `PrintWindow` with
  `SetProcessDPIAware` (display is scaled 125%); drive the WebView via Windows UI Automation by accessible name.
- **Device-local preferences:** `workspace_state.appearance` (theme, followSystemDark, wordView, scriptureSize,
  leftPanelOpen, studyPanelOpen, lastPassage).

### FR-301 word alignments (`G3` v1.0.45)
- `tools/pack-builder/src/usfm.ts` keeps `\w …|strong="…"` tags → `verse_word_alignments` (KJV/WEB only; BSB USFM has
  no tags). Real `trans_kjv`/`trans_web` **1.1.0** packs are in `tools/pack-builder/out/` (git-ignored).
- Word position is resolved at READ time by Strong's occurrence; `strongsClass` maps KJV legacy εἰμί numbers
  (G2258 "was" …) onto STEPBible's G1510.

### Phase 3 delivered (`c340564`, docs `ca10864`)
- **Packs:** `exegesis_step` (STEPBible TAGNT/TAHOT/TBESG/TBESH) and `study_refs` (OpenBible cross-refs +
  Theographic people/places + 2 generated reading plans). B5 gate: non-empty licence/attribution, CC-BY must link
  the licence, Theographic data forces CC-BY-SA-4.0 with ShareAlike named in words. Post-insert checks: canonical
  Strong's, verse-ID bounds, occurrence counts, orphan links, `integrity_check`, `foreign_key_check`.
- **Real partial build** (Gen–Deu + Mat–Jhn only): 144k tokens, 19.5k lexicon, 345k cross-refs, 4.3k entities.
  Outputs in git-ignored `tools/pack-builder/out/`.
- **Audio:** sleep-timer equal-power fade (`packages/core/src/audio/sleep-fade.ts`), mobile second stream via
  `expo-audio`, generated seamless 20 s ambient WAV loops (rain/piano/pad).
- **Study UI:** desktop `StudyPanel` / mobile `/study` route — word study (morphology, lexicon, occurrences),
  Passage Guide + Factbook, inductive tools (symbol washes, 5Ws & H, paraphrase, checkups), ink sketch (ADR-003
  0..1000 normalized, SVG on desktop / Skia on mobile). Reader: verse-number tap, washes/badges, narrated-verse
  marker, mini-player.
- **Fix:** desktop `text-ui*` Tailwind classes were undefined — now mapped to token font sizes.
- **Desktop live check passed** (via WebView2 CDP on port 9333). Real packs are installed in the desktop app data.

### Open (see G5 §14 and `.trae/documents/phase-3-exegesis-inductive-ink-audio-plan.md`)
- **FR-106 Partial:** no narration edition with verse timestamps → ±250 ms highlight untestable (Aeneas is the named tool).
- **FR-301 Partial:** no `verse_word_alignments` → English-word tap not possible; entry is via verse number.
- **FR-304 Partial:** checkups are scheduled with the OS since `v1.0.76`; not yet seen on a device.
- **Device:** mobile needs a new native build (`expo-audio`); mobile study screens never run on a device;
  iPad ink parity on Android/desktop; cross-device sync of highlights/notes/ink.
- **Data:** full STEPBible build from all TAGNT/TAHOT files; Factbook map is a grid + dot (no coastline source yet).

### Next up
0. **Mobile narration library:** `react-native-track-player@4.1.2` cannot load on RN 0.88's New Architecture
   (importing it aborts the JS runtime). Since 2026-11-28 the mobile audio adapter only loads it when a narration
   chapter opens, so ambience, sleep timer and volume never touch it — but no pack has narration yet, so narration
   itself is unverified on mobile. Upgrade to a New-Architecture build of TrackPlayer (or move narration to
   `expo-audio`) before FR-106 narration ships. In dev builds the ambient WAVs stream from Metro and can time out on a
   slow emulator (`SocketTimeoutException`); release builds bundle them.
1. Install the KJV 1.1.0 pack on desktop and verify word taps, quick look and the study card there.
2. Restyle the remaining secondary screens to the new design language (prayer session, guided prayer, pools, vault,
   habits, account, compare, search) — they are themed but still use the older layouts.
3. Merge the audio bar into the mobile pill while audio plays (design note); narration timestamps (FR-106, Aeneas).
4. Full STEPBible exegesis build; decide which research candidates (§7) enter `A2`/`G5`.
5. After owner sign-off on `EXTRAS-SEL`: add `B5` rows for the chosen versions, confirm an eBible USFM source for
   each, extend book lists and `versification_maps` for the Catholic canon (DRA) and LXX (Brenton), build the packs.

## 6. How to run

```powershell
pnpm install
pnpm turbo lint typecheck test                                  # THE GATE -> 13/13

pnpm --filter @breath-and-word/desktop tauri dev                 # desktop
pnpm --filter @breath-and-word/mobile run:android                # mobile dev build (Expo Go won't work)
#   Android tips (2026-11-28): if repo.maven.apache.org is unreachable, build with a Gradle init script that rewrites
#   it to repo1.maven.org; the debug app loads its bundle from host :8081 directly (not via adb reverse) — to use
#   another Metro, set `debug_http_host` in the app's shared_prefs. Deep link:
#   breathandword://read?pack=trans_kjv&translation=KJV&book=43&chapter=3
#   Style edits need a cold restart in dev (per-theme style cache survives fast refresh).

# Packs
pnpm --filter @breath-and-word/pack-builder pack:sample          # synthetic translation fixture
pnpm --filter @breath-and-word/pack-builder pack:sample-exegesis
pnpm --filter @breath-and-word/pack-builder pack:sample-study-refs
pnpm --filter @breath-and-word/pack-builder parse:datasets exegesis --tagnt <f>… --tahot <f>… --tbesg <f> --tbesh <f> --out src.json
pnpm --filter @breath-and-word/pack-builder parse:datasets study-refs --openbible <cross_references.txt> --theographic <dir> --out src.json
#   then build: pack-builder --source src.json --out <dir>
pnpm --filter @breath-and-word/pack-builder serve:packs          # serve out/ on :8787 for in-app install
```

## 7. Research docs (2026-11-27, Draft — not approved scope)

Both are distilled from the root `extras.md` and registered in `G1` (1.1.0). Nothing in them may be built until
added to `A2`/`G5` and scheduled in `A3`.

- **`EXTRAS-FEAT`** — `docs/product/advanced-study-feature-candidates.md` (0.2.0): theological classification
  taxonomy (Promise/Warning/Wisdom/Commandment/Advice), `scripture_logic_maps` + `semantic_connections` schema
  concepts, Scripture Signals overlays with filterable category pills, Truth Chain relationship mapping, Unfolding
  Story chronological mode. Suggested order: **bcv-parser → Aeneas alignment → logic-maps schema spike → LLM
  classification cost check**.
- **`EXTRAS-SRC`** — `docs/integrations/bible-content-sources-and-external-datasets.md` (0.1.0): catalog of APIs
  (API.Bible, ESV, Free Use Bible API…), lexicon sources (OpenGNT, morphhb, SWORD), geodata (OpenBible geocoding,
  Pleiades), topical indices, formats/tools (USFM, OSIS, bcv-parser, collatex, Aeneas).

**Things to reconcile in those docs against what is already built:**
- EXTRAS-FEAT §5 lists reading plans as "v1.1+, not in `A2`", but **FR-104 reading plans exist** and Phase 3
  ships two generated plans in `study_refs`.
- EXTRAS-SRC §3 says TSK feeds `study_refs`; the built pack uses **OpenBible.info** cross-references instead.
- EXTRAS-SRC §9 calls `tools/pack-builder` a Python pipeline — it is **Node/TS**.
- Direct links to open Phase 3 gaps: **Aeneas** → FR-106 timestamps; **OpenBible geocoding / Pleiades** → the
  Factbook map's missing geography; **bcv-parser** (MIT, pure JS) is a cheap win for reader/search reference input.
- Semantic/embedding search and LLM classification both need `B6`/`B7` review before design.

## 8. Untracked files at the repo root

`extras.md` (source of the research docs) and `forwardprompt.md` are untracked by choice — the owner decides
whether to commit, move or delete them.
