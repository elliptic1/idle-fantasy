import Capacitor
import UIKit

/// iOS twin of android/.../SharePlugin.java (JS name "IdleShare", see src/share.ts): the share sheet
/// with the picture of the world and the post's text and link. X is one of its targets.
@objc(SharePlugin)
public final class SharePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SharePlugin"
    public let jsName = "IdleShare"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "post", returnType: CAPPluginReturnPromise)]

    /// {text, url, image?: base64 PNG}. Resolves when the sheet closes, shared or cancelled.
    @objc func post(_ call: CAPPluginCall) {
        let message = "\(call.getString("text") ?? "") \(call.getString("url") ?? "")"
        let picture = call.getString("image")
            .flatMap { Data(base64Encoded: $0) }
            .flatMap { UIImage(data: $0) }
        DispatchQueue.main.async { [weak self] in
            guard let host = self?.bridge?.viewController, host.presentedViewController == nil else {
                call.reject("no view controller")
                return
            }
            var items: [Any] = []
            if let picture = picture { items.append(picture) }
            items.append(message)
            let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
            // iPad shows it as a popover and crashes without an anchor.
            if let popover = sheet.popoverPresentationController {
                popover.sourceView = host.view
                popover.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.midY, width: 1, height: 1)
                popover.permittedArrowDirections = []
            }
            sheet.completionWithItemsHandler = { _, completed, _, _ in
                call.resolve(["completed": completed])
            }
            host.present(sheet, animated: true)
        }
    }
}
