import XCTest
import StoreKitTest

final class AppUITests: XCTestCase {
    let out = ProcessInfo.processInfo.environment["SHOT_DIR"] ?? "/Users/todd/workspace/ios-port-logs/shots"
    var app: XCUIApplication!
    func shot(_ name: String) {
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: out + "/" + name + ".png"))
    }
    func dump(_ name: String) {
        try? app.debugDescription.write(toFile: out + "/" + name + ".txt", atomically: true, encoding: .utf8)
    }
    @discardableResult func tap(_ prefix: String, timeout: TimeInterval = 8) -> Bool {
        let b = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", prefix)).firstMatch
        guard b.waitForExistence(timeout: timeout), b.isHittable else { return false }
        b.tap(); return true
    }

    func testStoreScreens() throws {
        let session = try SKTestSession(configurationFileNamed: "IdleFantasy")
        session.disableDialogs = true
        session.clearTransactions()
        app = XCUIApplication()
        app.launch()
        sleep(4); shot("s01-title")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        sleep(4); shot("s02-prologue")
        tap("Skip"); sleep(8); if tap("Collect", timeout: 3) { sleep(2) }; app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)).tap(); sleep(6); shot("s03-overworld"); dump("s03")
        tap("Heroes"); sleep(4); shot("s04-heroes")
        tap("Gear"); sleep(3); shot("s05-gear")
        tap("Map"); sleep(3); shot("s06-map")
        tap("World"); sleep(2)
        tap("Shop"); sleep(5); shot("s07-shop"); dump("s07")
        try? "\(session.allTransactions().count)".write(toFile: out + "/tx-before.txt", atomically: true, encoding: .utf8)
    }
}
