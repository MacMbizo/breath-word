# Scripture Signals — Content Sources (Phase 4)

**Document ID:** `SIG-SRC`  
**Version:** `0.7.0`  
**Status:** `Draft — sources verified, licence review in progress`  
**Last Updated:** `2026-12-02`  
**Related Docs:** `A2` §4.5 (`FR-501`–`FR-508`), `B4` (Pack Type 5), `B5` §4.4, `D1` §4.7–4.8

## Purpose & Scope

Names the established, attributed compilations that Phase 4 draws on, what each one gives, its rights and format,
and what is still missing. Rule (`A2` §4.5): the app highlights what these sources already list. Nothing is
classified by AI or invented.

**Licence posture (owner, 2026-11-28, `B5` §4.4):** the app is non-commercial with a small audience, so
non-commercial and individual-use licences are acceptable. Every source is credited in the app.

## Body

### 1. Verified sources

Checked 2026-11-28 by opening each page.

| Source | Gives | Feeds | Edition & rights | Machine-readable | Structure | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **Samuel Clarke, *A Collection of the Promises of Scripture, under their Proper Heads*** | ~3,000 promises arranged by heading. The headings are life situations, e.g. "Promises of Peace" | `FR-501` promises, `FR-503` circumstance index | 1803 Boston edition (Munroe & Francis), scanned by the Library of Congress: "unaware of any copyright restrictions" ([archive.org](https://archive.org/details/collectionofprom01clar)). Clarke died 1750, so it is public domain | OCR text, EPUB, HOCR on archive.org. A cleaner reformatted HTML/PDF (Tom Stewart, 2009) is at [whatsaiththescripture.com](https://www.whatsaiththescripture.com/Promises/Clarkes_Bible_Promises.html), with no rights statement | Part → Chapter → numbered topic → sub-heading → verses, each verse followed by its reference "(Psalm 84:11)". Text appears to be KJV | **Use.** Take the **references and headings only** from the 1803 scan, checked against the 2009 HTML. Show verse text in the reader's chosen translation |
| **C. H. Spurgeon, *Faith's Checkbook*** (*The Cheque Book of the Bank of Faith*, 1888/1889) | 366 daily promises, each with a short reflection | `FR-505` daily promise | Spurgeon died 1892; the 1889 edition is public domain ([archive.org scan](https://archive.org/download/chequebookofbank00spur/chequebookofbank00spur.pdf)). CCEL has a transcription ([CCEL](https://www.ccel.org/ccel/spurgeon/checkbook)); its page has no work-specific rights note | CCEL: HTML, ePub, PDF, plain text, ThML XML | Per day: date, title, key verse, reflection. Still to confirm on the XML | **Use.** Parse the CCEL ThML and check a sample against the 1889 scan |
| **Orville J. Nave, *Nave's Topical Bible*** | ~20,000 topics with verse references. Covers Commandments, Obedience, Promises, Warnings and similar themes | `FR-501` commands and warnings (topic-scoped), `FR-502` collections | Public domain (1896–1905). [navestopicalbible.org](https://navestopicalbible.org): "Content is available under Public Domain"; it warns that some modern editions are heavily edited and *not* PD | That site has no download yet. SWORD module `Nave` (CrossWire) and other public copies exist | `$$topic`, `\name\`, `#refs`, `»` cross-references | **Use** an unedited text such as the CrossWire `Nave` module. Pick topics by hand (list them in the ETL) |
| **R. A. Torrey, *New Topical Textbook*** (1897) | 628 topics, 20,000+ references | Backup or cross-check for Nave's | Public domain by date. CCEL page has no explicit statement ([CCEL](https://ccel.org/ccel/torrey/ttt)) | CCEL: HTML, ePub, PDF, ThML XML, UTF-8 text | Alphabetical topic → references | **Cross-check only** |
| **Maimonides, *Sefer HaMitzvot*** (the 613 commandments) | 248 positive + 365 negative commandments, each with its Torah verse | `FR-501` OT commands, `FR-502` collection | Medieval text is PD; English translations vary. Sefaria: "Each version of a text has its own license", checked per version ([Sefaria developers](https://developers.sefaria.org)). The 1906 *Jewish Encyclopedia* list is PD by date ([JE](https://jewishencyclopedia.com/articles/4566-commandments-the-613)) | Sefaria API / export; JE HTML | Numbered commandment → verse reference | **Use the JE 1906 list** (PD). Note that it is a Jewish enumeration of Torah law and present it that way |
| **Scripture-defined collections** | Beatitudes (Matt 5:3–12), Ten Commandments (Exod 20:1–17; Deut 5:6–21), Lord's Prayer (Matt 6:9–13), "I AM" sayings, fruit of the Spirit (Gal 5:22–23), "one another" commands | `FR-502` | Defined by the text itself. Credit as "Scripture" | Verse ranges written by hand in the ETL | — | **Use**, with each list reviewed by the owner |
| **Theographic Bible Metadata** | People, places and **events** with dates and verses | `FR-508` Unfolding Story order, eras and place pins | CC BY-SA 4.0; already used in `study_refs` | JSON (people, places and events parsed) | event → start date, verses, people, places | **Use for chronology.** Keep it in the BY-SA `study_refs` pack (`B5` ShareAlike isolation rule) |

### 2. Gaps

1. **New Testament commands.** The well-known "1,050 New Testament Commands" list (Christian Assemblies
   International) is copyrighted, and the copies online state no licence. Under the non-commercial posture we may
   **ask for permission**. Until then, use Nave's topics (Commandments, Obedience, Duty).
2. **Warnings.** None of the sources is a dedicated "warnings" compilation. Candidates: Nave's topics such as
   Warning, Admonition and Wicked (punishment of), or the Torrey equivalents. **Owner to approve the topic list.**
3. **Wisdom.** The obvious set, all of Proverbs, Ecclesiastes and Job, is too broad. Candidates: Nave's and Torrey's
   "Wisdom" topics. **Owner to approve.**
4. **"Your part" / "His promise" split inside a verse** (Prov 3:6). The sources list whole verses, not clauses.
   Proposal: split only where the sentence itself is conditional ("if…", "whosoever…", or a command followed by
   "and he shall…" / "so shall…"). Use a deterministic rule per translation, reviewed by a person and labelled
   "condition shown by the sentence". Otherwise show the whole verse. **Owner to approve.**
5. **Truth Chain link types.** OpenBible and TSK links are untyped (`D1` §4.8). Show untyped links. Condition →
   promise pairs come only from item 4.

### 3. Using a source

1. Record it in `B5` §4.1 with its edition, rights and attribution text.
2. Archive the exact downloaded file with its SHA-256, as `fetch-english-bibles.mjs` does.
3. Parse **references and headings** into the pack. Store reflection text only where the work is PD (Spurgeon).
4. Each signal row carries its `source_id`; the card shows the source's attribution (`FR-501`).

### 4. Built so far

- **Unfolding Story (`study_refs` 1.1.0, 2026-12-02).** Theographic (commit `4886c5a`) supplies events with years, and
  places. It does **not** supply a reading order with psalms, and it treats David's years on the run as one event
  ("Reign of Saul"). So:
  - The order, eras and titles are a selection in `tools/pack-builder/data/unfolding-story.txt` (1,173 passages,
    every verse exactly once). The owner left the order to these
    checks (2026-12-02).
  - Dates come from the Theographic event that best matches a passage and covers at least half of it. `= Event` names the
    event where the match is wrong; `= none` leaves the passage undated. About a third of the
    passages are undated.
  - A psalm marked `+` must have a KJV title and an OpenBible cross-reference to the passage above it; its title is quoted.
    Where the title leaves the moment open (Psalm 142, "the cave"), a note says so.
  - A retelling (`&`: Chronicles, another Gospel) stands under the account it repeats, when a Theographic event or an OpenBible
    cross-reference ties the two, and takes its date and place.
  - Psalms that name no moment are read together after David's life; the first one says so.
  - Words in quotation marks in a title must be in the KJV of that passage.
  - A place must be a located Factbook place that the passage mentions.
  - Theographic follows a traditional chronology; the apps say so and mark every date "approx.".
- **Collections and circumstances (`study_signals` 0.7.1, 2026-12-02).** Two collections added: the seven "I AM" sayings
  (John) and 40 "one another" commands, the New Testament verses whose KJV text has the phrase as a command to
  believers (found by text search; each range checked to contain it; no added wording). Circumstances approved by the
  owner: 24, with "far from home" folded into "lonely or feeling forsaken".
- **Circumstances still missing (owner: add later).** Clarke has no heading for anger, depression, broken relationships or
  work. Nave's (already in `sources/signals/`, public domain) has ANGER, DESPONDENCY, DISCOURAGEMENT, DESPAIR, FORGIVENESS,
  RECONCILIATION, FRIENDSHIP, DIVORCE, EMPLOYER, EMPLOYEE, LABOR and WORK; promises would be picked from these by hand
  and reviewed. Recent compilations are usually in copyright, so each needs its licence checked before use.
- **Clarke promises (`study_signals` 0.1.0, 2026-11-28).** `parse-datasets signals --clarke <html>` →
  `pack-builder --source`. Result: 229 headings (4 parts → chapters → sections → sub-headings),
  1,642 promise entries giving 1,854 verse ranges, 0 unreadable citations. **Every reference resolves to a real
  KJV verse** (checked against the stored KJV text). Named collections: Beatitudes, Ten Commandments, Lord's
  Prayer, Fruit of the Spirit.
- **Spot check against the 1803 scan:** "Direction" matches exactly, in order, including Proverbs 3:6. "Honour"
  differs by one verse: the 2009 reformat drops **Proverbs 14:19**, which the 1803 edition lists. A full
  reconciliation against the 1803 OCR (Roman-numeral citations, long-s spelling) is still to do before release.
- **Spurgeon correction (`study_signals` 0.6.1, 2026-12-02).** Earlier packs ran CCEL's generated "Indexes" into the
  31 December reflection; the parser now stops there. Typewritten `--` is shown as a dash and the scanned title
  "RlGHTEOUS" is corrected; the words are otherwise verbatim.
- **Spurgeon, *Faith's Checkbook* (`study_signals` 0.2.0).** CCEL plain text (`/ccel/s/spurgeon/checkbook/cache/checkbook.txt`). All **366 days** parsed (29 February included); each day's promise reference **agrees with
  Spurgeon's own "Index of Bible Verses Used"** and resolves to a real KJV verse. Reflections are kept verbatim
  (whitespace only normalized). Five CCEL entries have an unbalanced quotation mark; the reference is read from
  the end of the line instead. Credit: Spurgeon (1888, public domain), digitized by CCEL.
- **Nave's commands, warnings and wisdom + the 613 (`study_signals` 0.3.0, 2026-11-29).** Source: **BibleData**
  (Brady Stephenson, CC BY 4.0, https://github.com/BradyStephenson/bible-data): `NavesTopicalDictionary.csv` and
  `BibleData-Commandments.csv`. Owner-approved Nave subtopics (code: `APPROVED_NAVE_TOPICS`): commands of Jesus,
  of Paul and of the other apostles; obedience enjoined; duty to God and to others (**COMMAND**, 243 ranges); the
  wicked warned, punishment of the wicked, denunciations against disobedience (**WARNING**, 395); spiritual wisdom
  and wisdom from God (**WISDOM**, 194). All 832 ranges resolve to real KJV verses; whole-chapter references use
  KJV chapter lengths. The 613 (248 positive, 365 negative) are a **collection only**, not on-page marks (owner,
  2026-11-29). The pack is now CC BY 4.0 with the BibleData credit and licence link. This also closes gap 1 (NT
  commands): Nave lists the precepts of Jesus and the apostles, so the CAI permission request is not needed.
- Owner decisions applied: the conditional-split rule (gap 4) is approved; Nave's topics stand in for NT
  commands, warnings and wisdom until the topic lists are approved; a permission request to Christian
  Assemblies International is to be drafted.

- **Chronological plans the owner suggested (checked 2026-12-02).** None is copied into the app.
  - *Blue Letter Bible, 1-Year Chronological Plan* (PDF): the whole Bible by chapter, no dates, no stated source. Its permissions
    page allows sharing with credit, not altering. Used only to compare our order: rank correlation 0.98; the differences are
    mostly psalms, plus 1 Chronicles 1–9, Joel and Obadiah.
  - *Bible Study Daily*: nearly the same order under dated "epochs"; "all rights reserved".
  - *The One Year Chronological Bible* (Tyndale, on bible.com): "All rights reserved"; its day list did not load.
  - *thestory.com*: refused the request (403), not read.
  - *Blue Letter Bible timelines*: charts of Paul's life and of Acts and the letters with years; no whole-Bible order.

## Open Questions

- Approve the topic lists for warnings, wisdom and NT commands, and the conditional-split rule.
- Ask Christian Assemblies International for non-commercial use of the 1,050 commands list?

## Change Log

- `0.7.0` | `2026-12-02` | Claude | §4: Unfolding Story for the whole Bible; chronological plans checked.
- `0.6.0` | `2026-12-02` | Claude | §4: Unfolding Story — what Theographic supplies, and how psalms, dates and places are set.
- `0.4.0` | `2026-11-29` | Claude | §4: Nave's topics and the 613 via BibleData (CC BY 4.0); gap 1 closed.
- `0.3.0` | `2026-11-28` | Claude | §4: Faith's Checkbook added (366 days, all agree with Spurgeon's index).
- `0.2.0` | `2026-11-28` | Claude | §4: first `study_signals` build from Clarke (1,854 ranges, all valid KJV verses); Prov 14:19 discrepancy found; owner decisions recorded.
- `0.1.0` | `2026-11-28` | Claude | Initial verification of Clarke, Spurgeon, Nave, Torrey, Maimonides/JE, Theographic;
  gaps listed.

## Traceability

- Upstream: `A2` §4.5, `EXTRAS-FEAT` §1. Downstream: `B4` Pack Type 5 (`study_signals`), `B5` rows, pack-builder ETL.
