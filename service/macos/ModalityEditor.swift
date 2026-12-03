import AppKit

final class ModalityEditor: NSObject, NSTextFieldDelegate, NSWindowDelegate {
    struct TestResult: Decodable {
        let connected: Bool?
        let detail: String
    }

    struct SaveTestResult: Decodable {
        let revision: String?
        let result: TestResult
    }

    private struct Row {
        let id = UUID()
        var fields: [String]
        var result: TestResult?
    }

    private final class FlippedView: NSView {
        override var isFlipped: Bool { true }
    }

    private final class RowButton: SparkButton {
        var rowID: UUID?
    }

    private var revision: String
    private var original: [[String]]
    private let test: (String, @escaping (Bool?, String) -> Void) -> Void
    private let saveAndTest: (String, String, @escaping (SaveTestResult?, String) -> Void) -> Void
    private var rows: [Row]
    private let scroll = NSScrollView()
    private let save = SparkButton()
    private var window: NSWindow?
    private var payload: String?
    private var testing: UUID?
    private var applyingDraft = false
    private var fields: [[NSTextField]] = []
    private var statuses: [UUID: (NSTextField, NSButton)] = [:]

    init?(snapshot: String, test: @escaping (String, @escaping (Bool?, String) -> Void) -> Void,
          saveAndTest: @escaping (String, String, @escaping (SaveTestResult?, String) -> Void) -> Void) {
        guard let object = try? JSONSerialization.jsonObject(with: Data(snapshot.utf8)) as? [String: Any],
              let revision = object["revision"] as? String,
              let entries = object["entries"] as? [String: [Any]] else { return nil }
        original = entries.keys.sorted().map { id in [id] + (entries[id] ?? []).map { String(describing: $0) } }
        guard original.allSatisfy({ $0.count == 4 }) else { return nil }
        self.revision = revision
        self.test = test
        self.saveAndTest = saveAndTest
        rows = original.map { Row(fields: $0) }
        super.init()
    }

    func edit(attachedTo parent: NSWindow?, completion: @escaping (String?) -> Void) {
        let modal = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 790, height: 402),
                             styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
        modal.title = "DICOM Connections"
        modal.minSize = NSSize(width: 460, height: 310)
        modal.isReleasedWhenClosed = false
        modal.delegate = self
        RouterTheme.apply(to: modal)
        guard let content = modal.contentView else { completion(nil); return }

