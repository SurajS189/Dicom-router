import AppKit

enum RouterTheme {
    static let background = NSColor(srgbRed: 0.098, green: 0.102, blue: 0.212, alpha: 1)
    static let surface = NSColor(srgbRed: 0.137, green: 0.153, blue: 0.282, alpha: 1)
    static let border = NSColor(srgbRed: 0.227, green: 0.259, blue: 0.412, alpha: 1)
    static let buttonOutline = NSColor(srgbRed: 0.66, green: 0.68, blue: 0.74, alpha: 1)
    static let accent = NSColor(srgbRed: 0.51, green: 0.85, blue: 0.97, alpha: 1)

    static func connectionHelp(_ check: String, detail: String) -> String {
        let explanation: String
        let checklist: String
        if check == "Cloud" {
            explanation = "The router has not verified that it can connect and authenticate to SPARK Cloud."
            checklist = """
            1. Download the router configuration from SPARK CS Portal. Select the correct environment and confirm that the router username and password are current.
            2. Update the computer’s trusted certificates. If antivirus or TLS inspection blocks the connection, ask IT to allow HTTPS to the configured SPARK API host.
            """
        } else {
            explanation = check == "Ping"
                ? "The router has not received an ICMP reply. Some devices block ping even when DICOM works."
                : "The router has not verified the DICOM connection to this modality."
            checklist = """
            1. Confirm both machines have stable IP addresses (static or DHCP reservations). Verify the IP address, AE Title, and DICOM port configured on both sides.
            2. Check the subnet mask and confirm the machines are on the same subnet or have a route between them. The first three IPv4 octets match on a /24 subnet.
            3. Ask IT to allow the router’s configured DICOM listening port (4242 by default) and allow outbound traffic to the modality’s DICOM port.
            4. If antivirus intrusion detection blocks DICOM, ask IT for an exception scoped to the router, modality, and DICOM port.
            """
        }
        return [explanation, detail, checklist].filter { !$0.isEmpty }.joined(separator: "\n\n")
    }

    static func apply(to window: NSWindow) {
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = background
    }

    static func apply(to scroll: NSScrollView) {
        scroll.drawsBackground = true
        scroll.backgroundColor = surface
    }
}

class SparkButton: NSButton {
    var isPrimary = false { didSet { needsDisplay = true } }
    var showsSparkBackground = true
    var alignsToFullFrame = false

    override var alignmentRectInsets: NSEdgeInsets {
        // Our custom outline follows the frame. Native bezel insets would consume the row gap.
        alignsToFullFrame ? NSEdgeInsetsZero : super.alignmentRectInsets
    }

    override func draw(_ dirtyRect: NSRect) {
        let shape = NSBezierPath(roundedRect: bounds.insetBy(dx: 1, dy: 3), xRadius: 6, yRadius: 6)
        let activePrimary = isPrimary && isEnabled
        if showsSparkBackground {
            if activePrimary || isHighlighted {
                let fill = activePrimary ? RouterTheme.accent : NSColor.white.withAlphaComponent(0.12)
                fill.setFill()
                shape.fill()
            }
            if !activePrimary || window?.firstResponder === self {
                RouterTheme.buttonOutline.withAlphaComponent(isEnabled ? 1 : 0.45).setStroke()
                shape.lineWidth = window?.firstResponder === self ? 2 : 1
                shape.stroke()
            }
        }
        if image != nil {
            cell?.drawInterior(withFrame: bounds, in: self)
            return
        }

        // Measure the label independently of the native bezel to center it in the outline.
        let color: NSColor = activePrimary ? RouterTheme.background : .white.withAlphaComponent(isEnabled ? 1 : 0.45)
        let label = NSAttributedString(string: title, attributes: [
            .font: font ?? NSFont.systemFont(ofSize: NSFont.systemFontSize),
            .foregroundColor: color
        ])
        let size = label.size()
        label.draw(at: NSPoint(x: bounds.midX - size.width / 2, y: bounds.midY - size.height / 2))
    }
}

final class RouterDialog: NSObject, NSWindowDelegate {
    var messageText = ""
    var informativeText = ""

    private final class ActionButton: SparkButton {
        var response = NSApplication.ModalResponse.alertFirstButtonReturn
    }

    private final class DialogWindow: NSWindow {
        var onCancel: (() -> Void)?
        override func cancelOperation(_ sender: Any?) { onCancel?() }
    }

