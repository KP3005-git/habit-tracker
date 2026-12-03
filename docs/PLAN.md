# Habit Tracker plan

Personal, installable habit tracker for Kaelen (Fort Wayne, IN; America/Indiana/Indianapolis). Sowing seeds to grow strong habit trees. This is the working plan for FSPL-30. Visual direction is locked to the approved v6-glass mocks.

## Goal

A calm, offline-first PWA he can install on his phone and use every day. He opens it, sees today's habits, and taps once to log that he showed up. Streaks, growth stages, and a garden calendar make progress visible. Bad habits are logged quietly as weeds — noted, not judged.

It is a system for showing up, not a scoreboard for being perfect.

## Who it is for

Kaelen, as a daily personal tool. Data is saved on his device first, with optional cross-device sync through his private Google Sheet. It is not a social app, not a gym log, and not connected to King Maker / My Fitness Tracker or Finance Hub.

## Locked decisions

- **Repo:** public `https://github.com/KP3005-git/habit-tracker`. Do not recreate it.
- **Look:** `/workspace/habit-tracker-design/v6-glass/` — frosted pale sky glass over a light day sky and a deep night sky. Green sprout logo `#3B8F46`. Seed-to-tree habit icons. Garden-grid calendar. "Weeds noted" / "Logged, not judged." Keep it distinct from King Maker's dark navy glass: this is pale, milky, frosted sky glass.
- **Palette and layout references:** v4 (day sky, calendar, setup) and v5-night (night sky, darker chrome). Daily already has glass mocks. Month and New reuse the same glass recipe over the v4 / v5 layouts when those screens are built.
- **Themes:** day and night auto-switch at local sunrise and sunset for Fort Wayne, IN. A manual Auto / Day / Night override is included if it stays cheap.
- **Separation:** All fitness and gym habits, including walks, stretching, mobility, and workouts, stay in King Maker. This app has no fitness or gym tracking and no King Maker sync.
- **Hosting:** installable offline-first PWA, same idea as his other apps. Do not publish the site live, buy domains or hosting, or sign up for paid services without Kaelen's explicit approval. No credentials, secrets, or private logs in the repo or on a public host.

## Locked design (v6-glass)

### Chrome

| Token | Day | Night |
| --- | --- | --- |
| Sky | `#CDE9F8` with soft clouds `#FFFFFF` / `#F4FAFF` | `#1A2340` with stars `#F7F3E8`, moon `#F3E6C4`, quiet clouds `#2A3558` / `#3A4668` |
| Glass fill | `#F5FBFF` at 58% opacity, frosted blur | `#E8F1FA` at 42% opacity, frosted moonlight (still pale, not navy tint) |
| Rim / shadow | rim `#FFFFFF` 70%, shadow `#7FB3D1` 25% | rim `#FFFFFF` 55%, shadow `#0E1528` 35% |
| Text on glass | ink `#2C241C`, muted `#5C5348` | prefer readable dark ink `#2C241C` on the pale glass (cream on pale frost is too weak). Stay consistent. |
| Active tab and checks | solid leaf green `#3B8F46` with cream type — enamel, not glass green | same |
| Status bar | dark icons, sample time 10:05 in mocks | light icons, sample time 9:15 in mocks |

### Category colors

- Health: river teal `#2B8F9A`
- Learning: plum `#7B5EA7`
- Mindfulness: clay rose `#C9848A`
- Weeds: quiet stone `#A89880` — no red, no shame, no warning triangles
- Custom categories use a preset palette of forest, blue, ochre, and berry that reads on the day and night sky glass.

### Navigation

Stepping-stone tabs under the header, not a bottom dock: **Today** · **Month** · **New**. Header: green sprout-in-circle logo, wordmark "Habit Tracker", local date on the right. No "On device" badge.

### Growth stages (per good habit)

Each habit's leading icon is a small tree in its category color, not a plain orb:

- **Seed** — just created, or a very weak start
- **Sprout** — early growth
- **Sapling** — a solid established streak
- **Young tree** — a strong streak
- **Strong tree** — a long lush streak, fullest canopy, soft glow
- **Wilting sprout** — weakening after a miss: faded, drooping, no glow. Never a dead or chopped tree, never shameful

Working thresholds (tune later if they feel off), based on the mock examples (2-day sprout, 8-day sapling, 14-day young tree, 21-day strong tree):

| Stage | Current streak |
| --- | --- |
| Seed | 0–1 days |
| Sprout | 2–6 days |
| Sapling | 7–13 days |
| Young tree | 14–20 days |
| Strong tree | 21+ days |
| Wilting sprout | Missed yesterday, and has not logged today (the "don't miss twice" state). Logging today returns the habit to the stage for the new streak. |