        let logo = NSImageView()
        if let url = Bundle.main.url(forResource: "SparkOrange", withExtension: "png") { logo.image = NSImage(contentsOf: url) }
        let title = NSTextField(labelWithString: "DICOM Connections")
        title.font = .systemFont(ofSize: 22, weight: .semibold)
        let add = icon("plus.circle", label: "Add modality", color: RouterTheme.accent, action: #selector(addRow))
        add.isBordered = false
        add.showsSparkBackground = false
        add.symbolConfiguration = NSImage.SymbolConfiguration(pointSize: 23, weight: .regular)
        let cancel = SparkButton(title: "Cancel", target: self, action: #selector(cancelEditing))
        cancel.keyEquivalent = "\u{1b}"
        save.title = "Save and Restart"
        save.target = self
        save.action = #selector(saveChanges)
        save.bezelStyle = .rounded
        save.isPrimary = true
        save.isEnabled = false
        RouterTheme.apply(to: scroll)
        scroll.hasHorizontalScroller = true
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true

        for view in [logo, title, add, scroll, cancel, save] {
            view.translatesAutoresizingMaskIntoConstraints = false
            content.addSubview(view)
        }
        NSLayoutConstraint.activate([
            logo.leadingAnchor.constraint(equalTo: content.leadingAnchor, constant: 20),
            logo.topAnchor.constraint(equalTo: content.topAnchor, constant: 15),
            logo.widthAnchor.constraint(equalToConstant: 36), logo.heightAnchor.constraint(equalToConstant: 36),
            title.centerXAnchor.constraint(equalTo: content.centerXAnchor), title.centerYAnchor.constraint(equalTo: logo.centerYAnchor),
            add.trailingAnchor.constraint(equalTo: content.trailingAnchor, constant: -20), add.centerYAnchor.constraint(equalTo: logo.centerYAnchor),
            add.widthAnchor.constraint(equalToConstant: 32), add.heightAnchor.constraint(equalToConstant: 27),
            scroll.topAnchor.constraint(equalTo: logo.bottomAnchor, constant: 14),
            scroll.leadingAnchor.constraint(equalTo: content.leadingAnchor, constant: 20),
            scroll.trailingAnchor.constraint(equalTo: content.trailingAnchor, constant: -20),
            scroll.bottomAnchor.constraint(equalTo: cancel.topAnchor, constant: -14),
            cancel.leadingAnchor.constraint(equalTo: scroll.leadingAnchor), cancel.bottomAnchor.constraint(equalTo: content.bottomAnchor, constant: -15),
            save.trailingAnchor.constraint(equalTo: scroll.trailingAnchor), save.centerYAnchor.constraint(equalTo: cancel.centerYAnchor)
        ])
        window = modal
        renderRows()
        if let parent, parent.isVisible {
            parent.beginSheet(modal) { [self] _ in
                modal.orderOut(nil)
                window = nil
                completion(payload)
            }
        } else {
            NSApp.activate(ignoringOtherApps: true)
            modal.center()
            NSApp.runModal(for: modal)
            modal.orderOut(nil)
            window = nil
            completion(payload)
        }
    }

    private func icon(_ symbol: String, label: String, color: NSColor, action: Selector, row: UUID? = nil) -> RowButton {
        let button = RowButton()
        button.image = NSImage(systemSymbolName: symbol, accessibilityDescription: label)
        button.imagePosition = .imageOnly
        button.contentTintColor = color
        button.isBordered = false
        button.toolTip = label
        button.setAccessibilityLabel(label)
        button.target = self
        button.action = action
        button.rowID = row
        return button
    }

    private func renderRows() {
        let offset = scroll.contentView.bounds.origin
        let document = FlippedView(frame: NSRect(x: 0, y: 0, width: 770, height: CGFloat(rows.count * 36 + 44)))
        let columns: [(String, CGFloat, CGFloat)] = [
            ("Name", 212, 142), ("AE Title", 362, 118), ("IP or Hostname", 488, 181), ("Port", 677, 52)
        ]
        fields = []
        statuses = [:]
        for (label, x, width) in columns {
            let heading = NSTextField(labelWithString: label)
            heading.textColor = RouterTheme.accent
            heading.frame = NSRect(x: x, y: 10, width: width, height: 20)
            document.addSubview(heading)
        }
        for (index, row) in rows.enumerated() {
            let y = CGFloat(index * 36 + 36)
            fields.append(columns.enumerated().map { column, spec in
                let field = NSTextField(string: row.fields[column])
                field.frame = NSRect(x: spec.1, y: y, width: spec.2, height: 24)
                field.setAccessibilityLabel(spec.0)
                field.delegate = self
                field.tag = index * columns.count + column
                document.addSubview(field)
                return field
            })
            let testButton = icon("arrow.clockwise", label: "Test DICOM connection", color: RouterTheme.accent, action: #selector(testRow(_:)), row: row.id)
            let help = icon("questionmark", label: "Troubleshoot DICOM connection", color: RouterTheme.accent, action: #selector(helpRow(_:)), row: row.id)
            let trash = icon("trash", label: "Remove modality", color: .systemRed, action: #selector(removeRow(_:)), row: row.id)
            let status = NSTextField(labelWithString: "")
            status.frame = NSRect(x: 86, y: y + 3, width: 91, height: 20)
            document.addSubview(status)
            testButton.title = "Test"
            testButton.imagePosition = .imageLeading
            testButton.frame = NSRect(x: 12, y: y, width: 67, height: 24)
            document.addSubview(testButton)
            for (button, x) in [(help, 177.0), (trash, 735)] {
                button.frame = NSRect(x: x, y: y, width: 29, height: 24)
                document.addSubview(button)
            }
            statuses[row.id] = (status, help)
            updateStatus(for: row)
        }
        let inputs = fields.flatMap { $0 }
        for (current, next) in zip(inputs, inputs.dropFirst()) { current.nextKeyView = next }
        scroll.documentView = document
        scroll.contentView.scroll(to: offset)
        scroll.reflectScrolledClipView(scroll.contentView)
    }

    private func updateStatus(for row: Row) {
        guard let (label, help) = statuses[row.id] else { return }
        let connected = row.result?.connected
        label.stringValue = testing == row.id ? "Testing…" : connected.map { $0 ? "● Passed" : "● Failed" } ?? (row.result == nil ? "" : "● Unavailable")
        label.textColor = connected.map { $0 ? .systemGreen : .systemRed } ?? .secondaryLabelColor
        label.toolTip = row.result?.detail
        help.isHidden = row.result == nil || connected == true
    }

    func controlTextDidChange(_ notification: Notification) {
        guard let field = notification.object as? NSTextField else { return }
        let row = field.tag / 4
        guard rows.indices.contains(row) else { return }
        rows[row].fields[field.tag % 4] = field.stringValue
        rows[row].result = nil
        updateStatus(for: rows[row])
        updateSave()
    }

    func control(_ control: NSControl, textView: NSTextView, doCommandBy command: Selector) -> Bool {
        guard let field = control as? NSTextField else { return false }
        let step: Int
        switch command {
        case #selector(NSResponder.insertTab(_:)): step = 1
        case #selector(NSResponder.insertBacktab(_:)): step = -1
        default: return false
        }
        let inputs = fields.flatMap { $0 }
        let target = field.tag + step
        guard inputs.indices.contains(target), let window else { return false }
        inputs[target].scrollToVisible(inputs[target].bounds)
        return window.makeFirstResponder(inputs[target])
    }

    private func updateSave() { save.isEnabled = testing == nil && rows.map(\.fields) != original }

    @objc private func addRow() {
        guard !applyingDraft else { return }
        window?.makeFirstResponder(nil)
        rows.append(Row(fields: ["", "", "", "104"]))
        renderRows()
        updateSave()
        if let field = fields.last?.first {
            window?.makeFirstResponder(field)
            field.scrollToVisible(field.bounds)
        }
    }

    @objc private func removeRow(_ button: RowButton) {
        guard !applyingDraft, let id = button.rowID else { return }
        window?.makeFirstResponder(nil)
        rows.removeAll { $0.id == id }
        renderRows()
        updateSave()
    }

    @objc private func testRow(_ button: RowButton) {
        guard testing == nil, let row = rows.first(where: { $0.id == button.rowID }) else { return }
        guard original.contains(row.fields) else {
            let alert = RouterDialog()
            alert.messageText = "Save and test this modality?"
            alert.informativeText = "This saves all pending modality changes and restarts the router before testing the selected row."
            alert.addButton(withTitle: "Cancel")
            alert.addButton(withTitle: "Save, Restart and Test")
            alert.presentSpark(attachedTo: window) { answer in
                if answer == .alertSecondButtonReturn { self.applyDraftAndTest(row.id) }
            }
            return
        }
        testing = row.id
        updateSave()
        updateStatus(for: row)
        test(row.fields[0]) { [weak self] connected, detail in
            guard let self else { return }
            self.testing = nil
            self.updateSave()
            guard let index = self.rows.firstIndex(where: { $0.id == row.id }) else { return }
            if self.rows[index].fields == row.fields {
                self.rows[index].result = TestResult(connected: connected, detail: detail)
            }
            self.updateStatus(for: self.rows[index])
        }
    }

    @objc private func helpRow(_ button: RowButton) {
        guard let row = rows.first(where: { $0.id == button.rowID }), let result = row.result else { return }
        message("Troubleshoot Verify · \(row.fields[0])", detail: RouterTheme.connectionHelp("Verify", detail: result.detail))
    }

    private func message(_ title: String, detail: String = "") {
        let alert = RouterDialog()
        alert.messageText = title
        alert.informativeText = detail
        alert.presentSpark(attachedTo: window)
    }

    private func applyDraftAndTest(_ id: UUID) {
        guard let payload = makePayload(), let row = rows.first(where: { $0.id == id }) else { return }
        let target = row.fields[0].trimmingCharacters(in: .whitespacesAndNewlines)
        applyingDraft = true
        testing = id
        fields.flatMap { $0 }.forEach { $0.isEnabled = false }
        updateSave()
        updateStatus(for: row)
        saveAndTest(payload, target) { [weak self] response, detail in
            guard let self else { return }
            self.applyingDraft = false
            self.testing = nil
            guard let response else {
                self.fields.flatMap { $0 }.forEach { $0.isEnabled = true }
                self.updateSave()
                self.updateStatus(for: row)
                self.message("Could Not Save Modalities", detail: detail)
                return
            }
            guard let revision = response.revision else {
                self.finishEditing()
                self.message("Modalities Saved", detail: response.result.detail)
                return
            }
            self.revision = revision
            for index in self.rows.indices {
                self.rows[index].fields = self.rows[index].fields.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                if let port = Int(self.rows[index].fields[3]) { self.rows[index].fields[3] = String(port) }
                self.rows[index].result = self.rows[index].id == id ? response.result : nil
            }
            self.original = self.rows.map(\.fields)
            self.renderRows()
            self.updateSave()
        }
    }

    private func makePayload() -> String? {
        window?.makeFirstResponder(nil)
        var entries: [String: [Any]] = [:]
        for row in rows {
            let values = row.fields.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            guard !values[0].isEmpty, entries[values[0]] == nil, let port = Int(values[3]) else {
                message("Enter a unique name and a numeric port for every modality.")
                return nil
            }
            entries[values[0]] = [values[1], values[2], port]
        }
        guard let data = try? JSONSerialization.data(withJSONObject: ["revision": revision, "DICOM_MODALITIES": entries]) else { return nil }
        return data.base64EncodedString()
    }

    @objc private func saveChanges() {
        guard !applyingDraft, let prepared = makePayload() else { return }
        payload = prepared
        finishEditing()
    }

    private func finishEditing() {
        guard let window else { return }
        if let parent = window.sheetParent {
            parent.endSheet(window)
        } else {
            NSApp.stopModal()
        }
    }

    @objc private func cancelEditing() {
        if !applyingDraft { finishEditing() }
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        cancelEditing()
        return false
    }
}
