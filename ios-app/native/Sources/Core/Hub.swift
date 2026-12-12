import Foundation
import UIKit
import Combine

/// Compass Connect (the server's DeviceHub, /v1/hub): this phone's place among the account's devices, and commands to
/// them. Used for "Open in FL Studio": the phone asks the account's computer (the desktop app, where canOpenDaw is
/// true) to open the song's DAW project there (cmd daw-open {trackId}), as the phone web app does.
@MainActor final class Hub: ObservableObject {
    static let shared = Hub()
    struct Device: Identifiable, Hashable {
        var id: String; var name: String; var kind: String; var canOpenDaw: Bool
        var label = ""; var online = true; var canPlay = true; var sync = true
    }
    /// What the active device plays (the snapshot's state, as the web phone client reads it).
    struct RState: Equatable, Hashable {
        var colId: String?
        var trackIds: [String] = []
        var index = 0
        var title = ""
        var artist = ""
        var album = ""
        var position: Double = 0
        var duration: Double = 0
        var paused = true
        var volume: Double = 1
        var muted = false
        var repeatMode = "off"
        var updatedAt: Double = 0
        init(_ d: [String: Any]) {
            func num(_ x: Any?) -> Double { (x as? NSNumber)?.doubleValue ?? 0 }
            colId = d["colId"] as? String
            trackIds = (d["trackIds"] as? [String]) ?? []
            index = Int(num(d["index"]))
            title = (d["title"] as? String) ?? ""
            artist = (d["artist"] as? String) ?? ""
            album = (d["album"] as? String) ?? ""
            position = num(d["position"]); duration = num(d["duration"])
            paused = (d["paused"] as? Bool) ?? true
            volume = d["volume"] == nil ? 1 : num(d["volume"])
            muted = (d["muted"] as? Bool) ?? false
            repeatMode = (d["repeat"] as? String) ?? "off"
            updatedAt = num(d["updatedAt"])
        }
    }
    /// Another device is the one playing: its name and what it plays.
    struct Remote: Equatable { var device: Device; var state: RState }

    /// The other devices of the account (this phone is left out).
    @Published private(set) var devices: [Device] = []
    @Published private(set) var active: String?
    /// Set while another online device is the active one and Playback sync is on.
    @Published private(set) var remote: Remote?
    /// A short plain message for the player to show (a command that failed, a move that began).
    @Published var toast: String?
    /// Playback sync, on by default (owner, Dec 7: "exactly how Spotify handles it"). Playing on your own when another device
    /// plays turns it off for this session only (`sessionOff`); the switch in Settings and in the player's devices sheet keeps it.
    @Published private(set) var syncOn: Bool = (UserDefaults.standard.object(forKey: "hub.sync") as? Bool) ?? true
    @Published private(set) var sessionOff = false
    private var rawState: RState?
    private var seenSnapshot = false
    private var skew: Double = 0
    private var seenCmds: [String] = []
    private var quiet = 0
    /// True while this phone applies a command from another device: the player's own keys then act locally.
    private(set) var applying = false
    private var target: String?
    private var handoff: (to: String, xid: String)?
    private var handoffTask: Task<Void, Never>?
    private var pushTask: Task<Void, Never>?
    private var bag: Set<AnyCancellable> = []

    /// This phone's device id, made once and kept.
    let deviceId: String = {
        if let d = UserDefaults.standard.string(forKey: "hub.device") { return d }
        let d = "ios-" + UUID().uuidString.lowercased(); UserDefaults.standard.set(d, forKey: "hub.device"); return d
    }()

    /// The account's computer that can open DAW projects, if one is known.
    var computer: Device? { devices.first { $0.kind == "desktop" && $0.canOpenDaw && $0.online } }
    /// Another online device can take playback (Playback sync on): the devices key flashes green.
    var syncReady: Bool { syncOn && devices.contains { $0.online && $0.canPlay && $0.sync } }

    private init() { observePlayer() }

