import { act, renderHook } from '@testing-library/react'

import { getGameCenterIds, hasGameCenter, showGameCenterAchievements, useGameCenterAchievements, UseGameCenterAchievementsOptions } from '../game-center'
import { unlockedKey } from '../index'
import { TEST_CATALOG } from './fixtures'

const OWNER = 'profile-1'
const KID = 'profile-2'

const globals = globalThis as { expo?: unknown }

const unlockedBy = (profileId: string | null, ...ids: string[]) => Object.fromEntries(ids.map((id) => [unlockedKey(id, profileId), 1000]))

// Stands in for ios/TasticGameCenterModule.swift: signIn answers with whoever is signed in, and setPlayer is a player
// signing in or out later.
function installNative(playerId: string | null = 'G:1') {
  const listeners = new Set<(event: { playerId: string | null }) => void>()
  let current = playerId
  const send = () => listeners.forEach((listener) => listener({ playerId: current }))
  const native = {
    addListener: (_event: string, listener: (event: { playerId: string | null }) => void) => {
      listeners.add(listener)
      return { remove: () => listeners.delete(listener) }
    },
    signIn: jest.fn(send),
    reportAchievements: jest.fn((_ids: string[]): Promise<unknown> => Promise.resolve()),
    showAchievements: jest.fn()
  }
  globals.expo = { modules: { TasticGameCenter: native } }
  const setPlayer = (next: string | null) => {
    current = next
    return act(async () => send())
  }
  return { ...native, listeners, setPlayer }
}

function render(overrides: Partial<UseGameCenterAchievementsOptions> = {}) {
  const initialProps: UseGameCenterAchievementsOptions = { enabled: true, profileId: OWNER, achievements: TEST_CATALOG, unlocked: unlockedBy(OWNER, 'first_game'), idPrefix: 'test.', ...overrides }
  const { rerender, unmount } = renderHook((props: UseGameCenterAchievementsOptions) => useGameCenterAchievements(props), { initialProps })
  let props = initialProps
  // Async, so a report that settles does so before the next change.
  const update = (patch: Partial<UseGameCenterAchievementsOptions>) => {
    props = { ...props, ...patch }
    return act(async () => rerender(props))
  }
  return { update, unmount }
}

afterEach(() => {
  delete globals.expo
})

describe('getGameCenterIds', () => {
  it("prefixes the profile's own unlocks, in catalog order", () => {
    const unlocked = { ...unlockedBy(OWNER, 'total_wins_bronze', 'first_game'), ...unlockedBy(KID, 'total_wins_silver') }
    expect(getGameCenterIds(TEST_CATALOG, unlocked, OWNER, 'test.')).toEqual(['test.first_game', 'test.total_wins_bronze'])
  })

  it('leaves out what was unlocked device-wide', () => {
    expect(getGameCenterIds(TEST_CATALOG, unlockedBy(null, 'first_game', 'flawless_debut'), OWNER, 'test.')).toEqual([])
  })

  it("is the device's own unlocks with no profile, without the device-scoped ones an owner could never earn", () => {
    const unlocked = { ...unlockedBy(null, 'first_game', 'flawless_debut'), ...unlockedBy(KID, 'total_wins_bronze') }
    expect(getGameCenterIds(TEST_CATALOG, unlocked, null, 'test.')).toEqual(['test.first_game'])
  })

  it('leaves out an unlock that is not in the list it is given', () => {
    expect(getGameCenterIds([{ id: 'first_game' }], unlockedBy(OWNER, 'first_game', 'total_wins_bronze'), OWNER, '')).toEqual(['first_game'])
  })
})

