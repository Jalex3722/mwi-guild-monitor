# MWI Guild Monitor

MWI Guild Monitor is a private Tampermonkey userscript for guild leaders and officers in [Milky Way Idle](https://www.milkywayidle.com/). It watches data that the game already sends to the current browser tab and builds a local guild dashboard.

It never sends gameplay commands or automatically requests profiles. Its only additional request is a cached read-only GET to the game's official market-price feed.

## Features

- Guild roster with role, online state, guild XP, and weekly XP when supplied by the game
- Guild level, guild exp, measured guild exp per hour, and time to the next level and next member slot
- Member activity, 3-day offline warnings, strongest captured skill, and color-coded current trial signups
- Average, median, minimum, and maximum level for every captured skill
- Visible highest-level member names and counts above levels 100, 125, and 150
- Total Level counts above 1500, 1800, and 2000
- Emoji icons beside skill names
- Current-week warnings when a member above level 125 did not join that skill's trial
- Explicit profile coverage so partial averages cannot be mistaken for full-guild results
- Missing-profile roster with last-viewed timestamps for every member
- Locally cached member profiles and capture age
- Manual snapshots with average-level change comparison
- Weekly skilling and combat trial signup counts
- Skilling plan: the signup layout with the highest total level under slot limits, with right-spot, wrong-trial and not-signed-up flags
- Previous-week signup tracking, with an unsigned status recorded only when neither trial category was joined
- Per-trial signup levels, level ranges, the game-reported trial level, and member rosters
- A **Recruit message** button that drafts a recruitment post linking your guild for the Recruit channel
- Combat role distribution for each combat trial
- Combat-level defaults and manual special-ability assignments, including Insanity and Revive
- Per-combat-trial aura coverage, missing-aura, and duplicate-aura warnings
- Per-combat-trial Insanity and Revive counts with assigned player names
- Member-level assignment status for designated special-ability users
- First and second weekly trial choices ranked by each member's level relative to the captured guild median
- Guild Point balances and local change history
- Guild leaderboard positions and observed top-100 skill ranks beside members' names
- Guild building and shrine levels, next-upgrade costs, shortfalls, and expandable level-cost schedules
- Cheapest market-priced material conversion for every guild credit type
- Incremental and cumulative coin estimates for every guild shrine level
- CSV export for Excel or Google Sheets, including guild XP, offline duration, prior-week status, trial signups, and special-ability assignments
- Local-only storage in the current browser

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) in Chrome.
2. Open the [raw userscript](https://raw.githubusercontent.com/Jalex3722/mwi-guild-monitor/main/mwi-guild-monitor.user.js).
3. Confirm the installation in Tampermonkey.
4. Reload Milky Way Idle.
5. Select the **GM** button at the lower-right corner of the game.

The script includes `@updateURL` and `@downloadURL` metadata. Tampermonkey will detect a pushed release when its `@version` is newer than the installed version. You can also trigger **Check for userscript updates** from the Tampermonkey dashboard.

The monitor header displays its running version. The current release is `v0.17.1`.

## Collecting member skill data

The game sends the guild roster automatically, but it does not include every member's full skill list in that roster. Full skills arrive when the game displays a profile.

1. Open Milky Way Idle's **Guild > Members** panel.
2. Open each member's **Profile** normally.
3. The userscript passively captures the `profile_shared` response and caches it.
4. Check **GM > Missing profiles** until coverage reaches 100%.

The **Get profile** button at the right side of each member in Missing profiles fills the game's *empty* chat draft with `/profile CharacterName` and focuses it while keeping the GM panel open and your place in the list. You must press Enter yourself to open the profile. It never submits the command or overwrites an existing draft, including whitespace. If the game chat box is closed or cannot be identified, it leaves the draft alone and shows a notice.

The **Recruit message** button at the top of the monitor fills the game's *empty* chat draft with this recruitment post, where `[g@]` is the game's chat link to your guild:

> [g@] We're looking for YOU to join! We're a top 30 guild in Guild Points with relaxed requirements, and no one gets kicked as long as you're online and signing up for trials. Hope you apply! :)

Switch the chat to the Recruit channel, review or edit the draft, and press Enter yourself. It never sends the message or overwrites an existing draft. The message text is fixed in the script (`RECRUIT_MESSAGE`); update it there if your guild's ranking or rules change.

In **Trials**, each member in the **No skilling or combat signup** notice has a **Remind** button. It fills the same *empty* chat draft with a whisper (`/w CharacterName …`) politely reminding them to sign up for this week's trials. Review it and press Enter yourself to send; the script never sends the whisper or overwrites an existing draft. After you send a whisper, the game leaves `/w CharacterName` in the chat box for a quick follow-up; **Remind** treats that leftover prefix (with nothing typed after the name) as empty and replaces it, so you can remind members one after another. Any text after the name counts as a real draft and is left alone. Only Remind does this: **Get profile** and **Recruit message** still require a completely empty chat box.

The no-signup notice and its Remind buttons appear only in the 24 hours before the guild's scheduled trial start (or from the guild week reset, if that is later) and hide once trials begin. Until then, the Trials tab shows the start time and when reminders open. The start is read from the game's `trialScheduleHourOffset`: whole hours after the guild week begins (Friday 00:00 UTC). If the game has not sent it yet, the notice behaves as before and a note asks you to open Guild in the game.

Combat level is captured from the profile's separate `combatLevel` field and included with the member's cached skill levels. Previously captured profiles need to be opened again to add their Combat level.

This is intentionally manual. Automatically requesting every profile would send actions to the game server and would conflict with the game's extension rules.

## Reading the dashboard

The skill table shows both the arithmetic mean and median of captured members' displayed levels. `Min` and `Max` are the lowest and highest displayed level for that skill. The max-level member names are shown directly. Regular skill threshold columns count levels strictly greater than 100, 125, and 150; the Total Level row counts strictly greater than 1500, 1800, and 2000. Hover over a count to see its members and levels. Skill names use emoji approximations of the game's icons, with a neutral symbol for unfamiliar skills. The default order keeps Total Level first, then Milking through Magic in the game's skill-list order; unlisted skills follow alphabetically.

`Coverage` is the number of current roster members with a cached profile divided by the roster size. Statistics with less than 100% coverage are valid only for the captured subset.

Select **Snapshot** to save the current aggregate locally. The `Change` column compares the current average with the latest saved snapshot. Because profiles are captured at different times, treat snapshots as operational estimates rather than synchronized leaderboard records.

The **Members** tab places each captured member's first and second median-fit trial choices beside their name. It also flags a player after a known offline duration reaches 72 hours. A hidden online status or unavailable timestamp is shown separately and is never treated as a 3-day absence.

In the **Current trials** column, green text and a green dot normally mean the member is signed up for that skilling or combat trial this week. An unsigned member with a captured Combat level below 100 instead shows a green **Combat level <100** label; this is a level-based indicator, not a recorded signup. A signed member below 100 keeps the trial name and also shows the level note. Red **None** means no current signup in that category when this exception does not apply. The **Missing profiles** tab lists the full roster, with profiles still needed first, and shows when this browser last captured each available profile (both relative time and local date/time). It does not reconstruct profiles viewed before the monitor was installed.

The first and second choices use `member level - captured guild median`. They highlight where a member is strongest relative to the guild, but do not model attendance, equipment, consumables, or roster quotas.

## Guild trials

The **Trials** tab reads the current weekly trial set and the signup information already sent to the game. It shows:

- How many members signed up for skilling and combat trials
- The guild's scheduled trial start, in your local time and UTC, with a countdown
- Which members signed up for neither skilling nor combat, only during the final 24 hours before the start; category-specific absence is not treated as a general participation warning
- Signup-time skill or combat levels
- The level the game reports for each trial (`trialMinLevelsData`). This reflects the trial's own level, not a member requirement, so it never limits recommendations
- Combat role counts for each combat trial
- Actual skilling signup rosters

The Trials tab displays actual signup rosters and signup-time levels when available.

The Trials signup tables show current slots and remaining capacity. Each skilling trial has `20 + 2 × Skilling Encampment level` slots; each combat trial has `40 + 4 × Combat Encampment level` slots. Capacity is shown as unknown until the client supplies guild building levels.

The **Results** tab keeps a rolling 12-week local record of trial status, highest cleared tier, and Guild Points reported in the game's current trial state. Each week header shows the total observed points across that week's scored trials, even when collapsed; scheduled or unscored trials do not contribute. Each week can be expanded or collapsed independently; the newest observed week opens by default. It records only weeks observed by this browser while the script runs; it cannot reconstruct unobserved past results.

Combat recommendations are not generated. Combat level alone cannot account for equipment, abilities, consumables, roles, or encounter mechanics, so the dashboard reports combat roster and role coverage without presenting a misleading “best” encounter.

The script keeps a rolling local ledger of the latest signup state it observed for each guild week. In the following week, **No signup** means the member was still unsigned in both categories when observed during the final 24 hours of the prior week. **Signed** means either signup was observed. **Unknown** means the member was not observed late enough to establish an unsigned status, or that week was not observed at all. The monitor records signup state, not actual trial attendance.

## Trial attendance

The **Members** tab tracks attendance over the last 7 finished trial weeks (as many of them as this browser has records for), not just the previous week. Each member's **Previous weeks** cell shows how many of those 7 weeks they missed, whether or not the misses were back to back. Hover over it to see each week. Only members who missed **3 or more of the last 7** are flagged: they get a red chip and are listed in a notice at the top of the tab. The **Most missed (last 7)** sort puts them first, and the CSV export has a *Missed Of Last 7 Trials* column.

A week counts as missed when the member had no skilling or combat signup and this browser saw the roster during that week's last day. The current week is never counted. Weeks the monitor did not see, or saw only early, count as *unknown*, not missed, so the count builds up over the weeks you have the game open. The record is kept locally for up to 12 weeks.

## Skilling plan

The **Skilling plan** tab answers: if every member signs up for exactly one of this week's skilling trials, where should each person go so the guild's total level, summed over all of the trials, is as high as possible? Each trial can only take its open slots (20 plus 2 per Skilling Encampment level). Slots already held by signed-up members without a captured profile stay reserved for them.

This is an assignment problem. The monitor solves it exactly with the Hungarian algorithm, using each member's captured skill levels. A guild-size roster takes a few milliseconds. When slots are plentiful, the answer is simply each member's highest skill among this week's trials. When a trial fills, the members who lose the fewest levels by going elsewhere are the ones moved. On exact ties, a member's current signup is kept.

The tab shows the planned total and the total signed up now for each trial, then every member with a flag:

- **Right spot**: signed up for their planned trial.
- **Wrong trial**: signed up for a different skilling trial, with the trial to move to.
- **No skilling signup · combat only**: signed up for combat but not skilling.
- **Not signed up for any trial**: no skilling or combat signup.
- **No open slot**: every open slot went to a higher level.

Members not signed up for any trial are also listed at the top, including those without a profile. Members without captured levels are listed separately; open their Profile to include them. The plan is a suggestion only and never changes signups.

## Guild Points, buildings, and leaderboards

The **Guild** tab opens with a **Guild level** row: the current level and progress through it, total guild exp, guild exp per hour, and the next member slot with an estimated time to reach it. A member slot opens every 3 guild levels (levels 3, 6, 9, ...). Level thresholds come from the game's `levelExperienceTable` client definition. Exp per hour is measured, not estimated from members: each guild update the game sends records the guild's exp and its `updatedAt` time locally, and the rate covers up to the last 24 hours of those samples. It shows *Measuring* until at least 15 minutes of updates have been seen, so keep the game open for a while after installing or updating. Times to the next level and slot assume that rate continues.

The **Guild** tab shows available and lifetime Guild Points from the current guild state and this week's observed trial points. It lists all building and shrine levels known to the game client. Next-upgrade costs, affordability gaps, total cost to max level, and expandable per-level Guild Point costs use the game's building and shrine definitions. Unknown costs remain blank rather than estimated.

Shrines use the game's display order in both Guild and Shrines views: Force, Tempo, Spirit, Rarity, Scholar. The Guild tab's level and next-cost sorts can temporarily reorder them when selected.

Buildings in the Guild tab follow the game's display order, starting with Guild Hall, Builder's Hall, Treasury, and Archives, then the encampments and skill buildings. The level and next-cost sorts can temporarily reorder them when selected.

Guild leaderboard positions and top-100 member skill positions are captured from `leaderboard_updated` messages when you open those categories in the game's Leaderboard panel. The monitor makes no leaderboard requests. Observations are cached locally per guild with a timestamp; revisit a category to refresh it. A missing member badge means the category has not been observed here or that the member was not in its top 100 at the last observation. It is not a live global ranking check.

## Special ability planning

Open the **Auras** tab to designate one special ability per guild member. The choices include five auras and two utility abilities:

- Speed Aura, scaling with Attack
- Guardian Aura, scaling with Defense
- Fierce Aura, scaling with Melee
- Critical Aura, scaling with Ranged
- Mystic Aura, scaling with Magic
- Insanity
- Revive

When a captured profile has a Combat level, the default is **Insanity** at level 110 or higher and **Revive** below 110. Without a captured Combat level, the member stays unassigned. These defaults follow updated profiles and appear in the Auras, Members, Trials, and CSV views. A manual selection, including **No special assigned**, overrides the default; choose **Auto** to restore it.

The Auras tab shows only members whose captured Combat level meets the **Minimum Combat level** setting, which defaults to 100 and is saved per guild. Members without a captured Combat level are hidden from this tab until their profile is viewed. The ability totals follow this filter; trial coverage, assignments, and exports still include the full guild roster.

The assignment table shows a captured scaling-skill level for auras or Combat level for utility abilities, plus the member's current combat-trial signup. The Trials tab evaluates each combat roster independently. An aura is **covered** when exactly one designated player is signed up for that trial, **missing** when nobody is designated, and **duplicate** when two or more designated players for that aura are in the same trial. Insanity and Revive are listed separately with their assigned player names and counts; multiple users are allowed and they do not affect aura coverage.

Special-ability assignments are planning labels. The script does not inspect equipped trial loadouts, equip abilities, or change signups. Existing manual aura assignments are preserved, and manual overrides are saved per guild in the same local browser storage as captured profiles.

## Shrine economics

The **Shrines** tab reads guild-credit conversions and shrine level costs from the game's client definitions. It first observes live game messages and also checks the game's read-only cached `initClientData` when those definitions were missed. It downloads the official [`marketplace.json`](https://www.milkywayidle.com/game_data/marketplace.json) feed and ranks tradeable materials by estimated coins per guild credit. The tab always shows market status, even if game definitions are unavailable; these are separate data sources.

Select the item your guild is working toward as an icon in **Icon goal**. It stays pinned above the optimal conversion list and shows the exact item-to-credit exchange, estimated coins per credit, and extra coins per credit and percentage versus the cheapest priced item for the same credit type. If the chosen item has no market quote, the exchange ratio remains visible but the price comparison is unavailable. The selection is saved locally for each guild in this browser, not synced to other members; it does not exchange items or track the guild's lifetime exchange count.

Current asks are preferred because they represent the price to acquire a conversion material. If an ask is missing, the table may fall back to the feed's fair value or bid and labels that source. The feed does not provide full order-book depth, so a large purchase may cost more than the estimate. The general Guild Token is valued through its most valuable available guild-credit route. Shrine totals therefore represent opportunity cost, not a guaranteed direct purchase price.

Shrine estimates are grouped under collapsible Force, Tempo, Spirit, Rarity, and Scholar headings. Each group contains its combat and skilling buff levels with incremental and cumulative costs. Open groups remain open after prices refresh, and searching expands matching groups. Use **Refresh prices** to reread the market feed and retry cached game definitions; otherwise the browser cache is reused for 65 minutes to avoid unnecessary requests. The official feed may not have a newer snapshot on every refresh. If conversion or shrine rules remain missing, reload the game after enabling the userscript and open Guild Shop.

## Privacy and safety

- No account tokens, passwords, inventory, chat, or private messages are stored.
- Only the current guild roster, captured member skill levels, manual special-ability assignments, chosen guild icon goal, weekly participation observations, trial summaries, aggregate snapshots, and the latest official market snapshot are stored.
- Data stays in `localStorage` for `milkywayidle.com` unless you export a CSV.
- The only added network traffic is a cached GET to Milky Way Idle's official `game_data/marketplace.json`; there are no third-party analytics, gameplay requests, or WebSocket send calls.

Milky Way Idle permits scripts and extensions for information display and UI improvements, but prohibits them from taking player actions, including gameplay requests. This script only displays observed game data and the separately published official market snapshot. Review the current [game rules](https://www.milkywayidle.com/rules) before sharing or extending the script.

## Development

Run the aggregation tests with:

```powershell
npm test
```

The userscript is intentionally self-contained and requires no build step.
