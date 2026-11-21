import AppKit

final class RouterTray: NSObject, NSApplicationDelegate {
    private var statusItem: NSStatusItem?
    private let status = NSMenuItem(title: "Checking router status…", action: nil, keyEquivalent: "")
    private let restart = NSMenuItem(title: "Restart Router…", action: #selector(restartRouter), keyEquivalent: "")
    private let replace = NSMenuItem(title: "Replace Configuration…", action: #selector(replaceConfig), keyEquivalent: "")
    private var controlsWindow: NSWindow?
    private let controlsStatus = NSTextField(labelWithString: "Checking router status…")
    private var controlsButtons: [NSButton] = []
    private var timer: Timer?
    private var busy = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        // AppKit needs a WindowServer connection before it can create status items.
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        statusItem = item
        item.autosaveName = "SparkRouter"
        item.isVisible = true
        if let imageURL = Bundle.main.url(forResource: "SparkOrange", withExtension: "png"),
           let image = NSImage(contentsOf: imageURL) {
            // Preserve the Spark brand color when AppKit draws the menu bar item.
            image.isTemplate = false
            image.size = NSSize(width: 20, height: 20)
            item.button?.image = image
        } else {
            item.button?.image = NSImage(systemSymbolName: "bolt.fill", accessibilityDescription: "Spark Router")
        }
        item.button?.toolTip = "Spark Router"
        item.button?.setAccessibilityLabel("Spark Router")
        let menu = NSMenu()
        menu.autoenablesItems = false
        let controls = NSMenuItem(title: "Open Spark Router…", action: #selector(showControls), keyEquivalent: "")
        controls.target = self
        for entry in [status, .separator(), restart, replace, controls, .separator(),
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
        if !CommandLine.arguments.contains("--login") {
            showControls()
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showControls()
        return false
    }

    @objc private func showControls() {
        if controlsWindow == nil {
            let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 330, height: 145),
                                  styleMask: [.titled, .closable], backing: .buffered, defer: false)
            window.title = "Spark Router"
            window.isReleasedWhenClosed = false

            let restartButton = NSButton(title: "Restart Router…", target: self, action: #selector(restartRouter))
            let replaceButton = NSButton(title: "Replace Configuration…", target: self, action: #selector(replaceConfig))
            controlsButtons = [restartButton, replaceButton]
            controlsButtons.forEach { $0.isEnabled = !busy }
            controlsStatus.stringValue = status.title

            let stack = NSStackView(views: [controlsStatus, restartButton, replaceButton])
            stack.orientation = .vertical
            stack.spacing = 10
            stack.translatesAutoresizingMaskIntoConstraints = false
            if let content = window.contentView {
                content.addSubview(stack)
                NSLayoutConstraint.activate([
                    stack.centerXAnchor.constraint(equalTo: content.centerXAnchor),
                    stack.centerYAnchor.constraint(equalTo: content.centerYAnchor)
                ])
            }
            window.center()
            controlsWindow = window
        }
        NSApp.activate(ignoringOtherApps: true)
        controlsWindow?.makeKeyAndOrderFront(nil)
    }

    private func updateStatus(_ text: String) {
        status.title = text
        controlsStatus.stringValue = text
    }

    private func refresh() {
        guard !busy else { return }
        DispatchQueue.global().async {
            let (code, output) = Self.run("/bin/launchctl", ["print", "system/com.ixc.router"])
            let running = output.split(separator: "\n").contains { $0.trimmingCharacters(in: .whitespaces) == "state = running" }
            DispatchQueue.main.async {
                guard !self.busy else { return }
                self.updateStatus(code != 0 ? "Router service unavailable" : running ? "Router service running" : "Router service stopped")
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
        controlsButtons.forEach { $0.isEnabled = false }
        updateStatus("Router maintenance in progress…")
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
                self.controlsButtons.forEach { $0.isEnabled = true }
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
