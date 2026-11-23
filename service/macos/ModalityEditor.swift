import AppKit

final class ModalityEditor: NSObject, NSTableViewDataSource, NSTableViewDelegate {
    private let revision: String
    private let saved: [String: [Any]]
    private let test: (String) -> Void
    private let table = NSTableView()
    private var rows: [[String]]

    init?(snapshot: String, test: @escaping (String) -> Void) {
        guard let data = snapshot.data(using: .utf8),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let revision = object["revision"] as? String,
              let entries = object["entries"] as? [String: [Any]] else { return nil }
        self.revision = revision
        saved = entries
        self.test = test
        rows = entries.keys.sorted().map { id in
            [id] + (entries[id] ?? []).map { String(describing: $0) }
        }
        guard rows.allSatisfy({ $0.count == 4 }) else { return nil }
        super.init()
    }

    func numberOfRows(in tableView: NSTableView) -> Int { rows.count }

    func tableView(_ tableView: NSTableView, objectValueFor tableColumn: NSTableColumn?, row: Int) -> Any? {
        guard let id = tableColumn?.identifier.rawValue, let column = Int(id) else { return nil }
        return rows[row][column]
    }

    func tableView(_ tableView: NSTableView, setObjectValue object: Any?, for tableColumn: NSTableColumn?, row: Int) {
        guard let id = tableColumn?.identifier.rawValue, let column = Int(id) else { return }
        rows[row][column] = object as? String ?? ""
    }

    @objc private func addRow() {
        rows.append(["", "", "", "104"])
        table.reloadData()
        table.editColumn(0, row: rows.count - 1, with: nil, select: true)
    }

    @objc private func removeRow() {
        let row = table.selectedRow
        guard rows.indices.contains(row) else { return }
        table.abortEditing()
        rows.remove(at: row)
        table.reloadData()
    }

    @objc private func testRow() {
        let row = table.selectedRow
        guard rows.indices.contains(row) else { return }
        let id = rows[row][0]
        // C-ECHO runs against the active Orthanc table. Drafts take effect only after applying them.
        guard let entry = saved[id], entry.map({ String(describing: $0) }) == Array(rows[row].dropFirst()) else {
            message("Save the change before testing this modality.")
            return
        }
        test(id)
    }

    private func message(_ text: String) {
        let alert = NSAlert()
        alert.messageText = text
        alert.runModal()
    }

    func edit() -> String? {
        table.dataSource = self
        table.delegate = self
        table.usesAlternatingRowBackgroundColors = true
        for (index, pair) in zip(["Name", "AE Title", "IP or Hostname", "Port"], [130.0, 120, 175, 65]).enumerated() {
            let column = NSTableColumn(identifier: NSUserInterfaceItemIdentifier(String(index)))
            column.title = pair.0
            column.width = pair.1
            column.isEditable = true
            table.addTableColumn(column)
        }
        let scroll = NSScrollView(frame: NSRect(x: 0, y: 38, width: 510, height: 238))
        scroll.documentView = table
        scroll.hasVerticalScroller = true
        let commands = NSStackView(views: [
            NSButton(title: "Add", target: self, action: #selector(addRow)),
            NSButton(title: "Remove Selected", target: self, action: #selector(removeRow)),
            NSButton(title: "Test Selected", target: self, action: #selector(testRow))
        ])
        commands.frame = NSRect(x: 0, y: 0, width: 510, height: 32)
        commands.distribution = .gravityAreas
        let content = NSView(frame: NSRect(x: 0, y: 0, width: 510, height: 276))
        content.addSubview(scroll)
        content.addSubview(commands)

        let alert = NSAlert()
        alert.messageText = "DICOM Modalities"
        alert.informativeText = "Double-click a cell to edit it. Saving restarts the router and checks that Orthanc loaded the new entries."
        alert.addButton(withTitle: "Cancel")
        alert.addButton(withTitle: "Save and Restart")
        alert.accessoryView = content
        while alert.runModal() == .alertSecondButtonReturn {
            alert.window.makeFirstResponder(nil)
            var entries: [String: [Any]] = [:]
            for row in rows {
                let fields = row.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                if entries[fields[0]] != nil { break }
                guard !fields[0].isEmpty, let port = Int(fields[3]) else { break }
                entries[fields[0]] = [fields[1], fields[2], port]
            }
            if entries.count == rows.count,
               let data = try? JSONSerialization.data(withJSONObject: ["revision": revision, "DICOM_MODALITIES": entries]) {
                return data.base64EncodedString()
            }
            message("Enter a unique name and a numeric port for every modality.")
        }
        return nil
    }
}
