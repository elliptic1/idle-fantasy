import Foundation
import StoreKit
import Capacitor
import FirebaseAnalytics
import FirebaseCore

/// StoreKit 2 backend for the IdleBilling bridge. Mirrors the JS contract of the Android
/// BillingPlugin.java (src/iap/billing.ts is shared): connect, queryProducts, purchase,
/// getPurchases, finish, and a "purchasesUpdated" event. A purchase "token" is the StoreKit
/// transaction id, so the save's granted-token ledger works unchanged. iOS adds restorePurchases
/// (AppStore.sync) for the "Restore Purchases" button App Review requires.
@available(iOS 15.0, *)
public final class IdleStore {
    public static let shared = IdleStore()

    /// Every product the game sells, mirroring src/iap/catalog.ts (PRODUCTS + GEM_PRODUCTS) and
    /// IdleFantasy.storekit. All consumable except the Starter Bundle (non-consumable).
    /// tests/ios-port.test.ts keeps the three lists identical.
    public static let productIDs: [String] = [
        "com.tbse.idlefantasy.gold.sack",
        "com.tbse.idlefantasy.gold.chest",
        "com.tbse.idlefantasy.gold.vault",
        "com.tbse.idlefantasy.xp.scroll",
        "com.tbse.idlefantasy.xp.tome",
        "com.tbse.idlefantasy.xp.grimoire",
        "com.tbse.idlefantasy.timeskip.4h",
        "com.tbse.idlefantasy.bundle.starter",
        "com.tbse.idlefantasy.gems.80",
        "com.tbse.idlefantasy.gems.450",
        "com.tbse.idlefantasy.gems.1000",
        "com.tbse.idlefantasy.gems.2200",
        "com.tbse.idlefantasy.gems.6500",
        "com.tbse.idlefantasy.gems.14000",
    ]
    public static let nonConsumableIDs: Set<String> = ["com.tbse.idlefantasy.bundle.starter"]
    private var products: [String: Product] = [:]
    private var open: [String: Transaction] = [:]
    private var updates: Task<Void, Never>?
    public var onUpdate: (([[String: Any]], Bool, Bool, Int?) -> Void)?  // purchases, snapshot, canceled, error

    public func startListening() {
        guard updates == nil else { return }
        updates = Task.detached { [weak self] in
            for await result in Transaction.updates {
                guard let self else { return }
                if let p = await self.record(result) { self.onUpdate?([p], false, false, nil) }
            }
        }
    }

    public func load(ids: [String]) async throws -> [Product] {
        let list = try await Product.products(for: ids)
        for p in list { products[p.id] = p }
        return list
    }

    public static func describe(_ p: Product) -> [String: Any] {
        let micros = NSDecimalNumber(decimal: p.price * 1_000_000).int64Value
        return ["id": p.id, "title": p.displayName, "name": p.displayName, "description": p.description,
                "price": p.displayPrice, "priceMicros": micros, "currency": p.priceFormatStyle.currencyCode]
    }

    @MainActor private func record(_ result: VerificationResult<Transaction>) -> [String: Any]? {
        guard case .verified(let t) = result, t.revocationDate == nil else { return nil }
        let token = String(t.id)
        open[token] = t
        return Self.describe(t, acknowledged: false)
    }

    static func describe(_ t: Transaction, acknowledged: Bool) -> [String: Any] {
        return ["token": String(t.id), "orderId": String(t.originalID), "productIds": [t.productID],
                "state": "purchased", "acknowledged": acknowledged, "quantity": t.purchasedQuantity,
                "purchaseTime": Int64(t.purchaseDate.timeIntervalSince1970 * 1000)]
    }

    public enum Outcome { case purchased([String: Any]), pending([String: Any]), canceled, failed(Int) }

    public func purchase(id: String) async -> Outcome {
        do {
            let product: Product
            if let p = products[id] { product = p } else if let p = try await load(ids: [id]).first { product = p } else { return .failed(4) }
            switch try await product.purchase() {
            case .success(let v):
                guard let p = await record(v) else { return .failed(6) }
                return .purchased(p)
            case .pending:
                return .pending(["token": "pending-" + id, "orderId": NSNull(), "productIds": [id], "state": "pending",
                                 "acknowledged": false, "quantity": 1, "purchaseTime": Int64(Date().timeIntervalSince1970 * 1000)])
            case .userCancelled: return .canceled
            @unknown default: return .failed(6)
            }
        } catch { return .failed(6) }
    }