describe('useGameCenterAchievements', () => {
  it('reports what the owner already had unlocked, in one call', () => {
    const { reportAchievements } = installNative()
    render({ unlocked: unlockedBy(OWNER, 'first_game', 'total_wins_bronze') })
    expect(reportAchievements.mock.calls).toEqual([[['test.first_game', 'test.total_wins_bronze']]])
  })

  it('reports a new unlock on its own, and nothing twice', async () => {
    const { reportAchievements } = installNative()
    const { update } = render()
    await update({ unlocked: unlockedBy(OWNER, 'first_game', 'total_wins_bronze') })
    await update({ unlocked: unlockedBy(OWNER, 'first_game', 'total_wins_bronze') })
    expect(reportAchievements.mock.calls).toEqual([[['test.first_game']], [['test.total_wins_bronze']]])
  })

  it("never reports another profile's unlocks, or the device's", async () => {
    const { reportAchievements } = installNative()
    const { update } = render({ unlocked: {} })
    await update({ unlocked: { ...unlockedBy(KID, 'first_game'), ...unlockedBy(null, 'first_game', 'flawless_debut') } })
    expect(reportAchievements).not.toHaveBeenCalled()
  })

  it("reports the device's unlocks where it has no profiles, and stops while a new profile isn't the owner", async () => {
    const { reportAchievements, listeners } = installNative()
    const { update } = render({ profileId: null, unlocked: unlockedBy(null, 'first_game') })
    expect(reportAchievements.mock.calls).toEqual([[['test.first_game']]])
    await update({ enabled: false, unlocked: unlockedBy(null, 'first_game', 'total_wins_bronze') })
    expect(reportAchievements).toHaveBeenCalledTimes(1)
    expect(listeners.size).toBe(0)
  })

  it('asks nobody to sign in while it is off', async () => {
    const { signIn, listeners, reportAchievements } = installNative()
    const { update } = render({ enabled: false, profileId: null })
    expect(signIn).not.toHaveBeenCalled()
    expect(listeners.size).toBe(0)
    await update({ enabled: true, profileId: OWNER })
    expect(signIn).toHaveBeenCalledTimes(1)
    expect(reportAchievements.mock.calls).toEqual([[['test.first_game']]])
  })

  it('waits for a player to sign in', async () => {
    const { reportAchievements, setPlayer } = installNative(null)
    render()
    expect(reportAchievements).not.toHaveBeenCalled()
    await setPlayer('G:1')
    expect(reportAchievements.mock.calls).toEqual([[['test.first_game']]])
  })

  it('does not report again when Game Center sends the same player twice', async () => {
    const { reportAchievements, setPlayer } = installNative()
    render()
    await setPlayer('G:1')
    expect(reportAchievements).toHaveBeenCalledTimes(1)
  })

  it('reports everything again to a different player, and nothing once signed out', async () => {
    const { reportAchievements, setPlayer } = installNative()
    const { update } = render()
    await setPlayer('G:2')
    expect(reportAchievements.mock.calls).toEqual([[['test.first_game']], [['test.first_game']]])
    await setPlayer(null)
    await update({ unlocked: unlockedBy(OWNER, 'first_game', 'total_wins_bronze') })
    expect(reportAchievements).toHaveBeenCalledTimes(2)
  })

  it("adds a new owner's unlocks, without repeating the ones the player has", async () => {
    const { reportAchievements } = installNative()
    const unlocked = { ...unlockedBy(OWNER, 'first_game'), ...unlockedBy(KID, 'first_game', 'total_wins_bronze') }
    const { update } = render({ unlocked })
    await update({ profileId: KID })
    expect(reportAchievements.mock.calls).toEqual([[['test.first_game']], [['test.total_wins_bronze']]])
  })

  it('hands a failed report to onError, and tries it again with the next change', async () => {
    const { reportAchievements } = installNative()
    const offline = new Error('offline')
    reportAchievements.mockRejectedValueOnce(offline)
    const onError = jest.fn()
    const { update } = render({ onError })
    await update({})
    expect(onError.mock.calls).toEqual([[offline]])
    expect(reportAchievements).toHaveBeenCalledTimes(1)
    await update({ unlocked: unlockedBy(OWNER, 'first_game', 'total_wins_bronze') })
    expect(reportAchievements.mock.calls).toEqual([[['test.first_game']], [['test.first_game', 'test.total_wins_bronze']]])
  })

  it('survives a failed report with no onError', async () => {
    const { reportAchievements } = installNative()
    reportAchievements.mockRejectedValueOnce(new Error('offline'))
    const { update } = render()
    await update({ unlocked: unlockedBy(OWNER, 'first_game', 'total_wins_bronze') })
    expect(reportAchievements).toHaveBeenCalledTimes(2)
  })

  it('stops listening when it unmounts', () => {
    const { listeners } = installNative()
    const { unmount } = render()
    expect(listeners.size).toBe(1)
    unmount()
    expect(listeners.size).toBe(0)
  })
})

describe('without the native module (Android, the web, an older build)', () => {
  it('does nothing', async () => {
    const { update } = render()
    await update({ unlocked: unlockedBy(OWNER, 'first_game', 'total_wins_bronze') })
    showGameCenterAchievements()
    expect(hasGameCenter()).toBe(false)
  })
})

describe('showGameCenterAchievements', () => {
  it("opens Apple's screen where there is one", () => {
    const { showAchievements } = installNative()
    showGameCenterAchievements()
    expect(hasGameCenter()).toBe(true)
    expect(showAchievements).toHaveBeenCalledTimes(1)
  })
})
