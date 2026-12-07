import AppKit

final class RouterTray: NSObject, NSApplicationDelegate {
    private var statusItem: NSStatusItem?
    private var statusMenu: NSMenu?
    private var pendingStatusMenu: DispatchWorkItem?
    private let status = NSMenuItem(title: "Checking router status…", action: nil, keyEquivalent: "")
    private let start = NSMenuItem(title: "Start Router", action: #selector(startRouter), keyEquivalent: "")
    private let stop = NSMenuItem(title: "Stop Router…", action: #selector(stopRouter), keyEquivalent: "")
    private let replace = NSMenuItem(title: "Replace Configuration…", action: #selector(replaceConfig), keyEquivalent: "")
    private var controlsWindow: NSWindow?
    private let identityLabel = NSTextField(wrappingLabelWithString: "Router · Unavailable\nSite · Unavailable\nOrganization · Unavailable")
    private let endpointLabel = NSTextField(wrappingLabelWithString: "Router endpoint · Waiting for configuration…")
    private var configuredRIS: [String] = []
    private let controlsStatus = NSTextField(labelWithString: "Checking router status…")
    private let updateNotice = NSTextField(labelWithString: "")
    private let connectivityCaption = NSTextField(labelWithString: "Waiting for the connectivity check…")
    private let connectivityScroll = NSScrollView()
    private var lastModalities: [ConnectivitySnapshot.Result] = []
    private var connectivityPending = false
    private var endpointRefreshPending = false
    private var lastManualRefresh: [String: TimeInterval] = [:]
    private var nextConnectivityCheck = Date.distantPast
    private var nextEndpointRefresh = Date.distantPast
    private var lastConnectivityPort: UInt16?
    private var lastRouterInstanceId: String?
    private var lastEndpointIPAddresses: [String]?
    private var identityRefreshGeneration: UInt64 = 0
    private var connectivityRequestIdentityGeneration: UInt64 = 0
    private var controlsButtons: [NSButton] = []
    private var timer: Timer?
    private var shownModalitySyncFailure: String?
    private let maintenanceProgress = NSProgressIndicator()
    private var maintenanceStarted: Date?
    private var maintenanceMessage = ""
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
        // Leave NSStatusItem.menu unset so AppKit delivers both single- and double-click actions.
        item.target = self
        item.action = #selector(statusItemClicked)
        let menu = NSMenu()
        menu.autoenablesItems = false
        let controls = NSMenuItem(title: "Open SPARK Router…", action: #selector(showControls), keyEquivalent: "")
        controls.target = self
        let quit = NSMenuItem(title: "Quit Tray…", action: #selector(confirmQuitTray), keyEquivalent: "q")
        quit.target = self
        for entry in [status, .separator(), start, stop, replace, controls, .separator(), quit] {
            menu.addItem(entry)
        }
        for command in [start, stop, replace] {
            command.target = self
        }
        updateActions()
        statusMenu = menu
        refresh()
        checkModalitySyncFailure()
        timer = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in
            self?.refresh()
            self?.updateMaintenanceProgress()
            self?.checkModalitySyncFailure()
            if let self = self, self.routerRunning, self.controlsWindow?.isVisible == true, Date() >= self.nextConnectivityCheck {
                self.checkConnectivity()
            }
            if let self = self, self.routerRunning, self.controlsWindow?.isVisible == true, Date() >= self.nextEndpointRefresh {
                self.checkRouterEndpoint()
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
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 730, height: 540),
                              styleMask: [.titled, .closable], backing: .buffered, defer: false)
        window.title = "SPARK Router"
        RouterTheme.apply(to: window)
        window.isReleasedWhenClosed = false
        window.hidesOnDeactivate = false

        let startButton = SparkButton(title: "Start", target: self, action: #selector(startRouter))
        let stopButton = SparkButton(title: "Stop…", target: self, action: #selector(stopRouter))
        let changeConfig = SparkButton(title: "Change Config…", target: self, action: #selector(replaceConfig))
        let manageModalities = SparkButton(title: "Manage Modalities…", target: self, action: #selector(openModalities))
        controlsButtons = [startButton, stopButton, changeConfig]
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
        let version = NSTextField(labelWithString: Self.installedVersionText())
        version.font = .systemFont(ofSize: 13, weight: .medium)
        version.textColor = RouterTheme.accent
        let titleRow = NSStackView(views: [title, version])
        titleRow.alignment = .centerY
        titleRow.spacing = 10
        controlsStatus.textColor = .secondaryLabelColor
        maintenanceProgress.style = .spinning
        maintenanceProgress.controlSize = .small
        maintenanceProgress.isDisplayedWhenStopped = false
        let statusRow = NSStackView(views: [controlsStatus, maintenanceProgress])
        statusRow.alignment = .centerY
        statusRow.spacing = 8
        let heading = NSStackView(views: [titleRow, statusRow])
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

        endpointLabel.font = .systemFont(ofSize: 12, weight: .medium)
        endpointLabel.textColor = .secondaryLabelColor
        endpointLabel.maximumNumberOfLines = 2
        endpointLabel.lineBreakMode = .byTruncatingTail
        endpointLabel.toolTip = "The first address is the one selected by the default network route."
        let endpointRow = NSStackView(views: [endpointLabel])
        endpointRow.alignment = .leading

        updateNotice.isHidden = updateNotice.stringValue.isEmpty
        updateNotice.textColor = NSColor(srgbRed: 0.282, green: 0.753, blue: 0.941, alpha: 1)
        connectivityCaption.textColor = .secondaryLabelColor
        connectivityScroll.drawsBackground = false
        connectivityScroll.widthAnchor.constraint(equalToConstant: 650).isActive = true
        connectivityScroll.heightAnchor.constraint(equalToConstant: 112).isActive = true
        renderConnectivity(nil)
        let diagnostics = section("Connection Status", contents: [connectivityScroll, connectivityCaption])

        let service = section("Service", contents: [], buttons: [startButton, stopButton])
        let config = section("Configuration", contents: [], buttons: [changeConfig, manageModalities])
        let updates = section("Updates", contents: [updateNotice], buttons: [
            SparkButton(title: "Check for Updates…", target: self, action: #selector(showUpdates))
        ])
        let support = section("Contact Support", contents: [], buttons: [
            SparkButton(title: "Send Latest Log…", target: self, action: #selector(sendLatestLog)),
            SparkButton(title: "Choose Logs…", target: self, action: #selector(chooseLogs))
        ])
        let serviceRow = pairedCards(service, config)
        let supportRow = pairedCards(updates, support)
        let stack = NSStackView(views: [header, endpointRow, serviceRow, diagnostics, supportRow])
        for row in [header, endpointRow, serviceRow, diagnostics, supportRow] {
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

    @objc private func statusItemClicked() {
        guard let item = statusItem, let menu = statusMenu else { return }
        let clickCount = NSApp.currentEvent?.clickCount ?? 1
        pendingStatusMenu?.cancel()
        pendingStatusMenu = nil

        if clickCount > 1 {
            showControls()
            return
        }

        let presentation = DispatchWorkItem { [weak self] in
            guard let self else { return }
            item.popUpMenu(menu)
            self.pendingStatusMenu = nil
        }
        pendingStatusMenu = presentation
        DispatchQueue.main.asyncAfter(deadline: .now() + NSEvent.doubleClickInterval, execute: presentation)
    }

    @objc private func showControls() {
        if controlsWindow == nil { controlsWindow = makeControlsWindow() }
        NSApp.activate(ignoringOtherApps: true)
        controlsWindow?.makeKeyAndOrderFront(nil)
        if routerRunning {
            requestIdentityRefresh()
            checkRouterEndpoint()
        } else {
            showRouterStopped()
        }
    }

    private func pairedCards(_ first: NSView, _ second: NSView) -> NSStackView {
        let row = NSStackView(views: [first, second])
        row.distribution = .fillEqually
        row.alignment = .top
        row.spacing = 12
        first.heightAnchor.constraint(equalTo: second.heightAnchor).isActive = true
        return row
    }

    private func section(_ title: String, contents: [NSView], buttons: [SparkButton] = []) -> NSStackView {
        let label = NSTextField(labelWithString: title)
        label.font = .systemFont(ofSize: 13, weight: .semibold)
        label.textColor = RouterTheme.accent
        let card = NSStackView(views: [label])
        card.orientation = .vertical
        card.alignment = .leading
        card.spacing = 8
        card.edgeInsets = NSEdgeInsets(top: 14, left: 16, bottom: 14, right: 16)
        card.wantsLayer = true
        card.layer?.backgroundColor = RouterTheme.surface.cgColor
        card.layer?.cornerRadius = 24
        card.layer?.borderWidth = 1
        card.layer?.borderColor = RouterTheme.border.cgColor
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
        } else if buttons.count == 2 {
            let row = NSView()
            let left = buttons[0]
            let right = buttons[1]
            for button in buttons {
                button.alignsToFullFrame = true
                button.translatesAutoresizingMaskIntoConstraints = false
                row.addSubview(button)
            }
            card.addArrangedSubview(row)
            NSLayoutConstraint.activate([
                row.widthAnchor.constraint(equalTo: card.widthAnchor, constant: -32),
                left.leadingAnchor.constraint(equalTo: row.leadingAnchor),
                right.trailingAnchor.constraint(equalTo: row.trailingAnchor),
                right.leadingAnchor.constraint(equalTo: left.trailingAnchor, constant: 12),
                left.widthAnchor.constraint(equalTo: right.widthAnchor),
                left.topAnchor.constraint(equalTo: row.topAnchor),
                left.bottomAnchor.constraint(equalTo: row.bottomAnchor),
                right.topAnchor.constraint(equalTo: row.topAnchor),
                right.bottomAnchor.constraint(equalTo: row.bottomAnchor)
            ])
        }
        for content in contents { card.addArrangedSubview(content) }
        return card
    }

    @objc private func sendLatestLog() {
        sendLogs()
    }

    private func sendLogs(_ selected: String? = nil) {
        let confirmation = RouterDialog()
        confirmation.messageText = "Send Router Logs?"
        let files = selected.map { $0.split(separator: ",").joined(separator: "\n") } ?? "The latest router log"
        confirmation.informativeText = "\(files)\n\nThe original files will be emailed to tech_support@innovxcare.ai."
        confirmation.addButton(withTitle: "Cancel")
        confirmation.addButton(withTitle: "Send Logs")
        confirmation.presentSpark(attachedTo: controlsWindow) { answer in
            guard answer == .alertSecondButtonReturn else { return }
            self.invoke("support-send", argument: selected) { code, output in
                self.report(code == 0 ? "Log Email Accepted" : "Could Not Send Logs", output)
            }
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
            let picker = LogPicker(logs: logs)
            picker.show(attachedTo: self.controlsWindow) { selection in
                if let selection { self.sendLogs(selection.joined(separator: ",")) }
            }
        }
    }

    private final class LogPicker: NSObject, NSWindowDelegate {
        private let logs: [LogEntry]
        private let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 580, height: 360),
                                      styleMask: [.titled, .closable], backing: .buffered, defer: false)
        private var choices: [NSButton] = []
        private let send = SparkButton()
        private var selection: [String]?

        init(logs: [LogEntry]) {
            self.logs = logs
            super.init()
            window.title = "Choose Logs to Send"
            window.isReleasedWhenClosed = false
            window.delegate = self
            RouterTheme.apply(to: window)
            guard let content = window.contentView else { return }

            let logo = NSImageView(frame: NSRect(x: 20, y: 310, width: 36, height: 36))
            if let url = Bundle.main.url(forResource: "SparkOrange", withExtension: "png") {
                logo.image = NSImage(contentsOf: url)
            }
            let title = NSTextField(labelWithString: "Choose Logs to Send")
            title.alignment = .center
            title.font = .systemFont(ofSize: 21, weight: .semibold)
            title.frame = NSRect(x: 62, y: 315, width: 456, height: 26)
            let hint = NSTextField(wrappingLabelWithString: "Select up to ten logs to send to tech_support@innovxcare.ai. Dates are shown in UTC.")
            hint.textColor = RouterTheme.accent
            hint.frame = NSRect(x: 20, y: 268, width: 540, height: 35)

            let height = CGFloat(logs.count * 28)
            let document = NSView(frame: NSRect(x: 0, y: 0, width: 520, height: height))
            choices = logs.enumerated().map { index, log in
                let checkbox = NSButton(checkboxWithTitle: "\(log.modified.prefix(10))    \(log.filename)",
                                        target: self, action: #selector(selectionChanged))
                checkbox.frame = NSRect(x: 8, y: height - CGFloat((index + 1) * 28), width: 505, height: 28)
                checkbox.toolTip = log.filename
                document.addSubview(checkbox)
                return checkbox
            }
            let scroll = NSScrollView(frame: NSRect(x: 20, y: 60, width: 540, height: 202))
            RouterTheme.apply(to: scroll)
            scroll.documentView = document
            scroll.hasVerticalScroller = true
            scroll.contentView.scroll(to: NSPoint(x: 0, y: max(0, height - scroll.contentSize.height)))
            scroll.reflectScrolledClipView(scroll.contentView)

            let cancel = SparkButton(title: "Cancel", target: self, action: #selector(cancelSelection))
            cancel.keyEquivalent = "\u{1b}"
            cancel.frame = NSRect(x: 20, y: 15, width: 83, height: 28)
            send.title = "Send Selected Logs"
            send.target = self
            send.action = #selector(sendSelection)
            send.bezelStyle = .rounded
            send.isPrimary = true
            send.frame = NSRect(x: 390, y: 15, width: 170, height: 28)
            send.isEnabled = false
            for view in [logo, title, hint, scroll, cancel, send] { content.addSubview(view) }
        }

        func show(attachedTo parent: NSWindow?, completion: @escaping ([String]?) -> Void) {
            if let parent, parent.isVisible {
                parent.beginSheet(window) { [self] _ in
                    window.orderOut(nil)
                    completion(selection)
                }
            } else {
                NSApp.activate(ignoringOtherApps: true)
                window.center()
                NSApp.runModal(for: window)
                window.orderOut(nil)
                completion(selection)
            }
        }

        @objc private func selectionChanged() {
            send.isEnabled = (1...10).contains(choices.filter { $0.state == .on }.count)
        }

        @objc private func sendSelection() {
            selection = zip(logs, choices).filter { $0.1.state == .on }.map { $0.0.filename }
            cancelSelection()
        }

        @objc private func cancelSelection() {
            if let parent = window.sheetParent { parent.endSheet(window) }
            else { NSApp.stopModal() }
        }

        func windowShouldClose(_ sender: NSWindow) -> Bool {
            cancelSelection()
            return false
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
        // Replace stays available while the router is down so an operator can recover a bad config.
        replace.isEnabled = available
        for (button, menuItem) in zip(controlsButtons, [start, stop, replace]) {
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

    private static func installedVersionText() -> String {
        // The macOS installer writes the installed release to this shared file.
        let versionPath = URL(fileURLWithPath: "/usr/local/ixc/version.txt")
        guard let version = try? String(contentsOf: versionPath, encoding: .utf8)
            .trimmingCharacters(in: .whitespacesAndNewlines),
              version.range(of: #"^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][0-9A-Za-z.-]+)?$"#, options: .regularExpression) != nil else {
            return "Version unavailable"
        }
        return "Version \(version)"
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

    private func checkModalitySyncFailure() {
        guard !busy, controlsWindow?.attachedSheet == nil, NSApp.modalWindow == nil,
              let data = FileManager.default.contents(atPath: "/usr/local/ixc/update-status/modality-sync-failed.json"),
              let payload = try? JSONDecoder().decode([String: String].self, from: data),
              let id = payload["id"], id != shownModalitySyncFailure else { return }
        shownModalitySyncFailure = id
        let reason = payload["reason"] ?? "The SPARK API could not synchronize the modality change."
        report("Modality Sync Failed", "Your modalities are saved locally. SPARK has not synced them after three attempts and will retry every 30 minutes.\n\nLast error: \(reason)\n\nCheck the cloud connection or contact support.")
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
                let wasRunning = self.routerRunning
                self.routerRunning = routerState.running
                self.checkerLoaded = checkerState.loaded
                self.checkerRunning = checkerState.running
                self.updateStatus(!installed ? "Router service unavailable" :
                                  routerState.running ? "Router service running" : "Router service stopped")
                self.updateNotice.stringValue = notice ?? ""
                self.updateNotice.isHidden = notice == nil
                self.updateActions()
                if !routerState.running, wasRunning {
                    self.showRouterStopped()
                } else if routerState.running, !wasRunning, self.controlsWindow?.isVisible == true {
                    self.requestIdentityRefresh()
                    self.checkRouterEndpoint()
                }
            }
        }
    }

    @objc private func confirmQuitTray() {
        let alert = RouterDialog()
        alert.messageText = "Quit SPARK Router tray?"
        let serviceMessage: String
        if busy || !servicesInstalled {
            serviceMessage = "Quitting the tray does not change the router service state."
        } else if routerRunning {
            serviceMessage = "The router service will keep running in the background."
        } else {
            serviceMessage = "The router service is currently stopped."
        }
        alert.informativeText = serviceMessage + " To bring back the tray icon, open SPARK Router from Applications."
        alert.addButton(withTitle: "Cancel")
        alert.addButton(withTitle: "Quit Tray").keyEquivalent = ""
        alert.presentSpark(attachedTo: controlsWindow) { answer in
            guard answer == .alertSecondButtonReturn else { return }
            NSApp.terminate(nil)
        }
    }

    @objc private func startRouter() {
        maintenance("start", file: nil)
    }

    @objc private func stopRouter() {
        let alert = RouterDialog()
        alert.messageText = "Stop SPARK Router?"
        alert.informativeText = "The router will stay offline until you start it or this computer reboots."
        alert.addButton(withTitle: "Cancel")
        alert.addButton(withTitle: "Stop Router")
        alert.presentSpark(attachedTo: controlsWindow) { answer in
            guard answer == .alertSecondButtonReturn else { return }
            self.maintenance("stop", file: nil)
        }
    }

    @objc private func replaceConfig() {
        let picker = NSOpenPanel()
        picker.message = "Select the SPARK Router configuration file"
        picker.canChooseDirectories = false
        picker.appearance = NSAppearance(named: .darkAqua)
        let finished: (NSApplication.ModalResponse) -> Void = { answer in
            guard answer == .OK, let url = picker.url else { return }
            self.maintenance("replace", file: url.path)
        }
        if let controlsWindow, controlsWindow.isVisible {
            picker.beginSheetModal(for: controlsWindow, completionHandler: finished)
        } else {
            NSApp.activate(ignoringOtherApps: true)
            finished(picker.runModal())
        }
    }

    private func report(_ title: String, _ output: String) {
        let alert = RouterDialog()
        alert.messageText = title
        alert.informativeText = output
        alert.presentSpark(attachedTo: controlsWindow)
    }

    @objc private func openModalities() {
        invoke("modalities") { code, output in
            guard code == 0, let editor = ModalityEditor(snapshot: output, test: { id, completion in
                guard !self.busy else { completion(nil, "Router maintenance is already in progress."); return }
                self.invoke("echo-result", argument: id) { code, output in
                    let result = code == 0 ? try? JSONDecoder().decode(ModalityEditor.TestResult.self, from: Data(output.utf8)) : nil
                    completion(result?.connected, result?.detail ?? output)
                }
            }, saveAndTest: { payload, target, completion in
                guard !self.busy else { completion(nil, "Router maintenance is already in progress."); return }
                self.invoke("save-and-test-modality", argument: payload, target: target) { code, output in
                    let result = code == 0 ? try? JSONDecoder().decode(ModalityEditor.SaveTestResult.self, from: Data(output.utf8)) : nil
                    completion(result, result == nil && code == 0 ? "The router did not return the verification result." : output)
                }
            }) else {
                self.report("Could Not Open Modalities", output)
                return
            }
            editor.edit(attachedTo: self.controlsWindow) { payload in
                if let payload { self.maintenance("save-modalities", file: payload) }
            }
        }
    }

    private struct ConnectivitySnapshot: Decodable {
        struct Result: Decodable {
            let name: String?
            let connected: Bool?
            let detail: String
            struct Ping: Decodable {
                let connected: Bool?
                let detail: String
            }
            var ping: Ping? = nil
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
        struct Endpoint: Decodable {
            let ipAddresses: [String]
            let aeTitle: String
            let port: Int
            let instanceId: String?
        }
        let endpoint: Endpoint?
        let configuredRIS: [String]?
    }

    private final class ConnectionRefreshButton: SparkButton {
        var targetName = ""
    }

    @objc private func refreshConnection(_ button: ConnectionRefreshButton) {
        checkConnectivity(target: button.targetName)
    }

    private func checkConnectivity(target: String? = nil) {
        guard !connectivityPending else { return }
        if let target {
            let now = ProcessInfo.processInfo.systemUptime
            lastManualRefresh = lastManualRefresh.filter { now - $0.value < 5 }
            guard lastManualRefresh[target] == nil else { return }
            lastManualRefresh[target] = now
        }
        // Rediscover the ephemeral loopback port after each router restart.
        let marker = URL(fileURLWithPath: "/usr/local/ixc/update-status/connectivity-port.txt")
        guard let value = try? String(contentsOf: marker, encoding: .utf8),
              let port = UInt16(value.trimmingCharacters(in: .whitespacesAndNewlines)), port > 0,
              var url = URLComponents(string: "http://127.0.0.1:\(port)/connectivity") else {
            connectivityUnavailable()
            return
        }
        if target == nil { connectivityRequestIdentityGeneration = identityRefreshGeneration }
        if let target {
            url.queryItems = [URLQueryItem(name: "refresh", value: target)]
            url.percentEncodedQuery = url.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        }
        guard let endpoint = url.url else { return }
        let label = target.map { $0.isEmpty ? "Cloud (SPARK API)" : $0 }
        connectivityPending = true
        connectivityCaption.stringValue = label.map { "Checking \($0)…" } ?? "Checking SPARK API and modalities…"
        var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 42)
        request.setValue("1", forHTTPHeaderField: "X-Spark-Router-UI")
        URLSession.shared.dataTask(with: request) { data, response, _ in
            let snapshot = (response as? HTTPURLResponse)?.statusCode == 200
                ? data.flatMap { try? JSONDecoder().decode(ConnectivitySnapshot.self, from: $0) }
                : nil
            DispatchQueue.main.async {
                self.connectivityPending = false
                guard self.routerRunning else {
                    self.showRouterStopped()
                    return
                }
                guard let snapshot else {
                    if let label { self.connectivityCaption.stringValue = "Could not refresh \(label). Try again." }
                    else { self.connectivityUnavailable() }
                    return
                }
                if target == nil {
                    if self.connectivityRequestIdentityGeneration < self.identityRefreshGeneration {
                        self.nextConnectivityCheck = .distantPast
                    } else {
                        // Connection lights can tolerate a slower refresh; identity refresh is event-driven.
                        self.nextConnectivityCheck = Date().addingTimeInterval(300)
                    }
                }
                let date = ISO8601DateFormatter()
                date.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
                let time = date.date(from: snapshot.checkedAt).map {
                    DateFormatter.localizedString(from: $0, dateStyle: .none, timeStyle: .medium)
                } ?? snapshot.checkedAt
                self.connectivityCaption.stringValue = label.map { "Refreshed \($0)" } ?? "Checked \(time) · \(snapshot.modalities.count) configured modalities"
                if target == nil,
                   self.connectivityRequestIdentityGeneration == self.identityRefreshGeneration {
                    self.identityLabel.stringValue = [
                        "Router · \(snapshot.identity?.routerName ?? "Unavailable")",
                        "Site · \(snapshot.identity?.siteName ?? "Unavailable")",
                        "Organization · \(snapshot.identity?.orgName ?? "Unavailable")"
                    ].joined(separator: "\n")
                    self.identityLabel.toolTip = self.identityLabel.stringValue
                }
                if let endpoint = snapshot.endpoint {
                    self.renderEndpoint(endpoint)
                }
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

    private func showRouterStopped() {
        guard controlsWindow != nil else { return }
        connectivityCaption.stringValue = "Router stopped; connections unavailable"
        identityLabel.stringValue = "Router · Unavailable\nSite · Unavailable\nOrganization · Unavailable"
        endpointLabel.stringValue = "Router IP · Unavailable     AE Title · Unavailable     DICOM port · Unavailable"
        endpointLabel.toolTip = "Router endpoint unavailable while the service is stopped."
        renderConnectivity(nil)
    }

    private func requestIdentityRefresh() {
        identityRefreshGeneration &+= 1
        nextConnectivityCheck = .distantPast
        checkConnectivity()
    }

    private func checkRouterEndpoint() {
        guard !endpointRefreshPending else { return }
        nextEndpointRefresh = Date().addingTimeInterval(10)
        let marker = URL(fileURLWithPath: "/usr/local/ixc/update-status/connectivity-port.txt")
        guard let value = try? String(contentsOf: marker, encoding: .utf8),
              let port = UInt16(value.trimmingCharacters(in: .whitespacesAndNewlines)), port > 0,
              let url = URL(string: "http://127.0.0.1:\(port)/endpoint") else { return }
        if let lastConnectivityPort, lastConnectivityPort != port, controlsWindow?.isVisible == true {
            // The local listener gets a fresh ephemeral port on every router start.
            // A changed port invalidates the prior backend identity snapshot.
            lastRouterInstanceId = nil
            requestIdentityRefresh()
        }
        lastConnectivityPort = port
        endpointRefreshPending = true
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 5)
        request.setValue("1", forHTTPHeaderField: "X-Spark-Router-UI")
        URLSession.shared.dataTask(with: request) { data, response, _ in
            let endpoint = (response as? HTTPURLResponse)?.statusCode == 200
                ? data.flatMap { try? JSONDecoder().decode(ConnectivitySnapshot.Endpoint.self, from: $0) }
                : nil
            DispatchQueue.main.async {
                self.endpointRefreshPending = false
                guard self.routerRunning else {
                    self.showRouterStopped()
                    return
                }
                if let endpoint {
                    let instanceChanged = self.lastRouterInstanceId.map { previous in
                        endpoint.instanceId.map { $0 != previous } ?? false
                    } ?? false
                    if let instanceId = endpoint.instanceId { self.lastRouterInstanceId = instanceId }
                    let addressChanged = self.lastEndpointIPAddresses.map { $0 != endpoint.ipAddresses } ?? false
                    self.lastEndpointIPAddresses = endpoint.ipAddresses
                    self.renderEndpoint(endpoint)
                    if (instanceChanged || addressChanged) && self.controlsWindow?.isVisible == true {
                        self.requestIdentityRefresh()
                    }
                }
            }
        }.resume()
    }

    private func renderEndpoint(_ endpoint: ConnectivitySnapshot.Endpoint) {
        let addresses = endpoint.ipAddresses.isEmpty ? "Unavailable" : endpoint.ipAddresses.joined(separator: ", ")
        endpointLabel.stringValue = "Router IP · \(addresses)     AE Title · \(endpoint.aeTitle)     DICOM port · \(endpoint.port)"
        endpointLabel.toolTip = "Router IP addresses (default route first): \(addresses)\nAE Title: \(endpoint.aeTitle)\nDICOM port: \(endpoint.port)"
    }

    private final class ConnectionHelpButton: SparkButton {
        var helpTitle = ""
        var helpText = ""
    }

    @objc private func showConnectionHelp(_ button: ConnectionHelpButton) {
        report(button.helpTitle, button.helpText)
    }

    private func connectionHelp(_ check: String, endpoint: String, detail: String, x: CGFloat, y: CGFloat) -> NSButton {
        let button = ConnectionHelpButton(frame: NSRect(x: x, y: y + 4, width: 24, height: 25))
        button.image = NSImage(systemSymbolName: "questionmark", accessibilityDescription: nil)
        button.imagePosition = .imageOnly
        button.contentTintColor = RouterTheme.accent
        button.target = self
        button.action = #selector(showConnectionHelp(_:))
        button.helpTitle = "Troubleshoot \(check) · \(endpoint)"
        button.helpText = RouterTheme.connectionHelp(check, detail: detail)
        button.toolTip = button.helpTitle
        button.setAccessibilityLabel(button.helpTitle)
        return button
    }

    private func renderConnectivity(_ snapshot: ConnectivitySnapshot?) {
        let unavailable = snapshot == nil && !routerRunning
        let detail = unavailable ? "Router service unavailable" : "Waiting for the router"
        let cloud = snapshot?.cloud ?? ConnectivitySnapshot.Result(name: nil, connected: nil, detail: detail)
        let unknown = lastModalities.map { ConnectivitySnapshot.Result(name: $0.name, connected: nil, detail: detail) }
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
            let endpoint = entry.name ?? "Cloud (SPARK API)"
            let isModality = entry.name != nil && !entry.detail.isEmpty
            let state = entry.connected.map { $0 ? "Authenticated" : "Connection failed" } ?? (unavailable ? "Unavailable" : "Not checked")
            let pingState = entry.ping?.connected.map { $0 ? "reply" : "no reply" } ?? (unavailable ? "unavailable" : "not checked")
            let echoState = entry.connected.map { $0 ? "reply" : "failed" } ?? (unavailable ? "unavailable" : "not checked")
            let name = NSTextField(labelWithString: endpoint)
            name.lineBreakMode = .byTruncatingTail
            name.frame = NSRect(x: 21, y: y + 7, width: width - 350, height: 20)
            name.toolTip = "\(endpoint) · \(entry.detail)"
            name.setAccessibilityLabel("\(endpoint), \(state). \(entry.detail)")
            let result = NSTextField(labelWithString: "● \(state)")
            result.alignment = .right
            result.textColor = color
            result.frame = NSRect(x: width - 197, y: y + 7, width: 139, height: 20)
            result.toolTip = entry.detail
            if isModality {
                let ping = NSTextField(labelWithString: "● Ping: \(pingState)")
                ping.textColor = entry.ping?.connected.map { $0 ? .systemGreen : .systemRed } ?? .secondaryLabelColor
                ping.frame = NSRect(x: width - 338, y: y + 7, width: 115, height: 20)
                ping.toolTip = entry.ping?.detail
                result.stringValue = "● Verify: \(echoState)"
                name.setAccessibilityLabel(endpoint)
                document.addSubview(ping)
                if !unavailable && entry.ping?.connected != true {
                    document.addSubview(connectionHelp("Ping", endpoint: endpoint, detail: entry.ping?.detail ?? "",
                                                        x: width - 222, y: y))
                }
            }
            document.addSubview(name)
            if entry.detail.isEmpty {
                name.setAccessibilityLabel(endpoint)
            } else {
                document.addSubview(result)
                if !unavailable && entry.connected != true {
                    document.addSubview(connectionHelp(isModality ? "Verify" : "Cloud", endpoint: endpoint,
                                                        detail: entry.detail, x: width - 55, y: y))
                }
                if !unavailable {
                    let button = ConnectionRefreshButton(frame: NSRect(x: width - 29, y: y + 4, width: 25, height: 25))
                    button.image = NSImage(systemSymbolName: "arrow.clockwise", accessibilityDescription: nil)
                    button.imagePosition = .imageOnly
                    button.contentTintColor = RouterTheme.accent
                    button.target = self
                    button.action = #selector(refreshConnection(_:))
                    button.targetName = entry.name ?? ""
                    button.toolTip = "Refresh \(endpoint)"
                    button.setAccessibilityLabel("Refresh \(endpoint)")
                    document.addSubview(button)
                }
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
            let alert = RouterDialog()
            alert.messageText = "Router Updates"
            alert.informativeText = output
            alert.addButton(withTitle: "Close")
            if code == 0 && output.contains(" is available.") { alert.addButton(withTitle: "Install Update…") }
            alert.addButton(withTitle: "Last Result")
            alert.presentSpark(attachedTo: self.controlsWindow) { answer in
                if code == 0 && output.contains(" is available.") && answer == .alertSecondButtonReturn {
                    self.maintenance("install-update", file: nil)
                } else if answer != .alertFirstButtonReturn {
                    self.invoke("update-status") { _, output in self.report("Last Update Result", output) }
                }
            }
        }
    }

    private func maintenance(_ action: String, file: String?) {
        invoke(action, argument: file) { code, output in
            self.report(code == 0 ? "Router Maintenance" : "Router Maintenance Failed",
                        output.isEmpty && code == 0 ? "Completed successfully." : output)
        }
    }

    private func updateMaintenanceProgress() {
        guard let started = maintenanceStarted else { return }
        let elapsed = Int(Date().timeIntervalSince(started))
        let timing = elapsed >= 15 ? " (\(elapsed)s elapsed)" : ""
        updateStatus(maintenanceMessage + "…" + timing)
        if let window = controlsWindow, window.isVisible, !window.isMiniaturized, window.attachedSheet == nil, NSApp.modalWindow == nil {
            // Keep the progress visible without taking keyboard focus from the administrator prompt.
            window.orderFrontRegardless()
        }
    }

    private func invoke(_ action: String, argument: String? = nil, target: String? = nil, completion: @escaping (Int32, String) -> Void) {
        guard !busy else { return }
        busy = true
        updateActions()
        switch action {
        case "start": maintenanceMessage = "Starting router"
        case "stop": maintenanceMessage = "Stopping router"
        case "replace", "save-modalities", "save-and-test-modality": maintenanceMessage = "Applying configuration and restarting router"
        default: maintenanceMessage = "Working"
        }
        maintenanceStarted = Date()
        maintenanceProgress.startAnimation(nil)
        updateMaintenanceProgress()
        // Ask for administrator authorization only for maintenance. Pass data as quoted arguments.
        let script = """
        on run argv
            set commandText to "/usr/local/ixc/ixc-router-control " & quoted form of item 1 of argv
            repeat with i from 2 to count of argv
                set commandText to commandText & " " & quoted form of item i of argv
            end repeat
            with timeout of 900 seconds
                do shell script commandText with administrator privileges
            end timeout
        end run
        """
        DispatchQueue.global().async {
            let result: (Int32, String)
            if action == "support-send" || action == "support-list" {
                // Log actions only read the operator's files/config and run in the GUI user's Keychain session.
                result = Self.run("/usr/local/ixc/ixc-router-control", ["config", action] + [argument, target].compactMap { $0 })
            } else {
                result = Self.run("/usr/bin/osascript", ["-e", script, "--", action] + [argument, target].compactMap { $0 })
            }
            let (code, output) = result
            DispatchQueue.main.async {
                self.busy = false
                self.maintenanceStarted = nil
                self.maintenanceProgress.stopAnimation(nil)
                if self.controlsWindow?.isVisible == true, self.controlsWindow?.attachedSheet == nil {
                    NSApp.activate(ignoringOtherApps: true)
                    self.controlsWindow?.makeKeyAndOrderFront(nil)
                }
                self.refresh()
                if ["start", "replace", "save-modalities", "save-and-test-modality"].contains(action) {
                    self.nextEndpointRefresh = .distantPast
                    self.requestIdentityRefresh()
                    self.checkRouterEndpoint()
                }
                let details = output.trimmingCharacters(in: .whitespacesAndNewlines)
                let message = details.contains("(-128)") ? "Administrator approval was canceled."
                    : details.contains("(-1712)") ? "Administrator authorization or maintenance timed out. Check the service status before retrying."
                    : details
                completion(code, message)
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
