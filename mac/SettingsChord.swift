import Cocoa
import Carbon.HIToolbox

// A modifier-only shortcut has no NSMenuItem key equivalent. Require the
// entire down/down/up/up sequence so ⇧⌘S and text selection stay independent.
struct SettingsChord {
    private enum Phase {
        case idle, first(NSEvent.ModifierFlags), both, releasing(NSEvent.ModifierFlags)
    }
    private var phase = Phase.idle
    private var initialKeyDownCount: UInt32 = 0

    mutating func cancel() { phase = .idle }

    mutating func flagsChanged(_ keyCode: UInt16, flags: NSEvent.ModifierFlags, keyDownCount: UInt32) -> Bool {
        let changed: NSEvent.ModifierFlags
        switch Int(keyCode) {
        case kVK_Command, kVK_RightCommand: changed = .command
        case kVK_Shift, kVK_RightShift: changed = .shift
        default: cancel(); return false
        }
        let pair: NSEvent.ModifierFlags = [.command, .shift]
        let held = flags.intersection([.command, .shift, .control, .option, .function])
        switch phase {
        case .idle where held == changed:
            initialKeyDownCount = keyDownCount
            phase = .first(changed)
        case .first(let first) where first != changed && held == pair:
            phase = .both
        case .both where held == pair.subtracting(changed):
            phase = .releasing(held)
        case .releasing(let last) where changed == last && held.isEmpty:
            cancel()
            // macOS can consume a keyDown (for example, a screenshot shortcut)
            // before it reaches our local event monitor. Compare counts only.
            return initialKeyDownCount == keyDownCount
        default: cancel()
        }
        return false
    }
}
