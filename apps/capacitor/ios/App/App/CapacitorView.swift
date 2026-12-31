import AuthenticationServices
import Capacitor
import Network
import SwiftUI
import UIKit
import WebKit

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        FamilyViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

final class FamilyViewController: CAPBridgeViewController {
    private let monitor = NWPathMonitor()
    private var offline = false

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(FamilyShellPlugin())
        webView?.allowsBackForwardNavigationGestures = true
        // Capacitor's errorPath also fires on cancelled navigations, so watch connectivity instead.
        monitor.pathUpdateHandler = { [weak self] path in
            DispatchQueue.main.async { self?.update(online: path.status == .satisfied) }
        }
        monitor.start(queue: .global(qos: .utility))
    }

    private func update(online: Bool) {
        guard let config = bridge?.config, let webView = webView else { return }
        if !online && !offline && (webView.url == nil || webView.isLoading || webView.backForwardList.currentItem == nil) {
            offline = true
            webView.load(URLRequest(url: config.localURL.appendingPathComponent("offline.html")))
        } else if online && offline {
            offline = false
            webView.load(URLRequest(url: config.appStartServerURL))
        }
    }

    deinit { monitor.cancel() }
}

/// The only native calls the website can make, besides push notifications.
@objc(FamilyShellPlugin)
public class FamilyShellPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "FamilyShellPlugin"
    public let jsName = "FamilyShell"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "info", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "authenticate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openExternal", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareFile", returnType: CAPPluginReturnPromise)
    ]

    private static let scheme = "life.familyis.app"
    private static let callbackPath = "/mobile/auth/callback"
    private var session: ASWebAuthenticationSession?

    override public func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(opened(_:)), name: .capacitorOpenURL, object: nil)
    }

    private func sameOrigin(_ url: URL) -> Bool {
        guard let server = bridge?.config.serverURL else { return false }
        return url.scheme == server.scheme && url.host == server.host && url.port == server.port
    }

    @objc private func opened(_ notification: Notification) {
        guard let object = notification.object as? [String: Any], let url = object["url"] as? URL,
              url.scheme == Self.scheme, url.host == "auth" else { return }
        notifyListeners("authCallback", data: ["url": url.absoluteString], retainUntilConsumed: true)
    }

    @objc func info(_ call: CAPPluginCall) {
        var verified = false
        if #available(iOS 17.4, *) {
            verified = getConfig().getBoolean("verifiedLinks", false)
        }
        call.resolve(["verifiedLinks": verified])
    }

    @objc func authenticate(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw), sameOrigin(url), url.path == "/oauth/mobile" else {
            call.reject("Invalid sign-in address")
            return
        }
        let https = call.getString("redirectUri")?.hasPrefix("https:") == true
        DispatchQueue.main.async {
            let done: ASWebAuthenticationSession.CompletionHandler = { [weak self] callback, error in
                self?.session = nil
                if let callback = callback {
                    call.resolve(["url": callback.absoluteString])
                } else if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
                    call.resolve(["cancelled": true])
                } else {
                    call.reject("Sign-in could not start")
                }
            }
            let session: ASWebAuthenticationSession
            if #available(iOS 17.4, *), https, let host = url.host {
                session = ASWebAuthenticationSession(url: url, callback: .https(host: host, path: Self.callbackPath), completionHandler: done)
            } else {
                session = ASWebAuthenticationSession(url: url, callbackURLScheme: Self.scheme, completionHandler: done)
            }
            session.presentationContextProvider = self
            self.session = session
            if !session.start() {
                self.session = nil
                call.reject("Sign-in could not start")
            }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    @objc func openExternal(_ call: CAPPluginCall) {
        guard let path = call.getString("path"), path.hasPrefix("/"), !path.hasPrefix("//"),
              let server = bridge?.config.serverURL, let url = URL(string: path, relativeTo: server)?.absoluteURL,
              sameOrigin(url) else {
            call.reject("Invalid path")
            return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url)
            call.resolve()
        }
    }

    @objc func shareFile(_ call: CAPPluginCall) {
        guard let encoded = call.getString("data"), let data = Data(base64Encoded: encoded) else {
            call.reject("The file could not be shared")
            return
        }
        var name = ((call.getString("filename") ?? "download") as NSString).lastPathComponent
        if name.isEmpty || name.hasPrefix(".") || name == "/" { name = "download" }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("shared", isDirectory: true)
        let file = dir.appendingPathComponent(name)
        do {
            try? FileManager.default.removeItem(at: dir)
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            try data.write(to: file, options: .completeFileProtection)
        } catch {
            call.reject("The file could not be shared")
            return
        }
        DispatchQueue.main.async {
            guard let controller = self.bridge?.viewController else {
                call.reject("The file could not be shared")
                return
            }
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = controller.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: controller.view.bounds.midX, y: controller.view.bounds.midY, width: 0, height: 0)
            sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: dir) }
            controller.present(sheet, animated: true)
            call.resolve()
        }
    }
}
