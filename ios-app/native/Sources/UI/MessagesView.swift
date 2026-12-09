import SwiftUI
import UIKit
import PhotosUI
import UniformTypeIdentifiers

/// Messages: the same end-to-end encrypted chats as the desktop app and the phone web app (src/messages.js on the worker,
/// shared/e2e.js for the crypto, ported in Sources/Core/E2E.swift). This phone is one of the account's devices: it makes its
/// own device keys, certified by the account identity, and keeps both in the Keychain. The server only ever sees ciphertext.
///  - Turning on: a new account identity (POST /v1/msg/identity) and this device (POST /v1/msg/devices). No PIN is needed;
///    a PIN (Set a messages PIN) backs the identity up so another phone or computer can read the history.
///  - Another device turned messages on first: this phone asks for the messages PIN (GET /v1/msg/backup, POST .../unlock)
///    and opens the PIN backup, exactly as the phone web app does (mobile.js wmRestore).
///  - Live: the chat list is asked again every 3 seconds while Messages shows (GET /v1/msg/chats?since=), and the open chat
///    has a WebSocket (POST .../ws-ticket) for new messages at once, as in mobile.js. Polling carries on if the socket fails.
/// Shown inside MessagesIsland, a full-screen cover from RootView.
struct MessagesView: View {
    var close: () -> Void
    @ObservedObject private var store = MessagesStore.shared
    @Environment(\.theme) private var t
    @State private var newMessage = false
    @State private var pinSheet = false

    init(close: @escaping () -> Void) { self.close = close }

    var body: some View {
        ZStack {
            t.ground.ignoresSafeArea()
            if store.stage == .ready {
                if let id = store.open {
                    ConversationView(store: store, chatId: id)
                        .transition(.move(edge: .trailing))
                        .zIndex(1)
                } else {
                    ChatListView(store: store, close: close, newMessage: { newMessage = true }, setPin: { pinSheet = true })
                        .transition(.move(edge: .leading))
                }
            } else {
                MessagesSetupView(store: store, close: close)
            }
        }
        // swipe right from anywhere: a chat goes back to the list, the list closes Messages (owner)
        .swipeOut {
            if store.open != nil { withAnimation(.spring(duration: 0.3)) { store.open = nil } }
            else if store.box == .requests { withAnimation(.spring(duration: 0.3)) { store.box = .inbox } }
            else { close() }
        }
        .font(.compass(17))
        .foregroundStyle(t.ink)
        .task { await store.start() }
        .onDisappear { store.stop(); Task { await Library.shared.refreshUnread() } }
        // back online: open Messages again if that had failed, else fetch what came in meanwhile
        .onReceive(NotificationCenter.default.publisher(for: Net.back)) { _ in
            if case .failed = store.stage { Task { await store.start() } } else { Task { await store.refresh(full: true) } }
        }
        .sheet(isPresented: $newMessage) { NewMessageSheet(store: store).compassSheet() }
        .sheet(isPresented: $pinSheet) { MessagesPinSheet(store: store).compassSheet() }
    }
}

/// Messages as an island, as the Music Player (owner, Dec 8): a card in front of the page, the page dimmed around it.
/// Pull its handle down (or tap it, or the dimmed page) to close; swiping right still goes back, then closes.
struct MessagesIsland: View {
    var close: () -> Void
    @Environment(\.theme) private var t
    @State private var drag: CGFloat = 0
    var body: some View {
        ZStack(alignment: .top) {
            Color.black.opacity(0.35 * (1 - min(1, Double(drag) / 400))).ignoresSafeArea().onTapGesture(perform: close)
            VStack(spacing: 0) {
                // the handle, as on the Music Player; only here does a pull close it, so the chats still scroll
                Capsule().fill(t.ink.opacity(0.55)).frame(width: 46, height: 5)
                    .padding(.top, 8).padding(.bottom, 8).frame(maxWidth: .infinity).contentShape(Rectangle())
                    .gesture(DragGesture(minimumDistance: 4, coordinateSpace: .global)
                        .onChanged { v in drag = max(0, v.translation.height) }
                        .onEnded { v in
                            if drag > 120 || (drag > 20 && v.predictedEndTranslation.height > 380) { close() }
                            else { withAnimation(.spring(duration: 0.3)) { drag = 0 } }
                        })
                    .onTapGesture(perform: close)
                    .accessibilityAddTraits(.isButton).accessibilityLabel("Close Messages")
                MessagesView(close: close)
            }
            .background(t.ground)
            .clipShape(RoundedRectangle(cornerRadius: 36, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 36, style: .continuous).strokeBorder(t.ink.opacity(0.14), lineWidth: 1))
            .shadow(color: .black.opacity(0.55), radius: 28, y: 12)
            .padding(.horizontal, 8).padding(.top, 6).padding(.bottom, 4)
            .offset(y: max(0, drag))
        }
    }
}

// MARK: - What the server sends

struct MsgChat: Decodable, Identifiable, Equatable {
    var id: String
    var kind: String
    var ver: Int
    var updated: Double
    var created: Double?
    var role: String?
    var state: String?
    var muted: Bool?
    var lastRead: Int?
    var unread: Int?
    var members: [Member]?
    var last: MsgRow?
    var isPublic: Bool?
    var handle: String?
    var title: String?

    struct Member: Decodable, Equatable {
        var uid: String
        var handle: String?
        var role: String?
        var pending: Bool?
        var lastRead: Int?
        var typing: Bool?
    }
    enum CodingKeys: String, CodingKey {
        case id, kind, ver, updated, created, role, state, muted, lastRead, unread, members, last, handle, title
        case isPublic = "public"
    }
    var isGroup: Bool { kind == "group" || kind == "channel" }
    var isAdmin: Bool { role == "owner" || role == "admin" }
    /// A channel is a group where only admins post.
    var canPost: Bool { kind != "channel" || isAdmin }
}

struct MsgRow: Decodable, Identifiable, Equatable {
    var id: String
    var chatId: String
    var seq: Int
    var ver: Int
    var kind: String
    var sender: String?
    var device: String?
    var at: Double
    var ct: String?
    var sig: String?
    var skey: SKey?
    var wrapped: String?
    var idWrapped: String?
    var edited: Double?
    var deleted: Double?
    var expires: Double?
    struct SKey: Decodable, Equatable { var keyId: String; var n: Int? }
}

/// What a message says, read field by field from its decrypted JSON (mobile.js wmParse).
struct MsgPlain: Equatable {
    var text = ""
    var hidden = false
    var deleted = false
    var bad = false
    var name: String?
    var img: E2E.AttRef?
    var file: String?
    var voice: Double?
    var isVoice = false
    var poll: String?
    var fwd = false
    var reply: String?
    var collab: String?
    /// The full details (the desktop's msgParse): what the bubble shows and plays.
    var imgW = 0
    var imgH = 0
    var fileInfo: MsgFile?
    var voiceInfo: MsgFile?
    var pollInfo: MsgPoll?
    var collabInfo: MsgCollab?
    var fwdName: String?
    var replyId: String?
    var replySender: String?
    /// kind 'react' and 'vote' (hidden): tallied onto the message they point to.
    var react: MsgReact?
    var vote: MsgVote?

    static func parse(kind: String, _ j: [String: Any]) -> MsgPlain {
        var p = MsgPlain()
        func s(_ v: Any?, _ n: Int) -> String? { (v as? String).map { String($0.prefix(n)) } }
        p.text = s(j["text"], 20000) ?? ""
        p.name = s(j["name"], 80)
        if let im = j["img"] as? [String: Any], var r = ref(im, name: "photo") {
            if r.type.range(of: "^image/(webp|jpeg|png|gif)$", options: .regularExpression) == nil { r.type = "image/webp" }
            p.img = r; p.imgW = num(im["w"]).map { Int($0) } ?? 0; p.imgH = num(im["h"]).map { Int($0) } ?? 0
        }
        if let f = j["file"] as? [String: Any], let mf = MsgFile.parse(f) {
            p.fileInfo = mf
            p.file = mf.kind == "file" ? "File: " + mf.name : "Audio: " + mf.name
        }
        if let v = j["voice"] as? [String: Any] {
            p.isVoice = true; p.voice = num(v["dur"]).map { min(3600, $0) }
            p.voiceInfo = MsgFile.parseVoice(v)
        }
        if let po = j["poll"] as? [String: Any], let q = s(po["q"], 300), let opts = po["opts"] as? [Any] {
            p.poll = q
            let multi = (po["multi"] as? Bool) ?? (num(po["multi"]).map { $0 != 0 } ?? false)
            p.pollInfo = MsgPoll(q: q, opts: opts.prefix(10).map { s($0, 100) ?? "" }, multi: multi)
        }
        if let f = j["fwd"] as? [String: Any] { p.fwd = true; p.fwdName = s(f["name"], 80) }
        if let r = j["reply"] as? [String: Any], let rid = r["id"] as? String { p.reply = s(r["snippet"], 160) ?? ""; p.replyId = String(rid.prefix(64)); p.replySender = s(r["sender"], 128) }
        if let c = j["collab"] as? [String: Any], c["inv"] is String { p.collab = s(c["project"], 200) ?? ""; p.collabInfo = MsgCollab.parse(c) }
        if kind == "react" { p.react = MsgReact(to: s(j["to"], 64) ?? "", e: s(j["e"], 16) ?? "", on: (j["on"] as? Bool) != false) }
        if kind == "vote" { p.vote = MsgVote(to: s(j["to"], 64) ?? "", opts: Array(((j["opts"] as? [Any]) ?? []).compactMap { $0 as? Int }.filter { $0 >= 0 && $0 < 10 }.prefix(10))) }
        if kind == "react" || kind == "vote" || kind == "meta" { p.hidden = true }
        return p
    }

    static func num(_ v: Any?) -> Double? { (v as? NSNumber)?.doubleValue }

    /// An attachment reference, checked as on the desktop (mobile.js wmRefOk).
    static func ref(_ f: [String: Any], name: String) -> E2E.AttRef? {
        guard let id = f["id"] as? String, id.range(of: "^[A-Za-z0-9_-]{16,40}$", options: .regularExpression) != nil,
              let k = f["k"] as? String, let size = num(f["size"]).map({ Int($0) }), size >= 0, let cs = num(f["cs"]).map({ Int($0) }), cs > 0, let hash = f["hash"] as? String else { return nil }
        var type = (f["type"] as? String) ?? ""
        if type.range(of: "^[\\w.+-]{1,40}/[\\w.+-]{1,80}$", options: .regularExpression) == nil { type = "application/octet-stream" }
        return E2E.AttRef(id: id, k: k, size: size, cs: cs, hash: hash, type: type, name: (f["name"] as? String) ?? name)
    }

    /// One line for the chat list (mobile.js wmPreview, in formal wording).
    var preview: String {
        if deleted { return "Message deleted" }
        if bad { return "This message could not be decrypted on this phone." }
        let body: String
        // a share link reads as its title line, without the address (owner, Dec 7)
        if !text.isEmpty { body = MsgLinkedText.shareId(text).map { text.replacingOccurrences(of: $0.url.absoluteString, with: "").trimmingCharacters(in: .whitespacesAndNewlines) }.flatMap { $0.isEmpty ? "Link" : $0 } ?? text }
        else if isVoice { body = "Voice message" + (voice.map { " (" + clock($0) + ")" } ?? "") }
        else if let q = poll { body = "Poll: " + q }
        else if let c = collab { body = "Project for collaboration: " + c }
        else if let f = file { body = f }
        else if img != nil { body = "Photo" }
        else { body = "" }
        return (fwd ? "Forwarded: " : "") + body
    }
}

