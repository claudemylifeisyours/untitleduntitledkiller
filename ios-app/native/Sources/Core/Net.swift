import Foundation
import Network

/// Whether this iPhone has a connection right now, so work that only needs files already on the phone never waits on
/// the server (owner, Dec 8: "any function that can be done locally with files already installed should be allowed to").
@MainActor final class Net: ObservableObject {
    static let shared = Net()
    @Published private(set) var online = true
    private let monitor = NWPathMonitor()
    private init() {
        monitor.pathUpdateHandler = { path in
            let on = path.status == .satisfied
            Task { @MainActor in
                let back = on && !Net.shared.online
                Net.shared.online = on
                if back { NotificationCenter.default.post(name: Net.back, object: nil) }
            }
        }
        monitor.start(queue: DispatchQueue(label: "compass.net"))
    }
    /// Posted when the connection comes back.
    static let back = Notification.Name("compass.net.back")
}
