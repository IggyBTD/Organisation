// Organisation: a native shell around the web app, so it can use the Taptic Engine.
// New Xcode project (iOS App, SwiftUI). Delete ContentView.swift, then replace the
// contents of OrganisationApp.swift with this whole file and press Run.
import SwiftUI
import WebKit
import CoreHaptics

private let home = URL(string: "https://iggybtd.github.io/Organisation/")!
private let background = UIColor.black

@main
struct OrganisationApp: App {
    var body: some Scene {
        WindowGroup {
            WebView()
                .ignoresSafeArea()
                .background(Color(background))
                .preferredColorScheme(.dark)
        }
    }
}

final class Haptics {
    private var engine: CHHapticEngine?

    init() {
        guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return }
        engine = try? CHHapticEngine()
        engine?.isAutoShutdownEnabled = true
        engine?.resetHandler = { [weak self] in try? self?.engine?.start() }
        try? engine?.start()
    }

    private func tap(at time: TimeInterval, _ intensity: Float, _ sharpness: Float) -> CHHapticEvent {
        CHHapticEvent(eventType: .hapticTransient, parameters: [
            CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
            CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness)
        ], relativeTime: time)
    }

    private func buzz(_ duration: TimeInterval, _ intensity: Float, _ sharpness: Float) -> CHHapticEvent {
        CHHapticEvent(eventType: .hapticContinuous, parameters: [
            CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
            CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness)
        ], relativeTime: 0, duration: duration)
    }

    private func play(_ events: [CHHapticEvent], curves: [CHHapticParameterCurve] = []) {
        guard let engine else { return }
        do {
            try engine.start()
            let pattern = try CHHapticPattern(events: events, parameterCurves: curves)
            try engine.makePlayer(with: pattern).start(atTime: CHHapticTimeImmediate)
        } catch {
            print("Haptic failed: \(error)")
        }
    }

    // One crisp click, for each step of a scroll wheel.
    func tick() { play([tap(at: 0, 0.65, 0.85)]) }

    // Two quick taps; the web app sends a longer gap for buttons lower down.
    func double(gap: TimeInterval) { play([tap(at: 0, 0.7, 0.7), tap(at: gap, 0.95, 0.75)]) }

    // A buzz that grows while the number counts up.
    func rise(duration: TimeInterval) {
        guard duration > 0 else { return }
        let strength = CHHapticParameterCurve(parameterID: .hapticIntensityControl, controlPoints: [
            .init(relativeTime: 0, value: 0.15),
            .init(relativeTime: duration * 0.5, value: 0.45),
            .init(relativeTime: duration, value: 1.0)
        ], relativeTime: 0)
        let edge = CHHapticParameterCurve(parameterID: .hapticSharpnessControl, controlPoints: [
            .init(relativeTime: 0, value: -0.3),
            .init(relativeTime: duration, value: 0.4)
        ], relativeTime: 0)
        play([buzz(duration, 1.0, 0.4)], curves: [strength, edge])
    }

    // The final hit when the number lands.
    func thud() { play([tap(at: 0, 1.0, 0.35), buzz(0.1, 0.8, 0.1)]) }
}

struct WebView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(context.coordinator, name: "haptics")
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.isOpaque = false
        view.backgroundColor = background
        view.scrollView.backgroundColor = background
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.isScrollEnabled = false // the page scrolls itself
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        view.load(URLRequest(url: home))
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
        private let haptics = Haptics()
        private var triedCache = false

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            // Only listen to our own page.
            guard message.frameInfo.securityOrigin.host == home.host,
                  let body = message.body as? [String: Any],
                  let type = body["type"] as? String else { return }
            let gap = ((body["gap"] as? NSNumber)?.doubleValue ?? 60) / 1000
            let length = ((body["ms"] as? NSNumber)?.doubleValue ?? 0) / 1000
            switch type {
            case "tick": haptics.tick()
            case "double": haptics.double(gap: min(max(gap, 0.03), 0.2))
            case "rise": haptics.rise(duration: min(length, 5))
            case "thud": haptics.thud()
            case "export":
                if let text = body["text"] as? String { share(text, from: message.webView) }
            default: break
            }
        }

        private func share(_ text: String, from view: WKWebView?) {
            let file = FileManager.default.temporaryDirectory.appendingPathComponent("organisation-backup.json")
            guard (try? text.write(to: file, atomically: true, encoding: .utf8)) != nil,
                  let view, let top = view.window?.rootViewController else { return }
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = view
            top.present(sheet, animated: true)
        }

        // Stay on our own site.
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            decisionHandler(action.request.url?.host == home.host ? .allow : .cancel)
        }

        // No connection: fall back to the copy already on the phone, and if there is none, offer to try again.
        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            let problem = error as NSError
            guard problem.domain == NSURLErrorDomain, problem.code != NSURLErrorCancelled else { return }
            if triedCache { showRetry(in: webView); return }
            triedCache = true
            webView.load(URLRequest(url: home, cachePolicy: .returnCacheDataDontLoad))
        }

        // A page without its heading is one whose scripts did not arrive, which would look blank.
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            triedCache = false
            webView.evaluateJavaScript("document.querySelector('main h1') !== null") { [weak self, weak webView] result, _ in
                guard let self, let webView, (result as? Bool) != true else { return }
                self.showRetry(in: webView)
            }
        }

        // iOS stops the page to free memory while the app is in the background, which leaves it blank.
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            webView.load(URLRequest(url: home))
        }

        private func showRetry(in webView: WKWebView) {
            let page = """
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <body style="margin:0;height:100vh;display:flex;background:#000;color:#fff;font:-apple-system-body;text-align:center">
            <main style="margin:auto;padding:24px"><h1>No connection</h1><p>Organisation could not load.</p>
            <a href="\(home.absoluteString)?retry" style="display:inline-block;margin-top:12px;padding:16px 28px;border-radius:14px;background:#e6c96e;color:#000;font-weight:600;text-decoration:none">Try again</a></main>
            """
            webView.loadHTMLString(page, baseURL: home)
        }

        // The web app asks before replacing data with a backup.
        func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            ask(webView, message, ["Cancel", "Replace"]) { completionHandler($0 == 1) }
        }

        func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
            ask(webView, message, ["OK"]) { _ in completionHandler() }
        }

        private func ask(_ view: WKWebView, _ message: String, _ buttons: [String], done: @escaping (Int) -> Void) {
            guard let top = view.window?.rootViewController else { done(0); return }
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            for (index, title) in buttons.enumerated() {
                alert.addAction(UIAlertAction(title: title, style: .default) { _ in done(index) })
            }
            top.present(alert, animated: true)
        }
    }
}