struct MsgPerson: Equatable { var handle: String; var name: String?; var avatar: String? }

struct MsgThread: Equatable {
    var list: [MsgRow] = []
    var ver = 0
    var more = false
    var loaded = false
    var error: String?
    var readAt = 0
}

// MARK: - The store

@MainActor final class MessagesStore: ObservableObject {
    /// One store for the whole app run: closing and reopening Messages shows the chats from memory at once.
    static let shared = MessagesStore()
    enum Stage: Equatable { case busy(String), failed(String), new, pin, locked, ready }
    enum Box: String { case inbox, requests }
    /// Messages' Notifications tab is showing (owner, Dec 8: notifications moved into Messages).
    @Published var notesTab = false
    struct BackupInfo: Equatable { var exists = false; var vsalt = ""; var iter = E2E.pinIterations; var triesLeft: Int?; var locked = false }

    @Published var stage: Stage = .busy("Opening your messages…")
    @Published var resetting = false
    @Published var pinError: String?
    @Published var backup = BackupInfo()
    @Published var banned: String?
    @Published var box: Box = .inbox
    @Published var chats: [MsgChat] = []
    @Published var requests: [MsgChat] = []
    @Published var threads: [String: MsgThread] = [:]
    /// Decrypted messages by "id:ver" (memory only: nothing decrypted is written to disk).
    @Published var decoded: [String: MsgPlain] = [:]
    @Published var people: [String: MsgPerson] = [:]
    @Published var names: [String: String] = [:]
    @Published var images: [String: UIImage] = [:]
    /// Photos that could not be fetched or decrypted (attachment ids): they show a line of text instead of spinning.
    @Published var imageFailed: Set<String> = []
    /// The first inbox answer has come (or failed): until then the list shows a spinner, not "No conversations yet."
    @Published var listLoaded = false
    @Published var changedKeys: Set<String> = []
    @Published var open: String?
    /// Attachments on their way out, by chat (MessageAttachments.swift): what the outgoing bubble shows, with its progress.
    @Published var outgoing: [String: [MsgOutgoing]] = [:]
    /// What each outgoing attachment was made from (outgoing id -> pick and caption), so a failed one can be sent again.
    var outgoingPicks: [String: (MsgPick, String)] = [:]
    /// Decrypted files ready to play, watch or share (attachment id -> a file in this app's temporary folder, removed when
    /// Messages closes), the ones being fetched, and the ones that could not be opened (with a formal reason).
    @Published var fileURLs: [String: URL] = [:]
    @Published var fileBusy: Set<String> = []
    @Published var fileFailed: [String: String] = [:]
    /// Collaboration invites answered on this phone (invite id -> accepted or declined).
    @Published var collabSeen: [String: String] = [:]
    /// Link cards for share links (/s/<id>): their public details, or nil when the link is off.
    @Published var linkCards: [String: MsgLinkState] = [:]

    private(set) var uid = ""
    private var identity: E2E.KeySet?
    private var device: E2E.KeySet?
    private var serverIdentity: E2E.PubKeys?
    private struct CachedKeys { var r: E2E.Recipients; var at: Date }
    private var keyCache: [String: CachedKeys] = [:]
    private var skeys: [String: E2E.SenderKey] = [:]
    private var namesAt: [String: Int] = [:]
    private var metaTried: Set<String> = []
    private var imageBusy: Set<String> = []
    private var since: Double = 0
    private var tick = 0
    private var listBusy = false
    private var loading: Set<String> = []
    private var poll: Task<Void, Never>?
    /// Bumped by stop(), so a start() still waiting on the network does not turn polling on after it.
    private var gen = 0
    private var fwdNobody = false
    private var socket: URLSessionWebSocketTask?
    private var socketChat: String?
    private var socketFails = 0
    private var socketOff = false
    private var typedAt = Date.distantPast

    private struct IdentityReply: Decodable { var identity: E2E.PubKeys?; var banned: Bool?; var bannedText: String? }
    private struct ChatList: Decodable { var chats: [MsgChat]; var now: Double }
    private struct ChatReply: Decodable { var chat: MsgChat }
    private struct MsgList: Decodable { var messages: [MsgRow]; var ver: Int?; var more: Bool?; var hidden: [String]? }
    private struct KeysReply: Decodable { var uid: String; var identity: E2E.PubKeys?; var devices: [E2E.PubKeys] }

    var me: String { uid }
    var hasPin: Bool { backup.exists }

    // MARK: setting up this phone

    func start() async {
        guard let u = Auth.shared.user else { stage = .failed("Sign in to your Compass account to use Messages."); return }
        if stage == .ready && uid == u.uid { startPolling(); Task { await refresh(full: false) }; return }
        if uid != u.uid { reset() }
        uid = u.uid
        let g = gen
        collabSeen = (UserDefaults.standard.dictionary(forKey: "msg.collab." + uid) as? [String: String]) ?? [:]
        stage = .busy("Opening your messages…")
        do {
            let r = try await API.call("/v1/msg/identity", as: IdentityReply.self)
            banned = r.banned == true ? (r.bannedText ?? "An administrator has stopped this account from sending messages. You can still read and leave your chats.") : nil
            serverIdentity = r.identity
            skeys = MsgVault.senderKeys(uid: uid)
            if let k = UserDefaults.standard.array(forKey: "msg.e2e." + uid) as? [String] { e2eSeen = Set(k) }
            // first run: turn messages on at once, no setup screen; the PIN stays optional (owner, Dec 8: simpler)
            guard let server = r.identity else { await setup(); return }
            if let local = MsgVault.load(uid: uid), local.identity.pub.same(server) {
                identity = local.identity; device = local.device
                try await registerDevice()
                await loadBackupInfo()
                if g == gen { ready() }
                return
            }
            await loadBackupInfo()
            stage = backup.exists && !backup.locked ? .pin : .locked
        } catch { stage = .failed(FeedAPI.message(error, fallback: "Messages could not be opened. Check your connection and try again.")) }
    }

    func stop() { gen += 1; poll?.cancel(); poll = nil; closeSocket(); clearFiles() }
    /// Polling is on (Messages, or a sheet that started the store, is using it).
    var running: Bool { poll != nil }

    /// Forget everything of the account that was signed in (sign-out, or another account): chats, keys and decrypted text.
    func reset() {
        stop()
        notesTab = false
        stage = .busy("Opening your messages…")
        resetting = false; pinError = nil; backup = BackupInfo(); banned = nil; box = .inbox
        chats = []; requests = []; threads = [:]; decoded = [:]; people = [:]; names = [:]
        images = [:]; imageFailed = []; listLoaded = false; changedKeys = []; open = nil; outgoing = [:]; outgoingPicks = [:]
        fileURLs = [:]; fileBusy = []; fileFailed = [:]; collabSeen = [:]; linkCards = [:]
        uid = ""; identity = nil; device = nil; serverIdentity = nil
        keyCache = [:]; skeys = [:]; namesAt = [:]; metaTried = []; imageBusy = []
        since = 0; tick = 0; listBusy = false; loading = []
        fwdNobody = false; socketFails = 0; socketOff = false; typedAt = .distantPast; e2eSeen = []
    }

    private func ready() {
        stage = .ready
        Task { await refresh(full: true) }
        startPolling()
    }

