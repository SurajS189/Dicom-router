import AppKit

final class RouterTray: NSObject, NSApplicationDelegate {
    private var statusItem: NSStatusItem?
    private let status = NSMenuItem(title: "Checking router status…", action: nil, keyEquivalent: "")
    private let start = NSMenuItem(title: "Start Router", action: #selector(startRouter), keyEquivalent: "")
    private let stop = NSMenuItem(title: "Stop Router…", action: #selector(stopRouter), keyEquivalent: "")
    private let restart = NSMenuItem(title: "Restart Router…", action: #selector(restartRouter), keyEquivalent: "")
    private let replace = NSMenuItem(title: "Replace Configuration…", action: #selector(replaceConfig), keyEquivalent: "")
    private var controlsWindow: NSWindow?
    private let identityLabel = NSTextField(wrappingLabelWithString: "Router · Unavailable\nSite · Unavailable\nOrganization · Unavailable")
    private var configuredRIS: [String] = []
    private let controlsStatus = NSTextField(labelWithString: "Checking router status…")
    private let updateNotice = NSTextField(labelWithString: "")
    private let connectivityCaption = NSTextField(labelWithString: "Waiting for the connectivity check…")
    private let connectivityScroll = NSScrollView()
    private var lastModalities: [ConnectivitySnapshot.Result] = []
    private var connectivityPending = false
    private var nextConnectivityCheck = Date.distantPast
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
            // Preserve the SPARK brand color when AppKit draws the menu bar item.
            image.isTemplate = false
            image.size = NSSize(width: 20, height: 20)
            item.button?.image = image
        } else {
            item.button?.image = NSImage(systemSymbolName: "bolt.fill", accessibilityDescription: "SPARK Router")
        }
        item.button?.toolTip = "SPARK Router"
        item.button?.setAccessibilityLabel("SPARK Router")
        let menu = NSMenu()
        menu.autoenablesItems = false
        let controls = NSMenuItem(title: "Open SPARK Router…", action: #selector(showControls), keyEquivalent: "")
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
            if let self = self, self.controlsWindow?.isVisible == true, Date() >= self.nextConnectivityCheck {
                self.checkConnectivity()
            }
        }
        if !CommandLine.arguments.contains("--login") {
            showControls()
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showControls()
        return false
    }

    private func makeControlsWindow() -> NSWindow {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 730, height: 500),
                              styleMask: [.titled, .closable], backing: .buffered, defer: false)
        window.title = "SPARK Router"
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = NSColor(srgbRed: 0.098, green: 0.102, blue: 0.212, alpha: 1)
        window.isReleasedWhenClosed = false

        let startButton = NSButton(title: "Start", target: self, action: #selector(startRouter))
        let stopButton = NSButton(title: "Stop…", target: self, action: #selector(stopRouter))
        let restartButton = NSButton(title: "Restart…", target: self, action: #selector(restartRouter))
        let changeConfig = NSButton(title: "Change Config…", target: self, action: #selector(replaceConfig))
        let manageModalities = NSButton(title: "Manage Modalities…", target: self, action: #selector(openModalities))
        controlsButtons = [startButton, stopButton, restartButton, changeConfig]
        updateActions()
        controlsStatus.stringValue = status.title

        let logo = NSImageView()
        if let url = Bundle.main.url(forResource: "SparkOrange", withExtension: "png") {
            logo.image = NSImage(contentsOf: url)
        }
        logo.widthAnchor.constraint(equalToConstant: 40).isActive = true
        logo.heightAnchor.constraint(equalToConstant: 40).isActive = true
        let title = NSTextField(labelWithString: "SPARK Router")
        title.font = .systemFont(ofSize: 22, weight: .semibold)
        controlsStatus.textColor = .secondaryLabelColor
        let heading = NSStackView(views: [title, controlsStatus])
        heading.orientation = .vertical
        heading.alignment = .leading
        heading.spacing = 3
        identityLabel.alignment = .right
        identityLabel.textColor = .secondaryLabelColor
        identityLabel.maximumNumberOfLines = 3
        identityLabel.lineBreakMode = .byTruncatingTail
        identityLabel.widthAnchor.constraint(equalToConstant: 320).isActive = true
        let header = NSStackView(views: [logo, heading, NSView(), identityLabel])
        header.alignment = .centerY
        header.spacing = 12

        updateNotice.isHidden = updateNotice.stringValue.isEmpty
        updateNotice.textColor = NSColor(srgbRed: 0.282, green: 0.753, blue: 0.941, alpha: 1)
        connectivityCaption.textColor = .secondaryLabelColor
        connectivityScroll.drawsBackground = false
        connectivityScroll.widthAnchor.constraint(equalToConstant: 650).isActive = true
        connectivityScroll.heightAnchor.constraint(equalToConstant: 112).isActive = true
        renderConnectivity(nil)
        let diagnostics = section("Connection Status", contents: [connectivityScroll, connectivityCaption])

        let service = section("Service", contents: [], buttons: [startButton, stopButton, restartButton])
        let config = section("Configuration", contents: [], buttons: [changeConfig, manageModalities])
        let updates = section("Updates", contents: [updateNotice], buttons: [
            NSButton(title: "Check for Updates…", target: self, action: #selector(showUpdates))
        ])
        let support = section("Contact Support", contents: [], buttons: [
            NSButton(title: "Send Latest Log…", target: self, action: #selector(sendLatestLog)),
            NSButton(title: "Choose Logs…", target: self, action: #selector(chooseLogs))
        ])
        let serviceRow = pairedCards(service, config)
        let supportRow = pairedCards(updates, support)
        let stack = NSStackView(views: [header, serviceRow, diagnostics, supportRow])
        for row in [header, serviceRow, diagnostics, supportRow] {
            row.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
        }
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false
        if let content = window.contentView {
            content.addSubview(stack)
            NSLayoutConstraint.activate([
                stack.leadingAnchor.constraint(equalTo: content.leadingAnchor, constant: 24),
                stack.trailingAnchor.constraint(equalTo: content.trailingAnchor, constant: -24),
                stack.centerYAnchor.constraint(equalTo: content.centerYAnchor)
            ])
        }
        window.center()
        return window
    }

    @objc private func showControls() {
        if controlsWindow == nil { controlsWindow = makeControlsWindow() }
        NSApp.activate(ignoringOtherApps: true)
        controlsWindow?.makeKeyAndOrderFront(nil)
        checkConnectivity()
    }

    private func pairedCards(_ first: NSView, _ second: NSView) -> NSStackView {
        let row = NSStackView(views: [first, second])
        row.distribution = .fillEqually
        row.alignment = .top
        row.spacing = 12
        first.heightAnchor.constraint(equalTo: second.heightAnchor).isActive = true
        return row
    }

    private func section(_ title: String, contents: [NSView], buttons: [NSButton] = []) -> NSStackView {
        let label = NSTextField(labelWithString: title)
        label.font = .systemFont(ofSize: 13, weight: .semibold)
        label.textColor = NSColor(srgbRed: 0.51, green: 0.85, blue: 0.97, alpha: 1)
        let card = NSStackView(views: [label])
        card.orientation = .vertical
        card.alignment = .leading
        card.spacing = 8
        card.edgeInsets = NSEdgeInsets(top: 14, left: 16, bottom: 14, right: 16)
        card.wantsLayer = true
        card.layer?.backgroundColor = NSColor(srgbRed: 0.137, green: 0.153, blue: 0.282, alpha: 1).cgColor
        card.layer?.cornerRadius = 24
        card.layer?.borderWidth = 1
        card.layer?.borderColor = NSColor(srgbRed: 0.227, green: 0.259, blue: 0.412, alpha: 1).cgColor
        if buttons.count == 1 {
            let centered = NSView()
            let button = buttons[0]
            button.translatesAutoresizingMaskIntoConstraints = false
            centered.addSubview(button)
            card.addArrangedSubview(centered)
            NSLayoutConstraint.activate([
                centered.widthAnchor.constraint(equalTo: card.widthAnchor, constant: -32),
                button.centerXAnchor.constraint(equalTo: centered.centerXAnchor),
                button.topAnchor.constraint(equalTo: centered.topAnchor),
                button.bottomAnchor.constraint(equalTo: centered.bottomAnchor)
            ])
        } else if !buttons.isEmpty {
            let row = NSStackView(views: buttons)
            row.distribution = .fillEqually
            row.spacing = 12
            card.addArrangedSubview(row)
            row.widthAnchor.constraint(equalTo: card.widthAnchor, constant: -32).isActive = true
        }
        for content in contents { card.addArrangedSubview(content) }
        return card
    }

    @objc private func sendLatestLog() {
        sendLogs()
    }

    private func sendLogs(_ selected: String? = nil) {
        let confirmation = NSAlert()
        confirmation.messageText = "Send Router Logs?"
        let files = selected.map { $0.split(separator: ",").joined(separator: "\n") } ?? "The latest router log"
        confirmation.informativeText = "\(files)\n\nThe original files will be emailed to tech_support@innovxcare.ai."
        confirmation.addButton(withTitle: "Cancel")
        confirmation.addButton(withTitle: "Send Logs")
        guard confirmation.runModal() == .alertSecondButtonReturn else { return }
        invoke("support-send", argument: selected) { code, output in
            self.report(code == 0 ? "Log Email Accepted" : "Could Not Send Logs", output)
        }
    }

    private struct LogEntry: Decodable {
        let filename: String
        let modified: String
    }

    @objc private func chooseLogs() {
        invoke("support-list") { code, output in
            guard code == 0, let data = output.data(using: .utf8),
                  let logs = try? JSONDecoder().decode([LogEntry].self, from: data) else {
                self.report("Could Not List Logs", output)
                return
            }
            guard !logs.isEmpty else {
                self.report("No Router Logs", "No local router log files were found.")
                return
            }
            let height = Double(logs.count * 28)
            let document = NSView(frame: NSRect(x: 0, y: 0, width: 520, height: height))
            let choices = logs.enumerated().map { index, log in
                let checkbox = NSButton(checkboxWithTitle: "\(log.modified.prefix(10))    \(log.filename)", target: nil, action: nil)
                checkbox.frame = NSRect(x: 4, y: height - Double((index + 1) * 28), width: 510, height: 28)
                document.addSubview(checkbox)
                return checkbox
            }
            let viewport = min(height, 252)
            let scroll = NSScrollView(frame: NSRect(x: 0, y: 0, width: 520, height: viewport))
            scroll.documentView = document
            scroll.hasVerticalScroller = height > viewport
            scroll.contentView.scroll(to: NSPoint(x: 0, y: height - viewport))
            let alert = NSAlert()
            alert.messageText = "Choose Logs to Send"
            alert.informativeText = "Select up to ten logs to send to tech_support@innovxcare.ai. Dates are shown in UTC."
            alert.addButton(withTitle: "Cancel")
            alert.addButton(withTitle: "Send Selected Logs")
            alert.accessoryView = scroll
            guard alert.runModal() == .alertSecondButtonReturn else { return }
            let selected = zip(logs, choices).filter { $0.1.state == .on }.map { $0.0.filename }
            guard (1...10).contains(selected.count) else {
                self.report("Select Router Logs", "Select between one and ten log files.")
                return
            }
            self.sendLogs(selected.joined(separator: ","))
        }
    }

    private func updateStatus(_ text: String) {
        status.title = text
        controlsStatus.stringValue = text
        controlsStatus.textColor = text == "Router service running" ? .systemGreen : .secondaryLabelColor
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
        return "Update available: SPARK Router \(available)"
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
        alert.messageText = "Stop SPARK Router?"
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
        picker.message = "Select the SPARK Router configuration file"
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

    private struct ConnectivitySnapshot: Decodable {
        struct Result: Decodable {
            let name: String?
            let connected: Bool?
            let detail: String
        }
        let checkedAt: String
        let cloud: Result
        let modalities: [Result]
        struct Identity: Decodable {
            let routerName: String?
            let siteName: String?
            let orgName: String?
        }
        let identity: Identity?
        let configuredRIS: [String]?
    }

    private func checkConnectivity() {
        guard !connectivityPending else { return }
        // Rediscover the ephemeral loopback port after each router restart.
        let marker = URL(fileURLWithPath: "/usr/local/ixc/update-status/connectivity-port.txt")
        guard let value = try? String(contentsOf: marker, encoding: .utf8),
              let port = UInt16(value.trimmingCharacters(in: .whitespacesAndNewlines)), port > 0,
              let url = URL(string: "http://127.0.0.1:\(port)/connectivity") else {
            connectivityUnavailable()
            return
        }
        connectivityPending = true
        connectivityCaption.stringValue = "Checking SPARK API and modalities…"
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 42)
        request.setValue("1", forHTTPHeaderField: "X-Spark-Router-UI")
        URLSession.shared.dataTask(with: request) { data, response, _ in
            let snapshot = (response as? HTTPURLResponse)?.statusCode == 200
                ? data.flatMap { try? JSONDecoder().decode(ConnectivitySnapshot.self, from: $0) }
                : nil
            DispatchQueue.main.async {
                self.connectivityPending = false
                guard let snapshot = snapshot else { self.connectivityUnavailable(); return }
                self.nextConnectivityCheck = Date().addingTimeInterval(60)
                let date = ISO8601DateFormatter()
                date.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
                let time = date.date(from: snapshot.checkedAt).map {
                    DateFormatter.localizedString(from: $0, dateStyle: .none, timeStyle: .medium)
                } ?? snapshot.checkedAt
                self.connectivityCaption.stringValue = "Checked \(time) · \(snapshot.modalities.count) configured modalities"
                self.identityLabel.stringValue = [
                    "Router · \(snapshot.identity?.routerName ?? "Unavailable")",
                    "Site · \(snapshot.identity?.siteName ?? "Unavailable")",
                    "Organization · \(snapshot.identity?.orgName ?? "Unavailable")"
                ].joined(separator: "\n")
                self.identityLabel.toolTip = self.identityLabel.stringValue
                self.configuredRIS = snapshot.configuredRIS ?? []
                self.lastModalities = snapshot.modalities
                self.renderConnectivity(snapshot)
            }
        }.resume()
    }

    private func connectivityUnavailable() {
        nextConnectivityCheck = Date().addingTimeInterval(10)
        connectivityCaption.stringValue = "Connectivity monitor unavailable"
        renderConnectivity(nil)
    }

    private func renderConnectivity(_ snapshot: ConnectivitySnapshot?) {
        let cloud = snapshot?.cloud ?? ConnectivitySnapshot.Result(name: nil, connected: nil, detail: "Waiting for the router")
        let unknown = lastModalities.map { ConnectivitySnapshot.Result(name: $0.name, connected: nil, detail: "Waiting for the router") }
        var entries = [cloud] + (snapshot?.modalities ?? unknown)
        if !configuredRIS.isEmpty {
            entries.append(ConnectivitySnapshot.Result(name: "3P RIS · " + configuredRIS.joined(separator: ", "), connected: nil, detail: ""))
        }
        let rowHeight: CGFloat = 34
        let viewport: CGFloat = 112
        let width: CGFloat = 633
        let height = max(viewport, CGFloat(entries.count) * rowHeight)
        let document = NSView(frame: NSRect(x: 0, y: 0, width: width, height: height))
        for (index, entry) in entries.enumerated() {
            let y = height - CGFloat(index + 1) * rowHeight
            let color = entry.connected.map { $0 ? NSColor.systemGreen : NSColor.systemRed } ?? .secondaryLabelColor
            let light = NSTextField(labelWithString: "●")
            light.textColor = color
            light.setAccessibilityElement(false)
            light.frame = NSRect(x: 0, y: y + 7, width: 19, height: 20)
            let endpoint = entry.name ?? "Cloud (SPARK API)"
            let state = entry.connected.map { $0 ? (entry.name == nil ? "Authenticated" : "Connected") : "Connection failed" } ?? "Not checked"
            let name = NSTextField(labelWithString: endpoint)
            name.lineBreakMode = .byTruncatingTail
            name.frame = NSRect(x: 21, y: y + 7, width: width - 200, height: 20)
            name.toolTip = "\(endpoint) · \(entry.detail)"
            name.setAccessibilityLabel("\(endpoint), \(state). \(entry.detail)")
            let result = NSTextField(labelWithString: state)
            result.alignment = .right
            result.textColor = color
            result.frame = NSRect(x: width - 165, y: y + 7, width: 165, height: 20)
            result.toolTip = entry.detail
            document.addSubview(name)
            if entry.detail.isEmpty {
                name.setAccessibilityLabel(endpoint)
            } else {
                document.addSubview(light)
                document.addSubview(result)
            }
            if index + 1 < entries.count {
                let separator = NSBox(frame: NSRect(x: 0, y: y, width: width, height: 1))
                separator.boxType = .separator
                document.addSubview(separator)
            }
        }
        let previousHeight = connectivityScroll.documentView?.frame.height ?? 0
        let offsetFromTop = max(0, previousHeight - viewport - connectivityScroll.contentView.bounds.origin.y)
        connectivityScroll.documentView = document
        connectivityScroll.hasVerticalScroller = height > viewport
        connectivityScroll.contentView.scroll(to: NSPoint(x: 0, y: max(0, height - viewport - offsetFromTop)))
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
