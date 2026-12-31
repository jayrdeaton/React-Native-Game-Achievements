# @tastic/achievements

Achievement and stats engine for React Native games. A tiered achievement catalog
evaluated as pure predicates over whatever stats shape your game defines, per-profile unlock
namespacing, Redux-backed persistence with a self-healing re-sweep, and the win/day-streak
primitives your own outcome funnel composes.

Deliberately headless: nothing here renders. The achievements *screen* is built from
`Page` from [`@rific/dialogs`](https://github.com/jayrdeaton/React-Native-Dialogs) and
[`@tastic/hud`](https://github.com/jayrdeaton/React-Native-Hud)'s `StatSection`, `StatRow` and
`AchievementRow`, which take precomputed values and hold no opinion about how they
were derived. This package is the other half - the deriving.

## Why generic over your own stats type?

Every game tracks different things. LightCycles wants per-color win records and a CPU-difficulty
breakdown; a solitaire app wants best completion time and a per-variant streak; an air-hockey game
wants goals conceded. Baking any one of those into a shared `StatsState` would mean every *other*
game carries fields it never sets.

So there is no `StatsState` here. `AchievementDefinition<TStats>` is generic, and an achievement is
just a pure predicate over your own shape:

```ts
interface AchievementDefinition<TStats> {
  id: string
  title: string
  description: string
  tier: 'bronze' | 'silver' | 'gold'
  icon: string
  scope?: 'device' | 'profile'
  isUnlocked: (stats: TStats) => boolean
  progress?: (stats: TStats) => number
}
```

This package never inspects `TStats`. You keep full control of what you track; you share all the
evaluation, namespacing and persistence machinery.

## What's in here

- **`OutcomeRecord` + `applyResult` / `applyResultToBucket` / `resultFor`**: the
  played/wins/losses/draws quadruple every game re-declares half a dozen times over (overall, per
  difficulty, per color, per mode, per profile), and the keyed-bucket form for the "per X" cases.
  `resultFor(winner, subject)` turns a round's winner into one participant's own win/loss/draw.
  `DEFAULT_OUTCOME_RECORD` is the all-zero record (`{ played: 0, wins: 0, losses: 0, draws: 0 }`)
  for seeding your default stats; `applyResult` already treats a missing record as this.
- **`getWinRate` / `getMostPlayedKey` / `getBestWinRateKey` / `getMaxWinsInAnyBucket` /
  `countBucketsWithAWin`** - the bucket summaries an achievements screen actually displays
  ("favorite color", "best performing color") and that tiered families measure ("win with N
  different colors"). `getBestWinRateKey(buckets, minSample?)` ignores buckets under a sample floor
  (`DEFAULT_MIN_SAMPLE`, 3 rounds), so one lucky win doesn't read as a flawless 100%. `getWinRate`
  returns 0, not `NaN`, for a bucket with no rounds; `getMostPlayedKey` and `getBestWinRateKey`
  return `null` when no bucket qualifies.
- **`applyWinStreak` / `applyDayPlayed`**: consecutive-win and consecutive-calendar-day
  bookkeeping. A draw resets a win streak (a draw isn't a win either). Day streaks use the player's
  *local* calendar, are idempotent within a day, and restart at 1 after a gap. `DEFAULT_WIN_STREAK`
  and `DEFAULT_DAY_STREAK` are their all-zero starting states. `localDateString(date)` (local
  `YYYY-MM-DD`, not UTC) and `previousDateString('YYYY-MM-DD')` (the calendar day before, correct
  across month and year boundaries) are the date helpers `applyDayPlayed` uses, exported for a game
  that keys its own stats by local day.
- **`tieredFamily`**: generates a bronze/silver/gold triple from one accessor and three thresholds,
  filling in `progress` automatically. The single most repeated shape in any catalog.
  `progressToward(value, threshold)` is that automatic fraction on its own: `value / threshold`
  clamped to 0-1, and 1 for a threshold of 0 or less (any value already clears it).
- **`ACHIEVEMENT_TIERS` / `ACHIEVEMENT_TIER_COLORS`**: the tiers in ascending order of difficulty
  (`['bronze', 'silver', 'gold']`, the order `tieredFamily` generates them in and the one to sort or
  group by), and a badge color for each (`#CD7F32`, `#C0C0C8`, `#FFD54F`). The colors are data,
  not UI: ignore the map and supply your own palette if you like.
- **`evaluateUnlockedIds` / `newlyUnlocked` / `unlockedKey` / `parseUnlockedKey`**: the engine.
  Given a catalog and a stats object, what's unlocked, and what's *newly* unlocked relative to a
  stored map. `evaluateUnlockedIds(catalog, stats, { scope: 'profile' })` skips `scope: 'device'`
  achievements, and `newlyUnlocked(catalog, stats, unlocked, profileId)` switches to that scope on
  its own when you pass a profile id.
- **`isAchievementUnlocked` / `achievementUnlockedAt` / `removeProfileUnlocks`**: reads and one
  write over a stored unlock map. `isAchievementUnlocked(unlocked, id, profileId?)` and
  `achievementUnlockedAt(unlocked, id, profileId?)` (the unlock timestamp in ms, or `null`) look up
  one achievement device-wide (`profileId` omitted or `null`) or for one profile.
  `removeProfileUnlocks(unlocked, profileId)` returns the map without that profile's keys (the same
  object back when it had none); it's what `useAchievements`' `removeProfile` runs.
- **`createAchievementBindings`**: pre-binds `evaluateUnlockedIds` / `evaluateUnlockedIdsForProfile`
  / `unlockedKey` to your own catalog and profile-stats-view function, so your app's own
  `achievementEngine.ts` shrinks to a five-line re-export instead of hand-rolling the same binding
  every game needs. See "Per-profile achievements" below.
- **`createAchievementsSlice`**: your stats and unlock map as a Redux slice, persisted with the rest
  of your store; it validates and migrates what rehydrates. `DEFAULT_UNLOCKED_ACHIEVEMENTS` (an
  empty map) and `isValidUnlockedAchievements(value)` are the unlock map's default and the check
  the slice runs on rehydrate: a plain object whose every value is a finite number. It doesn't
  check keys against your catalog, so an unlock from a since-removed achievement is just an inert
  extra entry.
- **`useAchievements`**: the hook over that slice: runs the self-healing re-sweep and gives you one
  `recordOutcome` funnel that stores and reports what just unlocked.
- **`mapUnlocksBySeat` / `broadcastDeviceUnlocks`**: `recordOutcome`'s `profiles` result is keyed by
  profile id; a screen shared by several players thinks in seats. These translate one into the other and
  add the device-wide unlocks each seat should actually be told about.
- **`useGameCenterAchievements`** and the rest of `@tastic/achievements/game-center`: signs in to
  Apple's Game Center and reports one profile's unlocks there. See "Game Center" below.
- **`getAchievementCatalogRows` / `defaultFormatUnlockedLabel`**: the per-achievement
  scope/`unlockedAt`/`progress`/tier-color computation an achievements-catalog screen's own
  `ACHIEVEMENT_CATALOG.map()` loop hand-rolls, plus the "Unlocked N days ago" label formatter.

## Defining a catalog

```ts
import { AchievementDefinition, getMaxWinsInAnyBucket, tieredFamily } from '@tastic/achievements'

import { GameStats } from '@/types'

export const ACHIEVEMENT_CATALOG: AchievementDefinition<GameStats>[] = [
  {
    id: 'first_game_played',
    title: 'First Cycle',
    description: 'Play your first game.',
    tier: 'bronze',
    icon: 'flag-checkered',
    isUnlocked: (stats) => stats.overall.played >= 1
  },
  ...tieredFamily<GameStats>({
    id: 'total_wins',
    titles: { bronze: 'Winner', silver: 'Big Winner', gold: 'Champion' },
    description: (n) => `Win ${n} total games.`,
    icon: 'trophy',
    thresholds: { bronze: 10, silver: 50, gold: 200 },
    value: (stats) => stats.overall.wins
  }),
  ...tieredFamily<GameStats>({
    id: 'color_mastery',
    titles: { bronze: 'Color Novice', silver: 'Color Expert', gold: 'Color Master' },
    description: (n) => `Win ${n} games with a single color.`,
    icon: 'palette',
    thresholds: { bronze: 10, silver: 25, gold: 50 },
    value: (stats) => getMaxWinsInAnyBucket(stats.colors)
  })
]
```

Catalog ids become stored unlock keys, so renaming a family after release orphans players' existing
unlocks. Order matters too: `newlyUnlocked` preserves it, so "first in the catalog" is "first shown".

A lower-is-better goal (fastest round, fewest moves) fits a tiered family by returning a negated
value with negated thresholds - the comparison is always `>=`. **Pass `progress: false` when you do**:
the automatic fraction is `value / threshold`, which for `-1200 / -600` gives `2` and clamps to a
full bar for a player who is twice as slow as bronze asks. A lower-is-better goal has no natural
zero to measure from, so there's no correct general formula - supply your own `progress` function
(it receives that tier's threshold) or omit it.

## Writing your own outcome funnel

This package has no opinion about how a round becomes stats. You write one pure function; it's the
only place your stats shape is updated. Compose it from the primitives:

```ts
import { applyDayPlayed, applyResult, applyResultToBucket, applyWinStreak, resultFor } from '@tastic/achievements'

export function applyRoundOutcome(prev: GameStats, winner: Player | null, context: RoundContext, now = new Date()): GameStats {
  const result = resultFor(winner, 1) // from seat 1's point of view

  return {
    ...prev,
    overall: applyResult(prev.overall, result),
    streak: applyWinStreak(prev.streak, result),
    colors: applyResultToBucket(prev.colors, context.color.toLowerCase(), result),
    ...applyDayPlayed(prev, now)
  }
}
```

`applyDayPlayed` always returns a fresh object holding exactly its own four fields, never the
argument, so the `...applyDayPlayed(prev)` spread above can't revert anything else you just set.

The same shape's starting value is built from the exported defaults:

```ts
import { DEFAULT_DAY_STREAK, DEFAULT_OUTCOME_RECORD, DEFAULT_WIN_STREAK } from '@tastic/achievements'

export const DEFAULT_STATS: GameStats = {
  overall: DEFAULT_OUTCOME_RECORD,
  streak: DEFAULT_WIN_STREAK,
  colors: {},
  ...DEFAULT_DAY_STREAK // distinctDaysPlayed, currentDayStreak, bestDayStreak, lastPlayedDate
}
```

Keep this function pure and take `now` as a parameter - that's what lets you test day-boundary and
streak behavior without mocking the global `Date`.

## Wiring up persistence

Stats and unlocks live in your app's Redux store (since 0.3.0; earlier versions wrote AsyncStorage
directly). Create the slice once and mount it in your root reducer:

```ts
// redux/achievementsSlice.ts
import { createAchievementsSlice } from '@tastic/achievements'

const { actions, reducer } = createAchievementsSlice<StatsState>({
  defaultStats: DEFAULT_STATS,
  isValidStats, // optional
  migrateStats: (stored) => ({ ...stored, profiles: stored.profiles ?? {} }) // optional
})
export const achievementsActions = actions
export default reducer

// redux/store.ts
const rootReducer = combineReducers({ /* ... */, achievements })
```

The slice is mounted at `achievements` by default; pass `key` if you mount it elsewhere (it must
match, since rehydration reads that key). When redux-persist rehydrates, the stored stats are
checked: anything that isn't an object, or that your `isValidStats` rejects, falls back to
`defaultStats`, and `migrateStats` upgrades the rest (the place to backfill a purely additive new
field, with no schema-versioning machinery). A corrupt unlock map is dropped on its own, without
taking valid stats with it. `isValidStats` is yours to supply because this package can't know
`TStats` well enough to check it.

Then call `useAchievements` once, high enough in the tree to outlive individual screens (a
`GameStatsProvider` of your own), inside your Redux `Provider`/`PersistGate`:

```tsx
import { ACHIEVEMENT_TIER_COLORS, useAchievements } from '@tastic/achievements'

const { stats, unlockedAchievements, recordOutcome, resetAll, removeProfile } = useAchievements({
  catalog: ACHIEVEMENT_CATALOG,
  select: (state: RootState) => state.achievements,
  actions: achievementsActions,
  profileViews: (stats) => mapValues(stats.profiles, toStatsView)
})

// After a round - every newly-unlocked achievement gets its own toast, in its own tier color and
// icon (never a single summary toast); a seat's own profile unlocks join the device-wide ones.
const { device, profiles } = recordOutcome((prev) => applyRoundOutcome(prev, winner, context))
;[...device, ...(profiles[1] ?? [])].forEach((achievement) => {
  toast(achievement.title, { color: ACHIEVEMENT_TIER_COLORS[achievement.tier], icon: achievement.icon })
})
```

`recordOutcome` takes *your* updater, evaluates the catalog against the result, stores both, and
returns what newly unlocked - device-wide in `device`, and per profile id in `profiles` (only
profiles that unlocked something get a key) - along with the updated `stats`, so you don't have to
wait a render to read what you just recorded. A game that thinks in seats maps its own seat →
profile id. Every write reads the store's current state at call time, so two outcomes recorded back
to back can't overwrite each other. There is no loading state: `PersistGate` already holds
rendering until the store has rehydrated.

`resetAll()` puts stats back to `defaultStats` with nothing unlocked. It's irreversible, so confirm
with the player first. `removeProfile` is covered under "Per-profile achievements" below.

### Seat-keyed unlocks for local multiplayer

`recordOutcome`'s result has no notion of seats - its `profiles` map is keyed by profile id - but a
two-player screen thinks in seats. `mapUnlocksBySeat` translates one into the other, and
`broadcastDeviceUnlocks` then adds the device-wide unlocks each seat should be told about:

```ts
import { broadcastDeviceUnlocks, mapUnlocksBySeat } from '@tastic/achievements'

const { device, profiles } = recordOutcome((prev) => applyRoundOutcome(prev, winner, context))

const seats = [1, 2] as const
const bySeat = mapUnlocksBySeat(seats, seatProfileIds, profiles) // seatProfileIds: Partial<Record<1 | 2, string>>
const withDevice = broadcastDeviceUnlocks(seats, bySeat, device, seatProfileIds)

seats.forEach((seat) => {
  ;(withDevice[seat] ?? []).forEach((achievement) => {
    toast(achievement.title, { color: ACHIEVEMENT_TIER_COLORS[achievement.tier], icon: achievement.icon })
  })
})
```

`mapUnlocksBySeat` only sets a key for a seat that both has a profile selected *and* actually
unlocked something this round - a seat that unlocked nothing gets no entry at all, not an empty
array.

`device` evaluates the whole catalog against the device-wide stats, so it also holds ordinary
achievements that everyone's combined play just crossed. `broadcastDeviceUnlocks` therefore gives a
seat with a profile only the `scope: 'device'` entries (its own copy of anything else already
arrives through `bySeat`), and gives a guest seat all of `device`, since a guest's progress is the
device's. Skipping that filter toasts a profile's first-round achievements twice and can
congratulate one profile for a total another profile reached. Single-seat modes use it too: pass
just that seat (`broadcastDeviceUnlocks([1], bySeat, device, seatProfileIds)[1] ?? []`). Own unlocks
always come first (`[...own, ...device]`), since that's the toast order a player sees, and it
returns a new object rather than mutating `bySeat`.

In a head-to-head mode where both seats are human, pass the round's winners so a device milestone
lands only on the winner's card: `broadcastDeviceUnlocks(seats, bySeat, device, seatProfileIds, {
winners: [winner] })`. Each seat still gets its own unlocks. On a draw, pass both seats (or leave
`winners` out).

### The self-healing re-sweep

When `useAchievements` mounts, every achievement the stored stats *already clear* but that isn't
recorded yet gets backfilled into the unlock map: a catalog gaining a new achievement that existing
players already qualify for unlocks it right away. Nothing is dispatched when the map is already
complete.

## Per-profile achievements

Unlocks are namespaced by profile id. A device-wide unlock is keyed as a bare achievement id; a
profile's own unlock as `${profileId}:${achievementId}` (see `unlockedKey` / `parseUnlockedKey`).
That's the whole coupling to [`@tastic/profile`](https://github.com/jayrdeaton/react-native-game-profile):
a `string` id. Neither package imports the other.

Supply `profileViews` to map your stats blob to the per-profile views achievements should *also* be
evaluated against - typically by synthesizing a full `TStats`-shaped view from each profile's own
bucket, so the exact same predicates work unchanged for both.

`scope: 'device'` marks the exception: an achievement with no profile identity at all, like "your
very first game ever was a win". Those are skipped entirely under profile evaluation, so a device-
only achievement can never produce a `profileId:` key. A profile that hasn't earned something itself
reads as locked even if someone else on the device has - `isAchievementUnlocked` deliberately does
not fall back to the device-wide key.

When a profile is deleted, call `removeProfile(id, updater)` so it leaves no orphaned unlock history
behind. Prefix matching is exact, so a profile whose id is a prefix of another's is unaffected. The
updater is optional: pass one that removes the profile's bucket from your stats, or leave it out if
your `TStats` has no per-profile nesting. Outside the hook, `removeProfileUnlocks` does the unlock
half on a plain map.

### Binding the engine to your own catalog

Every game ends up writing the same thin `src/utils/achievementEngine.ts`: `evaluateUnlockedIds` and
`evaluateUnlockedIdsForProfile` pre-bound to its own catalog constant and its own
`getProfileStatsView`, plus `unlockedKey` re-exported unchanged. `createAchievementBindings` is that
module, generic over your `TStats`/`TProfileStats`:

```ts
import { createAchievementBindings } from '@tastic/achievements'

import { ACHIEVEMENT_CATALOG } from '@/constants/achievements'
import { getProfileStatsView } from '@/utils/statsEngine'

export const { evaluateUnlockedIds, evaluateUnlockedIdsForProfile, unlockedKey } = createAchievementBindings(ACHIEVEMENT_CATALOG, getProfileStatsView)
```

`getProfileStatsView` is your own `(profileStats: TProfileStats) => TStats` - typically
`{ ...profileStats, profiles: {}, firstGameResult: null }` or whatever synthesizes a full
`TStats`-shaped view from one profile's own bucket. The returned `evaluateUnlockedIdsForProfile`
runs that view through profile-scoped evaluation for you, so a `scope: 'device'` achievement still
can't leak into a profile's own unlock namespace.

## Game Center

`@tastic/achievements/game-center` reports one profile's unlocks to Apple's Game Center. Game Center belongs to
the Apple account signed in on the device, and a device can have many profiles, so exactly one of them
reports: the owner ([`@tastic/profile`](https://github.com/jayrdeaton/react-native-game-profile)'s
`getOwner`, marked with a crown in Edit Profile). Everyone else's unlocks stay in the game. A device with
no profiles reports its own, device-wide unlocks. A game that doesn't call it is unaffected.

```tsx
import { useGameCenterAchievements } from '@tastic/achievements/game-center'
import { getOwner } from '@tastic/profile'

const owner = getOwner(profiles)

useGameCenterAchievements({
  enabled: owner !== null || profiles.length === 0,
  profileId: owner?.id ?? null, // null: the device's own unlocks
  achievements: ACHIEVEMENT_CATALOG,
  unlocked: unlockedAchievements, // from useAchievements
  idPrefix: 'klondike.',
  onError: (error) => log.warn('Game Center', error) // optional
})
```

Mount it once, beside `useAchievements`. It signs in as soon as `enabled` is true, which can put up Apple's
sign-in screen, and never asks before that. Keep it false until your profiles have loaded: an empty list
that only hasn't been read yet would report the device's unlocks, and Apple never takes one back. Apple's
own banner for an achievement stays off, so a game's toast is the only one. `onError` gets a report Game Center didn't take: the device was offline, or an id
isn't in App Store Connect.

`showGameCenterAchievements()` opens Apple's achievements screen over the app, for a button of your own, and
`hasGameCenter()` says whether to draw one: it's false on Android, on the web and in a build without the
native code, where the hook does nothing.

It follows the unlock map, so what the owner unlocked before signing in, or before being marked, is
reported too. Each id goes once per player while the app runs, and all of them again on the next
launch, so nothing is saved for it; a report that fails is tried again the next time any of these
options changes. Nothing is taken back: Game Center keeps what an earlier owner, or stats since reset,
had reported.

Each achievement's id in App Store Connect is `idPrefix` plus its catalog id, and can't be changed there
once it's made. An app has one list, so give each game in a pack its own prefix. Apple takes 100
achievements an app; `achievements` can be part of a catalog when a pack has more. Leave out
`scope: 'device'` ones, which no profile unlocks: they're never reported, with or without an owner. `getGameCenterIds(achievements,
unlocked, profileId, idPrefix)` is the list on its own, a null `profileId` being the device.

### Setting up an app

1. Turn on the capability in `app.json`, and make a new native build. An over-the-air update can't add it.

   ```json
   { "expo": { "ios": { "entitlements": { "com.apple.developer.game-center": true } } } }
   ```

2. In App Store Connect, add each achievement under the app's Game Center page, with the id above.

The native code comes with this package, so Expo links it into every iOS app that installs it, a
development dependency included. An app that has the package only for its types can leave it out, in its
`package.json`:

```json
{ "expo": { "autolinking": { "exclude": ["@tastic/achievements"] } } }
```

## Building an achievements-catalog screen

`getAchievementCatalogRows` computes the exact per-achievement row data an achievements-catalog
screen renders - scope resolution, `unlockedAt`, `progress`, tier color, and a "device-wide
achievement viewed from inside a profile's own tab" marker - so the screen's own
`ACHIEVEMENT_CATALOG.map()` loop shrinks to handing the result straight to
[`@tastic/hud`](https://github.com/jayrdeaton/react-native-hud)'s `AchievementRow`:

```ts
import { getAchievementCatalogRows } from '@tastic/achievements'

const rows = getAchievementCatalogRows(
  ACHIEVEMENT_CATALOG,
  stats, // device-wide stats - used for any scope: 'device' achievement, regardless of which tab is open
  effectiveStats, // this screen's own selected view: device-wide on "All Profiles", else one profile's view
  unlockedAchievements,
  selectedProfileId // null on the "All Profiles" tab
)

rows.forEach((row) => {
  const locked = row.unlockedAt === undefined
  render(<AchievementRow key={row.id} {...row} badgeColor={locked ? colors.outline : row.tierColor} />)
})
```

Each row leaves the locked/unlocked badge color for the caller to resolve - that's a rendering
decision, not something the engine picks. `unlockedLabel` (`'Unlocked today'` / `'Unlocked 1 day
ago'` / `'Unlocked N days ago'`) comes from `defaultFormatUnlockedLabel`, a calendar-day diff so
something unlocked at 11pm reads as "1 day ago" once the date rolls over rather than a full 24
hours later; pass your own `formatUnlockedLabel` (and/or a `tierColors` map in place of
`ACHIEVEMENT_TIER_COLORS`) as the options object to override either. `deviceMarker` is only ever
true for a `scope: 'device'` achievement viewed from inside a specific profile's own tab - never on
"All Profiles" itself, since there's no other tab there to distinguish it from.

## Install

```bash
npm install @tastic/achievements
```

## Peer dependencies

- `react` >=19.0.0 and `react-redux` >=9.0.0 - the hook reads and writes your store
- `@rific/core` >=0.2.0 - `createAchievementsSlice` is built on its `createSettingsSlice`

The engine itself is plain functions with no dependencies. AsyncStorage is no longer a dependency:
persistence is your store's redux-persist setup.

No Paper, Skia or Reanimated peers: nothing here renders. `@rific/core` needs `react-native` itself, for
parts this package doesn't use.

---

Made by [Infinite Token](https://www.infinitetoken.com), the team behind [Lumber](https://lumber.infinitetoken.com): end-to-end encrypted logging.