    private func startPolling() {
        poll?.cancel()
        poll = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 3_000_000_000)
                guard let self, !Task.isCancelled else { return }
                await self.refresh(full: false)
                await self.ensureSocket()
            }
        }
    }

    private func loadBackupInfo() async {
        guard let j = try? await API.json("/v1/msg/backup") else { backup = BackupInfo(); return }
        backup = BackupInfo(exists: j["exists"] as? Bool ?? false, vsalt: j["vsalt"] as? String ?? "", iter: j["iter"] as? Int ?? E2E.pinIterations,
                            triesLeft: j["triesLeft"] as? Int, locked: j["locked"] as? Bool ?? false)
    }

    /// This phone as a device of the account: made once, certified by the identity, registered (again) with the server.
    private func registerDevice() async throws {
        guard let idk = identity else { throw E2E.Failure("The message keys are missing.") }
        for i in 0..<2 {
            let dev = device ?? E2E.createDevice()
            device = dev
            let pub = dev.pub
            let cert = try E2E.certifyDevice(idk, pub)
            let body: [String: Any] = ["id": pub.id, "ecdh": pub.ecdh.dict, "sign": pub.sign.dict, "cert": cert, "name": "Compass Music Player · iPhone"]
            do {
                _ = try await API.json("/v1/msg/devices", body: body)
                MsgVault.save(uid: uid, identity: idk, device: dev)
                return
            } catch let e as API.Failure where i == 0 && (e.message.localizedCaseInsensitiveContains("taken") || e.message.localizedCaseInsensitiveContains("signed by")) {
                device = nil // removed on another device: new device keys
            }
        }
    }

    /// Turn on messages (or, after Reset, make new message keys).
    func setup() async {
        stage = .busy(resetting ? "Making new message keys…" : "Turning on messages…")
        do {
            let idk = E2E.createIdentity(uid: uid)
            let r = try await API.json("/v1/msg/identity", body: ["ecdh": idk.pub.ecdh.dict, "sign": idk.pub.sign.dict, "reset": resetting])
            if r["identity"] == nil { throw E2E.Failure("The Compass server did not accept the new message keys.") }
            identity = idk; device = nil; serverIdentity = idk.pub
            MsgVault.save(uid: uid, identity: idk, device: nil)
            if resetting { skeys = [:]; MsgVault.saveSenderKeys(uid: uid, [:]); decoded = [:]; threads = [:]; keyCache = [:] }
            try await registerDevice()
            resetting = false; pinError = nil
            await loadBackupInfo()
            ready()
        } catch { pinError = FeedAPI.message(error, fallback: "Messages could not be turned on. Please try again."); stage = .new }
    }

    func askReset() { resetting = true; pinError = nil; stage = .new }
    func cancelReset() { resetting = false; pinError = nil; stage = backup.exists && !backup.locked ? .pin : .locked }

    /// Read the history on this phone: the PIN unlocks the backup of the account identity (mobile.js wmRestore).
    func restore(pin: String) async {
        let b = backup
        stage = .busy("Checking your PIN…")
        do {
            let v = try await Task.detached(priority: .userInitiated) { try E2E.pinVerifier(pin, vsalt: b.vsalt, iterations: b.iter) }.value
            let r: [String: Any]
            do { r = try await API.json("/v1/msg/backup/unlock", body: ["verifier": v]) }
            catch let e as API.Failure {
                await loadBackupInfo()
                if backup.locked || e.status == 423 { backup.locked = true; pinError = "Too many wrong PINs were entered. The backup is locked."; stage = .locked; return }
                pinError = e.status == 429 ? "Too many tries for now. Please wait a moment and try again."
                    : e.status == 403 ? "That PIN is not correct. " + tries(backup.triesLeft) + " left."
                    : FeedAPI.message(e, fallback: "The PIN could not be checked. Please try again.")
                stage = .pin; return
            }
            guard let blob = r["blob"] as? String, let secret = r["secret"] as? String else { throw E2E.Failure("The Compass server did not send the backup.") }
            let idk = try await Task.detached(priority: .userInitiated) { try E2E.openPinBackup(pin: pin, blob: blob, secret: secret) }.value
            guard idk.pub.same(serverIdentity) else { throw E2E.Failure("This backup holds older message keys. Reset your message keys to start again.") }
            identity = idk; device = nil
            MsgVault.save(uid: uid, identity: idk, device: nil)
            try await registerDevice()
            pinError = nil
            ready()
        } catch { pinError = FeedAPI.message(error, fallback: "Your messages could not be unlocked. Please try again."); stage = .pin }
    }

    /// Set (or change) the messages PIN: the identity, encrypted under the PIN, goes to PUT /v1/msg/backup.
    func setPin(_ pin: String) async throws {
        guard let idk = identity else { throw E2E.Failure("Messages are not turned on on this phone.") }
        let body = try await Task.detached(priority: .userInitiated) { try E2E.createPinBackup(idk, pin: pin) }.value
        _ = try await API.json("/v1/msg/backup", method: "PUT", body: body.dict)
        await loadBackupInfo()
    }

    func tries(_ n: Int?) -> String { let k = n ?? 10; return k == 1 ? "1 try" : "\(k) tries" }

    // MARK: lookups

    func chat(_ id: String) -> MsgChat? { chats.first { $0.id == id } ?? requests.first { $0.id == id } }
    func other(_ c: MsgChat) -> MsgChat.Member? { c.members?.first { $0.uid != uid } }
    func thread(_ id: String) -> MsgThread { threads[id] ?? MsgThread() }
    func plain(of m: MsgRow) -> MsgPlain? { decoded[m.id + ":" + String(m.ver)] }

    func name(_ c: MsgChat) -> String {
        switch c.kind {
        case "self": return "Saved Messages"
        case "channel":
            if c.isPublic == true { return c.title ?? ("@" + (c.handle ?? "")) }
            return names[c.id] ?? "Private channel"
        case "group":
            if let n = names[c.id], !n.isEmpty { return n }
            let l = (c.members ?? []).filter { $0.uid != uid }.map { $0.handle.map { "@" + $0 } ?? "someone" }
            return l.isEmpty ? "Group" : l.joined(separator: ", ")
        default:
            guard let h = other(c)?.handle else { return "Someone" }
            if let n = people[h]?.name, !n.isEmpty { return n }
            return "@" + h
        }
    }

    /// Who sent a message, for group bubbles.
    func who(_ c: MsgChat?, _ senderUid: String?) -> String {
        guard let s = senderUid else { return "Someone" }
        if s == uid { return "You" }
        guard let h = c?.members?.first(where: { $0.uid == s })?.handle else { return c?.kind == "channel" ? (c.map { name($0) } ?? "Someone") : "Someone" }
        if let n = people[h]?.name, !n.isEmpty { return n }
        return "@" + h
    }

    func avatarURL(_ c: MsgChat) -> String {
        guard c.kind == "dm", let h = other(c)?.handle, let a = people[h]?.avatar else { return "" }
        return API.url(a).absoluteString
    }

    func typing(_ c: MsgChat) -> Bool { (c.members ?? []).contains { $0.uid != uid && $0.typing == true } }

    private func person(_ h: String?) {
        guard let h, !h.isEmpty, people[h] == nil else { return }
        people[h] = MsgPerson(handle: h)
        Task {
            guard let j = try? await API.json("/v1/u/" + (h.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? h)), let p = j["profile"] as? [String: Any] else { return }
            people[h] = MsgPerson(handle: h, name: p["name"] as? String, avatar: p["avatar"] as? String)
        }
    }

    // MARK: keys and decrypting

    private func keys(_ chatId: String, fresh: Bool) async throws -> E2E.Recipients {
        if !fresh, let k = keyCache[chatId], Date().timeIntervalSince(k.at) < 60 { return k.r }
        let list = try await API.call("/v1/msg/chats/\(chatId)/keys", as: E2E.KeyList.self)
        let r = E2E.verifiedRecipients(list)
        keyCache[chatId] = CachedKeys(r: r, at: Date())
        // a contact's identity changed (they reset their keys): say so in the chat (mobile.js WM.known)
        var known = (UserDefaults.standard.dictionary(forKey: "msg.known." + uid) as? [String: String]) ?? [:]
        var changed = false
        for (u, x) in r.identities where u != uid {
            if let was = known[u], was != x { changedKeys.insert(u) }
            if known[u] != x { known[u] = x; changed = true }
        }
        if changed { UserDefaults.standard.set(known, forKey: "msg.known." + uid) }
        return r
    }

    private func sender(of m: MsgRow) async -> E2E.PubKeys? {
        guard let dev = m.device else { return nil }
        if let k = try? await keys(m.chatId, fresh: false), let s = k.senders[dev] { return s }
        if let k = try? await keys(m.chatId, fresh: true), let s = k.senders[dev] { return s }
        // someone who has left the chat: their own key list
        guard let who = m.sender, let r = try? await API.call("/v1/msg/keys/" + (who.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? who), as: KeysReply.self),
              let idn = r.identity, idn.id == "@" + who, let d = r.devices.first(where: { $0.id == dev }), E2E.verifyDevice(idn, d, d.cert) else { return nil }
        keyCache[m.chatId]?.r.senders[d.id] = d
        return d
    }

    @discardableResult private func openMessage(_ m: MsgRow, chat c: MsgChat?) async -> MsgPlain {
        let key = m.id + ":" + String(m.ver)
        if let p = decoded[key] { return p }
        var out = MsgPlain()
        if m.kind == "tomb" || m.deleted != nil { out.deleted = true }
        else {
            do {
                guard let from = await sender(of: m), let dev = m.device, let ct = m.ct else { throw E2E.Failure("Unknown sender") }
                let isPlain = (c?.isPublic ?? false) && m.wrapped == nil && m.idWrapped == nil && m.skey == nil
                let useIdentity = m.wrapped == nil && m.idWrapped != nil
                guard let mine = useIdentity ? identity : device else { throw E2E.Failure("No keys") }
                let sealed = E2E.Sealed(id: m.id, chatId: m.chatId, kind: m.kind, device: dev, ct: ct, sig: m.sig, keyId: m.skey?.keyId, n: m.skey?.n, wrapped: m.wrapped ?? m.idWrapped)
                if m.kind == "skey" {
                    let rec = try E2E.acceptSenderKey(me: mine, msg: sealed, sender: from)
                    skeys[m.chatId + "|" + rec.device + "|" + rec.keyId] = rec
                    MsgVault.saveSenderKeys(uid: uid, skeys)
                    out.hidden = true
                } else {
                    let pt: Data
                    if isPlain { pt = try E2E.openPlain(msg: sealed, sender: from) }
                    else if let k = m.skey, k.n != nil, sealed.wrapped == nil {
                        guard let rec = skeys[m.chatId + "|" + dev + "|" + k.keyId] else { throw E2E.Failure("No sender key") }
                        pt = try E2E.groupDecrypt(record: rec, msg: sealed, sender: from)
                    } else { pt = try E2E.decryptMessage(me: mine, msg: sealed, sender: from) }
                    guard let j = try JSONSerialization.jsonObject(with: pt) as? [String: Any] else { throw E2E.Failure("Unreadable") }
                    if isPlain && (j["k"] as? String) != m.kind { throw E2E.Failure("Kind changed") } // the kind is signed inside a plain message
                    out = MsgPlain.parse(kind: m.kind, j)
                    if m.kind == "meta", let n = out.name, (namesAt[m.chatId] ?? 0) <= m.seq { names[m.chatId] = n; namesAt[m.chatId] = m.seq }
                }
            } catch { out = MsgPlain(); out.bad = true }
        }
        decoded[key] = out
        return out
    }

    // MARK: the chat list

    func refresh(full: Bool) async {
        guard stage == .ready, !listBusy, let dev = device else { return }
        // stop() or a sign-out (reset) bumps gen: what comes back after it is not written, so the old account's chats
        // never return
        let g = gen
        listBusy = true
        defer { listBusy = false } // always: stop() does not clear it
        let d = enc(dev.id), both = full || tick % 4 == 0 || box == .requests
        tick += 1
        var inbox: ChatList?
        do { inbox = try await API.call("/v1/msg/chats?box=inbox&device=\(d)" + (full || since == 0 ? "" : "&since=\(Int64(since))"), as: ChatList.self) }
        catch let e as API.Failure where e.message.localizedCaseInsensitiveContains("Register this device") { try? await registerDevice() }
        catch { }
        guard g == gen else { return }
        listLoaded = true
        var reqs: ChatList?
        if both { reqs = try? await API.call("/v1/msg/chats?box=requests&device=\(d)", as: ChatList.self) }
        guard g == gen else { return }
        if let a = inbox {
            if full { chats = a.chats }
            else { for c in a.chats { if let i = chats.firstIndex(where: { $0.id == c.id }) { chats[i] = c } else { chats.append(c) } } }
            requests.removeAll { r in a.chats.contains { $0.id == r.id } }
            chats.sort { $0.updated > $1.updated }
            since = a.now - 3000
            for c in a.chats where c.isPublic != true { markEncrypted(c.id) }
        }
        if let q = reqs { requests = q.chats }
        let all = chats + requests
        for c in all {
            if let l = c.last { await openMessage(l, chat: c) }
            guard g == gen else { return }
            person(other(c)?.handle)
            if c.kind == "group" { for m in (c.members ?? []).prefix(60) { person(m.handle) } }
        }
        // a group's name is inside an encrypted message: the newest 'meta' message
        for c in all where (c.kind == "group" || (c.kind == "channel" && c.isPublic != true)) && names[c.id] == nil && !metaTried.contains(c.id) {
            metaTried.insert(c.id)
            if let r = try? await API.call("/v1/msg/chats/\(c.id)/messages?device=\(d)&kind=meta", as: MsgList.self), let m = r.messages.first, g == gen { await openMessage(m, chat: c) }
            guard g == gen else { metaTried.remove(c.id); return } // dropped, not tried: the next open asks again
        }
        if full { if let s = try? await API.json("/v1/msg/settings"), g == gen { fwdNobody = (s["fwd"] as? String) == "nobody" } }
        guard g == gen else { return }
        if let o = open {
            if let c = chat(o) { if !thread(o).loaded || c.ver > thread(o).ver { await load(o) } }
            else if full { open = nil }
        }
    }

    /// The badge count for the Requests segment.
    var requestCount: Int { requests.count }

    func list() -> [MsgChat] {
        // typed out: an Intel compiler could not type-check the one-line version in time
        let all: [MsgChat] = box == .inbox ? chats : requests
        func when(_ c: MsgChat) -> Double { let l: Double = c.last?.at ?? 0, m: Double = c.created ?? 0; return max(l, m) }
        return all.sorted { when($0) > when($1) }
    }

    // MARK: one chat

    func openChat(_ id: String) {
        withAnimation(.spring(duration: 0.32)) { open = id }
        Task { await load(id); await ensureSocket() }
    }

    func closeChat() {
        closeSocket()
        withAnimation(.spring(duration: 0.32)) { open = nil }
    }

    func load(_ chatId: String, older: Bool = false) async {
        guard let dev = device, !loading.contains(chatId) else { return }
        let g = gen // as in refresh: nothing is written after stop() or a sign-out
        loading.insert(chatId)
        defer { loading.remove(chatId) }
        var th = thread(chatId)
        let first = !th.loaded || older
        let top = 1_000_000_000_000_000
        let q = first ? "before=\(older ? (th.list.first?.seq ?? top) : top)&limit=80" : "after=\(th.ver)&limit=200"
        let r: MsgList
        do { r = try await API.call("/v1/msg/chats/\(chatId)/messages?device=\(enc(dev.id))&\(q)", as: MsgList.self) }
        catch {
            if g == gen, !th.loaded { th.error = FeedAPI.message(error, fallback: "This conversation could not be loaded. Please try again."); threads[chatId] = th }
            return
        }
        guard g == gen else { return }
        let c = chat(chatId)
        for m in r.messages {
            await openMessage(m, chat: c)
            guard g == gen else { return }
            if let i = th.list.firstIndex(where: { $0.id == m.id }) { th.list[i] = m } else { th.list.append(m) }
        }
        if let h = r.hidden, !h.isEmpty { let s = Set(h); th.list.removeAll { s.contains($0.id) } }
        th.list.sort { $0.seq < $1.seq }
        if first && !older { th.ver = max(th.ver, r.ver ?? 0); th.more = r.more ?? false }
        else if older { th.more = r.more ?? false }
        else { th.ver = max(th.ver, r.ver ?? 0, r.messages.map(\.ver).max() ?? 0) }
        th.loaded = true; th.error = nil
        th.readAt = max(th.readAt, threads[chatId]?.readAt ?? 0)
        threads[chatId] = th
        if open == chatId { await markRead(chatId) }
    }

    /// Visible messages: not hidden kinds, not disappeared.
    func visible(_ chatId: String) -> [MsgRow] {
        let now = Date().timeIntervalSince1970 * 1000
        return thread(chatId).list.filter { m in
            if let e = m.expires, e <= now { return false }
            guard let p = plain(of: m) else { return false }
            return !p.hidden
        }
    }

    private func markRead(_ chatId: String) async {
        guard let top = thread(chatId).list.last?.seq else { return }
        if let i = chats.firstIndex(where: { $0.id == chatId }) {
            if (chats[i].unread ?? 0) == 0 && (chats[i].lastRead ?? 0) >= top { return }
            chats[i].unread = 0; chats[i].lastRead = top
        }
        if thread(chatId).readAt >= top { return }
        threads[chatId]?.readAt = top
        _ = try? await API.json("/v1/msg/chats/\(chatId)/read", body: ["seq": top])
        await Library.shared.refreshUnread()
    }

    // MARK: sending

    /// Chats this phone has seen end-to-end encrypted: never sent anything unencrypted later, even if the server says
    /// the chat became a public channel (mobile.js wmPlainOk).
    private var e2eSeen: Set<String> = []
    private func markEncrypted(_ id: String) {
        guard !e2eSeen.contains(id) else { return }
        e2eSeen.insert(id)
        UserDefaults.standard.set(Array(e2eSeen), forKey: "msg.e2e." + uid)
    }

    /// Encrypted for every member device (and identity), as mobile.js wmSend; a public channel's posts are signed, not encrypted.
    func send(_ text: String, to chatId: String) async throws {
        try await send(body: ["text": text], to: chatId)
    }

    /// Any message (mobile.js wmSend): `body` is the JSON the desktop reads (text, img, file, voice, poll, reply…),
    /// `kind` is msg, react or vote, and `atts` names the attachments uploaded for it.
    func send(body raw: [String: Any], kind: String = "msg", atts: [String]? = nil, to chatId: String) async throws {
        guard let dev = device, let c = chat(chatId) else { throw E2E.Failure("This chat is not available.") }
        if banned != nil { throw E2E.Failure(banned ?? "") }
        let plainPost = c.isPublic == true
        if plainPost && e2eSeen.contains(chatId) { throw E2E.Failure("This chat was end-to-end encrypted and now says it is public. Compass Music Player will not send anything unencrypted to it.") }
        if !plainPost { markEncrypted(chatId) }
        var body = raw
        if fwdNobody && kind == "msg" { body["nf"] = 1 }
        if plainPost { body["k"] = kind }
        let pt = try JSONSerialization.data(withJSONObject: body)
        for i in 0..<2 {
            let env: E2E.Envelope
            if plainPost { env = try E2E.signPlain(chatId: chatId, kind: kind, from: dev, plaintext: pt) }
            else { let k = try await keys(chatId, fresh: i > 0); env = try E2E.encryptMessage(chatId: chatId, kind: kind, from: dev, to: k.recipients, plaintext: pt) }
            var post: [String: Any] = ["id": env.id, "device": dev.id, "kind": env.kind, "ct": env.ct, "sig": env.sig]
            if plainPost { post["plain"] = true } else { post["keys"] = env.keys.map { ["device": $0.device, "wrapped": $0.wrapped] } }
            if let atts, !atts.isEmpty { post["atts"] = atts }
            do {
                let r = try await API.json("/v1/msg/chats/\(chatId)/messages", body: post)
                decoded[env.id + ":" + String(r["ver"] as? Int ?? 0)] = MsgPlain.parse(kind: kind, body)
                await load(chatId)
                return
            } catch let e as API.Failure where i == 0 && (e.message.localizedCaseInsensitiveContains("changed") || e.message.localizedCaseInsensitiveContains("Encrypt again") || e.message.localizedCaseInsensitiveContains("Register this device")) {
                if e.message.localizedCaseInsensitiveContains("Register this device") { try await registerDevice() }
            }
        }
    }

    /// Tell the chat this person is typing (at most every 4 seconds, as mobile.js).
    func typed(in chatId: String) {
        guard Date().timeIntervalSince(typedAt) > 4 else { return }
        typedAt = Date()
        Task { _ = try? await API.json("/v1/msg/chats/\(chatId)/typing", body: [String: Any]()) }
    }

    /// Delete one of your messages: for everyone (the server allows it for 24 hours after sending) or only for you, on
    /// all your devices. Either way the server only learns which message, never what it said.
    func deleteMessage(_ m: MsgRow, forEveryone: Bool) async throws {
        _ = try await API.json("/v1/msg/chats/\(enc(m.chatId))/messages/\(enc(m.id))/" + (forEveryone ? "delete" : "hide"), body: [String: Any]())
        if !forEveryone { threads[m.chatId]?.list.removeAll { $0.id == m.id } }
        await load(m.chatId)
    }
    func canDeleteForEveryone(_ m: MsgRow) -> Bool { Date().timeIntervalSince1970 * 1000 - m.at < 24 * 3600 * 1000 }

    /// Message requests.
    func accept(_ chatId: String) async throws {
        _ = try await API.json("/v1/msg/chats/\(chatId)/accept", body: [String: Any]())
        box = .inbox
        await refresh(full: true)
    }
    /// Decline a request; with block, the sender (in a group, whoever added you) can no longer message you either.
    func decline(_ chatId: String, block: Bool = false) async throws {
        _ = try await API.json("/v1/msg/chats/\(chatId)/" + (block ? "block" : "decline"), body: [String: Any]())
        closeChat()
        await refresh(full: true)
    }

    // MARK: starting chats

    /// A chat with someone by @username (mobile.js wmStart). Returns the chat id.
    func startChat(with handle: String) async throws -> String {
        var h = handle.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if h.hasPrefix("@") { h.removeFirst() }
        guard h.range(of: "^[a-z0-9_.]{2,20}$", options: .regularExpression) != nil else { throw E2E.Failure("Enter a username, for example @name.") }
        let r: ChatReply
        do { r = try await API.call("/v1/msg/chats", body: ["kind": "dm", "with": "@" + h], as: ChatReply.self) }
        catch let e as API.Failure {
            if e.message.localizedCaseInsensitiveContains("not set up") { throw E2E.Failure("@\(h) has not turned on messages yet.") }
            if e.message.localizedCaseInsensitiveContains("Select a recipient") { throw E2E.Failure("No account was found for @\(h).") }
            throw e
        }
        if !chats.contains(where: { $0.id == r.chat.id }) { chats.insert(r.chat, at: 0) }
        person(h); box = .inbox
        return r.chat.id
    }

    func savedMessages() async throws -> String {
        if let c = chats.first(where: { $0.kind == "self" }) { return c.id }
        let r = try await API.call("/v1/msg/chats", body: ["kind": "self"], as: ChatReply.self)
        if !chats.contains(where: { $0.id == r.chat.id }) { chats.insert(r.chat, at: 0) }
        box = .inbox
        return r.chat.id
    }

    // MARK: photos (encrypted attachments)

    func image(_ ref: E2E.AttRef, chatId: String) {
        guard images[ref.id] == nil, !imageBusy.contains(ref.id), !imageFailed.contains(ref.id) else { return }
        imageBusy.insert(ref.id)
        Task {
            defer { imageBusy.remove(ref.id) }
            guard let blob = try? await API.raw("/v1/msg/chats/\(chatId)/att/\(ref.id)") else { imageFailed.insert(ref.id); return }
            let data = try? await Task.detached(priority: .utility) { try E2E.decryptAttachment(blob, ref) }.value
            if let data, let img = UIImage(data: data) { images[ref.id] = img } else { imageFailed.insert(ref.id) }
        }
    }

    // MARK: live updates for the open chat (a WebSocket, as mobile.js wmSock)

    private func ensureSocket() async {
        guard stage == .ready, let chatId = open, let dev = device, !socketOff else { closeSocket(); return }
        if socketChat == chatId && socket != nil { return }
        closeSocket()
        socketChat = chatId
        guard let r = try? await API.json("/v1/msg/chats/\(chatId)/ws-ticket", body: ["device": dev.id]), let path = r["url"] as? String,
              open == chatId, socketChat == chatId, var comps = URLComponents(url: API.url(path), resolvingAgainstBaseURL: true) else { if socketChat == chatId { socketChat = nil }; return }
        comps.scheme = comps.scheme == "http" ? "ws" : "wss"
        guard let url = comps.url else { socketChat = nil; return }
        let task = URLSession.shared.webSocketTask(with: url)
        socket = task
        task.resume()
        receive(task, chatId)
    }

    private func receive(_ task: URLSessionWebSocketTask, _ chatId: String) {
        task.receive { [weak self] result in
            Task { @MainActor in
                guard let self, self.socket === task else { return }
                switch result {
                case .failure:
                    self.socket = nil; self.socketChat = nil
                    self.socketFails += 1
                    if self.socketFails > 3 { self.socketOff = true } // live updates off here: polling carries on
                case .success(let msg):
                    self.socketFails = 0
                    var text: String?
                    switch msg {
                    case .string(let s): text = s
                    case .data(let d): text = String(data: d, encoding: .utf8)
                    @unknown default: text = nil
                    }
                    if let text, let d = text.data(using: .utf8), let ev = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any], let kind = ev["t"] as? String {
                        if ["message", "edit", "delete"].contains(kind) { await self.load(chatId) }
                        else if ["typing", "read", "chat", "members"].contains(kind) { await self.refresh(full: false) }
                    }
                    if self.socket === task { self.receive(task, chatId) }
                }
            }
        }
    }

    private func closeSocket() {
        socket?.cancel(with: .normalClosure, reason: nil)
        socket = nil; socketChat = nil
    }

    private func enc(_ s: String) -> String { s.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? s }
}

