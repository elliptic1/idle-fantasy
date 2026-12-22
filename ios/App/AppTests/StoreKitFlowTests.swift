import XCTest
import WebKit
import StoreKit
import StoreKitTest

/// End-to-end purchase flow inside the real app: the web game's shop -> IdleBilling (StoreKit 2)
/// -> a local StoreKit test session -> purchasesUpdated -> grant + finish. Writes marker files so a
/// host script can take full-screen simulator screenshots at each step.
@MainActor
final class StoreKitFlowTests: XCTestCase {
    let out = ProcessInfo.processInfo.environment["SHOT_DIR"] ?? "/Users/todd/workspace/ios-port-logs/shots"
    var log: [String] = []

    func note(_ s: String) { log.append(s); try? log.joined(separator: "\n").write(toFile: out + "/storekit-flow.log", atomically: true, encoding: .utf8) }
    func mark(_ name: String) async {
        try? name.write(toFile: out + "/MARK", atomically: true, encoding: .utf8)
        try? await Task.sleep(nanoseconds: 4_000_000_000)
    }
    func webView() -> WKWebView? {
        func find(_ v: UIView) -> WKWebView? { if let w = v as? WKWebView { return w }; for s in v.subviews { if let w = find(s) { return w } }; return nil }
        for sc in UIApplication.shared.connectedScenes { if let ws = sc as? UIWindowScene { for w in ws.windows { if let x = find(w) { return x } } } }
        return nil
    }
    func js(_ code: String) async -> String {
        guard let wv = webView() else { return "no-webview" }
        do { let r = try await wv.evaluateJavaScript("String((function(){ " + code + " })())"); return (r as? String) ?? "nil" }
        catch { return "err: \(error)" }
    }
    func wait(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1e9)) }
    let clickBy = "const f = (pred) => [...document.querySelectorAll('button')].find(pred);"

    func testShopPurchaseFlow() async throws {
        let session = try SKTestSession(configurationFileNamed: "IdleFantasy")
        session.disableDialogs = true
        session.clearTransactions()
        // StoreKit products directly through the plugin's store layer.
        // Mirrors src/iap/catalog.ts: id -> (USD price, non-consumable?).
        let expected: [String: (String, Bool)] = [
            "com.tbse.idlefantasy.gold.sack": ("0.99", false), "com.tbse.idlefantasy.gold.chest": ("2.99", false),
            "com.tbse.idlefantasy.gold.vault": ("4.99", false), "com.tbse.idlefantasy.xp.scroll": ("0.99", false),
            "com.tbse.idlefantasy.xp.tome": ("2.99", false), "com.tbse.idlefantasy.xp.grimoire": ("4.99", false),
            "com.tbse.idlefantasy.timeskip.4h": ("2.99", false), "com.tbse.idlefantasy.bundle.starter": ("4.99", true),
            "com.tbse.idlefantasy.gems.80": ("0.99", false), "com.tbse.idlefantasy.gems.450": ("4.99", false),
            "com.tbse.idlefantasy.gems.1000": ("9.99", false), "com.tbse.idlefantasy.gems.2200": ("19.99", false),
        ]
        let prods = try await Product.products(for: Array(expected.keys))
        note("products=\(prods.count) " + prods.sorted { $0.id < $1.id }.map { "\($0.id)=\($0.displayPrice)" }.joined(separator: " "))
        XCTAssertEqual(prods.count, 12)
        for p in prods {
            guard let e = expected[p.id] else { XCTFail("unexpected \(p.id)"); continue }
            XCTAssertEqual(p.price, Decimal(string: e.0), p.id)
            XCTAssertEqual(p.type, e.1 ? .nonConsumable : .consumable, p.id)
        }

        // Reload the game so its shop connects under the test session.
        for _ in 0..<20 { if webView() != nil { break }; await wait(1) }
        webView()?.reload()
        await wait(10)
        note("title? " + (await js("return document.body.innerText.slice(0,80).replace(/\\n/g,' ')")))
        // Dismiss the title screen / prologue if shown.
        _ = await js("const el = document.elementFromPoint(innerWidth/2, innerHeight/2); ['pointerdown','pointerup','click'].forEach(t => el && el.dispatchEvent(new PointerEvent(t, {bubbles:true, clientX: innerWidth/2, clientY: innerHeight/2}))); return 1")
        await wait(3)
        _ = await js(clickBy + " const b = f(b => /^Skip/.test(b.textContent.trim())); if (b) b.click(); return !!b")
        await wait(5)
        let goldBefore = await js("return document.querySelector('#pool-gold, .pool-gold')?.textContent ?? [...document.querySelectorAll('*')].find(e => e.children.length===0 && /gold/i.test(e.textContent))?.parentElement?.textContent")
        note("gold before: " + goldBefore)
        note("open shop: " + (await js(clickBy + " const b = f(b => b.textContent.trim()==='Shop' || b.getAttribute('aria-label')==='Shop'); if (b) b.click(); return !!b")))
        await wait(3)
        let buttons = await js("return [...document.querySelectorAll('button.shop-buy')].map(b => b.textContent.trim() + (b.disabled ? '(disabled)' : '')).join(' | ')")
        note("shop buttons: " + buttons)
        await mark("s08-shop-prices")

        // Buy the Gold Sack (consumable).
        note("buy sack: " + (await js(clickBy + " const b = f(b => (b.getAttribute('aria-label')||'').startsWith('Gold Sack,')); if (b) b.click(); return b ? b.getAttribute('aria-label') : 'none'")))
        await wait(8)
        note("after sack: " + (await js("return [...document.querySelectorAll('.notice, [class*=notice]')].map(n => n.textContent.trim()).join(' / ').slice(0,300)")))
        await mark("s09-purchase-granted")
        let iap1 = await js("return localStorage.length + ' keys; ' + Object.keys(localStorage).join(',')")
        note("storage: " + iap1)

        // Buy the Starter Bundle (non-consumable) and check it shows as Owned.
        _ = await js(clickBy + " const b = f(b => b.textContent.trim()==='Shop' || b.getAttribute('aria-label')==='Shop'); if (b) b.click(); return 1")
        await wait(3)
        note("buy starter: " + (await js(clickBy + " const b = f(b => (b.getAttribute('aria-label')||'').startsWith('Starter Bundle,')); if (b) b.click(); return b ? b.getAttribute('aria-label') : 'none'")))
        await wait(8)
        _ = await js(clickBy + " const b = f(b => b.textContent.trim()==='Shop' || b.getAttribute('aria-label')==='Shop'); if (b) b.click(); return 1")
        await wait(3)
        let after = await js("return [...document.querySelectorAll('button.shop-buy')].map(b => b.textContent.trim()).join(' | ')")
        note("shop buttons after: " + after)
        XCTAssertTrue(after.contains("Owned"), "starter bundle should be Owned")
        await mark("s10-starter-owned")

        // iOS-only "Restore Purchases" (AppStore.sync + currentEntitlements): the bundle is reported as owned.
        note("restore: " + (await js(clickBy + " const b = f(b => b.textContent.trim()==='Restore Purchases'); if (b) b.click(); return !!b")))
        // Messages queue behind each other, so give the restore one time to come up.
        var restored = ""
        for _ in 0..<15 where !restored.contains("up to date: Starter Bundle") {
            await wait(2)
            restored = await js("return [...document.querySelectorAll('.notice, [class*=notice]')].map(n => n.textContent.trim()).join(' / ').slice(0,300)")
        }
        note("after restore: " + restored)
        XCTAssertTrue(restored.contains("up to date: Starter Bundle"), "restore should report the Starter Bundle")
        await mark("s11-restore")

        // StoreKit side: both transactions exist and nothing is left unfinished.
        note("session transactions: \(session.allTransactions().map { "\($0.productIdentifier)" }.joined(separator: ","))")
        var unfinished = 0
        for await _ in Transaction.unfinished { unfinished += 1 }
        note("unfinished=\(unfinished)")
        XCTAssertEqual(unfinished, 0)
        var ent: [String] = []
        for await r in Transaction.currentEntitlements { if case .verified(let t) = r { ent.append(t.productID) } }
        note("entitlements=\(ent)")
        XCTAssertTrue(ent.contains("com.tbse.idlefantasy.bundle.starter"))
        try? "DONE".write(toFile: out + "/MARK", atomically: true, encoding: .utf8)
    }
}