    private var buttons: [ActionButton] = []
    private var window: NSWindow?
    private var response = NSApplication.ModalResponse.alertFirstButtonReturn

    @discardableResult
    func addButton(withTitle title: String) -> NSButton {
        let button = ActionButton(title: title, target: self, action: #selector(choose(_:)))
        button.bezelStyle = .rounded
        button.response = NSApplication.ModalResponse(rawValue: NSApplication.ModalResponse.alertFirstButtonReturn.rawValue + buttons.count)
        if buttons.isEmpty { button.keyEquivalent = "\r" }
        buttons.append(button)
        return button
    }

    func presentSpark(attachedTo parent: NSWindow?, completion: @escaping (NSApplication.ModalResponse) -> Void = { _ in }) {
        if buttons.isEmpty { addButton(withTitle: "Close") }
        let width: CGFloat = 540
        let inset: CGFloat = 20
        let font = NSFont.systemFont(ofSize: 13)
        let measured = (informativeText as NSString).boundingRect(
            with: NSSize(width: width - 2 * inset - 32, height: .greatestFiniteMagnitude),
            options: [.usesLineFragmentOrigin, .usesFontLeading],
            attributes: [.font: font]
        )
        let bodyHeight = informativeText.isEmpty ? 0 : min(320, max(60, ceil(measured.height) + 30))
        let height = 110 + bodyHeight
        let dialog = DialogWindow(contentRect: NSRect(x: 0, y: 0, width: width, height: height),
                              styleMask: [.titled, .closable], backing: .buffered, defer: false)
        dialog.title = messageText
        dialog.titleVisibility = .hidden
        dialog.onCancel = { [weak self] in self?.dismiss() }
        dialog.isReleasedWhenClosed = false
        dialog.delegate = self
        RouterTheme.apply(to: dialog)
        guard let content = dialog.contentView else { completion(response); return }
        window = dialog

        let logo = NSImageView(frame: NSRect(x: inset, y: height - 48, width: 28, height: 28))
        if let url = Bundle.main.url(forResource: "SparkOrange", withExtension: "png") {
            logo.image = NSImage(contentsOf: url)
        }
        let heading = NSTextField(wrappingLabelWithString: messageText)
        heading.alignment = .center
        heading.font = .systemFont(ofSize: 17, weight: .semibold)
        heading.frame = NSRect(x: 56, y: height - 56, width: width - 112, height: 40)
        content.addSubview(logo)
        content.addSubview(heading)

        if bodyHeight > 0 {
            let scroll = NSTextView.scrollableTextView()
            scroll.frame = NSRect(x: inset, y: 54, width: width - 2 * inset, height: bodyHeight)
            RouterTheme.apply(to: scroll)
            if let message = scroll.documentView as? NSTextView {
                message.isEditable = false
                message.font = font
                message.textColor = .labelColor
                message.backgroundColor = RouterTheme.surface
                message.textContainerInset = NSSize(width: 10, height: 10)
                message.string = informativeText
                message.setAccessibilityLabel("Message")
            }
            content.addSubview(scroll)
        }

        // Button indexes retain their original meaning. Return accepts the safe first choice.
        var right = width - inset
        for (index, button) in buttons.enumerated().reversed() {
            let buttonWidth = max(82, button.fittingSize.width + 16)
            let x = index == 0 && buttons.count > 1 ? inset : right - buttonWidth
            button.frame = NSRect(x: x, y: 15, width: buttonWidth, height: 27)
            if index == 1 || buttons.count == 1 { button.isPrimary = true }
            content.addSubview(button)
            if index != 0 { right = x - 8 }
        }
        dialog.initialFirstResponder = buttons.first

        if let parent, parent.isVisible {
            parent.beginSheet(dialog) { [self] _ in
                dialog.orderOut(nil)
                window = nil
                completion(response)
            }
        } else {
            NSApp.activate(ignoringOtherApps: true)
            dialog.center()
            NSApp.runModal(for: dialog)
            dialog.orderOut(nil)
            window = nil
            completion(response)
        }
    }

    @objc private func choose(_ button: ActionButton) {
        response = button.response
        dismiss()
    }

    private func dismiss() {
        guard let window else { return }
        if let parent = window.sheetParent { parent.endSheet(window) }
        else { NSApp.stopModal() }
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        dismiss()
        return false
    }
}