// MARK: - Times

private func msgDate(_ at: Double) -> Date { Date(timeIntervalSince1970: at / 1000) }
private func listTime(_ at: Double) -> String {
    let d = msgDate(at), cal = Calendar.current
    if cal.isDateInToday(d) { return d.formatted(date: .omitted, time: .shortened) }
    if cal.isDateInYesterday(d) { return "Yesterday" }
    return d.formatted(.dateTime.day().month(.abbreviated))
}
private func dayTitle(_ at: Double) -> String {
    let d = msgDate(at), cal = Calendar.current
    if cal.isDateInToday(d) { return "Today" }
    if cal.isDateInYesterday(d) { return "Yesterday" }
    return d.formatted(.dateTime.weekday(.wide).month(.abbreviated).day())
}

// MARK: - Pictures of people and chats

private struct ChatAvatar: View {
    var chat: MsgChat
    @ObservedObject var store: MessagesStore
    var size: CGFloat
    @Environment(\.theme) private var t
    var body: some View {
        switch chat.kind {
        case "self": symbol("bookmark.fill")
        case "group": symbol("person.2.fill")
        case "channel": symbol("megaphone.fill")
        default: Avatar(user: Auth.User(uid: "", email: "", name: store.name(chat), photo: store.avatarURL(chat)), size: size)
        }
    }
    private func symbol(_ s: String) -> some View {
        ZStack {
            Circle().fill(Color(hex: 0x3a4660))
            Image(systemName: s).font(.system(size: size * 0.4, weight: .semibold)).foregroundStyle(.white)
        }.frame(width: size, height: size).overlay(Circle().stroke(t.line)) // a theme edge: white vanished in light mode
    }
}

