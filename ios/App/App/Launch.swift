import UIKit
import WebKit

/// When each step of a start happened, in milliseconds after the process began, written to the log
/// as `PWT <step> <ms>`. Only with PW_LAUNCH_TIMES in the environment (from the Simulator:
/// `SIMCTL_CHILD_PW_LAUNCH_TIMES=1 xcrun simctl launch --console-pty …`); otherwise it does nothing.
enum LaunchClock {
    static let on = ProcessInfo.processInfo.environment["PW_LAUNCH_TIMES"] != nil

    /// When the system started the process, which is before any of the app's code ran.
    static let began: Date = {
        var info = kinfo_proc()
        var size = MemoryLayout<kinfo_proc>.stride
        var name = [CTL_KERN, KERN_PROC, KERN_PROC_PID, getpid()]
        guard sysctl(&name, 4, &info, &size, nil, 0) == 0 else { return Date() }
        let at = info.kp_proc.p_starttime
        return Date(timeIntervalSince1970: Double(at.tv_sec) + Double(at.tv_usec) / 1_000_000)
    }()

    /// `at`: when it happened, for a step the page timed itself (a worker's); now, when left out.
    static func mark(_ step: String, at: Date? = nil) {
        guard on else { return }
        let at = at ?? Date()
        NSLog("PWT %@ %d wall=%lld", step, Int(at.timeIntervalSince(began) * 1000), Int64(at.timeIntervalSince1970 * 1000))
    }
}

/// A picture of the app as it was left, shown over the web view at the next cold start until the
/// page has drawn the same screen itself. The page takes about a second to get there (WebKit has to
/// start, then the app's code runs and the database opens); with the picture, the app looks open
/// as soon as the launch screen goes.
///
/// It is only kept when a cold start will draw the same thing: the page says so
/// (`__pwLaunchState`, src/lib/launch.ts: an open note, no sheet or dialog over it). And only shown
/// when nothing it depends on has changed since: the app's build, the screen's size, and Light or
/// Dark. It takes no touches, and goes after a few seconds whatever happens.
final class LaunchCover {
    private static let file = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("launch-cover.jpg")
    private static let key = "launchCover"
    /// A picture older than this isn't shown.
    private static let keptFor: TimeInterval = 7 * 24 * 3600
    /// The longest the picture stays up when the page never says it has drawn.
    private static let longest: TimeInterval = 4

    private weak var view: UIImageView?

    /// What a picture depends on, besides what the page shows.
    private static func state() -> [String: String] {
        let build = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? ""
        // The web app's files change without the build number in development: their date tells them apart.
        let page = Bundle.main.url(forResource: "public/index", withExtension: "html")
        let date = (try? page?.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate)?.timeIntervalSince1970 ?? 0
        // The screen's, not the view's: at a start the picture goes up before the view is in a window.
        let screen = UIScreen.main
        return [
            "build": "\(build)/\(Int(date))",
            "size": "\(Int(screen.bounds.width))x\(Int(screen.bounds.height))@\(Int(screen.scale))",
            "dark": screen.traitCollection.userInterfaceStyle == .dark ? "1" : "0",
        ]
    }

    /// Puts the kept picture over `webView`, if there is one that still fits.
    init?(over webView: UIView) {
        guard let kept = UserDefaults.standard.dictionary(forKey: Self.key),
              let state = kept["state"] as? [String: String], state == Self.state(),
              let at = kept["at"] as? Double, Date().timeIntervalSince1970 - at < Self.keptFor,
              FileManager.default.fileExists(atPath: Self.file.path)
        else { return nil }
        let picture = UIImageView()
        // Read and decoded off the main thread, which is busy starting the app: it is in well before
        // the window's first frame.
        DispatchQueue.global(qos: .userInitiated).async {
            guard let image = UIImage(contentsOfFile: Self.file.path) else { return }
            let ready = image.preparingForDisplay() ?? image
            DispatchQueue.main.async {
                picture.image = ready
                LaunchClock.mark("coverReady")
            }
        }
        picture.translatesAutoresizingMaskIntoConstraints = false
        picture.isUserInteractionEnabled = false
        picture.accessibilityElementsHidden = true
        webView.addSubview(picture)
        NSLayoutConstraint.activate([
            picture.topAnchor.constraint(equalTo: webView.topAnchor), picture.bottomAnchor.constraint(equalTo: webView.bottomAnchor),
            picture.leadingAnchor.constraint(equalTo: webView.leadingAnchor), picture.trailingAnchor.constraint(equalTo: webView.trailingAnchor),
        ])
        view = picture
        LaunchClock.mark("coverShown")
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.longest) { [weak self] in self?.lift() }
    }

    /// Fades the picture out: the page under it has drawn.
    func lift() {
        guard let picture = view else { return }
        view = nil
        LaunchClock.mark("coverLifted")
        UIView.animate(withDuration: 0.12, animations: { picture.alpha = 0 }, completion: { _ in picture.removeFromSuperview() })
    }

    /// Keeps a picture of `webView` as it is now, for the next start.
    static func keep(_ webView: WKWebView) {
        // Only a web view that fills the screen: its picture is shown full screen.
        guard webView.bounds.size == UIScreen.main.bounds.size else { return drop() }
        let state = state()
        webView.takeSnapshot(with: nil) { image, _ in
            guard let image else { return drop() }
            DispatchQueue.global(qos: .utility).async {
                guard let data = image.jpegData(compressionQuality: 0.9),
                      (try? data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])) != nil
                else { return drop() }
                UserDefaults.standard.set(["state": state, "at": Date().timeIntervalSince1970], forKey: key)
            }
        }
    }

    /// Forgets the picture: the next start wouldn't draw what it shows.
    static func drop() {
        UserDefaults.standard.removeObject(forKey: key)
        try? FileManager.default.removeItem(at: file)
    }
}
