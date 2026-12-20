import Capacitor
import GameKit
import UIKit

/// Shares the Android bridge contract, including the compressed game-save envelope.
@objc(GameCenterPlugin)
public final class GameCenterPlugin: CAPPlugin, CAPBridgedPlugin, GKGameCenterControllerDelegate {
    public let identifier = "GameCenterPlugin"
    public let jsName = "GameCenter"
    public let pluginMethods = [
        "isSignedIn", "signIn", "getPlayer", "unlockAchievement", "setAchievementSteps",
        "submitScore", "showFriends", "showDashboard", "showAchievements", "showLeaderboards", "showLeaderboard", "loadGame", "saveGame"
    ].compactMap { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    private let player = GKLocalPlayer.local
    private let store = NSUbiquitousKeyValueStore.default
    private var avatar: String?
    private var login: UIViewController?
    private var started = false
    private var checking = false
    private var readKey: String?
    private var lastRead: String?
    private var quotaExceeded = false

    public override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(changed(_:)),
            name: NSUbiquitousKeyValueStore.didChangeExternallyNotification, object: store)
        store.synchronize()
    }

    @objc private func changed(_ note: Notification) {
        let reason = note.userInfo?[NSUbiquitousKeyValueStoreChangeReasonKey] as? Int
        DispatchQueue.main.async {
            self.readKey = nil
            self.quotaExceeded = reason == NSUbiquitousKeyValueStoreQuotaViolationChange
            self.notifyListeners("cloudChanged", data: [:])
        }
    }

    private var status: [String: Any] {
        var info: [String: Any] = ["available": true, "signedIn": player.isAuthenticated]
        if player.isAuthenticated {
            var profile = ["id": player.gamePlayerID, "name": player.displayName]
            profile["avatar"] = avatar
            info["player"] = profile
        } else if checking {
            info["reason"] = "checking"
        } else if login == nil && started {
            info["reason"] = "game-center-settings"
        }
        return info
    }

    // Initialize GameKit once. Present the system login only on a deliberate Settings tap.
    @objc func isSignedIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if !self.started {
                self.started = true
                self.checking = true
                self.player.authenticateHandler = { [weak self] controller, _ in
                    guard let self else { return }
                    self.checking = false
                    self.login = controller
                    self.avatar = nil
                    self.notifyListeners("signInChanged", data: self.status)
                    guard self.player.isAuthenticated else { return }
                    let id = self.player.gamePlayerID
                    self.player.loadPhoto(for: .small) { [weak self] photo, _ in
                        guard let bytes = photo?.pngData() else { return }
                        DispatchQueue.main.async {
                            guard let self, self.player.isAuthenticated, self.player.gamePlayerID == id else { return }
                            self.avatar = "data:image/png;base64," + bytes.base64EncodedString()
                            self.notifyListeners("signInChanged", data: self.status)
                        }
                    }
                }
            }
            call.resolve(self.status)
        }
    }
    @objc func getPlayer(_ call: CAPPluginCall) { isSignedIn(call) }
    @objc func signIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let login = self.login, !self.player.isAuthenticated,
               let host = self.bridge?.viewController, host.presentedViewController == nil {
                self.login = nil
                host.present(login, animated: true)
            }
            call.resolve(self.status)
        }
    }

    private func report(_ call: CAPPluginCall, percent: Double) {
        guard player.isAuthenticated, let key = call.getString("key") else { call.resolve(["ok": false]); return }
        let achievement = GKAchievement(identifier: "com.tbse.idlefantasy.achievement_" + key)
        achievement.percentComplete = min(100, max(0, percent))
        achievement.showsCompletionBanner = true
        GKAchievement.report([achievement]) { error in call.resolve(["ok": error == nil]) }
    }
    @objc func unlockAchievement(_ call: CAPPluginCall) { report(call, percent: 100) }
    @objc func setAchievementSteps(_ call: CAPPluginCall) {
        guard let steps = call.getInt("steps"), let total = call.getInt("total"), total > 0 else {
            call.resolve(["ok": false]); return
        }
        report(call, percent: Double(steps) * 100 / Double(total))
    }
    @objc func submitScore(_ call: CAPPluginCall) {
        guard player.isAuthenticated, let key = call.getString("key"),
              let value = call.getDouble("score"), let score = Int(exactly: value), score >= 0 else {
            call.resolve(["ok": false]); return
        }
        GKLeaderboard.submitScore(score, context: 0, player: player,
            leaderboardIDs: ["com.tbse.idlefantasy.leaderboard_" + key]) { error in
            call.resolve(["ok": error == nil])
        }
    }

    private func show(_ call: CAPPluginCall, state: GKGameCenterViewControllerState, key: String? = nil) {
        DispatchQueue.main.async {
            guard self.player.isAuthenticated, let host = self.bridge?.viewController,
                  host.presentedViewController == nil else { call.resolve(["ok": false]); return }
            let panel = key.map { GKGameCenterViewController(leaderboardID: "com.tbse.idlefantasy.leaderboard_" + $0,
                playerScope: .global, timeScope: .allTime) } ?? GKGameCenterViewController(state: state)
            panel.gameCenterDelegate = self
            host.present(panel, animated: true)
            call.resolve(["ok": true])
        }
    }
    @objc func showDashboard(_ call: CAPPluginCall) { show(call, state: .dashboard) }
    @objc func showFriends(_ call: CAPPluginCall) { show(call, state: .localPlayerFriendsList) }
    @objc func showAchievements(_ call: CAPPluginCall) { show(call, state: .achievements) }
    @objc func showLeaderboards(_ call: CAPPluginCall) { show(call, state: .leaderboards) }
    @objc func showLeaderboard(_ call: CAPPluginCall) { show(call, state: .leaderboards, key: call.getString("key")) }
    public func gameCenterViewControllerDidFinish(_ gameCenterViewController: GKGameCenterViewController) {
        gameCenterViewController.dismiss(animated: true)
    }

    // Each Game Center player gets a distinct iCloud key. Never overwrite an unseen remote change.
    private var slot: String? {
        guard player.isAuthenticated, FileManager.default.ubiquityIdentityToken != nil else { return nil }
        return "journey." + player.gamePlayerID
    }
    @objc func loadGame(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let key = self.slot, !self.quotaExceeded else {
                call.resolve(["ok": false, "reason": "icloud"]); return
            }
            self.store.synchronize()
            self.readKey = key
            self.lastRead = self.store.string(forKey: key)
            call.resolve(["ok": true, "found": self.lastRead != nil, "data": self.lastRead ?? "", "device": "iCloud"])
        }
    }
    @objc func saveGame(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let key = self.slot, key == self.readKey, !self.quotaExceeded,
                  self.store.string(forKey: key) == self.lastRead,
                  let data = call.getString("data"), data.utf8.count < 1_000_000 else {
                call.resolve(["ok": false]); return
            }
            self.store.set(data, forKey: key)
            self.lastRead = data
            call.resolve(["ok": self.store.synchronize()])
        }
    }
}