// MARK: - The chat list (the page)

private struct ChatListView: View {
    @ObservedObject var store: MessagesStore
    var close: () -> Void
    var newMessage: () -> Void
    var setPin: () -> Void
    @Environment(\.theme) private var t
    @ObservedObject private var net = Net.shared
    @State private var savedError: String?
    private let offlineText = "You are offline. New messages arrive when the connection is back."

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                Button(action: close) { Image(systemName: "xmark").font(.system(size: 16, weight: .bold)) }
                    .buttonStyle(.key(42)).accessibilityLabel("Close Messages")
                // Messages and Notifications, a switch like the Library's Projects and Albums (owner, Dec 8)
                Segmented(items: [(false, "Messages"), (true, "Notifications")], value: $store.notesTab).frame(width: 250)
                Spacer()
                if !store.notesTab {
                Menu {
                    Button { open(saved: true) } label: { Label("Saved Messages", systemImage: "bookmark") }
                    Button(action: setPin) { Label(store.hasPin ? "Change the messages PIN" : "Set a messages PIN", systemImage: "lock") }
                } label: { Image(systemName: "ellipsis").font(.system(size: 18, weight: .bold)) }
                    .buttonStyle(.key(42)).accessibilityLabel("More")
                }
            }
            .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 12)
            if store.notesTab { NotificationsView(embedded: true).onAppear { Library.shared.notesSeen() } }
            else { chats }
        }
    }

    @ViewBuilder private var chats: some View {
        VStack(spacing: 0) {

            // no Chats/Requests switch: a row only when requests wait (owner, Dec 8: simpler)
            if store.box == .requests {
                Button { withAnimation(.spring(duration: 0.3)) { store.box = .inbox } } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "chevron.left").font(.system(size: 15, weight: .bold))
                        Text("Message requests").font(.compass(18, .bold))
                        Spacer()
                    }
                    .padding(.horizontal, 16).padding(.vertical, 8).contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityLabel("Back to Chats")
                .padding(.bottom, 6)
            } else if store.requestCount > 0 {
                Button { withAnimation(.spring(duration: 0.3)) { store.box = .requests } } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "tray").font(.system(size: 18, weight: .semibold)).foregroundStyle(t.ink2)
                        Text("Message requests (\(store.requestCount))").font(.compass(17, .bold)).foregroundStyle(t.ink)
                        Spacer()
                        Image(systemName: "chevron.right").font(.system(size: 14, weight: .bold)).foregroundStyle(t.ink3)
                    }
                    .padding(.horizontal, 14).padding(.vertical, 12).contentShape(Rectangle())
                }
                .buttonStyle(.plain).island(14)
                .padding(.horizontal, 16).padding(.bottom, 10)
            }

            if let b = store.banned {
                Text(b).font(.compass(15)).foregroundStyle(t.ink2).padding(14).frame(maxWidth: .infinity, alignment: .leading)
                    .island(14).padding(.horizontal, 16).padding(.bottom, 10)
            }
            if let e = savedError { Text(e).font(.compass(15)).foregroundStyle(t.danger).padding(.horizontal, 16).padding(.bottom, 8) }

            let list = store.list()
            if !net.online && !list.isEmpty {
                Label(offlineText, systemImage: "wifi.slash").font(.compass(15)).foregroundStyle(t.ink2)
                    .padding(.horizontal, 16).padding(.bottom, 8).frame(maxWidth: .infinity, alignment: .leading)
            }
            if list.isEmpty && !net.online {
                Spacer()
                VStack(spacing: 10) {
                    Image(systemName: "wifi.slash").font(.system(size: 40, weight: .regular)).foregroundStyle(t.ink3)
                    Text(offlineText).font(.compass(16)).foregroundStyle(t.ink2).multilineTextAlignment(.center).padding(.horizontal, 36)
                }
                Spacer()
            } else if list.isEmpty && !store.listLoaded {
                Spacer()
                ProgressView()
                Spacer()
            } else if list.isEmpty {
                Spacer()
                VStack(spacing: 10) {
                    Image(systemName: store.box == .inbox ? "bubble.left.and.bubble.right" : "tray").font(.system(size: 40, weight: .regular)).foregroundStyle(t.ink3)
                    Text(store.box == .inbox ? "No conversations yet." : "No message requests.").font(.compass(19, .bold))
                    Text(store.box == .inbox ? "Start one with New message. Messages are end-to-end encrypted: only you and the people you talk to can read them."
                         : "Messages from people you do not follow arrive here first.")
                        .font(.compass(16)).foregroundStyle(t.ink2).multilineTextAlignment(.center).padding(.horizontal, 36)
                    if store.box == .inbox && !store.hasPin {
                        Button(action: setPin) {
                            Text("Optional: set a messages PIN to read your chats on your other devices.")
                                .font(.compass(15, .bold)).foregroundStyle(t.accent).multilineTextAlignment(.center)
                        }
                        .buttonStyle(.plain).padding(.horizontal, 36).padding(.top, 4)
                    }
                }
                Spacer()
            } else {
                ScrollView {
                    LazyVStack(spacing: 2) {
                        ForEach(list) { c in
                            Button { store.openChat(c.id) } label: { ChatRow(chat: c, store: store) }.buttonStyle(.plain)
                        }
                    }.padding(.horizontal, 10).padding(.bottom, 24)
                }
                .refreshable { await store.refresh(full: true) }
                // the solid shade behind the chats, as on album pages, so the names read over any theme (owner, Dec 8)
                .background(alignment: .top) { PageShade(start: 0, span: 140) }
            }
        }
        // New message: a round key at the bottom right (owner, Dec 8), over the chats
        .overlay(alignment: .bottomTrailing) {
            if store.box == .inbox {
                Button(action: newMessage) { Image(systemName: "square.and.pencil").font(.system(size: 22, weight: .semibold)) }
                    .buttonStyle(.key(58, silver: true)).accessibilityLabel("New message")
                    .padding(.trailing, 18).padding(.bottom, 18)
            }
        }
    }

    private func open(saved: Bool) {
        savedError = nil
        Task {
            do { let id = try await store.savedMessages(); store.openChat(id) }
            catch { savedError = FeedAPI.message(error, fallback: "Saved Messages could not be opened. Please try again.") }
        }
    }
}

private struct ChatRow: View {
    var chat: MsgChat
    @ObservedObject var store: MessagesStore
    @Environment(\.theme) private var t
    var body: some View {
        let unread = chat.muted == true ? 0 : (chat.unread ?? 0)
        let preview: String = {
            if store.typing(chat) { return "typing…" }
            guard let l = chat.last else { return chat.kind == "self" ? "Notes to yourself, on all your devices." : "No messages yet." }
            guard let p = store.plain(of: l) else { return "Decrypting…" }
            let who = chat.isGroup && l.sender != nil && !p.deleted && !p.bad ? store.who(chat, l.sender) + ": " : (l.sender == store.me && !p.deleted && !p.bad ? "You: " : "")
            return who + p.preview
        }()
        HStack(spacing: 12) {
            ChatAvatar(chat: chat, store: store, size: 52)
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(store.name(chat)).font(.compass(17, .bold)).foregroundStyle(t.ink).lineLimit(1)
                    if chat.muted == true { Image(systemName: "bell.slash.fill").font(.system(size: 12)).foregroundStyle(t.ink3) }
                    Spacer(minLength: 4)
                    if let l = chat.last { Text(listTime(l.at)).font(.compass(13)).foregroundStyle(unread > 0 ? t.ink : t.ink3) }
                }
                HStack(spacing: 6) {
                    Text(preview).font(.compass(15)).foregroundStyle(unread > 0 ? t.ink : t.ink2).lineLimit(2)
                    Spacer(minLength: 4)
                    if unread > 0 { Badge(n: unread) }
                }
            }
        }
        .padding(.horizontal, 10).padding(.vertical, 10)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

// MARK: - One conversation (a screen inside the page: it has a back key)

private struct ConversationView: View {
    @ObservedObject var store: MessagesStore
    var chatId: String
    @Environment(\.theme) private var t
    @State private var draft = ""
    @State private var sending: [String] = []
    @State private var error: String?
    @State private var confirmBlock = false
    @FocusState private var focused: Bool
    // attaching (MessageAttachments.swift)
    @State private var photosOpen = false
    @State private var photoItems: [PhotosPickerItem] = []
    @State private var cameraOpen = false
    @State private var filesOpen = false
    @State private var songsOpen = false
    @State private var pollOpen = false
    @StateObject private var recorder = MsgVoiceRecorder()

    private var chat: MsgChat? { store.chat(chatId) }

    var body: some View {
        VStack(spacing: 0) {
            header
            if let c = chat, store.changedKeys.contains(where: { u in c.members?.contains { $0.uid == u } ?? false }) {
                notice("The message keys of someone in this chat have changed. This happens when they reset their message keys.")
            }
            messages
            if let c = chat, c.state == "request" { requestBar(c) }
            else if let c = chat, !c.canPost { notice("Only the admins of this channel can post.") }
            else { composer }
        }
        .photosPicker(isPresented: $photosOpen, selection: $photoItems, maxSelectionCount: 10, matching: .any(of: [.images, .videos]))
        .onChange(of: photoItems) { _, items in
            guard !items.isEmpty else { return }
            photoItems = []
            Task { await sendPhotos(items) }
        }
        .fullScreenCover(isPresented: $cameraOpen) {
            MsgCamera { pick in
                cameraOpen = false
                if let pick { store.sendPick(pick, to: chatId) }
            }.ignoresSafeArea()
        }
        .fileImporter(isPresented: $filesOpen, allowedContentTypes: [.item], allowsMultipleSelection: true) { r in
            guard case .success(let urls) = r else { if case .failure = r { error = "The file could not be opened." }; return }
            Task {
                for u in urls.prefix(10) {
                    do { let f = try ImportedFile.copy(u); store.sendPick(await MsgPrep.file(f, name: u.lastPathComponent), to: chatId) }
                    catch { self.error = "The file " + u.lastPathComponent + " could not be opened." }
                }
            }
        }
        .sheet(isPresented: $songsOpen) { MsgSongSheet { t in store.sendSong(t, to: chatId) }.compassSheet() }
        .sheet(isPresented: $pollOpen) { MsgPollSheet { q, o, m in try await store.sendPoll(q, options: o, multi: m, to: chatId) }.compassSheet() }
    }

