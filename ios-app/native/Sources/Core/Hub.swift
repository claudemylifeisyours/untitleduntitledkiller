import Foundation
import UIKit

/// Compass Connect (the server's DeviceHub, /v1/hub): this phone's place among the account's devices, and commands to
/// them. Used for "Open in FL Studio": the phone asks the account's computer (the desktop app, where canOpenDaw is
/// true) to open the song's DAW project there (cmd daw-open {trackId}), as the phone web app does.
@MainActor final class Hub: ObservableObject {
    static let shared = Hub()
    struct Device: Identifiable, Hashable { var id: String; var name: String; var kind: String; var canOpenDaw: Bool }
    @Published private(set) var devices: [Device] = []

    /// This phone's device id, made once and kept.
    let deviceId: String = {
        if let d = UserDefaults.standard.string(forKey: "hub.device") { return d }
        let d = "ios-" + UUID().uuidString.lowercased(); UserDefaults.standard.set(d, forKey: "hub.device"); return d
    }()

    /// The account's computer that can open DAW projects, if one is known.
    var computer: Device? { devices.first { $0.kind == "desktop" && $0.canOpenDaw } }

    /// Says this phone is here and reads the other devices.
    func register() async {
        let body: [String: Any] = ["deviceId": deviceId, "name": UIDevice.current.name, "kind": "phone", "os": "ios", "sync": true, "canPlay": true, "canOpenDaw": false]
        if let j = try? await API.json("/v1/hub/register", method: "POST", body: body) { read(j) }
    }

    func refresh() async {
        if let j = try? await API.json("/v1/hub?device=" + deviceId) { read(j) } else { await register() }
    }

    private func read(_ j: [String: Any]) {
        let L = (j["devices"] as? [[String: Any]]) ?? []
        devices = L.compactMap { d in
            guard let id = d["id"] as? String, id != deviceId else { return nil }
            return Device(id: id, name: (d["name"] as? String) ?? "Computer", kind: (d["kind"] as? String) ?? "", canOpenDaw: (d["canOpenDaw"] as? Bool) ?? false)
        }
    }

    /// Opens the song's DAW project on the computer. Throws with a plain reason when no computer can do it.
    func openInDAW(trackId: String) async throws -> String {
        if computer == nil { await refresh() }
        guard let pc = computer else {
            throw API.Failure(message: "Open Compass Music Player on your computer, signed in to this account, to open the project there.", status: 0)
        }
        _ = try await API.json("/v1/hub/cmd", method: "POST", body: ["device": deviceId, "to": pc.id, "cmd": "daw-open", "args": ["trackId": trackId]])
        return pc.name
    }
}
