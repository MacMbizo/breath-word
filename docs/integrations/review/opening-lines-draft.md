# First lines for "A prayer to begin": draft for owner review

**Status:** draft, 2026-12-02. Written by Claude in session. Nothing here ships until the owner approves it.

These 24 verses have an approved "For me" reading that does not open with God, so the app cannot turn it into a prayer by
itself. Until these lines are approved, each prayer starts "Gracious Father, I come to You with …".

Every line is followed by the same ending, with the blank the reader fills:

> I bring You **[this day]** and take You at Your word. Let me live in the confidence that You will do what You have said.

Rules used: each line stays inside its verse and its approved reading; it speaks to one Person throughout (the Father, the
Lord, or the Lord Jesus), so the ending fits; Job's friends are not quoted as God's promise.

| # | Verse | First line |
| --- | --- | --- |
| 1 | Job 22:23 | Almighty God, the road to being restored always leads back to You. I turn to You now; help me to put sin far from me. |
| 2 | Job 36:11 | Father, You open our ears and call us to turn from sin, because You want to restore us. Give me a heart that listens to You and serves You. |
| 3 | Psalm 27:10 | Lord, even if my father and my mother forsake me, You will take me in and hold me close. |
| 4 | Psalm 27:14 | Lord, You will strengthen my heart as I wait for You. Help me to be strong and take courage, confident that I will see Your goodness in the land of the living. |
| 5 | Psalm 31:24 | Lord, You preserve the faithful and strengthen the hearts of all who hope in You. My hope is in You; give me courage. |
| 6 | Proverbs 4:6 | Father, wisdom is Your gift. Teach me to love her and hold on to her, for Your word says she will guard and keep me. |
| 7 | Proverbs 4:8 | Father, teach me to treasure wisdom and hold her close, for Your word says she will lift me up and bring me honour. |
| 8 | Proverbs 9:12 | Father, wisdom begins with the fear of You. What I choose, I carry, so help me to choose wisely. |
| 9 | Proverbs 20:13 | Father, wake me up to the work in front of me. Keep me from loving sleep more than work, and let me have bread enough, as Your word says. |
| 10 | Proverbs 29:17 | Father, help me to correct my child with love, and let it bring me rest and delight, as Your word says. |
| 11 | Jeremiah 26:13 | Lord, You relent from judgment when we change our ways and obey Your voice. Show me what must change, and help me to obey. |
| 12 | Ezekiel 20:20 | Lord, You gave Your Sabbaths as a sign between You and Your people. Teach us to keep holy what You call holy, so that we know You are the Lord our God. |
| 13 | Matthew 6:33 | Heavenly Father, You know what I need. Help me to seek Your kingdom and Your righteousness first, for You promised that all these things will be given to me as well. |
| 14 | John 7:17 | Lord Jesus, You promised that if I truly want to do God's will, I will know that Your teaching comes from Him. Give me a heart that wants His will. |
| 15 | John 14:3 | Lord Jesus, You have gone to prepare a place for me, and You promised to come again and take me to Yourself, so that where You are, I will be too. |
| 16 | John 15:7 | Lord Jesus, You promised that as I remain in You and Your words remain in me, I can ask what I desire and it will be done for me. Keep me in You, and let Your words shape what I ask. |
| 17 | John 15:10 | Lord Jesus, You kept Your Father's commandments and remain in His love. Help me to keep Your commandments and remain in Your love, as You promised. |
| 18 | Romans 6:8 | Lord Jesus, I have died with You, and I believe I will also live with You, for You are raised from the dead and death has no more power over You. |
| 19 | Romans 8:17 | Father, You have made me Your child, Your heir and a joint heir with Christ. When I share in His sufferings, remind me that I will also share in His glory. |
| 20 | 2 Corinthians 8:12 | Father, when my heart is willing, You accept my giving according to what I have, not according to what I do not have. Give me a willing heart. |
| 21 | 2 Timothy 2:12 | Lord Jesus, if I endure, I will also reign with You. Give me strength to endure, and keep me from ever denying You. |
| 22 | 2 Timothy 2:13 | Lord Jesus, even when I am faithless, You remain faithful, for You cannot deny Yourself. |
| 23 | 2 Peter 1:8 | Father, let faith, goodness, knowledge, self-control, endurance, godliness, kindness and love grow in me, and keep me from being idle or unfruitful in knowing our Lord Jesus Christ. |
| 24 | Revelation 3:20 | Lord Jesus, You stand at the door and knock. I hear Your voice and open the door: come in and share a meal with me, and I with You. |

## Please look closely at

- **1 and 2 (Job):** the speakers are Eliphaz and Elihu. The lines rest on what the approved readings say still holds true.
  The shared ending, "take You at Your word … do what You have said", is weaker here. Option: end these two with "I bring You
  [this day]. Keep me close to You."
- **12 (Ezekiel 20:20):** believers differ on keeping the Sabbath, so the line does not say how.
- **21 (2 Timothy 2:12):** the warning ("if I deny Him, He will deny me") becomes a request to be kept from denying Him.

## After approval

Add an `address` column to `tools/pack-builder/data/signal-readings.csv`, carry it through the `study_signals` pack, and let
`openingPrayer` use it before its own rule. This needs a new pack version, which phones and desktops then update in Library.
