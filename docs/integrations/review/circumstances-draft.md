# Promises for when I'm… — circumstance table (approved 2026-12-02)

**Requirement:** `FR-503` · **Data:** `tools/pack-builder/data/circumstances.json` · **Status:** approved by the owner, 2026-12-02
**Regenerate this table:** `pnpm --filter @breath-and-word/pack-builder exec tsx scripts/circumstances-review.ts data/circumstances.json <signals-source.json>`

Each row is one choice on the "Promises for when I'm…" screen. It gathers Samuel Clarke's own headings (shown exactly as
he wrote them, with the number of promises under each) and names the prayer-pool category a promise is kept in when you
capture it (`FR-202`: Anxiety, Guidance, Thanksgiving, Family, Finance, Healing, or Custom). A heading belongs to one
circumstance only. Clarke's headings about duties (Part 2), the Church (Part 3) and Christ's return (Part 4) stay in the
browse view rather than here, except "Seeking God", "Praising God", "To Repentance" and "That God Will Perform All His
Promises", which fit a circumstance well.

| When I'm… | Prayer pool | Clarke's headings (promises) | Total |
| --- | --- | --- | ---: |
| **afraid** `AFRAID` | ANXIETY | Safety Under the Divine Protection (32); Preservation from Trouble (6); The Ministry of Angels (4); From War (8) | 50 |
| **anxious or troubled** `ANXIOUS` | ANXIETY | Support in Trouble (31); Deliverance from Trouble (18); Promises of Peace (7); His Care (8) | 64 |
| **grieving** `GRIEVING` | CUSTOM | Comfort (14); To Be Our Comforter (3); The Contrite and Mourners (7) | 24 |
| **lonely or feeling forsaken** `LONELY` | CUSTOM | God Will Not Forsake Them (11); His Presence with Us (9); His Presence with His People (4); Promises to the Stranger and the Exile (3) | 27 |
| **doubting God's love** `DOUBTING` | CUSTOM | His Love (22); His Mercy (11); His Love (12); That God Will Perform All His Promises (21) | 66 |
| **carrying guilt** `GUILTY` | CUSTOM | Pardon of Sin (17); Of the Most Heinous Sins (1); Of All Sins (3); Pardon Through Christ (21); Reconciliation (6); Confession of Sin (7) | 55 |
| **drifting from God** `BACKSLIDING` | CUSTOM | Of Backsliding (3); To Repentance (21); Seeking God (14) | 38 |
| **tempted** `TEMPTED` | CUSTOM | Against Temptation (7); To Mortify Sin (8); From the Enticement of Sinners (3); Victory Over the World (5); Victory Over the Devil (6) | 29 |
| **unsure of the way** `GUIDANCE` | GUIDANCE | Direction (8); Divine Guidance (7); Divine Teaching (4); Wisdom (5) | 24 |
| **waiting** `WAITING` | CUSTOM | To Trusting and Patiently Waiting on God (32); To Patience and Submission (13); Hope (12) | 57 |
| **weak or weary** `WEARY` | CUSTOM | Strength, Courage, and Resolution (12); His Help (9); Grace to Persevere (15) | 36 |
| **suffering** `SUFFERING` | CUSTOM | Sanctified Afflictions (25); Repenting in Affliction (3) | 28 |
| **ill** `SICK` | HEALING | Deliverance from Sickness (9); Support in Sickness (5); Health (3) | 17 |
| **growing old** `GROWING_OLD` | HEALING | In Old Age (3); In Old Age (1); Long Life (8) | 12 |
| **in need** `IN_NEED` | FINANCE | Food (8); Raiment (2); Deliverance from Famine and Want (11); To the Poor and Helpless (16) | 37 |
| **opposed or treated unjustly** `OPPOSED` | CUSTOM | From Enemies (23); From Oppression and Injustice (9); Slander (5); Reproach (4) | 41 |
| **suffering for my faith** `PERSECUTED` | CUSTOM | To Them that Suffer for Righteousness' Sake (11); To Them that Are Excommunicated Unjustly (2) | 13 |
| **in prison or held captive** `CAPTIVE` | CUSTOM | To the Prisoner and Captive (8) | 8 |
| **widowed or fatherless** `BEREFT` | FAMILY | To the Fatherless and Widow (10) | 10 |
| **longing for a child** `CHILDLESS` | FAMILY | To the Childless (3); Of Children (5) | 8 |
| **praying for my family** `FOR_MY_FAMILY` | FAMILY | A Blessing upon the Children of Believers (12); A Blessing upon the Families of the Good (6); Correction of Children (4) | 22 |
| **wondering if God hears me** `PRAYING` | CUSTOM | Of Hearing Prayer (24); Help in Prayer (5); Free Access to God, with Acceptance (6) | 35 |
| **facing death** `FACING_DEATH` | CUSTOM | Support in Death (14); Deliverance from Death (10); Happiness Immediately After Death (10, without Job 3:17-18); A Glorious Resurrection (20) | 54 |
| **thankful and full of joy** `THANKFUL` | THANKSGIVING | Delight and Joy in God (24); Praising God (3) | 27 |

**Left out (owner, 2026-12-03):** Job 3:17-18 does not show under "facing death", because Job is wishing for death there. It keeps
its mark in Job 3. The `omit` list in the data file does this; the regenerate script does not count it.

## Owner's answers (2026-12-02)

1. Wording approved. 2. "far from home" folded into "lonely or feeling forsaken". 3. Missing circumstances are added later,
from researched sources (`SIG-SRC` §4). 4. The pools are a guide for people who would rather not make their own; everyone
can name their own where they keep a verse.

## Questions asked

1. **Wording.** Each label completes "Promises for when I'm…". Change any that do not sound like you would say them.
2. **Small rows.** "far from home" (3 promises), "in prison or held captive" (8) and "longing for a child" (8) are small.
   Keep them (they matter a great deal to the few who need them), or fold "far from home" into "lonely or feeling forsaken"?
3. **Missing circumstances.** Clarke has no heading for anger, depression, broken relationships or work. Leave them out,
   or add them later from another compilation (Nave's has topics for some)?
4. **Prayer pools.** Most rows go to Custom because `FR-202` has no Grief, Temptation or Guilt category. Keep Custom, or
   add categories to `FR-202`?

The pack builder writes each circumstance onto its headings (`signal_headings.circumstance`) and the
"Promises for when I'm…" screen is built on it.
