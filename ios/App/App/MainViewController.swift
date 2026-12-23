import UIKit
import Capacitor

/// Registers the app-local plugins (IdleBilling = StoreKit 2, IdleAnalytics = Firebase, IdleShare = share sheet) with the Capacitor bridge.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(IdleBillingPlugin())
        bridge?.registerPluginInstance(GameCenterPlugin())
        bridge?.registerPluginInstance(AnalyticsPlugin())
        bridge?.registerPluginInstance(SharePlugin())
    }
}
