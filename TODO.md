# TODO

## Drop "local-multiplayer" from the README and the npm description (Jay, 2026-12-30: yes)

From the 2026-12-30 audit of the `@rific` and `@tastic` packages. One-player games use this package too. "For React Native games" is enough. Goes out with the next release.

## Game Center (raised 2026-10-19, decided 2026-12-30)

Report unlocks to Apple's Game Center as well as keeping them here. Raised during SolitaireTastic's first App Store submission and left until the first games were live.

**Decided by Jay (2026-12-30):** one profile per device reports to Game Center, the device's owner, marked with a crown in Edit Profile beside Favorite. Game Center belongs to the Apple account signed in on the device while Tastic profiles are family members sharing one device, so everyone else's unlocks stay in the game.

**Suggested with it, not answered yet:** achievements only, with leaderboards staying on Tastic-Server (each profile already has its own player there); and CardTastic first, then each game at its next native build.

Built, not released:

- **The owner:** `Profile.owner` in `@tastic/profile`, with `getOwner` and Edit Profile's Owner row (drawn when the game passes `ownerCaption`).
- **Signing in and reporting:** `@tastic/achievements/game-center`, with its own native module in `ios/` (README, "Game Center"). In this package and not one of its own, since every game with achievements is to have Game Center (Jay, 2026-12-30). Ours rather than `expo-game-center` 1.0.1 (read 2026-12-30): that one can settle its sign-in promise more than once (GameKit calls the handler several times), always shows Apple's banner over a game's own toasts, reports one achievement a call, uses the deprecated `GKScore`, and depends on SDK 49's config plugins.

Still to do:

- **See a real report arrive.** That needs an app with Game Center turned on and an achievement in App Store Connect, and an Apple account signed in to Game Center on the device. CardTastic will be the first.
- **A device with no profiles:** nobody is the owner there, so nothing is reported. Ask Jay whether its device-wide unlocks should be.
- **The shell:** pass `ownerCaption` to `EditProfileScreen` on iOS, and mount the hook in `createGameStats`.
- **Apps that aren't games:** HowBig, ShiftingBorders, DistantCousins and ChatterBox have this package in devDependencies only because `@tastic/hud/chrome` reaches `AchievementCatalogSection.tsx`, which imports the type `AchievementCatalogRow` (removing the package from HowBig fails its typecheck there and nowhere else, 2026-12-30). Expo links dev dependencies, so each would get GameKit in its next build after updating. The fix is in the hud: write that row type there, then drop the package from those apps.
- **App Store Connect, per app:** each achievement needs an id (permanent once made), a title, text for before and after it's earned, points and a 1024px image. Apple's limits are 100 achievements and 1,000 points an app, 100 points each. CardTastic's 40 or so fit (a tiered family is three achievements); PuckTastic's own catalogs come to more than 100, so a pack picks which to list.

## Code review of the apps (2026-12-24)

From the 2026-12-24 review of the eleven released apps: this is the share of it that lands in this package. Each app's TODO.md has its own half under "Code review (2026-12-24)". Found by reading the apps' code and checked against this repo's `src` the same day. Nothing was run on a device.

- **`beatCpuFamily` and the standard achievement ids.** `beatCpuFamily` is defined five times: twice in DuelTastic (`src/games/snake/constants/achievements.ts`, `src/shared/duelStats/achievements.ts`) and three times in PuckTastic (`src/games/boxhockey/constants/achievements.ts`, `src/shared/hockeyStats.ts`, `src/shared/paddleGame/constants/achievements.ts`). The two packs also share the standard achievement ids. Both belong here.
- **`removeProfile` without `update` leaves the stats, and the re-sweep then restores the unlocks.** `removeProfile(profileId, update?)` (`src/useAchievements.ts:126-136`) removes the profile's unlocks, and its stats only when the caller passes `update`. The once-per-mount re-sweep (`:83-89`) then rebuilds unlocks from whatever stats remain. HexFleet calls it with no `update` (`src/app/profile/[id].tsx:47` there), so a deleted profile's unlocks can come back. AlphaTastic and CardTastic pass one. Making the stats removal impossible to forget (required, or given once where the slice is made) closes it here.
- **Stats validation primitives.** DuelTastic and PuckTastic each carry the same ones (reported).
- **Versus stats engine.** About 900 lines across DuelTastic and PuckTastic do the same job. A `createVersusRecord` here would replace them, with DuelTastic's `src/shared/duelStats/statsEngine.ts:104-123` as the correct shape for Everyone's losses: PuckTastic's `getOverallTotals` (`src/shared/hockeyStats.ts:197-204` there) counts every 2 Player match as a win and never as a loss. The two packs name the middle CPU difficulty differently (`normal` and `medium`, reported), so the engine would take the ids as a parameter.

### Decided by Jay (2026-12-27)

- **A deleted profile takes its stats and unlocks with it, in every app.** The rule lives in `@tastic/shell`, and `removeProfile` here should make the stats removal impossible to forget.
- **CPU difficulty ids stay as they are.** A shared stats engine takes them as a parameter, so no saved stats are migrated.