    /// Photos and videos from the photo library: each one is its own message, as on the desktop.
    private func sendPhotos(_ items: [PhotosPickerItem]) async {
        for it in items {
            if it.supportedContentTypes.contains(where: { $0.conforms(to: .movie) }) {
                if let m = try? await it.loadTransferable(type: MsgMovie.self) { store.sendPick(await MsgPrep.file(m.url), to: chatId) }
                else { error = "The video could not be opened." }
            } else if let d = try? await it.loadTransferable(type: Data.self), let img = UIImage(data: d), let pick = MsgPrep.photo(img) {
                store.sendPick(pick, to: chatId)
            } else { error = "The photo could not be opened." }
        }
    }

    private var header: some View {
        HStack(spacing: 10) {
            Button { store.closeChat() } label: { Image(systemName: "chevron.left").font(.system(size: 17, weight: .bold)) }
                .buttonStyle(.key(42)).accessibilityLabel("Back to Messages")
            if let c = chat {
                ChatAvatar(chat: c, store: store, size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(store.name(c)).font(.compass(17, .bold)).lineLimit(1)
                    Text(subtitle(c)).font(.compass(13)).foregroundStyle(t.ink3).lineLimit(1)
                }
            }
            Spacer()
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
    }

    private func subtitle(_ c: MsgChat) -> String {
        if store.typing(c) { return "typing…" }
        if c.isPublic == true { return "Public channel: not end-to-end encrypted" }
        if c.kind == "dm", let h = store.other(c)?.handle { return "@" + h + " · end-to-end encrypted" }
        if c.isGroup { let n = c.members?.count ?? 0; return (n == 1 ? "1 member" : "\(n) members") + " · end-to-end encrypted" }
        return "End-to-end encrypted"
    }

    private var messages: some View {
        let th = store.thread(chatId)
        let rows = store.visible(chatId)
        return ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 6) {
                    if th.more {
                        Button("Show earlier messages") { Task { await store.load(chatId, older: true) } }
                            .buttonStyle(.key).padding(.vertical, 8)
                    }
                    if !th.loaded {
                        if let e = th.error { Text(e).font(.compass(15)).foregroundStyle(t.danger).padding(.top, 40) }
                        else { ProgressView().padding(.top, 40) }
                    } else if rows.isEmpty && sending.isEmpty && (store.outgoing[chatId] ?? []).isEmpty {
                        Text(chat?.kind == "self" ? "Saved Messages are end-to-end encrypted notes that only your devices can read." : "No messages yet. Messages here are end-to-end encrypted.")
                            .font(.compass(15)).foregroundStyle(t.ink3).multilineTextAlignment(.center).padding(.horizontal, 30).padding(.top, 40)
                    }
                    let tally = store.tally(chatId)
                    ForEach(Array(rows.enumerated()), id: \.element.id) { i, m in
                        if i == 0 || dayTitle(rows[i - 1].at) != dayTitle(m.at) {
                            Text(dayTitle(m.at)).font(.compass(13, .bold)).foregroundStyle(t.ink3).padding(.vertical, 8)
                        }
                        Bubble(store: store, chat: chat, message: m, showName: chat?.isGroup == true && m.sender != store.me && (i == 0 || rows[i - 1].sender != m.sender),
                               reactions: tally.rx[m.id] ?? [], votes: tally.votes[m.id] ?? [:], failed: { error = $0 })
                            .id(m.id)
                    }
                    ForEach(Array(sending.enumerated()), id: \.offset) { _, s in
                        PendingBubble(text: s)
                    }
                    ForEach(store.outgoing[chatId] ?? []) { o in MsgOutgoingBubble(store: store, item: o) }
                    if let e = error { Text(e).font(.compass(14)).foregroundStyle(t.danger).multilineTextAlignment(.center).padding(.horizontal, 20) }
                    Color.clear.frame(height: 4).id("end")
                }
                .padding(.horizontal, 12).padding(.top, 4)
            }
            .scrollDismissesKeyboard(.interactively)
            .defaultScrollAnchor(.bottom)
            // the solid shade behind the messages, as on album pages, so bubbles read over any theme (owner, Dec 8)
            .background(alignment: .top) { PageShade(start: 0, span: 140) }
            .onChange(of: rows.last?.id) { _, _ in withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo("end", anchor: .bottom) } }
            .onChange(of: sending.count) { _, _ in withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo("end", anchor: .bottom) } }
            .onChange(of: store.outgoing[chatId]?.count ?? 0) { _, _ in withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo("end", anchor: .bottom) } }
            .onChange(of: focused) { _, f in if f { DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { withAnimation { proxy.scrollTo("end", anchor: .bottom) } } } }
        }
    }

    @ViewBuilder private var composer: some View {
        if recorder.recording { recordingBar }
        else {
            VStack(spacing: 6) {
                if let e = recorder.error { Text(e).font(.compass(14)).foregroundStyle(t.danger).multilineTextAlignment(.center) }
                HStack(alignment: .bottom, spacing: 10) {
                    attachKey
                    TextField("Message", text: $draft, axis: .vertical)
                        .font(.compass(17)).lineLimit(1...6)
                        .focused($focused)
                        .padding(.horizontal, 16).padding(.vertical, 11)
                        .slot()
                        .onChange(of: draft) { _, v in if !v.isEmpty { store.typed(in: chatId) } }
                    if draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        Button { recorder.error = nil; recorder.start() } label: { Image(systemName: "mic.fill").font(.system(size: 18, weight: .semibold)) }
                            .buttonStyle(.key(44, silver: true))
                            .disabled(store.banned != nil)
                            .accessibilityLabel("Record a voice message")
                    } else {
                        Button(action: send) { Image(systemName: "arrow.up").font(.system(size: 18, weight: .bold)) }
                            .buttonStyle(.key(44, silver: true))
                            .disabled(store.banned != nil)
                            .accessibilityLabel("Send")
                    }
                }
            }
            .padding(.horizontal, 12).padding(.top, 8).padding(.bottom, 10)
        }
    }

    /// The + key: photos and videos, the camera, any file, a song from the Library, a poll.
    private var attachKey: some View {
        Menu {
            Button { photosOpen = true } label: { Label("Photos and videos", systemImage: "photo.on.rectangle") }
            if UIImagePickerController.isSourceTypeAvailable(.camera) {
                Button { cameraOpen = true } label: { Label("Camera", systemImage: "camera") }
            }
            Button { filesOpen = true } label: { Label("Files", systemImage: "folder") }
            if !Library.shared.cloud.tracks.isEmpty {
                Button { songsOpen = true } label: { Label("A song from your Library", systemImage: "music.note") }
            }
            if chat?.kind != "dm" && chat?.kind != "self" { // a poll needs a group (owner, Dec 8: simpler)
                Button { pollOpen = true } label: { Label("Poll", systemImage: "chart.bar.xaxis") }
            }
        } label: { Image(systemName: "plus").font(.system(size: 19, weight: .bold)) }
            .buttonStyle(.key(44))
            .disabled(store.banned != nil)
            .accessibilityLabel("Attach")
    }

    /// Recording a voice message: its length, Cancel and Send.
    private var recordingBar: some View {
        HStack(spacing: 12) {
            Circle().fill(t.danger).frame(width: 12, height: 12)
            Text(clock(recorder.time)).font(.compass(17, .bold).monospacedDigit())
            Text("Recording…").font(.compass(15)).foregroundStyle(t.ink2)
            Spacer()
            Button("Cancel") { recorder.cancel() }.buttonStyle(.key)
            Button { if let p = recorder.finish() { store.sendPick(p, to: chatId) } } label: { Image(systemName: "arrow.up").font(.system(size: 18, weight: .bold)) }
                .buttonStyle(.key(44, silver: true)).accessibilityLabel("Send the voice message")
        }
        .padding(.horizontal, 16).padding(.vertical, 10).island(22).padding(.horizontal, 12).padding(.top, 8).padding(.bottom, 10)
    }

    private func requestBar(_ c: MsgChat) -> some View {
        let handle: String? = store.other(c)?.handle
        let who: String = c.isGroup ? "the person who added you" : (handle.map { "@" + $0 } ?? "this person")
        return VStack(spacing: 10) {
            Text("This is a message request. The sender will not know that you have read it until you accept.")
                .font(.compass(15)).foregroundStyle(t.ink2).multilineTextAlignment(.center)
            HStack(spacing: 12) {
                Button("Block") { confirmBlock = true }.buttonStyle(.key)
                Button("Decline") { answerRequest { try await store.decline(c.id) } }.buttonStyle(.key)
                Button("Accept") { answerRequest { try await store.accept(c.id) } }.buttonStyle(.silver)
            }
        }
        .padding(16).frame(maxWidth: .infinity).island(18).padding(.horizontal, 12).padding(.bottom, 10)
        .confirmationDialog("Block " + who + "?", isPresented: $confirmBlock, titleVisibility: .visible) {
            Button("Block", role: .destructive) { answerRequest { try await store.decline(c.id, block: true) } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("They can no longer message you, and this request is removed.")
        }
    }

    private func answerRequest(_ act: @escaping () async throws -> Void) {
        error = nil
        Task {
            do { try await act() }
            catch { self.error = FeedAPI.message(error, fallback: "The request could not be answered. Please try again.") }
        }
    }

    private func notice(_ s: String) -> some View {
        Text(s).font(.compass(14)).foregroundStyle(t.ink2).multilineTextAlignment(.center)
            .padding(12).frame(maxWidth: .infinity).island(14).padding(.horizontal, 12).padding(.vertical, 6)
    }

    private func send() {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        draft = ""; error = nil
        sending.append(text)
        Task {
            do { try await store.send(text, to: chatId) }
            catch {
                self.error = FeedAPI.message(error, fallback: "The message was not sent. Please try again.")
                draft = draft.isEmpty ? text : draft + "\n" + text // never lose it, even when something new was typed
            }
            if let i = sending.firstIndex(of: text) { sending.remove(at: i) }
        }
    }
}

private struct Bubble: View {
    @ObservedObject var store: MessagesStore
    var chat: MsgChat?
    var message: MsgRow
    var showName: Bool
    var reactions: [MsgTally.Chip] = []
    var votes: [String: [Int]] = [:]
    var failed: (String) -> Void = { _ in }
    @Environment(\.theme) private var t
    @State private var viewing: UIImage?
    @State private var confirmDelete = false

