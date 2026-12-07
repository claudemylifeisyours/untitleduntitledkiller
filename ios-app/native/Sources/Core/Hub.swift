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

    // MARK: live library sync (owner: changes made on another device have to show here right away)
    // The hub snapshot carries lib {n, at, from}: n goes up each time the account's cloud library changes (a song added, a
    // cover changed, any edit), from is the device that made it. A socket is open while the app is in front; when n moves
    // and the change came from another device, the library is read again.
    private var socket: URLSessionWebSocketTask?
    private var libN: Int?
    private var socketFails = 0
    private var pingTask: Task<Void, Never>?
    private var reloadTask: Task<Void, Never>?

    /// Opens the live connection (when the app comes to the front). Safe to call again.
    func connect() async {
        guard socket == nil, Auth.shared.user != nil else { return }
        guard let r = try? await API.json("/v1/hub/ws-ticket", body: ["device": deviceId]), let path = r["url"] as? String,
              var comps = URLComponents(url: API.url(path), resolvingAgainstBaseURL: true), socket == nil else { return }
        comps.scheme = comps.scheme == "http" ? "ws" : "wss"
        guard let url = comps.url else { return }
        let task = URLSession.shared.webSocketTask(with: url)
        socket = task; task.resume(); receive(task)
        pingTask?.cancel()
        pingTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 25_000_000_000)
                guard let self, let t = self.socket, t === task else { return }
                t.sendPing { _ in }
            }
        }
    }

    /// Closes it (app in the background, or signed out). The library is read again on the next connect if it moved meanwhile.
    func disconnect() {
        pingTask?.cancel(); pingTask = nil
        socket?.cancel(with: .goingAway, reason: nil); socket = nil
    }

    private func receive(_ task: URLSessionWebSocketTask) {
        task.receive { [weak self] result in
            Task { @MainActor in
                guard let self, self.socket === task else { return }
                switch result {
                case .failure:
                    self.socket = nil; self.socketFails += 1
                    let wait = UInt64(min(30, 2 * self.socketFails)) * 1_000_000_000
                    Task { try? await Task.sleep(nanoseconds: wait); await self.connect() }
                case .success(let msg):
                    self.socketFails = 0
                    var text: String?
                    switch msg {
                    case .string(let s): text = s
                    case .data(let d): text = String(data: d, encoding: .utf8)
                    @unknown default: text = nil
                    }
                    if let text, let d = text.data(using: .utf8), let ev = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any], (ev["t"] as? String) == "hub" { self.read(ev) }
                    if self.socket === task { self.receive(task) }
                }
            }
        }
    }

    /// The library moved on another device: read it again (a short wait, so a burst of changes is one read).
    private func libIn(_ j: [String: Any]) {
        guard let lib = j["lib"] as? [String: Any], let n = lib["n"] as? Int else { return }
        let first = libN == nil, from = (lib["from"] as? String) ?? ""
        defer { libN = n }
        if first || n == libN || from == deviceId { return }
        reloadTask?.cancel()
        reloadTask = Task { try? await Task.sleep(nanoseconds: 600_000_000); if !Task.isCancelled { await Library.shared.load() } }
    }

    private func read(_ j: [String: Any]) {
        libIn(j)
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
