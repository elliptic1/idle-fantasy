import Capacitor
import FirebaseAnalytics
import FirebaseCore

#if canImport(UIKit)
import UIKit
#endif

/// iOS twin of android/.../AnalyticsPlugin.java: bridge from src/analytics (JS name "IdleAnalytics") to
/// Firebase Analytics. Params are already validated and trimmed to GA4 limits in TypeScript. No user id,
/// no IDFA (FirebaseAnalyticsIdentitySupport is not linked), ad signals off in Info.plist.
/// Debug builds are deactivated (Info.plist FIREBASE_ANALYTICS_COLLECTION_DEACTIVATED) so simulator and
/// Xcode runs never mix into the production stream. Simulator / XCTest also force collection off in
/// Release so automated UI tests cannot inflate GA4 activeUsers.
@objc(AnalyticsPlugin)
public final class AnalyticsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AnalyticsPlugin"
    public let jsName = "IdleAnalytics"
    public let pluginMethods: [CAPPluginMethod] = ["info", "logEvent", "setUserProperty", "setEnabled"]
        .compactMap { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    private var available: Bool { FirebaseApp.app() != nil }
    /// "YES" (Debug) / "NO" (Release) from the IF_ANALYTICS_DEACTIVATED build setting.
    private let deactivated = (Bundle.main.object(forInfoDictionaryKey: "FIREBASE_ANALYTICS_COLLECTION_DEACTIVATED") as? NSString)?.boolValue ?? false
    #if DEBUG
    private let debug = true
    #else
    private let debug = false
    #endif
    private let testEnvironmentReason: String = AnalyticsPlugin.detectTestEnvironment()

    @objc func info(_ call: CAPPluginCall) {
        call.resolve([
            "available": available,
            "debug": debug,
            "deactivated": deactivated,
            "testEnvironment": !testEnvironmentReason.isEmpty,
            "testEnvironmentReason": testEnvironmentReason,
        ])
    }

    @objc func logEvent(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.isEmpty else { return call.reject("name required") }
        if available && testEnvironmentReason.isEmpty {
            let params = Self.clean(call.getObject("params") ?? [:])
            Analytics.logEvent(name, parameters: params)
            if debug { CAPLog.print("[IdleAnalytics] logEvent \(name) \(params)") }
        } else if debug && !testEnvironmentReason.isEmpty {
            CAPLog.print("[IdleAnalytics] logEvent suppressed (\(testEnvironmentReason)) \(name)")
        }
        call.resolve()
    }

    @objc func setUserProperty(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.isEmpty else { return call.reject("name required") }
        if available && testEnvironmentReason.isEmpty {
            Analytics.setUserProperty(call.getString("value"), forName: name)
        }
        call.resolve()
    }

    @objc func setEnabled(_ call: CAPPluginCall) {
        if available {
            let on = (call.getBool("enabled") ?? true) && testEnvironmentReason.isEmpty
            Analytics.setAnalyticsCollectionEnabled(on)
        }
        call.resolve()
    }

    /// Simulator and XCTest hosts — full suppression (not a `traffic_type` tag).
    static func detectTestEnvironment() -> String {
        #if targetEnvironment(simulator)
        return "simulator"
        #else
        if NSClassFromString("XCTestCase") != nil { return "xctest" }
        return ""
        #endif
    }

    /// Call from AppDelegate right after FirebaseApp.configure() so automatic events stay muted.
    static func suppressAnalyticsIfTestEnvironment() {
        let reason = detectTestEnvironment()
        guard !reason.isEmpty, FirebaseApp.app() != nil else { return }
        Analytics.setAnalyticsCollectionEnabled(false)
        CAPLog.print("[IdleAnalytics] test environment (\(reason)): analytics collection disabled")
    }

    /// Same conversion as the Android Bundle: strings, whole numbers as Int, other numbers as Double,
    /// booleans as "true"/"false", and `items` as an array of dictionaries.
    private static func clean(_ o: JSObject) -> [String: Any] {
        var out: [String: Any] = [:]
        for (k, v) in o {
            switch v {
            case let s as String: out[k] = s
            case let n as NSNumber where CFGetTypeID(n) == CFBooleanGetTypeID():
                out[k] = n.boolValue ? "true" : "false"   // `as? Bool` would also match 0/1 numbers
            case let n as NSNumber:
                let d = n.doubleValue
                out[k] = (d == d.rounded() && abs(d) < 9.0e15) ? Int(d) : d
            case let arr as JSArray where k == AnalyticsParameterItems:
                out[k] = arr.compactMap { ($0 as? JSObject).map(clean) }
            default: break
            }
        }
        return out
    }
}
