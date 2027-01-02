// swiftc mac/SettingsChord.swift tests/mac-settings-chord.swift -o /tmp/check-settings-chord
import Cocoa
import Carbon.HIToolbox

@main
struct SettingsChordTests {
    static func main() {
        var gesture = SettingsChord()
        let pair: NSEvent.ModifierFlags = [.command,.shift]
        func send(_ key: Int, _ flags: NSEvent.ModifierFlags, _ count: UInt32 = 10, opens: Bool = false) {
            let result = gesture.flagsChanged(UInt16(key), flags:flags, keyDownCount:count)
            precondition(result == opens, "Unexpected settings action for key \(key) with flags \(flags)")
        }
        for cmd in [kVK_Command,kVK_RightCommand] {
            for shift in [kVK_Shift,kVK_RightShift] {
                for commandFirst in [true,false] {
                    for commandUpFirst in [true,false] {
                        send(commandFirst ? cmd : shift,commandFirst ? .command : .shift)
                        send(commandFirst ? shift : cmd,pair)
                        send(commandUpFirst ? cmd : shift,commandUpFirst ? .shift : .command)
                        send(commandUpFirst ? shift : cmd,[],opens:true)
                    }
                }
            }
        }
        func begin() {send(kVK_Command,.command); send(kVK_Shift,pair)}
        func release(_ count: UInt32 = 10) {send(kVK_Shift,.command,count); send(kVK_Command,[],count)}
        send(kVK_Shift,.shift)
        send(kVK_Shift,[])
        begin()
        gesture.cancel() // Another key, mouse click, scrolling or focus loss.
        release()
        begin()
        release(11) // macOS handled a key without sending a local keyDown.
        begin()
        send(kVK_Option,[.command,.shift,.option])
        send(kVK_Option,pair)
        release()
        send(kVK_Command,.command)
        gesture.cancel()
        send(kVK_Shift,pair)
        release()
        begin()
        send(kVK_Shift,.command)
        gesture.cancel()
        send(kVK_Command,[])
        begin()
        send(kVK_Command,.shift)
        send(kVK_Shift,[],opens:true)
        print("Settings chord checks passed.")
    }
}