    /// Every transaction the game still has to grant/finish, plus finished non-consumables
    /// (reported as acknowledged so they show as owned without being granted twice).
    public func purchases() async -> [[String: Any]] {
        var out: [[String: Any]] = []
        var seen = Set<String>()
        for await r in Transaction.unfinished {
            if let p = await record(r), let tok = p["token"] as? String, seen.insert(tok).inserted { out.append(p) }
        }
        for await r in Transaction.currentEntitlements {
            guard case .verified(let t) = r, t.revocationDate == nil, t.productType == .nonConsumable else { continue }
            if seen.insert(String(t.id)).inserted { out.append(Self.describe(t, acknowledged: true)) }
        }
        return out
    }

    /// Restore Purchases: ask the App Store to resync this Apple ID's transactions (may show a
    /// sign-in sheet), then report them like getPurchases. If the sync fails or is cancelled, still
    /// report what StoreKit already has on this device (synced = false).
    public func restore() async -> (purchases: [[String: Any]], synced: Bool) {
        var synced = true
        do { try await AppStore.sync() } catch { synced = false }
        return (await purchases(), synced)
    }

    public func finish(token: String) async -> Bool {
        if let t = await MainActor.run(body: { open.removeValue(forKey: token) }) { await reportAndFinish(t); return true }
        for await r in Transaction.unfinished {
            if case .verified(let t) = r, String(t.id) == token { await reportAndFinish(t); return true }
        }
        return false
    }

    /// Revenue for GA4 (in_app_purchase): Firebase only sees StoreKit 1 purchases by itself, StoreKit 2
    /// ones must be handed over. Done right before finish, so once per granted transaction.
    private func reportAndFinish(_ t: Transaction) async {
        if FirebaseApp.app() != nil { Analytics.logTransaction(t) }
        await t.finish()
    }
}

@objc(IdleBillingPlugin)
public class IdleBillingPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "IdleBillingPlugin"
    public let jsName = "IdleBilling"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "connect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "queryProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getPurchases", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restorePurchases", returnType: CAPPluginReturnPromise),
    ]
    private let store = IdleStore.shared

    private func emit(_ purchases: [[String: Any]], canceled: Bool = false, error: Int? = nil) {
        var e: [String: Any] = ["purchases": purchases]
        if canceled { e["canceled"] = true }
        if let error { e["error"] = error }
        notifyListeners("purchasesUpdated", data: e)
    }

    @objc func connect(_ call: CAPPluginCall) {
        store.onUpdate = { [weak self] list, _, _, _ in self?.emit(list) }
        store.startListening()
        call.resolve(["available": AppStore.canMakePayments, "responseCode": 0])
    }

    @objc func queryProducts(_ call: CAPPluginCall) {
        var ids = call.getArray("ids", String.self) ?? []
        if ids.isEmpty { ids = IdleStore.productIDs }
        Task {
            do { call.resolve(["products": try await store.load(ids: ids).map(IdleStore.describe)]) }
            catch { call.reject("queryProducts failed: \(error.localizedDescription)") }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("missing id"); return }
        // Like Play's launchBillingFlow: resolve once the sheet is launched; the result arrives as an event.
        call.resolve(["launched": true, "responseCode": 0])
        Task {
            switch await store.purchase(id: id) {
            case .purchased(let p): emit([p])
            case .pending(let p): emit([p])
            case .canceled: emit([], canceled: true)
            case .failed(let code): emit([], error: code)
            }
        }
    }

    @objc func getPurchases(_ call: CAPPluginCall) {
        Task { call.resolve(["purchases": await store.purchases()]) }
    }

    @objc func restorePurchases(_ call: CAPPluginCall) {
        Task {
            let r = await store.restore()
            call.resolve(["purchases": r.purchases, "synced": r.synced])
        }
    }

    @objc func finish(_ call: CAPPluginCall) {
        guard let token = call.getString("token") else { call.reject("missing token"); return }
        Task { call.resolve(["ok": await store.finish(token: token), "responseCode": 0]) }
    }
}
