import AppKit

final class RouterTray: NSObject, NSApplicationDelegate {
    private var statusItem: NSStatusItem?
    private let status = NSMenuItem(title: "Checking router status…", action: nil, keyEquivalent: "")
    private let start = NSMenuItem(title: "Start Router", action: #selector(startRouter), keyEquivalent: "")
    private let stop = NSMenuItem(title: "Stop Router…", action: #selector(stopRouter), keyEquivalent: "")
    private let restart = NSMenuItem(title: "Restart Router…", action: #selector(restartRouter), keyEquivalent: "")
    private let replace = NSMenuItem(title: "Replace Configuration…", action: #selector(replaceConfig), keyEquivalent: "")
    private var controlsWindow: NSWindow?
    private let controlsStatus = NSTextField(labelWithString: "Checking router status…")
    private let updateNotice = NSTextField(labelWithString: "")
    private var controlsButtons: [NSButton] = []
    private var timer: Timer?
    private var busy = false
    private var routerLoaded = false
    private var routerRunning = false
    private var checkerLoaded = false
    private var checkerRunning = false
    private var servicesInstalled = false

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
        for entry in [status, .separator(), start, stop, restart, replace, controls, .separator(),
                      NSMenuItem(title: "Quit Tray", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")] {
            if entry.action == #selector(NSApplication.terminate(_:)) { entry.target = NSApp }
            menu.addItem(entry)
        }
        for command in [start, stop, restart, replace] {
            command.target = self
        }
        updateActions()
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
            let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 360, height: 320),
                                  styleMask: [.titled, .closable], backing: .buffered, defer: false)
            window.title = "Spark Router"
            window.isReleasedWhenClosed = false

            let startButton = NSButton(title: "Start Router", target: self, action: #selector(startRouter))
            let stopButton = NSButton(title: "Stop Router…", target: self, action: #selector(stopRouter))
            let restartButton = NSButton(title: "Restart Router…", target: self, action: #selector(restartRouter))
            let replaceButton = NSButton(title: "Replace Configuration…", target: self, action: #selector(replaceConfig))
            controlsButtons = [startButton, stopButton, restartButton, replaceButton]
            updateActions()
            controlsStatus.stringValue = status.title

            updateNotice.isHidden = updateNotice.stringValue.isEmpty
            let stack = NSStackView(views: [
                controlsStatus, updateNotice, startButton, stopButton, restartButton, replaceButton,
                NSButton(title: "Manage Modalities…", target: self, action: #selector(openModalities)),
                NSButton(title: "Check Cloud Connectivity…", target: self, action: #selector(checkCloud)),
                NSButton(title: "Router Updates…", target: self, action: #selector(showUpdates))
            ])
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

    private func updateActions() {
        let available = servicesInstalled && !busy
        start.isEnabled = available && (!routerRunning || !checkerRunning)
        stop.isEnabled = available && (routerLoaded || checkerLoaded)
        // Restart and Replace must stay available while the router is down: a bad configuration
        // is exactly what stops it, and Replace is how an operator recovers.
        restart.isEnabled = available
        replace.isEnabled = available
        for (button, menuItem) in zip(controlsButtons, [start, stop, restart, replace]) {
            button.isEnabled = menuItem.isEnabled
        }
    }

    private static func serviceState(_ label: String) -> (loaded: Bool, running: Bool) {
        let (code, output) = run("/bin/launchctl", ["print", "system/\(label)"])
        let running = output.split(separator: "\n").contains {
            $0.trimmingCharacters(in: .whitespaces) == "state = running"
        }
        return (code == 0, code == 0 && running)
    }

    private static func startupUpdateNotice() -> String? {
        let directory = URL(fileURLWithPath: "/usr/local/ixc", isDirectory: true)
        guard let data = try? Data(contentsOf: directory.appendingPathComponent("update-status/startup.json")),
              let result = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let checkedAt = result["checkedAt"] as? Double,
              let available = result["available"] as? String,
              available.range(of: #"^[0-9]+\.[0-9]+\.[0-9]+$"#, options: .regularExpression) != nil else { return nil }
        let age = Date().timeIntervalSince1970 - checkedAt / 1000
        let current = (try? String(contentsOf: directory.appendingPathComponent("version.txt"), encoding: .utf8))?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? "1.0.0"
        guard result["current"] as? String == current, age >= 0, age < 86400 else { return nil }
        return "Update available: Spark Router \(available)"
    }

    private func refresh() {
        guard !busy else { return }
        DispatchQueue.global().async {
            let labels = ["com.ixc.router", "com.ixc.router.health"]
            let installed = labels.allSatisfy {
                FileManager.default.fileExists(atPath: "/Library/LaunchDaemons/\($0).plist")
            }
            let routerState = Self.serviceState(labels[0])
            let checkerState = Self.serviceState(labels[1])
            let notice = Self.startupUpdateNotice()
            DispatchQueue.main.async {
                guard !self.busy else { return }
                self.servicesInstalled = installed
                self.routerLoaded = routerState.loaded
                self.routerRunning = routerState.running
                self.checkerLoaded = checkerState.loaded
                self.checkerRunning = checkerState.running
                self.updateStatus(!installed ? "Router service unavailable" :
                                  routerState.running ? "Router service running" : "Router service stopped")
                self.updateNotice.stringValue = notice ?? ""
                self.updateNotice.isHidden = notice == nil
                self.updateActions()
            }
        }
    }

    @objc private func startRouter() {
        maintenance("start", file: nil)
    }

    @objc private func stopRouter() {
        NSApp.activate(ignoringOtherApps: true)
        let alert = NSAlert()
        alert.messageText = "Stop Spark Router?"
        alert.informativeText = "The router will stay offline until you start it or this computer reboots."
        alert.alertStyle = .warning
        alert.addButton(withTitle: "Cancel")
        alert.addButton(withTitle: "Stop Router")
        guard alert.runModal() == .alertSecondButtonReturn else { return }
        maintenance("stop", file: nil)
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

    private func report(_ title: String, _ output: String) {
        NSApp.activate(ignoringOtherApps: true)
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = output
        alert.runModal()
    }

    @objc private func openModalities() {
        invoke("modalities") { code, output in
            guard code == 0, let editor = ModalityEditor(snapshot: output, test: { id in
                self.invoke("echo", argument: id) { code, output in
                    self.report(code == 0 ? "DICOM Connectivity" : "Connectivity Check Failed", output)
                }
            }) else {
                self.report("Could Not Open Modalities", output)
                return
            }
            if let payload = editor.edit() {
                self.maintenance("save-modalities", file: payload)
            }
        }
    }

    @objc private func checkCloud() {
        invoke("cloud") { code, output in
            self.report(code == 0 ? "Cloud Connectivity" : "Connectivity Check Failed", output)
        }
    }

    @objc private func showUpdates() {
        invoke("check-update") { code, output in
            let alert = NSAlert()
            alert.messageText = "Router Updates"
            alert.informativeText = output
            alert.addButton(withTitle: "Close")
            if code == 0 && output.contains(" is available.") { alert.addButton(withTitle: "Install Update…") }
            alert.addButton(withTitle: "Last Result")
            let answer = alert.runModal()
            if code == 0 && output.contains(" is available.") && answer == .alertSecondButtonReturn {
                self.maintenance("install-update", file: nil)
            } else if answer != .alertFirstButtonReturn {
                self.invoke("update-status") { _, output in self.report("Last Update Result", output) }
            }
        }
    }

    private func maintenance(_ action: String, file: String?) {
        invoke(action, argument: file) { code, output in
            self.report(code == 0 ? "Router Maintenance" : "Router Maintenance Failed",
                        output.isEmpty && code == 0 ? "Completed successfully." : output)
        }
    }

    private func invoke(_ action: String, argument: String? = nil, completion: @escaping (Int32, String) -> Void) {
        guard !busy else { return }
        busy = true
        updateActions()
        updateStatus("Router maintenance in progress…")
        NSApp.activate(ignoringOtherApps: true)
        // Ask for administrator authorization only for maintenance. Pass data as quoted arguments.
        let script = """
        on run argv
            set commandText to "/usr/local/ixc/ixc-router-control " & quoted form of item 1 of argv
            if (count of argv) is 2 then set commandText to commandText & " " & quoted form of item 2 of argv
            with timeout of 900 seconds
                do shell script commandText with administrator privileges
            end timeout
        end run
        """
        DispatchQueue.global().async {
            let (code, output) = Self.run("/usr/bin/osascript", ["-e", script, "--", action] + (argument.map { [$0] } ?? []))
            DispatchQueue.main.async {
                self.busy = false
                self.refresh()
                completion(code, output.trimmingCharacters(in: .whitespacesAndNewlines))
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
