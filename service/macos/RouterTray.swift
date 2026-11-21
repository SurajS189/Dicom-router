import AppKit

final class RouterTray: NSObject, NSApplicationDelegate {
    private var statusItem: NSStatusItem?
    private let status = NSMenuItem(title: "Checking router status…", action: nil, keyEquivalent: "")
    private let restart = NSMenuItem(title: "Restart Router…", action: #selector(restartRouter), keyEquivalent: "")
    private let replace = NSMenuItem(title: "Replace Configuration…", action: #selector(replaceConfig), keyEquivalent: "")
    private var timer: Timer?
    private var busy = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        // AppKit needs a WindowServer connection before it can create status items.
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        statusItem = item
        item.button?.title = "Spark Router"
        let menu = NSMenu()
        menu.autoenablesItems = false
        for entry in [status, .separator(), restart, replace, .separator(),
                      NSMenuItem(title: "Quit Tray", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")] {
            if entry.action == #selector(NSApplication.terminate(_:)) { entry.target = NSApp }
            menu.addItem(entry)
        }
        restart.target = self
        replace.target = self
        item.menu = menu
        refresh()
        timer = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in
            self?.refresh()
        }
    }

    private func refresh() {
        guard !busy else { return }
        DispatchQueue.global().async {
            let (code, output) = Self.run("/bin/launchctl", ["print", "system/com.ixc.router"])
            let running = output.split(separator: "\n").contains { $0.trimmingCharacters(in: .whitespaces) == "state = running" }
            DispatchQueue.main.async {
                guard !self.busy else { return }
                self.status.title = code != 0 ? "Router service unavailable" : running ? "Router service running" : "Router service stopped"
            }
        }
    }

    @objc private func restartRouter() {
        maintenance("restart", file: nil)
    }

    @objc private func replaceConfig() {
        NSApp.activate(ignoringOtherApps: true)
        let picker = NSOpenPanel()
        picker.message = "Select the Spark Router configuration file"
        picker.canChooseDirectories = false
        guard picker.runModal() == .OK, let url = picker.url else { return }
        maintenance("replace", file: url.path)
    }

    private func maintenance(_ action: String, file: String?) {
        busy = true
        restart.isEnabled = false
        replace.isEnabled = false
        status.title = "Router maintenance in progress…"
        // Ask for administrator authorization only for maintenance. Pass the selected path as a quoted argument.
        let script = """
        on run argv
            set commandText to "/usr/local/ixc/ixc-router-control " & quoted form of item 1 of argv
            if (count of argv) is 2 then set commandText to commandText & " " & quoted form of item 2 of argv
            do shell script commandText with administrator privileges
        end run
        """
        DispatchQueue.global().async {
            let (code, output) = Self.run("/usr/bin/osascript", ["-e", script, "--", action] + (file.map { [$0] } ?? []))
            DispatchQueue.main.async {
                self.busy = false
                self.restart.isEnabled = true
                self.replace.isEnabled = true
                self.refresh()
                NSApp.activate(ignoringOtherApps: true)
                let alert = NSAlert()
                alert.messageText = code == 0 ? "Router maintenance complete" : "Router maintenance failed"
                if code != 0 { alert.informativeText = output }
                alert.runModal()
            }
        }
    }

    private static func run(_ executable: String, _ arguments: [String]) -> (Int32, String) {
        let process = Process()
        let pipe = Pipe()
        process.executableURL = URL(fileURLWithPath: executable)
        process.arguments = arguments
        process.standardOutput = pipe
        process.standardError = pipe
        do {
            try process.run()
            let data = pipe.fileHandleForReading.readDataToEndOfFile()
            process.waitUntilExit()
            return (process.terminationStatus, String(decoding: data, as: UTF8.self))
        } catch {
            return (1, error.localizedDescription)
        }
    }
}

let delegate = RouterTray()
NSApplication.shared.delegate = delegate
NSApplication.shared.setActivationPolicy(.accessory)
NSApplication.shared.run()
