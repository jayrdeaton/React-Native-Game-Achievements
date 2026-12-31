import ExpoModulesCore
import GameKit

// Game Center, for src/game-center/gameCenter.ts: who is signed in, reporting achievements as completed, and
// opening Apple's own achievements screen. Which achievements to report, and when, is decided in JS.
public final class TasticGameCenterModule: Module {
  // Main thread only.
  private var started = false

  public func definition() -> ModuleDefinition {
    Name("TasticGameCenter")

    Events("onPlayer")

    // Answers with onPlayer, now and whenever the player changes. Safe to call again: GameKit takes one handler for
    // the life of the app, so a second call only sends the player as it is now.
    Function("signIn") { [weak self] in
      DispatchQueue.main.async { self?.signIn() }
    }

    AsyncFunction("reportAchievements") { (ids: [String]) async throws in
      try await GKAchievement.report(ids.map { id in
        let achievement = GKAchievement(identifier: id)
        achievement.percentComplete = 100
        // The game has its own toast for an unlock.
        achievement.showsCompletionBanner = false
        return achievement
      })
    }

    Function("showAchievements") {
      DispatchQueue.main.async { GKAccessPoint.shared.trigger(state: .achievements) {} }
    }
  }

  private func signIn() {
    guard !started else { return sendPlayer() }
    started = true
    // GameKit calls this more than once: as the app starts, with its sign-in screen when it needs one, after that
    // screen closes, and each time the app comes back to the front.
    GKLocalPlayer.local.authenticateHandler = { [weak self] signInScreen, error in
      guard let self else { return }
      if let error { self.appContext?.jsLogger.info("Game Center: \(error.localizedDescription)") }
      self.sendPlayer()
      if let signInScreen { self.appContext?.utilities?.currentViewController()?.present(signInScreen, animated: true) }
    }
  }

  private func sendPlayer() {
    let player = GKLocalPlayer.local
    sendEvent("onPlayer", ["playerId": player.isAuthenticated ? player.gamePlayerID : nil])
  }
}
