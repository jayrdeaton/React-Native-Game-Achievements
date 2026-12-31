import { useEffect, useRef, useState } from 'react'

import { isAchievementUnlocked } from '../achievementEngine'
import { AchievementScope, UnlockedAchievementsState } from '../types'

interface TasticGameCenterModule {
  // The player's gamePlayerID, or null while nobody is signed in.
  addListener: (event: 'onPlayer', listener: (event: { playerId: string | null }) => void) => { remove: () => void }
  signIn: () => void
  // Rejects when Game Center didn't take them.
  reportAchievements: (ids: string[]) => Promise<unknown>
  showAchievements: () => void
}

// Read off Expo's own registry, so this package imports nothing from Expo. Missing on Android, on the web, and in an iOS
// build made before this package had native code: nothing is reported there.
function nativeGameCenter(): TasticGameCenterModule | undefined {
  return (globalThis as { expo?: { modules?: { TasticGameCenter?: TasticGameCenterModule } } }).expo?.modules?.TasticGameCenter
}

// The Game Center player signed in on the device, or null while nobody is. Signs in once `enabled` is true, which can put
// up Apple's sign-in screen.
function useGameCenterPlayer(enabled: boolean): string | null {
  const [playerId, setPlayerId] = useState<string | null>(null)
  useEffect(() => {
    const gameCenter = nativeGameCenter()
    if (!enabled || !gameCenter) return
    const subscription = gameCenter.addListener('onPlayer', (event) => setPlayerId(event.playerId))
    gameCenter.signIn()
    return () => subscription.remove()
  }, [enabled])
  return playerId
}

// What's read of a catalog's entries.
type GameCenterAchievement = { id: string; scope?: AchievementScope }

export interface UseGameCenterAchievementsOptions {
  // Whether to sign in and report at all: false while the device has profiles and none is marked the owner, and until the
  // roster has been read.
  enabled: boolean
  // Whose unlocks go to Game Center: the device's owner (@tastic/profile's getOwner), or null for the device-wide unlocks, on
  // a device with no profiles. Game Center has one player per device and a device can have many profiles, so everyone else's
  // unlocks stay in the game.
  profileId: string | null
  // The achievements set up in App Store Connect: a game's catalog, or part of it (Apple takes 100 an app, which a pack
  // of games can pass).
  achievements: readonly GameCenterAchievement[]
  // The game's unlock map (useAchievements' unlockedAchievements).
  unlocked: UnlockedAchievementsState
  // What every one of this game's ids starts with in App Store Connect, e.g. 'klondike.'. An app has one list of
  // achievements, so two games in a pack that share an id need different prefixes.
  idPrefix: string
  // Game Center didn't take a report: offline, or an id that isn't in App Store Connect. For a log, not for the player.
  onError?: (error: unknown) => void
}

// The App Store Connect ids of what a profile has unlocked, or the device with null, in the order of `achievements`. A
// `scope: 'device'` achievement is never one of them, even for the device: no profile can unlock it, so it has no place in
// App Store Connect, where an owner could never earn it.
export function getGameCenterIds(achievements: readonly GameCenterAchievement[], unlocked: UnlockedAchievementsState, profileId: string | null, idPrefix: string): string[] {
  return achievements.filter(({ id, scope }) => scope !== 'device' && isAchievementUnlocked(unlocked, id, profileId)).map(({ id }) => `${idPrefix}${id}`)
}

// Reports the owner's unlocks to Game Center, or the device's where it has no profiles. It follows the unlock map rather than each round's result, so what was
// unlocked before the player signed in, before a profile was marked the owner, or by useAchievements' re-sweep goes too.
// Each id is reported once for each player while the app runs, and all of them again on the next launch, so one Apple
// missed is sent again without anything being saved here. One that fails is tried again the next time any option
// changes. Nothing is ever taken back: Game Center keeps what a former owner, or stats since reset, had reported.
export function useGameCenterAchievements({ enabled, profileId, achievements, unlocked, idPrefix, onError }: UseGameCenterAchievementsOptions): void {
  const playerId = useGameCenterPlayer(enabled)
  const sent = useRef<{ playerId: string | null; ids: Set<string> }>({ playerId: null, ids: new Set() })
  // Read through a ref, so an inline function doesn't run the effect every render.
  const latestOnError = useRef(onError)
  useEffect(() => {
    latestOnError.current = onError
  })

  useEffect(() => {
    if (sent.current.playerId !== playerId) sent.current = { playerId, ids: new Set() }
    if (!enabled || playerId === null) return
    const { ids } = sent.current
    const fresh = getGameCenterIds(achievements, unlocked, profileId, idPrefix).filter((id) => !ids.has(id))
    if (fresh.length === 0) return
    fresh.forEach((id) => ids.add(id))
    nativeGameCenter()
      ?.reportAchievements(fresh)
      .catch((error: unknown) => {
        fresh.forEach((id) => ids.delete(id))
        latestOnError.current?.(error)
      })
  }, [enabled, playerId, profileId, achievements, unlocked, idPrefix])
}

// Whether this build has Game Center at all: an iOS app built with this package's native code. Not whether anyone is
// signed in.
export function hasGameCenter(): boolean {
  return nativeGameCenter() !== undefined
}

// Opens Apple's own achievements screen, over the app. Does nothing where hasGameCenter() is false.
export function showGameCenterAchievements(): void {
  nativeGameCenter()?.showAchievements()
}