XP is shown as sunlight (a small sunburst, still labeled "XP"). A first-pass rule: **+15 XP** per good-habit log, with a modest streak multiplier later (the mock's `x1.5` chip). Levels are growth stages with a circular leaf-green ring. Exact level curve can stay simple in v1 (for example 300 XP per level) and be tuned once it is in his hands.

## Atomic Habits, in this app

From Page's notes on *Atomic Habits* (chapters 1–19 and early 20). Mapped in plain words:

1. **Systems, not goals.** The Daily screen is the system: a short list he can finish today. The calendar shows the compound interest, not a finish line.
2. **Identity.** A single editable identity line ("I am the type of person who shows up.") sits at the top of Today and Month, and can be edited in New. Every check is a vote for that person.
3. **Make it obvious.** Today's habits are the first thing on the home screen. A later cue field can support habit stacking ("After I pour coffee, I will read 10 pages").
4. **Make it attractive.** The garden metaphor, category color, and growth stages make the habit itself pleasant to look at.
5. **Make it easy.** One tap to log. New habits should be small enough to start in two minutes. No extra forms on the Daily screen.
6. **Make it satisfying.** Immediate +XP sunburst, a filled green check, and a streak that updates now — not only a long-term payoff.
7. **Never miss twice.** If a good habit was missed yesterday and is still open today, it shows as a wilting sprout with a calm nudge, not a scolding. Logging today restores growth. One miss is an accident; the priority is today.
8. **Track so you can't lie to yourself.** The Month garden grid is the visible record. Empty days stay bare. Weeds are smaller stone marks, quieter than the good-habit sprouts.
9. **Bad habits serve a need.** Weeds are "Logged, not judged." No red, no shame streak. Noting a weed is honest, not a punishment. There is no "bad streak" counter that shames him.
10. **Environment and commitment devices.** v1 keeps this light (the app is already the prepared space). Later we can add stacking cues and a simple reminder, if he wants one.

## Screens

### Today (Daily) — v1, starts in phase 1

The home screen. Identity line, overall level / XP / streak cluster, "Today's habits" as tappable glass rows, then "Weeds noted" with the caption "Logged, not judged."

In phase 1 this screen is visually complete against the v6-glass day and night mocks, with fictional sample habits. Logging, streaks, and persistence land in phase 2; until then the checks can be local/demo only.

### Month (Calendar) — v1, phase 3

Garden-grid month, starting with the local month. Week rows, `S M T W T F S`. Each day is a small glass tile with the day number and tiny category-colored sprouts for completed good habits. Weeds are quieter stone marks. Today has a leaf-green ring. The legend under the grid shows built-ins, active custom categories, and categories with marks in the visible month. Archived custom categories and legacy categories retain their labels and colors on existing marks. Empty days stay bare. Layout follows v4 / v5; materials follow the v6 glass recipe.

### New (Setup) — v1, phase 4

Create or edit a habit. Identity line (global). Habit name. Type: Good habit or Bad habit (seed or weed). Category pebbles for good habits (Health, Learning, Mindfulness, and active custom categories). New category lets you name a category and choose a preset color. Select a custom pebble to edit its name or color or archive it. Archiving removes it from the choices for new habits while preserving existing habits and calendar marks. Built-ins stay available. Creating or renaming a category to Fitness or Gym is blocked regardless of case or surrounding whitespace. Setup explains that fitness lives in King Maker. A preview row. "Save habit." Optional footer: "Sow a seed."

Later (not v1): habit-stacking cue, specific weekdays, reminders, archive / edit list.

Month and New may appear as tabs in phase 1 with a short "Coming next" placeholder so the chrome matches the mocks. They should not look like finished screens until their phases.

## Data model

All dates are `YYYY-MM-DD` in `America/Indiana/Indianapolis`. Use `null` for unknown values, never a fake 0. Schema version the documents (`schemaVersion: 1`). Local-first: IndexedDB, with a small localStorage fallback, same idea as My Fitness Tracker. Nothing personal is committed to git.

**Settings**

- `identityLine` (default: "I am the type of person who shows up.")
- `theme`: `auto` | `day` | `night` (default `auto`)
- `location`: default Fort Wayne (`41.0793`, `-85.1394`). Optional device location later; auto theme must work without granting location.

**Habit**

- `id`, `name`, `type` (`good` | `weed`), `category` (`health`, `learning`, `mindfulness`, a custom category ID, or `null` for weeds)
- `createdOn`, `archivedOn` (nullable)
- `schedule`: `daily` in v1
- no gym fields, no foreign IDs into King Maker

**Custom category**

- `id`, `name`, `color` (from the preset palette), `archivedOn` (nullable local date)
- Stored with habits and logs in the version 1 document. Older documents can omit `customCategories`. Renaming keeps the ID stable. Legacy fitness records keep their display label and color.

**Log**

- `id`, `habitId`, `date`, `kind` (`done` for a good habit, `noted` for a weed), `loggedAt` (ISO timestamp)
- One good-habit `done` per habit per local date (tapping again can undo)
- Weed notes may increment a count that day (the mock shows "Noted · 1 time")

**Derived (not stored, or cached if needed)**

- Current streak and best streak for each good habit (consecutive local days with `done`, ending today or yesterday)
- Growth stage from the rules above
- Total XP, level, and an overall "days shown up" streak if we keep the header cluster
- Month grid marks from logs in that month

v1 seed data in the repo, if any, is fictional demo habits only (no real personal logs or fitness habits).

## Theme switching

- Default: **auto**. Compute sunrise and sunset for Fort Wayne with a local sun algorithm (no network). Day theme from sunrise through sunset; night otherwise. Recompute when the app opens and when the clock crosses the next boundary.
- If a more precise device location is unavailable or denied, keep Fort Wayne. That is the normal case, not an error.
- If the sun calculation fails, fall back to 7:30 AM–5:30 PM in the local zone (a conservative winter window for Fort Wayne) rather than following the OS light/dark setting, so the sky metaphor stays under our control.
- Manual override: Auto / Day / Night, stored in settings. Cheap enough to include with the theme engine (phase 1). A small control in the header or a short-press on the logo is enough; it does not need its own screen yet.

## Stack and hosting

Match My Fitness Tracker as closely as it stays useful:

- Node 22+, `"type": "module"`, **zero npm runtime dependencies**
- Vanilla HTML, CSS, and JS in `src/`
- `scripts/build.mjs` and `scripts/serve.mjs`; deployable output in `dist/` (rebuildable; do not treat `dist/` as the source of truth)
- `node --test` for unit tests, including theme and sun-boundary tests, and later streak / stage tests
- `manifest.json`, app icons (green sprout), and a service worker so it installs from the browser and works offline after the first load
- GitHub Actions on PRs and `main`: install, test, production build, and a 390px phone check (no page-level horizontal overflow, no console errors). Network is mocked.
- **Do not add a GitHub Pages deploy job in v1.** Publishing is a later, explicit ask. The repo is private; Pages can also expose a public site. When he does want it live, the hosted files are the app shell only — still no personal logs.

PRs follow the repo `pr` skill and `.github/pull_request_template.md`: 390px phone screenshots, tests and build passing. Agents do not merge; Kaelen merges feature PRs. Bugs get the `bug` label, a regression test, and a one-line post-mortem in `docs/BUGS.md` terms.

## v1 vs later

**v1 (the phases below)**

- Installable offline PWA
- Day / night glass theme with auto sunrise–sunset and a manual override
- Today, Month, and New screens as specified
- Good habits and weeds, daily schedule, one-tap logs, undo
- Streaks, growth stages, XP / level (simple curve)
- Identity line
- Local-first storage with JSON backup and optional cross-device sync through a [private Google Sheet](SYNC.md). Fitness and gym tracking stay out of scope.

**Later, only if he asks**

- Habit-stacking cue field ("After I…, I will…")
- Per-habit weekdays or frequency
- Reminders / notifications
- Editing and archiving a fuller habit list
- Tuning XP and level thresholds
- Live GitHub Pages (or another host) after his explicit OK
- iOS widgets (needs a Mac and a signing decision; out of scope here)

## Build phases

1. **PWA shell, Daily look, and theme** (this phase). Installable offline shell. Daily screen styled to the approved v6-glass day and night mocks, with fictional demo data. Automatic Fort Wayne sunrise / sunset switching and a simple manual override. Month and New tabs may be placeholders. No full habit model, calendar, or setup flow.
2. **Habits, logs, and streaks.** Persist habits and logs on device. One-tap done / undo and weed notes on Today. Compute streaks, stages, XP, and the wilting "never miss twice" state. Replace demo data with real local data.
3. **Month garden.** Real calendar grid from logs, legend, today ring, previous / next month.
4. **New habit setup.** Create good habits and weeds, identity line, built-in and custom categories, preview, save. Enough editing to change or archive a habit.
5. **Polish for daily use.** Export / import backup, empty states, first-run so he can add his own habits, README for install and local run, icon and name for the home screen. Then stop and let him live with it.

Each phase is its own issue and PR, with 390px screenshots. Do not merge from the agent.

## Open questions

None that block phase 1 or the v1 shape. Nice-to-tune later, not blockers: exact XP / level curve, whether weed counts should reset or accumulate in a calm weekly total, and whether he wants a stacking-cue field in v1 or later.

## Out of scope

- King Maker / My Fitness Tracker fitness habits, gym streaks, workout logging, or sync
- Finance Hub
- Publishing the site live, buying domains, hosting, or paid services
- Native iOS widgets
- Contacting anyone outside the staff