    /// Says this phone is here and reads the other devices.
    func register() async {
        let body: [String: Any] = ["deviceId": deviceId, "name": UIDevice.current.name, "kind": "phone", "os": "ios", "sync": syncOn, "canPlay": true, "canOpenDaw": false]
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
        // a link already open is checked: one that died quietly (the phone asleep, the network changed) still looked open,
        // and the server kept sending playback commands into it, so another device's controls did nothing (owner, Dec 8)
        if let s = socket { s.sendPing { [weak self] e in if e != nil { Task { @MainActor in self?.drop(s) } } }; return }
        guard Auth.shared.user != nil else { return }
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
                // the server's own ping: it marks this phone as here; a send that fails means the link is gone
                t.send(.string("{\"t\":\"ping\"}")) { [weak self] e in if e != nil { Task { @MainActor in self?.drop(t) } } }
            }
        }
    }

    /// A link found dead: closed and opened again, so commands from other devices reach this phone.
    private func drop(_ task: URLSessionWebSocketTask) {
        guard socket === task else { return }
        task.cancel(with: .goingAway, reason: nil); socket = nil
        Task { await connect() }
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
                    if let text, let d = text.data(using: .utf8), let ev = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] { self.event(ev) }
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

    private func event(_ ev: [String: Any]) {
        switch (ev["t"] as? String) ?? "" {
        case "hub": read(ev)
        case "cmd": handle(ev)
        case "pong": if let n = (ev["now"] as? NSNumber)?.doubleValue { skew = n - nowLocal() }
        default: break
        }
    }

    private func nowLocal() -> Double { Date().timeIntervalSince1970 * 1000 }
    /// The server's clock now, in ms.
    private func nowServer() -> Double { nowLocal() + skew }

    private func read(_ j: [String: Any]) {
        libIn(j)
        if let n = (j["now"] as? NSNumber)?.doubleValue { skew = n - nowLocal() }
        let L = (j["devices"] as? [[String: Any]]) ?? []
        // assigned only when they changed: every hub message used to republish them and redraw the player and island
        let nd: [Device] = L.compactMap { d in
            guard let id = d["id"] as? String, id != deviceId else { return nil }
            var x = Device(id: id, name: (d["name"] as? String) ?? "Computer", kind: (d["kind"] as? String) ?? "", canOpenDaw: (d["canOpenDaw"] as? Bool) ?? false)
            x.label = (d["label"] as? String) ?? ""
            x.online = (d["online"] as? Bool) ?? true
            x.canPlay = (d["canPlay"] as? Bool) ?? true
            x.sync = (d["sync"] as? Bool) ?? true
            return x
        }
        if nd != devices { devices = nd }
        let was = active
        let na = j["active"] as? String
        if na != active { active = na }
        rawState = (j["state"] as? [String: Any]).map { RState($0) }
        refreshRemote()
        let moved = active != was && active != nil && active != deviceId
        if moved, seenSnapshot, quiet == 0, syncOn, remote != nil, Player.shared.playing { Player.shared.pause() } // another device took over: this one stops
        if let h = handoff, active == h.to { endHandoff() }
        seenSnapshot = true
        for c in (j["cmds"] as? [[String: Any]]) ?? [] { handle(c) }
    }

    private func refreshRemote() {
        var r: Remote?
        if syncOn, let a = active, a != deviceId, let s = rawState, let d = devices.first(where: { $0.id == a }), d.online { r = Remote(device: d, state: s) }
        if r != remote { remote = r }
    }

    /// Where the other device is in its song now (what it reported, plus the time since, in server time).
    func position(_ s: RState) -> Double {
        if s.paused { return s.position }
        let cap: Double = s.duration > 0 ? s.duration : 86400
        let more: Double = max(0, nowServer() - s.updatedAt) / 1000
        return min(cap, s.position + more)
    }

    // MARK: Playback sync (the Settings switch)

    /// session: only until the app is closed (the "Play on this iPhone" answer); the stored choice stays as it was.
    func setSync(_ on: Bool, session: Bool = false) {
        if !session { UserDefaults.standard.set(on, forKey: "hub.sync") }
        sessionOff = session && !on
        syncOn = on
        if !on { target = nil; endHandoff() }
        refreshRemote()
        Task { await register(); if on { await connect() } }
    }

    // MARK: sending commands to another device

    private func send(_ to: String, _ cmd: String, _ args: [String: Any]) async -> Bool {
        let body: [String: Any] = ["device": deviceId, "to": to, "cmd": cmd, "args": args]
        do { _ = try await API.json("/v1/hub/cmd", method: "POST", body: body); return true }
        catch { say((error as? API.Failure)?.message ?? error.localizedDescription); return false }
    }

    private func say(_ s: String) {
        toast = s
        Task { try? await Task.sleep(for: .seconds(3)); if toast == s { toast = nil } }
    }

    enum Drive { case toggle, next, prev, seek(Double) }

    /// The player's keys while another device plays: the command goes to that device. False: play here as usual.
    func drive(_ k: Drive) -> Bool {
        guard !applying, syncOn, let r = remote else { return false }
        var s = r.state
        s.position = position(s); s.updatedAt = nowServer()
        var cmd = ""
        var args: [String: Any] = [:]
        switch k {
        case .toggle: cmd = s.paused ? "resume" : "pause"; s.paused.toggle()
        case .next: cmd = "next"
        case .prev: cmd = "prev"
        case .seek(let x): cmd = "seek"; args = ["position": x]; s.position = x
        }
        remote = Remote(device: r.device, state: s)
        let to: String = r.device.id
        let name: String = cmd
        let body: [String: Any] = args
        Task { _ = await send(to, name, body) }
        return true
    }

    /// A new song or album started while another device plays (or was picked): it plays there, as on the web app.
    func routePlay(_ items: [QueueItem], at i: Int, shuffled: Bool = false) -> Bool {
        guard !applying, syncOn, items.indices.contains(i) else { return false }
        // another device is playing but was not picked here: it plays here, no question (owner, Dec 8: "play on whatever device you push playback on")
        if let r = remote, target != r.device.id { return false }
        var dest: Device? = remote?.device
        if dest == nil, let t = target { dest = devices.first { $0.id == t && $0.online && $0.canPlay && $0.sync } }
        guard let d = dest else { return false }
        let ids: [String] = items.compactMap { wireId($0) }
        guard ids.count == items.count, ids.count <= 500 else { return false }
        var args: [String: Any] = ["trackIds": ids, "index": i]
        if let c = items[i].colId { args["colId"] = c }
        target = d.id
        Task { if await send(d.id, "play", args) { say("Playing on " + d.name) } }
        return true
    }

    private func wireId(_ it: QueueItem) -> String? {
        if let t = it.trackId { return t }
        if it.release != nil { return it.id }
        return nil
    }

    /// Moves what plays to another device (or, with a nil device, brings it back to this phone).
    func transfer(to d: Device?) async {
        target = nil
        guard let d else { await pullHere(); return }
        if let r = remote {
            if r.device.id == d.id { target = d.id; return } // already playing there: it stays the one new songs go to
            let s = r.state
            var a: [String: Any] = ["trackIds": s.trackIds, "index": s.index, "position": position(s), "paused": false, "volume": s.volume, "muted": s.muted, "repeat": s.repeatMode]
            if let c = s.colId { a["colId"] = c }
            if !s.paused { a["at"] = s.updatedAt }
            a["xid"] = newXid()
            if await send(d.id, "transfer", a) { target = d.id; say("Playing on " + d.name) }
            return
        }
        let p = Player.shared
        guard let st = stateBody(), let ids = st["trackIds"] as? [String], !ids.isEmpty else { target = d.id; say("Now pick a song to play on " + d.name); return }
        let xid = newXid()
        var a: [String: Any] = ["trackIds": ids, "index": st["index"] ?? 0, "position": p.time, "paused": false, "volume": Double(p.volume), "muted": false, "repeat": st["repeat"] ?? "off", "xid": xid]
        if let c = st["colId"] { a["colId"] = c }
        if p.playing { a["at"] = nowServer() }
        if p.playing { beginHandoff(d, xid) }
        // the picked device stays the one new songs and albums play on (owner, Dec 12: a new project went back to the
        // phone); kept only in memory, so a new session plays here until a device is picked again
        if await send(d.id, "transfer", a) { target = d.id; say("Moving to " + d.name + "...") } else { endHandoff() }
    }

    private func newXid() -> String { "x" + String(Int(Date().timeIntervalSince1970 * 1000), radix: 36) + String(Int.random(in: 1000...9999)) }

    private func beginHandoff(_ d: Device, _ xid: String) {
        endHandoff()
        handoff = (d.id, xid)
        arm(d.name, 15)
    }
    private func arm(_ name: String, _ secs: Double) {
        handoffTask?.cancel()
        handoffTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(secs))
            guard let self, !Task.isCancelled else { return }
            self.handoff = nil
            self.say(name + " did not start playing. Still playing here.")
        }
    }
    private func endHandoff() { handoffTask?.cancel(); handoffTask = nil; handoff = nil }

    /// The other device says it is loading, playing, or could not start (handoff-ack): this phone keeps playing until then.
    private func ackIn(_ from: String, _ a: [String: Any]) {
        guard let h = handoff, h.to == from, h.xid == (a["xid"] as? String) else { return }
        let name = devices.first { $0.id == from }?.name ?? "That device"
        switch (a["state"] as? String) ?? "" {
        case "loading": arm(name, 15)
        case "failed": endHandoff(); say(name + " could not start playing. Still playing here.")
        case "playing":
            endHandoff()
            Player.shared.pause()
            Task { [weak self] in
                try? await Task.sleep(for: .seconds(3))
                guard let self, self.active != from, !Player.shared.playing else { return }
                self.applying = true; Player.shared.toggle(); self.applying = false
                self.say(name + " did not take over. Playing here again.")
            }
        default: break
        }
    }

    /// Brings what another device plays to this phone; that device stops once this one plays.
    private func pullHere() async {
        guard let r = remote else { return }
        var a: [String: Any] = ["trackIds": r.state.trackIds, "index": r.state.index, "position": r.state.position, "paused": false]
        if let c = r.state.colId { a["colId"] = c }
        if !r.state.paused { a["at"] = r.state.updatedAt }
        let ok = await start(a, from: "")
        if ok { _ = await send(r.device.id, "pause", [:]) } else { say("That song is not in your Library on this iPhone.") }
    }

    // MARK: commands for this phone

    private func handle(_ ev: [String: Any]) {
        guard let cmd = ev["cmd"] as? String else { return }
        if let id = ev["id"] as? String { if seenCmds.contains(id) { return }; seenCmds.append(id); if seenCmds.count > 60 { seenCmds.removeFirst() } }
        guard syncOn else { return }
        let a = (ev["args"] as? [String: Any]) ?? [:]
        let from = (ev["from"] as? String) ?? ""
        let p = Player.shared
        switch cmd {
        case "play", "transfer":
            Task { _ = await start(a, from: from) }
        case "pause":
            p.pause()
        case "resume":
            if p.current != nil, !p.playing { applying = true; p.toggle(); applying = false }
        case "seek":
            if let x = (a["position"] as? NSNumber)?.doubleValue, p.current != nil { applying = true; p.seek(p.duration > 0 ? min(x, p.duration) : x); applying = false }
        case "next":
            applying = true; p.next(); applying = false
        case "prev":
            applying = true; p.previous(restart: false); applying = false
        case "volume":
            if let v = (a["volume"] as? NSNumber)?.doubleValue { p.volume = Float(min(1, max(0, v))); push(claim: false) }
        case "repeat":
            switch (a["mode"] as? String) ?? "" {
            case "all": p.repeatMode = .all
            case "one": p.repeatMode = .one
            default: p.repeatMode = .off
            }
            push(claim: false)
        case "handoff-ack":
            ackIn(from, a)
        default:
            break
        }
    }

    private func ack(_ from: String, _ xid: String?, _ state: String) {
        guard !from.isEmpty, let xid else { return }
        Task { _ = await send(from, "handoff-ack", ["xid": xid, "state": state]) }
    }

    /// Plays what another device sent (play or transfer), in step with it: loaded silently, moved to where the sender is now,
    /// and only then claimed, so the sender keeps playing until this phone is ready. A song that is not here is ignored.
    private func start(_ a: [String: Any], from: String) async -> Bool {
        let xid = a["xid"] as? String
        let ids: [String] = (a["trackIds"] as? [String]) ?? []
        let index: Int = (a["index"] as? NSNumber)?.intValue ?? 0
        guard let found = await resolve(colId: a["colId"] as? String, ids: ids, index: index) else { ack(from, xid, "failed"); return false }
        ack(from, xid, "loading")
        let p = Player.shared
        let v0: Float = p.volume
        quiet += 1
        applying = true; p.volume = 0; p.play(found.items, at: found.index); applying = false
        let want: String = found.items[found.index].id
        var waited = 0
        while waited < 300 {
            if p.current?.id == want, p.duration > 0, p.playing, !p.waiting { break }
            if p.error != nil { break }
            try? await Task.sleep(for: .milliseconds(100)); waited += 1
        }
        let ready: Bool = p.current?.id == want && p.duration > 0 && p.error == nil
        var pos: Double = (a["position"] as? NSNumber)?.doubleValue ?? 0
        let paused: Bool = (a["paused"] as? Bool) ?? false
        if !paused, let at = (a["at"] as? NSNumber)?.doubleValue { pos += max(0, nowServer() - at) / 1000 }
        applying = true
        if ready, pos > 0.05 { p.seek(min(pos, max(0, p.duration - 0.2))) }
        if paused { p.pause() }
        switch (a["repeat"] as? String) ?? "" {
        case "all": p.repeatMode = .all
        case "one": p.repeatMode = .one
        case "off": p.repeatMode = .off
        default: break
        }
        applying = false
        p.volume = v0
        quiet -= 1
        if !ready { applying = true; p.pause(); applying = false; ack(from, xid, "failed"); return false }
        if !paused { ack(from, xid, "playing") }
        push(claim: !paused)
        return true
    }

    /// The songs a command names, from this phone's Library (cloud songs, or an owned digital album's songs), as the web client does.
    private func resolve(colId: String?, ids: [String], index: Int) async -> (items: [QueueItem], index: Int)? {
        let lib = Library.shared
        let first: String = ids.first ?? colId ?? ""
        if first.hasPrefix("r:") { return resolveOwned(colId: colId, ids: ids, index: index) }
        let col: Col? = colId.flatMap { lib.col($0) }
        var list: [String] = ids
        if list.isEmpty, let c = col { list = c.tracks }
        var pairs: [(String, Track)] = []
        for id in list { if let t = lib.track(id) { pairs.append((id, t)) } }
        guard !pairs.isEmpty else { return nil }
        let home: Col? = col ?? lib.cloud.cols.first { $0.tracks.contains(pairs[0].1.id) }
        var art: URL?
        if let h = home { art = await lib.coverURL(h) }
        var items: [QueueItem] = []
        for pair in pairs {
            let c: Col? = col ?? lib.cloud.cols.first { $0.tracks.contains(pair.1.id) }
            items.append(Offline.item(pair.1, in: c, art: art))
        }
        let want: String = list.indices.contains(index) ? list[index] : (list.first ?? "")
        let at: Int = pairs.firstIndex { $0.0 == want } ?? 0
        return (items, at)
    }

    private func resolveOwned(colId: String?, ids: [String], index: Int) -> (items: [QueueItem], index: Int)? {
        let lib = Library.shared
        func owned(_ id: String) -> QueueItem? {
            guard id.hasPrefix("r:"), let cut = id.lastIndex(of: ":"), cut > id.index(id.startIndex, offsetBy: 1) else { return nil }
            let rel = String(id[id.index(id.startIndex, offsetBy: 2)..<cut])
            let n: Int = Int(id[id.index(after: cut)...]) ?? -1
            guard let o = lib.owned.first(where: { $0.release == rel }), o.songs.indices.contains(n) else { return nil }
            return Offline.item(o, file: o.songs[n], n: n)
        }
        var items: [QueueItem] = []
        var wire: [String] = []
        if ids.isEmpty, let c = colId, c.hasPrefix("r:") {
            let rel = String(c.dropFirst(2))
            guard let o = lib.owned.first(where: { $0.release == rel }) else { return nil }
            for (n, f) in o.songs.enumerated() { items.append(Offline.item(o, file: f, n: n)) }
            if items.isEmpty { return nil }
            return (items, 0)
        }
        for id in ids { if let it = owned(id) { items.append(it); wire.append(id) } }
        guard !items.isEmpty else { return nil }
        let want: String = ids.indices.contains(index) ? ids[index] : (ids.first ?? "")
        return (items, wire.firstIndex(of: want) ?? 0)
    }

    // MARK: reporting what plays here (POST /v1/hub/state)

    private func observePlayer() {
        let p = Player.shared
        p.$playing.dropFirst().removeDuplicates().receive(on: DispatchQueue.main).sink { [weak self] on in
            MainActor.assumeIsolated { self?.push(claim: on) }
        }.store(in: &bag)
        p.$index.dropFirst().removeDuplicates().receive(on: DispatchQueue.main).sink { [weak self] _ in
            MainActor.assumeIsolated { self?.push(claim: true) }
        }.store(in: &bag)
        // while it plays here, the position is refreshed now and then (the web client does it every ten seconds)
        Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(10))
                if Player.shared.playing { self?.push(claim: false) }
            }
        }
    }

    /// Reports what plays here. claim: this phone started playback (it becomes the active device); otherwise only while active.
    func push(claim: Bool) {
        guard syncOn, quiet == 0, Auth.shared.user != nil else { return }
        if !claim && active != deviceId { return }
        pushClaim = pushClaim || claim
        if pushTask != nil { return }
        pushTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(200))
            self?.flushPush()
        }
    }
    private var pushClaim = false

    private func flushPush() {
        pushTask = nil
        let claim: Bool = pushClaim && Player.shared.playing
        pushClaim = false
        guard syncOn, quiet == 0, let st = stateBody() else { return }
        if !claim && active != deviceId { return }
        let body: [String: Any] = ["device": deviceId, "claim": claim, "state": st]
        Task { [weak self] in
            guard let self, let r = try? await API.json("/v1/hub/state", method: "POST", body: body) else { return }
            if (r["taken"] as? Bool) == true { self.active = self.deviceId; self.refreshRemote() }
        }
    }

    /// The state shape the web client sends. Nil when the song is not one every device could find (a post, a message file).
    private func stateBody() -> [String: Any]? {
        let p = Player.shared
        guard let it = p.current, let tid = wireId(it) else { return nil }
        var ids: [String] = p.queue.compactMap { wireId($0) }
        var idx: Int = p.index
        if ids.count != p.queue.count || ids.count > 500 { ids = [tid]; idx = 0 }
        var s: [String: Any] = ["trackId": tid, "trackIds": ids, "index": idx, "title": it.title, "artist": it.artist, "album": it.album]
        s["position"] = p.time.isFinite ? p.time : 0
        s["duration"] = p.duration.isFinite ? p.duration : 0
        s["paused"] = !p.playing
        s["volume"] = Double(p.volume)
        s["muted"] = false
        s["repeat"] = p.repeatMode == .one ? "one" : p.repeatMode == .all ? "all" : "off"
        s["age"] = 0
        let colId: String? = it.colId ?? it.release.map { "r:" + $0 }
        if let c = colId { s["colId"] = c }
        if let c = it.colId, let cover = Library.shared.col(c)?.cover { s["cover"] = "art:" + cover }
        return s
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