    var body: some View {
        let mine = message.sender == store.me
        let p = store.plain(of: message) ?? MsgPlain()
        let sender = store.who(chat, message.sender)
        let ink = inkOn(mine)
        // only words: they and the time share a line when they fit (owner, Dec 8: the bubbles were full-width slabs)
        let plainText: Bool = !p.deleted && !p.bad && !p.fwd && p.reply == nil && p.img == nil && p.voiceInfo == nil && p.fileInfo == nil
            && p.pollInfo == nil && p.collabInfo == nil && !p.text.isEmpty && MsgLinkedText.shareId(p.text) == nil && MsgOwnedFull.find(p.text) == nil
        HStack {
            if mine { Spacer(minLength: 56) }
            VStack(alignment: mine ? .trailing : .leading, spacing: 3) {
                if showName { Text(sender).font(.compass(13, .bold)).foregroundStyle(t.ink2).padding(.horizontal, 6) }
                Group {
                if plainText {
                    ViewThatFits(in: .horizontal) {
                        HStack(alignment: .lastTextBaseline, spacing: 8) { MsgLinkedText(text: p.text).fixedSize(); time }
                        VStack(alignment: .trailing, spacing: 2) { MsgLinkedText(text: p.text).frame(maxWidth: .infinity, alignment: .leading); time }
                    }
                } else {
                VStack(alignment: .trailing, spacing: 4) {
                VStack(alignment: .leading, spacing: 6) {
                    if p.fwd {
                        Text("Forwarded" + (p.fwdName.map { " from " + $0 } ?? "")).font(.compass(13, .bold)).foregroundStyle(ink.opacity(0.62))
                    }
                    if let r = p.reply {
                        VStack(alignment: .leading, spacing: 1) {
                            if let s = p.replySender { Text(store.who(chat, s)).font(.compass(13, .bold)).foregroundStyle(ink.opacity(0.78)) }
                            Text(r.isEmpty ? "Message" : r).font(.compass(14)).foregroundStyle(ink.opacity(0.78)).lineLimit(2)
                        }
                        .padding(.leading, 8).overlay(alignment: .leading) { Rectangle().fill(ink.opacity(0.62)).frame(width: 2) }
                    }
                    if p.deleted {
                        Text("This message was deleted.").font(.compass(16)).italic().foregroundStyle(ink.opacity(0.62))
                    } else if p.bad {
                        Text("This message could not be decrypted on this phone.").font(.compass(16)).italic().foregroundStyle(ink.opacity(0.62))
                    } else {
                        if let ref = p.img { photo(ref, w: p.imgW, h: p.imgH) }
                        if let v = p.voiceInfo { MsgFileView(store: store, file: v, chatId: message.chatId, sender: sender) }
                        if let f = p.fileInfo { MsgFileView(store: store, file: f, chatId: message.chatId, sender: sender) }
                        if let poll = p.pollInfo { MsgPollView(store: store, message: message, poll: poll, votes: votes) }
                        if let c = p.collabInfo { MsgCollabCard(store: store, collab: c, mine: mine) }
                        if !p.text.isEmpty {
                            // a share link shows as its card only, without the address written out (owner, Dec 7)
                            let l = MsgLinkedText.shareId(p.text)
                            let shown = l.map { p.text.replacingOccurrences(of: $0.url.absoluteString, with: "").trimmingCharacters(in: .whitespacesAndNewlines) } ?? p.text
                            if !shown.isEmpty { MsgLinkedText(text: shown) }
                            if let l { MsgLinkCardView(store: store, id: l.id, url: l.url) }
                            if let own = MsgOwnedFull.find(p.text) { MsgOwnedFull(item: own) }
                        }
                        if p.text.isEmpty && p.img == nil && p.voiceInfo == nil && p.fileInfo == nil && p.pollInfo == nil && p.collabInfo == nil {
                            Text(p.preview.isEmpty ? "This message cannot be shown on this phone." : p.preview).font(.compass(16)).foregroundStyle(ink.opacity(0.78))
                        }
                    }
                }
                time
                }
                }
                }
                .padding(.horizontal, 12).padding(.vertical, 8)
                .environment(\.bubbleInk, ink)
                // solid fills in the theme's own gradients (owner, Dec 8): Movie's silver key for yours (blue gel in
                // light) and its gunmetal key for theirs (white chrome in light); nothing behind shows through
                .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(fill(mine)))
                .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(edge(mine), lineWidth: 1))
                // double-tap a message to heart it (owner, Dec 8: simpler)
                .onTapGesture(count: 2) { heart(p) }
                .contextMenu {
                    if !p.deleted && !p.bad && chat?.state != "request" {
                        // the emoji in one row at the top of the hold menu: one tap
                        ControlGroup {
                            ForEach(MessagesStore.reactionEmoji, id: \.self) { e in
                                Button { react(e) } label: { Text(e) }
                            }
                        }
                        .controlGroupStyle(.palette)
                    }
                    if !p.text.isEmpty { Button { UIPasteboard.general.string = p.text } label: { Label("Copy", systemImage: "doc.on.doc") } }
                    if let ref = p.img, let img = store.images[ref.id] {
                        Button { UIImageWriteToSavedPhotosAlbum(img, nil, nil, nil) } label: { Label("Save to Photos", systemImage: "square.and.arrow.down") }
                    }
                    if mine && !p.deleted {
                        Button(role: .destructive) { confirmDelete = true } label: { Label("Delete", systemImage: "trash") }
                    }
                }
                if !reactions.isEmpty {
                    MsgReactions(store: store, chatId: message.chatId, messageId: message.id, chips: reactions, failed: failed)
                }
            }
            if !mine { Spacer(minLength: 56) }
        }
        .fullScreenCover(isPresented: Binding(get: { viewing != nil }, set: { if !$0 { viewing = nil } })) { if let img = viewing { MsgImageViewer(image: img) } }
        .confirmationDialog("Delete this message?", isPresented: $confirmDelete, titleVisibility: .visible) {
            if store.canDeleteForEveryone(message) {
                Button("Delete for everyone", role: .destructive) { remove(everyone: true) }
            }
            Button("Delete for me", role: .destructive) { remove(everyone: false) }
            Button("Cancel", role: .cancel) {}
        }
    }

    private func remove(everyone: Bool) {
        Task {
            do { try await store.deleteMessage(message, forEveryone: everyone) }
            catch { failed(FeedAPI.message(error, fallback: "The message was not deleted. Please try again.")) }
        }
    }

    private var time: some View {
        HStack(spacing: 4) {
            if message.edited != nil { Text("Edited") }
            Text(msgDate(message.at).formatted(date: .omitted, time: .shortened))
        }.font(.compass(12)).foregroundStyle(inkOn(message.sender == store.me).opacity(0.7)).fixedSize()
    }
    /// The theme's own key faces, solid. Crystal: its white key for yours in dark (its dark key in light), the dark
    /// panel for theirs (white in light). Movie: silver and gunmetal. Classic: its blocks.
    private func fill(_ mine: Bool) -> AnyShapeStyle {
        if t.chrome { return mine ? t.silverStyle : AnyShapeStyle(t.chromeKey) }
        if t.clear {
            let c: [UInt32] = mine ? (t.dark ? [0xffffff, 0xe6ebf2] : [0x232a36, 0x141923]) : (t.dark ? [0x252d3a, 0x1a212c] : [0xffffff, 0xeef1f5])
            return AnyShapeStyle(LinearGradient(colors: c.map { Color(hex: $0) }, startPoint: .top, endPoint: .bottom))
        }
        return AnyShapeStyle(mine ? t.sel : t.panel2)
    }
    private func inkOn(_ mine: Bool) -> Color {
        if t.chrome { return mine ? t.silverInk : t.chromeInk }
        if t.clear && mine { return t.dark ? Color(hex: 0x0b0e13) : .white }
        return t.ink
    }
    private func edge(_ mine: Bool) -> Color { t.chrome ? (mine ? t.silverEdge : t.chromeEdge) : t.line }

    /// Double-tap: adds a heart (never takes one away).
    private func heart(_ p: MsgPlain) {
        guard !p.deleted && !p.bad && chat?.state != "request" else { return }
        let had: Bool = reactions.contains { $0.e == "❤️" && $0.who.contains(store.me) }
        if had { return }
        Haptic.tick()
        react("❤️")
    }

    private func react(_ e: String) {
        Task {
            do { try await store.react(message.chatId, to: message.id, e) }
            catch { failed(FeedAPI.message(error, fallback: "The reaction was not sent. Please try again.")) }
        }
    }

    @ViewBuilder private func photo(_ ref: E2E.AttRef, w: Int, h: Int) -> some View {
        if let img = store.images[ref.id] {
            Button { viewing = img } label: {
                Image(uiImage: img).resizable().scaledToFit().frame(maxWidth: 240, maxHeight: 320).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
            .buttonStyle(.plain).accessibilityLabel("Photo. Opens full screen.")
        } else if store.imageFailed.contains(ref.id) {
            Text("This photo could not be opened. Photos sent in chats are kept for one week.").font(.compass(15)).italic().foregroundStyle(inkOn(message.sender == store.me).opacity(0.62))
        } else {
            let ratio = w > 0 && h > 0 ? max(0.5, min(2.4, CGFloat(w) / CGFloat(h))) : 4.0 / 3.0
            RoundedRectangle(cornerRadius: 12, style: .continuous).fill(t.panel).frame(width: 220, height: 220 / ratio)
                .overlay { ProgressView() }
                .onAppear { store.image(ref, chatId: message.chatId) }
        }
    }
}

private struct PendingBubble: View {
    var text: String
    @Environment(\.theme) private var t
    var body: some View {
        HStack {
            Spacer(minLength: 48)
            VStack(alignment: .trailing, spacing: 3) {
                Text(text).font(.compass(17)).foregroundStyle(t.ink)
                Text("Sending…").font(.compass(12)).foregroundStyle(t.ink3)
            }
            .padding(.horizontal, 13).padding(.vertical, 9)
            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(t.sel))
            .opacity(0.6)
        }
    }
}

// MARK: - Turning on, unlocking, resetting

