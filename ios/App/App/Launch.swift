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

/// An earlier build kept a picture of the open note in Caches to show at the next start. It doesn't
/// any more (the page draws its first screen from a copy of the note's text, src/lib/first-screen.ts):
/// what that build left is deleted, so no picture of a note stays on disk.
enum OldLaunchPicture {
    static func remove() {
        let file = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("launch-cover.jpg")
        try? FileManager.default.removeItem(at: file)
        UserDefaults.standard.removeObject(forKey: "launchCover")
    }
}