private struct MessagesSetupView: View {
    @ObservedObject var store: MessagesStore
    var close: () -> Void
    @Environment(\.theme) private var t
    @State private var pin = ""
    @State private var confirmReset = false

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button(action: close) { Image(systemName: "xmark").font(.system(size: 16, weight: .bold)) }
                    .buttonStyle(.key(42)).accessibilityLabel("Close Messages")
                Text("Messages").font(.compass(26, .bold))
                Spacer()
            }.padding(.horizontal, 16).padding(.top, 8)
            ScrollView {
                VStack(spacing: 16) {
                    content
                }
                .padding(24).frame(maxWidth: .infinity).island(20).padding(.horizontal, 16).padding(.top, 40)
            }
        }
        .confirmationDialog("Reset your message keys?", isPresented: $confirmReset, titleVisibility: .visible) {
            Button("Reset", role: .destructive) { store.askReset() }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Messages sent before can no longer be read, on any device. The people you talk to will see that your keys changed. Your chats and contacts stay.")
        }
    }

    @ViewBuilder private var content: some View {
        switch store.stage {
        case .busy(let s):
            ProgressView().padding(.top, 8)
            Text(s).font(.compass(17)).foregroundStyle(t.ink2)
        case .failed(let e):
            Image(systemName: "exclamationmark.circle").font(.system(size: 40)).foregroundStyle(t.ink2)
            Text(e).font(.compass(17)).multilineTextAlignment(.center)
            Button("Try again") { Task { await store.start() } }.buttonStyle(.silver)
        case .new:
            lock
            Text(store.resetting ? "Reset your message keys" : "Turn on messages").font(.compass(22, .bold))
            Text("Messages are end-to-end encrypted: only you and the people you talk to can read them, not even Compass. This phone makes its own keys and keeps them in its Keychain.")
                .font(.compass(16)).foregroundStyle(t.ink2).multilineTextAlignment(.center)
            Text("No PIN is needed. To read your messages on another device later, set a messages PIN.")
                .font(.compass(15)).foregroundStyle(t.ink3).multilineTextAlignment(.center)
            errorText
            Button(store.resetting ? "Reset and turn on" : "Turn on messages") { Task { await store.setup() } }.buttonStyle(.silver)
            if store.resetting { Button("Cancel") { store.cancelReset() }.buttonStyle(.key) }
        case .pin:
            lock
            Text("Unlock your messages").font(.compass(22, .bold))
            Text("Your account already has encrypted messages. Enter your messages PIN to read them on this phone.")
                .font(.compass(16)).foregroundStyle(t.ink2).multilineTextAlignment(.center)
            SecureField("Messages PIN", text: $pin)
                .font(.compass(20)).keyboardType(.numberPad).textContentType(.password).multilineTextAlignment(.center)
                .padding(.vertical, 12).padding(.horizontal, 16).slot()
                .onSubmit(unlock)
            errorText
            Text(store.tries(store.backup.triesLeft) + " left. After 10 wrong PINs the backup locks.").font(.compass(14)).foregroundStyle(t.ink3)
            Button("Unlock", action: unlock).buttonStyle(.silver).disabled(pin.count < 4)
            Button("Forgot your PIN?") { confirmReset = true }.buttonStyle(.key)
        case .locked:
            lock
            Text(store.backup.exists ? "Your message backup is locked" : "No message backup").font(.compass(22, .bold)).multilineTextAlignment(.center)
            Text((store.backup.exists ? "Too many wrong PINs were entered, so the backup of your message keys is locked."
                  : "Messages were turned on on another device without a messages PIN, so this phone cannot read them. To read them here, set a messages PIN in Compass Music Player on that device, then open Messages here again and choose Check again.")
                 + " You can also reset your message keys: you keep your chats and contacts, but messages sent before can no longer be read, on any device.")
                .font(.compass(16)).foregroundStyle(t.ink2).multilineTextAlignment(.center)
            errorText
            if !store.backup.exists { Button("Check again") { Task { await store.start() } }.buttonStyle(.silver) }
            if store.backup.exists { Button("Reset message keys") { confirmReset = true }.buttonStyle(.silver) }
            else { Button("Reset message keys") { confirmReset = true }.buttonStyle(.key) }
        case .ready:
            EmptyView()
        }
    }

    private var lock: some View { Image(systemName: "lock.fill").font(.system(size: 36, weight: .semibold)).foregroundStyle(t.ink2) }
    @ViewBuilder private var errorText: some View {
        if let e = store.pinError, !e.isEmpty { Text(e).font(.compass(15)).foregroundStyle(t.danger).multilineTextAlignment(.center) }
    }
    private func unlock() {
        let p = pin
        guard p.count >= 4 else { return }
        pin = ""
        Task { await store.restore(pin: p) }
    }
}

// MARK: - The messages PIN

private struct MessagesPinSheet: View {
    @ObservedObject var store: MessagesStore
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var t
    @State private var a = ""
    @State private var show = true // the PIN shows while it is set: there is no second field to catch a typo
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text(store.hasPin ? "Change the messages PIN" : "Set a messages PIN").font(.compass(22, .bold))
                Spacer()
                Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 15, weight: .bold)) }.buttonStyle(.key(44)).accessibilityLabel("Cancel")
            }
            Text("Use 4 to 12 digits. You will need this PIN to read your messages on another phone or computer. Compass cannot recover it.")
                .font(.compass(16)).foregroundStyle(t.ink2)
            // one field with a show/hide eye instead of typing it twice (owner, Dec 8: simpler)
            HStack(spacing: 10) {
                Group {
                    if show { TextField("PIN", text: $a) } else { SecureField("PIN", text: $a) }
                }
                .font(.compass(19)).keyboardType(.numberPad).textContentType(.newPassword)
                Button { show.toggle() } label: { Image(systemName: show ? "eye.slash" : "eye").font(.system(size: 17, weight: .semibold)).foregroundStyle(t.ink2) }
                    .buttonStyle(.plain).accessibilityLabel(show ? "Hide the PIN" : "Show the PIN")
            }
            .padding(.vertical, 12).padding(.horizontal, 16).slot()
            if let e = error { Text(e).font(.compass(15)).foregroundStyle(t.danger) }
            Button(busy ? "Saving…" : "Save PIN", action: save).buttonStyle(.silver).frame(maxWidth: .infinity).disabled(busy)
            Spacer()
        }
        .padding(20)
        .presentationDetents([.island, .large])
    }

    private func save() {
        guard a.range(of: "^[0-9]{4,12}$", options: .regularExpression) != nil else { error = "Use 4 to 12 digits."; return }
        busy = true; error = nil
        Task {
            do { try await store.setPin(a); dismiss() }
            catch { self.error = FeedAPI.message(error, fallback: "The PIN was not saved. Please try again."); busy = false }
        }
    }
}

// MARK: - New message: find people (GET /v1/search?type=users, as mobile.js wmPeopleBox)

private struct NewMessageSheet: View {
    @ObservedObject var store: MessagesStore
    @Environment(\.dismiss) private var dismiss
    @Environment(\.theme) private var t
    @State private var query = ""
    @State private var results: [Card] = []
    @State private var searched = false
    @State private var error: String?
    @State private var busy = false
    @FocusState private var focused: Bool

    struct Card: Decodable, Identifiable { var handle: String?; var name: String?; var avatar: String?; var me: Bool?; var friend: Bool?; var followsYou: Bool?; var id: String { handle ?? "" } }
    private struct Reply: Decodable { var users: [Card]? }
    private struct FriendsReply: Decodable { var friends: [Card]? }
    @State private var friends: [Card] = []

    /// Before anything is typed (owner, Dec 8: simpler): the people of your recent one-to-one chats, then your friends,
    /// so a chat starts in one tap.
    private var suggested: [Card] {
        var out: [Card] = []
        var seen: Set<String> = []
        for c in store.chats where c.kind == "dm" {
            guard let h = store.other(c)?.handle, !h.isEmpty, !seen.contains(h.lowercased()) else { continue }
            seen.insert(h.lowercased())
            let p: MsgPerson? = store.people[h]
            out.append(Card(handle: h, name: p?.name, avatar: p?.avatar, me: nil, friend: nil, followsYou: nil))
        }
        for f in friends {
            guard let h = f.handle, !h.isEmpty, f.me != true, !seen.contains(h.lowercased()) else { continue }
            seen.insert(h.lowercased())
            var g = f
            g.friend = true
            out.append(g)
        }
        return Array(out.prefix(30))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("New message").font(.compass(22, .bold))
                Spacer()
                Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 15, weight: .bold)) }.buttonStyle(.key(44)).accessibilityLabel("Cancel")
            }
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").font(.system(size: 16, weight: .semibold)).foregroundStyle(t.ink3)
                TextField("Name or @username", text: $query)
                    .font(.compass(17)).textInputAutocapitalization(.never).autocorrectionDisabled().focused($focused)
                    .submitLabel(.go).onSubmit(submit)
            }
            .padding(.horizontal, 14).padding(.vertical, 12).slot()
            if let e = error { Text(e).font(.compass(15)).foregroundStyle(t.danger) }
            ScrollView {
                VStack(spacing: 2) {
                    if query.trimmingCharacters(in: .whitespaces).isEmpty {
                        Button { saved() } label: {
                            HStack(spacing: 12) {
                                ZStack { Circle().fill(Color(hex: 0x3a4660)); Image(systemName: "bookmark.fill").font(.system(size: 18)).foregroundStyle(.white) }.frame(width: 44, height: 44)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Saved Messages").font(.compass(17, .bold))
                                    Text("Encrypted notes to yourself.").font(.compass(14)).foregroundStyle(t.ink3)
                                }
                                Spacer()
                            }.padding(.vertical, 8).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                    let typed: Bool = !query.trimmingCharacters(in: .whitespaces).isEmpty
                    let shown: [Card] = typed ? Array(results.filter { $0.me != true && ($0.handle ?? "").isEmpty == false }.prefix(8)) : suggested
                    ForEach(shown) { c in
                        Button { pick(c.handle ?? "") } label: {
                            HStack(spacing: 12) {
                                Avatar(user: Auth.User(uid: "", email: "", name: (c.name?.isEmpty == false ? c.name : c.handle) ?? "?", photo: c.avatar.map { API.url($0).absoluteString } ?? ""), size: 44)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text((c.name?.isEmpty == false ? c.name : c.handle) ?? "").font(.compass(17, .bold)).lineLimit(1)
                                    Text("@" + (c.handle ?? "") + (c.friend == true ? " · Friends" : c.followsYou == true ? " · Follows you" : ""))
                                        .font(.compass(14)).foregroundStyle(t.ink3).lineLimit(1)
                                }
                                Spacer()
                            }.padding(.vertical, 8).contentShape(Rectangle())
                        }.buttonStyle(.plain).disabled(busy)
                    }
                    if searched && results.filter({ $0.me != true }).isEmpty && !query.trimmingCharacters(in: .whitespaces).isEmpty {
                        Text("No one was found. Type their @username and press Go.").font(.compass(15)).foregroundStyle(t.ink3).padding(.top, 8)
                    }
                }
            }
        }
        .padding(20)
        .presentationDetents([.island, .large])
        // the list shows at once; the keyboard waits for a tap in the search field
        .task { await loadFriends() }
        .task(id: query) { await search() }
    }

    private func loadFriends() async {
        guard let r = try? await API.call("/v1/me/friends", as: FriendsReply.self) else { return }
        friends = r.friends ?? []
    }

    private func search() async {
        let q = query.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { results = []; searched = false; return }
        try? await Task.sleep(nanoseconds: 220_000_000)
        guard !Task.isCancelled else { return }
        do {
            let r = try await API.call("/v1/search?type=users&q=" + (q.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? q), as: Reply.self)
            guard !Task.isCancelled, query.trimmingCharacters(in: .whitespaces) == q else { return }
            results = r.users ?? []; searched = true; error = nil
        } catch {
            // a newer search replaced this one: say nothing
            guard !Task.isCancelled, query.trimmingCharacters(in: .whitespaces) == q else { return }
            results = []; searched = false
            self.error = "People could not be searched. Check your connection and try again."
        }
    }

    /// Enter: the typed @username, or the first person found when what was typed is not a username.
    private func submit() {
        var v = query.trimmingCharacters(in: .whitespaces)
        if v.hasPrefix("@") { v.removeFirst() }
        guard !v.isEmpty else { return }
        let first = results.first { $0.me != true }?.handle
        pick(v.range(of: "^[A-Za-z0-9_.]{2,20}$", options: .regularExpression) == nil && first != nil ? first! : v)
    }

    private func pick(_ handle: String) {
        // a chat with this person already: open it at once
        let h = handle.lowercased()
        if let c = store.chats.first(where: { $0.kind == "dm" && (store.other($0)?.handle ?? "").lowercased() == h }) {
            dismiss(); store.openChat(c.id); return
        }
        busy = true; error = nil
        Task {
            do { let id = try await store.startChat(with: handle); dismiss(); store.openChat(id) }
            catch { self.error = FeedAPI.message(error, fallback: "The conversation could not be started. Please try again.") }
            busy = false
        }
    }

    private func saved() {
        busy = true; error = nil
        Task {
            do { let id = try await store.savedMessages(); dismiss(); store.openChat(id) }
            catch { self.error = FeedAPI.message(error, fallback: "Saved Messages could not be opened. Please try again.") }
            busy = false
        }
    }
}
