import SwiftUI
import UIKit

/// The share window, laid out as Instagram's share sheet (owner, Dec 9), against the same server routes as the desktop
/// and the phone web app (/v1/shares, /v1/cloud/have).
///  - The head, then a search field and a grid of your friends (most recent chats first). Tap people to pick them;
///    a message field and one silver Send key take the place of the round keys, and the link goes to each of them in
///    Compass Messages (end-to-end encrypted), with the song itself for a song.
///  - With nobody picked: one row of round keys: Copy link, Messages, Export, Share to…, Post (once Feed launches), the
///    caller's extras, and Options. Options unfolds, below the row: for a project How to share (as project: they get
///    their own copy / as live album: they follow it) and What to share (Whole project, Discs, Custom); then the link's
///    settings: Who has access, Permissions, Open page, Reset link, Turn off (with Undo). Links for parts of the
///    project are listed under it. Two links at most.
///  - A local album: shared as a copy only ("Share album").
struct ShareLinkSheet: View {
    enum Kind { case track(Track, Col?), project(Col) }
    var kind: Kind
    /// More ways to share, as round keys after the others (owner, Dec 7: Export tucked into Share): icon, title, action.
    var extras: [(String, String, () -> Void)] = []
    @EnvironmentObject private var lib: Library
    @Environment(\.theme) private var t
    @Environment(\.openURL) private var openURL
    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var store = MessagesStore.shared
    @ObservedObject private var net = Net.shared

    @State private var loaded = false
    @State private var share: [String: Any]?          // the whole link being shown (of the chosen mode)
    @State private var wholes: [[String: Any]] = []   // whole-project links (one per mode)
    @State private var links: [[String: Any]] = []    // links for parts (discs / custom)
    @State private var need: [String] = []            // keys not in the cloud yet
    @State private var busy = false
    @State private var err: String?
    @State private var note: String?
    @State private var smode = "live"                 // project / live
    @State private var what = "whole"                 // whole / discs / custom
    @State private var np: [String: Bool] = ["allowDownload": false, "allowAdd": false, "allowCollab": false]
    @State private var armReset = false
    @State private var optsOpen = false               // Options: how and what to share and the link's settings, folded away until asked for
    @State private var undo: (id: String, title: String)?
    @State private var permOpen: String?
    @State private var pickDiscs: Set<String> = []
    @State private var pickOn: Set<String> = []
    @State private var pickOrder: [String] = []
    @State private var pickTitle = ""
    @State private var sending: URL?
    private var song: Track? { if case .track(let tr, _) = kind { return tr }; return nil }
    // people to send to in Compass Messages (owner, Dec 9)
    @State private var friends: [MsgPerson] = []     // GET /v1/me/friends, in the server's order
    @State private var found: [MsgPerson] = []       // the server's search for what is typed
    @State private var query = ""
    @FocusState private var searchFocus: Bool
    @State private var picked: [MsgPerson] = []      // in the order they were tapped
    @State private var message = ""
    @State private var sendBusy = false
    @State private var sendErr: String?
    @State private var peopleStarted = false
    /// the shared store was not running before this sheet: only then does closing the sheet stop it (Messages may be open behind)
    @State private var storeOwned = false
    private struct UserCard: Decodable { var handle: String?; var name: String?; var avatar: String?; var me: Bool? }
    private struct UserReply: Decodable { var users: [UserCard]? }
    @State private var coverURL: URL?
    /// Export (owner, Dec 8): the songs' own files, as they are, handed to iOS's share window.
    @State private var exportBusy: String?
    @State private var exportFiles: [URL] = []
    @State private var exportJob: Task<Void, Never>?
    @State private var exportOpen = false
    @State private var coverImg: UIImage?             // the cover on the link's card in Messages
    @State private var posting = false                // Post to feed (owner, Dec 8)

    private static let maxLinks = 2
    private static let perms: [(String, String, (Int) -> String)] = [
        ("allowDownload", "Downloads", { $0 == 1 ? "Listeners can save the audio file." : "Listeners can save the audio files." }),
        ("allowAdd", "Add to library", { $0 == 1 ? "Signed-in listeners can copy the song into their own Compass Music Player." : "Signed-in listeners can copy the songs into their own Compass Music Player." }),
        ("allowCollab", "Ask to collaborate", { _ in "Signed-in listeners can send you a request. It shows in Notifications." })]

    // MARK: what is shared

    private struct Item { var id: String; var title: String; var key: String; var dur: Int; var d: String? }
    private struct Info { var kind: String; var id: String; var title: String; var artist: String; var cover: String?; var items: [Item]; var album: Bool; var col: Col? }

    private var info: Info? {
        func dur(_ tr: Track) -> Int { Int((tr.versions.first(where: { $0.id == tr.ver })?.dur ?? tr.dur).rounded()) }
        func item(_ tr: Track, _ d: String? = nil) -> Item { Item(id: tr.id, title: tr.title.isEmpty ? "Untitled" : tr.title, key: tr.fileKey, dur: dur(tr), d: d) }
        switch kind {
        case .track(let tr0, let c0):
            let tr = lib.track(tr0.id) ?? tr0, c = c0.flatMap { lib.col($0.id) } ?? c0 // the project as it is now (its cover)
            return Info(kind: "track", id: tr.id, title: tr.title.isEmpty ? "Untitled" : tr.title, artist: tr.artist.isEmpty ? (c?.artists.first ?? "") : tr.artist,
                        cover: c?.cover.map { "art:" + $0 }, items: [item(tr)], album: false, col: c)
        case .project(let c0):
            let c = lib.col(c0.id) ?? c0, T = lib.tracks(of: c), ds = c.discs ?? []
            func disc(_ tid: String) -> String? {
                guard ds.count > 1 else { return nil }
                let did = c.discOf?[tid] ?? ds.first?.id
                guard let i = ds.firstIndex(where: { $0.id == did }) else { return nil }
                let n = (ds[i].name ?? "").trimmingCharacters(in: .whitespaces)
                return n.isEmpty ? "Disc \(i + 1)" : n
            }
            return Info(kind: "project", id: c.id, title: c.name, artist: c.artists.first ?? "", cover: c.cover.map { "art:" + $0 },
                        items: T.map { item($0, disc($0.id)) }, album: c.isLocalAlbum, col: c)
        }
    }
    private func discNames(_ I: Info) -> [String] { var seen: [String] = []; for i in I.items { if let d = i.d, !seen.contains(d) { seen.append(d) } }; return seen }
    private func body(_ I: Info, withCover: Bool) -> [String: Any] {
        var b: [String: Any] = ["kind": I.kind, "ref": I.id, "title": I.title, "artist": I.artist,
                                "items": I.items.map { i -> [String: Any] in var o: [String: Any] = ["id": i.id, "title": i.title, "key": i.key, "dur": i.dur]; if let d = i.d { o["d"] = d }; return o }]
        b["cover"] = withCover && I.cover != nil && !need.contains(I.cover!) ? I.cover! : NSNull()
        if I.kind == "project" && I.album { b["album"] = true }
        return b
    }
    private func newPerms(_ I: Info) -> [String: Any] {
        guard I.kind == "project" else { return np }
        var p: [String: Any] = np
        if smode == "project" { p["allowAdd"] = true; p["allowDownload"] = true; p["mode"] = "project" } else { p["allowAdd"] = false; p["mode"] = "live" }
        return p
    }
    private var liveCount: Int { (info?.kind == "project" ? wholes.count : (share != nil ? 1 : 0)) + links.count }
    private var full: Bool { liveCount >= Self.maxLinks }

    // MARK: the window

    var body: some View {
        CompassSheet {
            if let I = info { content(I) } else { line("There is nothing to share.", faint: false) }
        }
        .menuDetents()
        .task { await load() }
        .task { await startMessages() }
        .task { await loadFriends() }
        .task(id: query) { await searchPeople() }
        .onDisappear { exportJob?.cancel(); exportJob = nil; if storeOwned { store.stop() } }
        .sheet(item: $sending) { u in ShareSheet(items: [LinkCard(url: u, title: info.map { $0.title + ($0.artist.isEmpty ? "" : " · " + $0.artist) } ?? "", image: coverImg)]) }
        .sheet(isPresented: $posting) { FeedComposer(onPosted: { _ in toast("Posted to your feed.") }, draftCol: info?.col, draftText: feedDraft).compassSheet() }
        .sheet(isPresented: $exportOpen, onDismiss: { dropExports() }) { ShareSheet(items: exportFiles, done: { dropExports() }) }
        .overlay(alignment: .bottom) {
            if let n = note { Text(n).font(.compass(15, .bold)).padding(.horizontal, 16).padding(.vertical, 10).background(Capsule().fill(t.ink)).foregroundStyle(t.panel).padding(.bottom, 24).transition(.opacity) }
        }
    }

    /// The head and notes, the search and the people, then the round keys (or, with people picked, the message and Send).
    @ViewBuilder private func content(_ I: Info) -> some View {
        head(I)
        notes(I)
        // signed out or no friends: the search and the add-person key only, no grid (owner, Dec 9)
        searchRow
        if showGrid { peopleGrid }
        if picked.isEmpty {
            keyRow(I)
            if let b = exportBusy { line(b, faint: true) }
            if optsOpen { options(I) }
        } else {
            sendArea(I)
        }
        if I.kind == "project" && !links.isEmpty { partLinks(I) }
    }

    /// What stands in the way of the link, and what just happened to it.
    @ViewBuilder private func notes(_ I: Info) -> some View {
        if let u = undo { noteBox("\(u.title) turned off. The link no longer works.", button: "Undo") { restore(u.id) } }
        // the keys show at once, online or not (owner, Dec 8: "display options even when internet connection isn't
        // available"); the cloud's answer fills in the link behind them
        if !loaded { line("Checking your cloud…", faint: true) }
        if share == nil && missingCount(I) > 0 { noteBox(missingText(I)) }
        else if share == nil && full { noteBox("You can have two links for this. Turn one off first.", warn: true) }
        if let id = offId { noteBox("This link is off. Anyone who opens it sees “This link is off”.", warn: true, button: "Turn on") { put(id, ["disabled": false], "Link turned on.") } }
        if let e = err { Text(e).font(.compass(15, .bold)).foregroundStyle(t.danger).frame(maxWidth: .infinity, alignment: .leading).padding(12) }
    }
    /// The whole link's id when it is turned off.
    private var offId: String? {
        guard let s = share, s["disabled"] as? Bool == true else { return nil }
        return s["id"] as? String ?? ""
    }

    /// Under Options: for a project, How to share and What to share (Discs and Custom pick their songs here); then the
    /// link's settings, or the permissions a new link will have.
    @ViewBuilder private func options(_ I: Info) -> some View {
        if I.kind == "project" { modes(I); whatSeg(I) }
        if I.kind == "project" && what != "whole" { picker(I) }
        else if let s = share { linkSettings(s, I) }
        else if missingCount(I) == 0 {
            line(aboutText(I), faint: true)
            lab("Permissions")
            permRows(newPerms(I), n: I.items.count) { q in np[q] = !(np[q] ?? false) }
        }
    }
    private func aboutText(_ I: Info) -> String {
        if I.kind != "project" { return "Anyone with the link can listen in any browser, on any phone or computer." }
        if smode == "project" { return "Anyone with the link can listen in any browser. Signed-in listeners can get their own copy of the \(I.album ? "album" : "project") to work in." }
        return "Anyone with the link can listen in any browser. Signed-in listeners can follow it: it stays in their library and updates as you change it."
    }
    /// Folding Options again puts What to share back on the whole project (owner, Dec 8).
    private func toggleOptions() {
        withAnimation(.easeOut(duration: 0.2)) {
            optsOpen.toggle()
            if !optsOpen && what != "whole" { what = "whole"; err = nil }
        }
    }

    // MARK: people (owner, Dec 9: Instagram's share sheet)

    private var searchRow: some View {
        HStack(spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").font(.system(size: 15, weight: .bold)).foregroundStyle(t.ink3)
                TextField("Search", text: $query).font(.compass(17)).focused($searchFocus)
                    .textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.search)
                if !query.isEmpty {
                    Button { query = "" } label: { Image(systemName: "xmark.circle.fill").font(.system(size: 16)).foregroundStyle(t.ink3) }
                        .buttonStyle(.plain).accessibilityLabel("Clear")
                }
            }
            .padding(.horizontal, 14).frame(height: 44).modifier(Slot())
            Button { searchFocus = true } label: { Image(systemName: "person.badge.plus").font(.system(size: 18, weight: .semibold)) }
                .buttonStyle(.roundOnArt(44)).accessibilityLabel("Find people")
        }
        .padding(.horizontal, 10).padding(.bottom, 14)
    }

    private var typed: String {
        let q = query.trimmingCharacters(in: .whitespaces)
        return q.hasPrefix("@") ? String(q.dropFirst()) : q
    }
    /// Your friends, those you wrote to most recently first, then the rest in the server's order.
    private var ordered: [MsgPerson] {
        var at: [String: Double] = [:]
        for c in store.chats where c.kind == "dm" {
            guard let h = store.other(c)?.handle, !h.isEmpty else { continue }
            let k = h.lowercased()
            at[k] = max(at[k] ?? 0, c.updated)
        }
        let recent: [MsgPerson] = friends.filter { at[$0.handle.lowercased()] != nil }
            .sorted { (at[$0.handle.lowercased()] ?? 0) > (at[$1.handle.lowercased()] ?? 0) }
        let rest: [MsgPerson] = friends.filter { at[$0.handle.lowercased()] == nil }
        return recent + rest
    }
    /// Six friends, or three when you have fewer than six (owner); with something typed, the friends it matches and the
    /// server's search, up to nine.
    private var shown: [MsgPerson] {
        let all = ordered
        let q = typed
        // the people picked come first, so one found by a search stays in sight when the search is cleared
        let pickedKeys: Set<String> = Set(picked.map { $0.handle.lowercased() })
        if q.isEmpty {
            let n: Int = all.count >= 6 ? 6 : min(3, all.count)
            let rest: [MsgPerson] = all.filter { !pickedKeys.contains($0.handle.lowercased()) }
            return Array((picked + rest).prefix(max(n, picked.count)))
        }
        var hits: [MsgPerson] = all.filter { Search.hit(q, $0.name ?? "", $0.handle) }
        var seen: Set<String> = Set(hits.map { $0.handle.lowercased() })
        for p in found {
            let k = p.handle.lowercased()
            if seen.contains(k) { continue }
            seen.insert(k)
            hits.append(p)
        }
        let first: [MsgPerson] = hits.filter { pickedKeys.contains($0.handle.lowercased()) }
        let others: [MsgPerson] = hits.filter { !pickedKeys.contains($0.handle.lowercased()) }
        return Array((first + others).prefix(9))
    }
    private var showGrid: Bool {
        if lib.guest { return false }
        return !friends.isEmpty || !typed.isEmpty
    }

    @ViewBuilder private var peopleGrid: some View {
        let list = shown
        if list.isEmpty {
            line("No one was found.", faint: true)
        } else {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 14) {
                ForEach(list, id: \.handle) { p in personCell(p) }
            }
            .padding(.horizontal, 10).padding(.bottom, 14)
        }
    }

    private func isPicked(_ p: MsgPerson) -> Bool { picked.contains { $0.handle.lowercased() == p.handle.lowercased() } }
    private func personName(_ p: MsgPerson) -> String {
        if let n = p.name, !n.trimmingCharacters(in: .whitespaces).isEmpty { return n }
        return "@" + p.handle
    }

    private func personCell(_ p: MsgPerson) -> some View {
        let on: Bool = isPicked(p)
        let name: String = personName(p)
        return Button { togglePick(p) } label: {
            VStack(spacing: 6) {
                FeedAvatar(url: p.avatar, name: p.name ?? p.handle, size: 72)
                    .overlay(Circle().stroke(t.accent, lineWidth: on ? 3 : 0).padding(-4))
                    .overlay(alignment: .bottomTrailing) { if on { checkBadge } }
                // shortcut: no active-time badge, server has no last-active field; add when /v1/me/friends returns one
                Text(name).font(.compass(14, on ? .bold : .regular)).foregroundStyle(t.ink).lineLimit(1).truncationMode(.tail)
            }
            .frame(maxWidth: .infinity).padding(.vertical, 4).contentShape(Rectangle())
        }
        .buttonStyle(.plain).disabled(sendBusy)
        .accessibilityLabel(name).accessibilityAddTraits(on ? [.isButton, .isSelected] : [.isButton])
    }
    private var checkBadge: some View {
        ZStack {
            Circle().fill(t.accent)
            Image(systemName: "checkmark").font(.system(size: 11, weight: .heavy)).foregroundStyle(t.panel)
        }
        .frame(width: 24, height: 24).overlay(Circle().stroke(t.panel, lineWidth: 2)).offset(x: 2, y: 2)
    }
    private func togglePick(_ p: MsgPerson) {
        Haptic.tap()
        sendErr = nil
        let k = p.handle.lowercased()
        if let i = picked.firstIndex(where: { $0.handle.lowercased() == k }) { picked.remove(at: i) } else { picked.append(p) }
    }

    // MARK: the round keys (owner, Dec 9)

    /// One row right under the people; it scrolls sideways when it is wider than the screen.
    private func keyRow(_ I: Info) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .top, spacing: 2) { roundKeys(I) }.padding(.horizontal, 6)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(alignment: .top, spacing: 2) { roundKeys(I) }.padding(.horizontal, 6)
            }
        }
        .padding(.bottom, 6)
    }

    @ViewBuilder private func roundKeys(_ I: Info) -> some View {
        let off: Bool = linkBlocked(I)
        let exportOff: Bool = exportBusy != nil || I.items.isEmpty
        roundKey("link", "Copy link", silver: true, off: off) { withLink(I, via: "copy") }
        roundKey("bubble.left.fill", "Messages", off: off) { withLink(I, via: "sms") }
        // the audio files as they are, to AirDrop, Files or any app; the desktop's release zip (kits and all) comes when
        // Cosmo's spec is in
        roundKey("square.and.arrow.down", "Export", off: exportOff) { exportAll(I) }
        roundKey("square.and.arrow.up", "Share to…", off: off) { withLink(I, via: "send") }
        // Post to feed (owner, Dec 8): hidden until Feed launches
        if FeedAPI.launched { roundKey("person.crop.circle", "Post", off: busy) { posting = true } }
        ForEach(extras.indices, id: \.self) { i in roundKey(extras[i].0, extras[i].1, off: false) { extras[i].2() } }
        if I.kind == "project" || share != nil || missingCount(I) == 0 {
            roundKey("ellipsis", "Options", off: false) { toggleOptions() }
        }
    }

    private func roundKey(_ icon: String, _ title: String, silver: Bool = false, off: Bool, _ act: @escaping () -> Void) -> some View {
        let style: KeyStyle = silver ? KeyStyle.key(56, silver: true) : KeyStyle.roundOnArt(56)
        return VStack(spacing: 6) {
            Button(action: act) { Image(systemName: icon).font(.system(size: 20, weight: .semibold)) }
                .buttonStyle(style).accessibilityLabel(title)
            Text(title).font(.compass(13, .bold)).foregroundStyle(t.ink2).lineLimit(1).minimumScaleFactor(0.8)
                .accessibilityHidden(true) // the key carries the same label
        }
        .frame(width: 66).disabled(off).opacity(off ? 0.45 : 1)
    }

    /// Busy, the link is off, or there is no whole link and one cannot be made (files not in the cloud, two links already).
    private func linkBlocked(_ I: Info) -> Bool {
        let isOff: Bool = offId != nil
        let cannotMake: Bool = share == nil && (missingCount(I) > 0 || full)
        return busy || isOff || cannotMake
    }

    // MARK: sending to people (owner, Dec 9)

    private var sendTitle: String {
        if picked.count > 2 { return "Send to \(picked.count) people" }
        let names: [String] = picked.map { p -> String in
            let n = personName(p)
            if n.hasPrefix("@") { return n }
            return n.split(separator: " ").first.map(String.init) ?? n
        }
        return "Send to " + names.joined(separator: ", ")
    }

    /// Messages' store is still opening (store.start()).
    private var storeLoading: Bool {
        if case .busy = store.stage { return true }
        return false
    }

    private func sendArea(_ I: Info) -> some View {
        let online: Bool = net.online
        let blocked: Bool = linkBlocked(I) || storeLoading
        return VStack(spacing: 0) {
            TextField("Write a message…", text: $message).font(.compass(17))
                .padding(.horizontal, 16).frame(height: 44).modifier(Slot())
            Button { sendToPicked(I) } label: { Text(sendBusy ? "Sending…" : sendTitle).lineLimit(1).frame(maxWidth: .infinity) }
                .buttonStyle(.silver).disabled(!online || blocked).padding(.top, 10)
            if !online { line("Sending needs a connection.", faint: true) }
            else if storeLoading { line("Opening Messages…", faint: true) }
            if let e = sendErr { Text(e).font(.compass(15, .bold)).foregroundStyle(t.danger).frame(maxWidth: .infinity, alignment: .leading).padding(12) }
        }
        .padding(.horizontal, 10).padding(.bottom, 6)
    }

    private func head(_ I: Info) -> some View {
        HStack(spacing: 14) {
            Cover(url: coverURL).frame(width: 48, height: 48).clipShape(RoundedRectangle(cornerRadius: 7))
            VStack(alignment: .leading, spacing: 2) {
                Text("Share " + (I.album ? "album" : I.kind == "project" ? "project" : "song")).font(.compass(14, .bold)).foregroundStyle(t.ink3)
                Text(I.title).font(.compass(18, .heavy)).lineLimit(1)
            }
            Spacer()
        }.padding(.horizontal, 12).padding(.bottom, 10)
    }
    private func lab(_ s: String) -> some View { Text(s).font(.compass(14, .heavy)).foregroundStyle(t.ink2).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.top, 14).padding(.bottom, 6) }
    private func line(_ s: String, faint: Bool) -> some View { Text(s).font(.compass(15)).foregroundStyle(faint ? t.ink3 : t.ink).frame(maxWidth: .infinity, alignment: .leading).padding(12) }
    private func noteBox(_ s: String, warn: Bool = false, button: String? = nil, action: @escaping () -> Void = {}) -> some View {
        HStack(spacing: 10) {
            Text(s).font(.compass(14)).foregroundStyle(t.ink).frame(maxWidth: .infinity, alignment: .leading)
            if let b = button { Button(b, action: action).buttonStyle(.key).disabled(busy) }
        }
        .padding(12).background(RoundedRectangle(cornerRadius: 12).fill(warn ? t.danger.opacity(0.12) : t.sel)).padding(.horizontal, 10).padding(.vertical, 4)
    }

    private func modes(_ I: Info) -> some View {
        let list: [(String, String, String, String)] = I.album
            ? [("project", "Share album", "doc.on.doc", "They get their own copy of this album: every song, the cover and details.")]
            : [("project", "Share as project", "doc.on.doc", "They get their own copy to edit: every song file, the discs, covers and details. Your project and theirs stay separate."),
               ("live", "Share as live album", "dot.radiowaves.left.and.right", "They follow along and listen. It updates as you change it. You choose whether they can download.")]
        return VStack(spacing: 8) {
            lab("How to share")
            ForEach(list, id: \.0) { m in
                let on = smode == m.0, has = wholes.contains { ($0["mode"] as? String) == m.0 }
                Button { pickMode(m.0) } label: {
                    HStack(alignment: .top, spacing: 10) {
                        Image(systemName: on ? "largecircle.fill.circle" : "circle").font(.system(size: 18)).foregroundStyle(on ? t.accent : t.ink3)
                        VStack(alignment: .leading, spacing: 3) {
                            HStack(spacing: 6) { Image(systemName: m.2).font(.system(size: 14, weight: .semibold)); Text(m.1).font(.compass(16, .bold)); if has { Text("Has a link").font(.compass(11, .heavy)).padding(.horizontal, 6).padding(.vertical, 2).background(Capsule().stroke(t.line)) } }
                            Text(m.3).font(.compass(13)).foregroundStyle(t.ink3).multilineTextAlignment(.leading)
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(12).background(RoundedRectangle(cornerRadius: 12).fill(on ? t.sel : Color.clear)).overlay(RoundedRectangle(cornerRadius: 12).stroke(t.line))
                }.buttonStyle(.plain).disabled(busy).padding(.horizontal, 10)
            }
        }
    }
    private func whatSeg(_ I: Info) -> some View {
        let opts = [("whole", I.album ? "Whole album" : "Whole project")] + (discNames(I).count > 1 ? [("discs", "Discs")] : []) + [("custom", "Custom")]
        return VStack(spacing: 0) {
            lab("What to share")
            HStack(spacing: 6) {
                ForEach(opts, id: \.0) { o in
                    Button { what = o.0; err = nil } label: {
                        Text(o.1).font(.compass(15, .bold)).frame(maxWidth: .infinity, minHeight: 40)
                            .background(Capsule().fill(what == o.0 ? t.sel : Color.clear)).overlay(Capsule().stroke(t.line))
                    }.buttonStyle(.plain)
                }
            }.padding(.horizontal, 10)
        }
    }

    private func permRows(_ p: [String: Any], n: Int, toggle: @escaping (String) -> Void) -> some View {
        let md = p["mode"] as? String ?? ""
        let list = Self.perms.filter { !(md == "live" && $0.0 == "allowAdd") && !(md == "project" && ($0.0 == "allowAdd" || $0.0 == "allowDownload")) }
        return VStack(spacing: 0) {
            // no "Play: Always on" row: playing is what a link is for (owner, Dec 8: fewer controls)
            if md == "project" { permRow("Their own copy", "Always on: signed-in listeners get a copy of the \(info?.album == true ? "album" : "project") with every song file, to change as they like. Changes you make later do not reach their copy.", on: true, fixed: true) {} }
            ForEach(list, id: \.0) { q in permRow(q.1, q.2(n), on: p[q.0] as? Bool == true, fixed: false) { toggle(q.0) } }
        }.padding(.horizontal, 10)
    }
    private func permRow(_ title: String, _ sub: String, on: Bool, fixed: Bool, _ act: @escaping () -> Void) -> some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 2) { Text(title).font(.compass(16, .bold)); Text(sub).font(.compass(13)).foregroundStyle(t.ink3) }
            Spacer()
            Toggle("", isOn: Binding(get: { on }, set: { _ in act() })).labelsHidden().fixedSize().disabled(fixed || busy)
        }.padding(.vertical, 8).padding(.horizontal, 2)
    }

    private func missingCount(_ I: Info) -> Int { I.items.filter { need.contains($0.key) }.count }
    private func missingText(_ I: Info) -> String {
        let n = I.items.count, m = missingCount(I)
        return (n == 1 ? "This song is" : m == n ? "These songs are" : m == 1 ? "1 of these songs is" : "\(m) of these songs are")
            + " still only on your computer. Open Compass Music Player there to upload " + (m == 1 ? "it" : "them") + ", then share."
    }

    /// Post to feed (owner, Dec 8): a post with the cover, the name and the link when there is one.
    private var feedDraft: String? {
        guard let I = info else { return nil }
        let url = share?["disabled"] as? Bool == true ? nil : share?["url"] as? String
        return I.title + (I.artist.isEmpty ? "" : " · " + I.artist) + (url.map { "\n" + $0 } ?? "")
    }

    /// The link itself, with its play count beside it (owner, Dec 8).
    private func linkLine(_ s: [String: Any]) -> some View {
        let url = s["url"] as? String ?? "", off = s["disabled"] as? Bool == true, plays = s["plays"] as? Int ?? 0
        return VStack(spacing: 0) {
            HStack { Text("Link").font(.compass(14, .heavy)).foregroundStyle(t.ink2); Spacer(); Text("\(plays) \(plays == 1 ? "play" : "plays")").font(.compass(14)).foregroundStyle(t.ink3) }
                .padding(.horizontal, 12).padding(.top, 14).padding(.bottom, 6)
            HStack(spacing: 8) {
                Image(systemName: off ? "lock" : "link").foregroundStyle(t.ink3)
                Text(url.replacingOccurrences(of: "https://", with: "")).font(.compass(15).monospaced()).foregroundStyle(off ? t.ink3 : t.ink).lineLimit(1).truncationMode(.middle)
                Spacer(minLength: 0)
            }.padding(12).background(RoundedRectangle(cornerRadius: 12).stroke(t.line)).padding(.horizontal, 10)
        }
    }

    private func linkSettings(_ s: [String: Any], _ I: Info) -> some View {
        let url = s["url"] as? String ?? "", off = s["disabled"] as? Bool == true, signed = s["requireAccount"] as? Bool == true
        let id = s["id"] as? String ?? ""
        return VStack(spacing: 0) {
            linkLine(s)
            lab("Who has access")
            HStack(spacing: 6) {
                ForEach([(false, "Anyone with the link"), (true, "Only people signed in")], id: \.0) { o in
                    Button { if signed != o.0 { put(id, ["requireAccount": o.0], o.0 ? "Only signed-in users can listen." : "Anyone with the link can listen.") } } label: {
                        Text(o.1).font(.compass(14, .bold)).frame(maxWidth: .infinity, minHeight: 40).background(Capsule().fill(signed == o.0 ? t.sel : Color.clear)).overlay(Capsule().stroke(t.line))
                    }.buttonStyle(.plain).disabled(busy)
                }
            }.padding(.horizontal, 10)
            Text(signed ? "Listeners sign in with a Compass account before they can play." : "No sign-in required. Anyone with the link can play it.")
                .font(.compass(13)).foregroundStyle(t.ink3).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.top, 6)
            lab("Permissions")
            permRows(s, n: I.items.count) { q in
                let title = Self.perms.first { $0.0 == q }?.1 ?? "", v = !(s[q] as? Bool ?? false)
                put(id, [q: v], title + (v ? ": on" : ": off"))
            }
            // the play count shows once, beside the link (owner, Dec 8)
            if !off, let u = URL(string: url) {
                HStack { Spacer(); Button("Open page") { openURL(u) }.buttonStyle(.key) }.padding(.horizontal, 12).padding(.top, 12)
            }
            HStack(spacing: 10) {
                Button { reset(id) } label: { Label(armReset ? "Tap again to reset" : "Reset link", systemImage: "arrow.clockwise").frame(maxWidth: .infinity) }.buttonStyle(.key).disabled(busy)
                if !off { Button { turnOff(s, part: false) } label: { Label("Turn off", systemImage: "xmark").frame(maxWidth: .infinity) }.buttonStyle(.key).foregroundStyle(t.danger).disabled(busy) }
            }.padding(.horizontal, 10).padding(.top, 14)
            Text("Reset makes a new link and the old one stops working. Turn off deletes the link." + ((s["mode"] as? String) == "live" ? " Either way, people following this album stop getting your changes; it stays in their library as it was." : ""))
                .font(.compass(13)).foregroundStyle(t.ink3).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.top, 8)
        }
    }

    // Discs / Custom
    private func picker(_ I: Info) -> some View {
        let order = pickOrder.filter { id in I.items.contains { $0.id == id } } + I.items.map(\.id).filter { !pickOrder.contains($0) }
        let sel = selNow(I), want = sel.map { pick(I, $0) } ?? [], miss = Set(want.map(\.key)).filter { need.contains($0) }.count
        let same = sel.flatMap { s in links.first { selKey($0["sel"]) == selKey(s) } }
        return VStack(spacing: 0) {
            if what == "discs" {
                lab("Discs to share")
                ForEach(discNames(I), id: \.self) { d in
                    let n = I.items.filter { $0.d == d }.count
                    checkRow(on: pickDiscs.contains(d), title: d, sub: "\(n) \(n == 1 ? "song" : "songs")") { if pickDiscs.contains(d) { pickDiscs.remove(d) } else { pickDiscs.insert(d) } }
                }
                Text("The link follows these discs: songs you add to them later are shared too.").font(.compass(13)).foregroundStyle(t.ink3).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.top, 6)
            } else {
                lab("Title")
                TextField("Title", text: $pickTitle).font(.compass(16)).padding(12).background(RoundedRectangle(cornerRadius: 12).stroke(t.line)).padding(.horizontal, 10)
                HStack {
                    Text("Songs and order").font(.compass(14, .heavy)).foregroundStyle(t.ink2)
                    Spacer()
                    Text(pickOn.isEmpty ? "Tick the songs to share" : "\(pickOn.count) \(pickOn.count == 1 ? "song" : "songs") chosen").font(.compass(13)).foregroundStyle(t.ink3)
                    Button(pickOn.count == I.items.count ? "Clear" : "Select all") { pickOn = pickOn.count == I.items.count ? [] : Set(I.items.map(\.id)) }.font(.compass(13, .bold))
                }.padding(.horizontal, 12).padding(.top, 14).padding(.bottom, 6)
                ForEach(Array(order.enumerated()), id: \.element) { k, id in
                    if let it = I.items.first(where: { $0.id == id }) {
                        HStack(spacing: 4) {
                            checkRow(on: pickOn.contains(id), title: it.title, sub: it.dur > 0 ? clock(Double(it.dur)) : "") { if pickOn.contains(id) { pickOn.remove(id) } else { pickOn.insert(id) } }
                            Button { move(order, k, -1) } label: { Image(systemName: "chevron.up") }.buttonStyle(.key(36)).disabled(k == 0).accessibilityLabel("Move \(it.title) up")
                            Button { move(order, k, 1) } label: { Image(systemName: "chevron.down") }.buttonStyle(.key(36)).disabled(k == order.count - 1).accessibilityLabel("Move \(it.title) down")
                        }.padding(.trailing, 8)
                    }
                }
                Text("The link keeps these songs in this order. Songs you take out of the project drop out of it.").font(.compass(13)).foregroundStyle(t.ink3).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.top, 6)
            }
            if miss > 0 { noteBox(miss == 1 ? "1 of these songs is still only on your computer. Open Compass Music Player there to upload it, then share." : "\(miss) of these songs are still only on your computer. Open Compass Music Player there to upload them, then share.") }
            if same != nil { line("This part already has a link. Creating it again copies that link.", faint: true) }
            else { lab("Permissions"); permRows(newPerms(I), n: max(2, want.count)) { q in np[q] = !(np[q] ?? false) } }
            if same == nil && full { noteBox("You can have two links for this. Turn one off first.", warn: true) }
            Button { makeSel(I, order: order) } label: {
                Label(busy ? "Creating link…" : sel != nil ? "Create link for \(want.count) \(want.count == 1 ? "song" : "songs")" : what == "discs" ? "Pick a disc" : "Pick songs", systemImage: "link").frame(maxWidth: .infinity)
            }.buttonStyle(.silver).disabled(busy || sel == nil || miss > 0 || (same == nil && full)).padding(.horizontal, 10).padding(.top, 14)
        }
    }
    private func checkRow(on: Bool, title: String, sub: String, _ act: @escaping () -> Void) -> some View {
        Button(action: act) {
            HStack(spacing: 10) {
                Image(systemName: on ? "checkmark.square.fill" : "square").font(.system(size: 20)).foregroundStyle(on ? t.accent : t.ink3)
                Text(title).font(.compass(16, .bold)).lineLimit(1)
                Spacer()
                Text(sub).font(.compass(13).monospacedDigit()).foregroundStyle(t.ink3)
            }.padding(.vertical, 10).padding(.horizontal, 12).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }
    private func move(_ order: [String], _ k: Int, _ d: Int) { var o = order; let j = k + d; guard o.indices.contains(j) else { return }; o.swapAt(k, j); pickOrder = o }
    private func selNow(_ I: Info) -> [String: Any]? {
        if what == "discs" { let d = discNames(I).filter { pickDiscs.contains($0) }; return d.isEmpty ? nil : ["mode": "discs", "discs": d] }
        let order = pickOrder.filter { id in I.items.contains { $0.id == id } } + I.items.map(\.id).filter { !pickOrder.contains($0) }
        let ids = order.filter { pickOn.contains($0) }; return ids.isEmpty ? nil : ["mode": "custom", "ids": ids]
    }
    private func pick(_ I: Info, _ sel: [String: Any]) -> [Item] {
        if sel["mode"] as? String == "discs" { let ds = sel["discs"] as? [String] ?? []; return I.items.filter { $0.d.map(ds.contains) ?? false } }
        return (sel["ids"] as? [String] ?? []).compactMap { id in I.items.first { $0.id == id } }.map { var x = $0; x.d = nil; return x }
    }
    private func selKey(_ v: Any?) -> String { guard let v, JSONSerialization.isValidJSONObject(v), let d = try? JSONSerialization.data(withJSONObject: v, options: .sortedKeys) else { return "" }; return String(decoding: d, as: UTF8.self) }

    private func partLinks(_ I: Info) -> some View {
        VStack(spacing: 0) {
            lab("Links for parts of this project")
            ForEach(Array(links.reversed().enumerated()), id: \.offset) { _, L in
                let id = L["id"] as? String ?? "", url = L["url"] as? String ?? "", items = (L["items"] as? [Any])?.count ?? 0
                let sel = L["sel"] as? [String: Any], mode = L["mode"] as? String
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 6) {
                        Text(L["title"] as? String ?? "").font(.compass(16, .bold)).lineLimit(1)
                        if let m = mode { Text(m == "live" ? "LIVE ALBUM" : "PROJECT").font(.compass(11, .heavy)).padding(.horizontal, 6).padding(.vertical, 2).background(Capsule().stroke(t.line)) }
                    }
                    Text(((sel?["mode"] as? String) == "discs" ? ((sel?["discs"] as? [String]) ?? []).joined(separator: ", ") : "Custom") + " · \(items) \(items == 1 ? "song" : "songs") · " + url.replacingOccurrences(of: "https://", with: ""))
                        .font(.compass(13)).foregroundStyle(t.ink3).lineLimit(2)
                    HStack(spacing: 8) {
                        Button("Copy link") { copy(url) }.buttonStyle(.key)
                        Button("Permissions") { permOpen = permOpen == id ? nil : id }.buttonStyle(.key)
                        Button("Turn off") { turnOff(L, part: true) }.buttonStyle(.key).foregroundStyle(t.danger).disabled(busy)
                    }
                    if permOpen == id { permRows(L, n: items) { q in put(id, [q: !(L[q] as? Bool ?? false)], nil) } }
                }.padding(12).background(RoundedRectangle(cornerRadius: 12).stroke(t.line)).padding(.horizontal, 10).padding(.vertical, 4)
            }
        }
    }

    // MARK: server

    private func load() async {
        guard let I = info else { return }
        if I.col?.verified == true { err = "Digital albums cannot be shared."; loaded = true; return }
        pickTitle = I.title + " (selection)"
        if let c = I.col { coverURL = await lib.coverURL(c) }
        if let u = coverURL { let k = CoverCache.key(u); if let i = CoverCache.shared.memory(k) { coverImg = i } else { coverImg = await CoverCache.shared.disk(k) } }
        if coverImg == nil, Net.shared.online, let u = coverURL { coverImg = await CoverCache.shared.fetch(u, key: CoverCache.key(u)) }
        if I.album { smode = "project" }
        let keys = Array(Set(I.items.map(\.key) + (I.cover.map { [$0] } ?? [])))
        let memoKey = I.kind + ":" + I.id
        if let m = ShareMemo.read(memoKey) { apply(m, I, keys: keys); loaded = true }
        if !Net.shared.online {
            if !loaded { need = []; loaded = true }
            err = share == nil && wholes.isEmpty ? "You are offline. Making a link needs a connection; Export works from the songs on this iPhone." : nil
            return
        }
        do {
            async let r = API.json("/v1/shares?ref=" + (I.id.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? I.id) + "&kind=" + I.kind)
            async let h = API.json("/v1/cloud/have", method: "POST", body: ["keys": keys])
            let (rj, hj) = try await (r, h)
            let m: [String: Any] = ["r": rj, "have": hj["have"] as? [String] ?? []]
            ShareMemo.write(memoKey, m)
            apply(m, I, keys: keys)
            // a whole link follows the project: when its songs changed, the link is sent again (as the desktop does)
            if !I.items.contains(where: { need.contains($0.key) }) {
                // a new cover sends the link again too (owner, Dec 9: the card in Messages kept the old cover); one not yet
                // in the cloud is left out, so the link keeps its cover until it is
                var b = body(I, withCover: true)
                let waiting: Bool = I.cover.map { need.contains($0) } ?? false
                if waiting { b.removeValue(forKey: "cover") }
                for w in (I.kind == "project" ? wholes : share.map { [$0] } ?? []) where sig(w, cover: !waiting) != sig(b, cover: !waiting) {
                    var bb = b; if let m = w["mode"] as? String { bb["mode"] = m }
                    if let s = try? await API.json("/v1/shares", method: "POST", body: bb)["share"] as? [String: Any] { putLocal(s) }
                }
            }
        } catch { if !loaded { err = error.localizedDescription } } // a remembered window stays as it was
        loaded = true
    }
    /// The links and the songs the cloud has, from the server's answer or the copy the phone remembers.
    private func apply(_ m: [String: Any], _ I: Info, keys: [String]) {
        let rj = m["r"] as? [String: Any] ?? [:]
        let have = Set(m["have"] as? [String] ?? [])
        need = keys.filter { !have.contains($0) }
        let all = rj["shares"] as? [[String: Any]] ?? []
        links = all.filter { $0["sel"] != nil && !($0["sel"] is NSNull) }
        if I.kind == "project" {
            wholes = all.filter { $0["sel"] == nil || $0["sel"] is NSNull }
            if !I.album { smode = wholes.contains { ($0["mode"] as? String) == "live" } || wholes.isEmpty ? "live" : "project" }
            share = wholes.first { ($0["mode"] as? String) == smode }
        } else { share = rj["share"] as? [String: Any] }
    }
    /// What a whole link must match: title, songs and, when `cover`, the cover (the server keeps it as coverKey).
    private func sig(_ x: [String: Any], cover: Bool) -> String {
        let items = (x["items"] as? [[String: Any]] ?? []).map { "\($0["id"] ?? "")|\($0["title"] ?? "")|\($0["key"] ?? "")" }
        let cv: String = cover ? ((x["cover"] as? String) ?? (x["coverKey"] as? String) ?? "") : ""
        return "\(x["title"] ?? "")#" + items.joined(separator: ",") + "#" + cv
    }
    private func putLocal(_ s: [String: Any], old: String? = nil) {
        let id = s["id"] as? String
        if let sel = s["sel"], !(sel is NSNull) { links = links.filter { ($0["id"] as? String) != id && ($0["id"] as? String) != old } + [s]; return }
        wholes = wholes.filter { ($0["id"] as? String) != id && ($0["id"] as? String) != old } + [s]
        if info?.kind != "project" || (s["mode"] as? String) == smode { share = s }
    }
    private func pickMode(_ m: String) { smode = m; share = wholes.first { ($0["mode"] as? String) == m }; err = nil; armReset = false }
    private func run(_ msg: String?, _ f: @escaping () async throws -> Void) {
        guard !busy else { return }
        busy = true; err = nil
        Task { do { try await f(); if let m = msg { toast(m) } } catch { err = error.localizedDescription }; busy = false }
    }
    private func toast(_ m: String) {
        withAnimation { note = m }
        Task { try? await Task.sleep(for: .seconds(2)); withAnimation { if note == m { note = nil } } }
    }
    private func exportAll(_ I: Info) {
        exportJob?.cancel()
        exportJob = Task {
            var out: [URL] = []
            for (n, i) in I.items.enumerated() {
                exportBusy = I.items.count == 1 ? "Preparing the file…" : "Preparing \(n + 1) of \(I.items.count)…"
                let tr = lib.track(i.id)
                var u: URL? = nil
                if let tr { u = await FileExport.song(tr) }
                if let u { out.append(u) }
                // the sheet closed meanwhile: nothing will show these files, so delete them
                if Task.isCancelled { out.forEach(FileExport.discard); exportBusy = nil; return }
                if u == nil {
                    out.forEach(FileExport.discard)
                    exportBusy = nil; err = "\(i.title) could not be exported. Download it to this iPhone to export it offline."; return
                }
            }
            exportBusy = nil; exportFiles = out; exportOpen = !out.isEmpty
        }
    }
    /// The exported files are deleted once iOS's share window is done with them.
    private func dropExports() { exportFiles.forEach(FileExport.discard); exportFiles = [] }
    private func copy(_ url: String, _ msg: String = "Link copied") { UIPasteboard.general.string = url; toast(msg) }
    /// The name line and the link, as a message carries them.
    private func msgText(_ I: Info, _ url: String) -> String {
        let by: String = I.artist.isEmpty ? "" : " · " + I.artist
        return I.title + by + "\n" + url
    }
    /// The whole link when there is one that works; otherwise it is made first (no "Create link" step, owner, Dec 7).
    private func withLink(_ I: Info, via: String) {
        if let s = share, s["disabled"] as? Bool != true, let url = s["url"] as? String, !url.isEmpty { deliver(I, url, via: via) }
        else { make(I, via: via) }
    }
    /// "copy" copies the link, "sms" opens Apple Messages with it written in, "send" opens iOS's share window.
    private func deliver(_ I: Info, _ url: String, via: String) {
        switch via {
        case "send": sending = URL(string: url)
        case "sms":
            let text = msgText(I, url)
            guard let enc = text.addingPercentEncoding(withAllowedCharacters: .alphanumerics), let u = URL(string: "sms:&body=" + enc) else { return }
            openURL(u)
        default: copy(url)
        }
    }
    /// Makes the whole link, then hands it on as `via` says.
    private func make(_ I: Info, via: String = "copy") {
        run(nil) {
            let s = try await create(I)
            deliver(I, s["url"] as? String ?? "", via: via)
        }
    }
    /// Makes the whole link with the options chosen and returns it.
    private func create(_ I: Info) async throws -> [String: Any] {
        var b = body(I, withCover: true); newPerms(I).forEach { b[$0.key] = $0.value }
        let j = try await API.json("/v1/shares", method: "POST", body: b)
        guard let s = j["share"] as? [String: Any] else { throw API.Failure(message: (j["error"] as? String) ?? "Could not make a link. Please try again.", status: 0) }
        putLocal(s); np = ["allowDownload": false, "allowAdd": false, "allowCollab": false]
        return s
    }
    /// The whole link's address, made first when there is none.
    private func linkURL(_ I: Info) async throws -> String {
        if let s = share {
            if s["disabled"] as? Bool == true { throw API.Failure(message: "This link is off. Turn it on, then send.", status: 0) }
            if let u = s["url"] as? String, !u.isEmpty { return u }
        }
        let s = try await create(I)
        guard let u = s["url"] as? String, !u.isEmpty else { throw API.Failure(message: "Could not make a link. Please try again.", status: 0) }
        return u
    }

    /// The link (and a song itself) to each person picked, in their Compass Messages chat.
    private func sendToPicked(_ I: Info) {
        guard !sendBusy, !busy, !picked.isEmpty, net.online else { return }
        guard store.stage == .ready else {
            if !storeLoading { sendErr = "Open Messages once on this iPhone, then send from here." }
            return
        }
        let words = message.trimmingCharacters(in: .whitespacesAndNewlines)
        let tr = song
        sendBusy = true; busy = true; sendErr = nil; err = nil
        Task {
            do {
                let url = try await linkURL(I)
                let linkText = msgText(I, url)
                let text: String = words.isEmpty ? linkText : words + "\n" + linkText
                for p in picked {
                    let id = try await store.startChat(with: p.handle)
                    try await store.send(text, to: id)
                    if let tr { store.sendSong(tr, to: id) }
                    // a retry after a failure does not send twice to those already sent to
                    picked.removeAll { $0.handle.lowercased() == p.handle.lowercased() }
                }
                Haptic.done()
                Uploads.shared.say("Sent")
                dismiss()
            } catch {
                let m = FeedAPI.message(error, fallback: "This was not sent. Please try again.")
                sendErr = m
                Uploads.shared.say(m) // the sheet may be closed by now
            }
            sendBusy = false; busy = false
        }
    }

    /// Messages' store, as Send in Messages starts it.
    private func startMessages() async {
        guard !lib.guest, !peopleStarted else { return }
        peopleStarted = true
        storeOwned = !store.running
        await store.start()
    }
    /// Your friends (mutual follows), as Send in Messages and New message load them.
    private func loadFriends() async {
        guard !lib.guest, friends.isEmpty else { return }
        guard let j = try? await API.json("/v1/me/friends"), let list = j["friends"] as? [[String: Any]] else { return }
        friends = list.compactMap { f -> MsgPerson? in
            guard let h = f["handle"] as? String, !h.isEmpty, (f["me"] as? Bool) != true else { return nil }
            return MsgPerson(handle: h, name: f["name"] as? String, avatar: f["avatar"] as? String)
        }
    }
    /// The server's search for people (GET /v1/search?type=users), a moment after typing stops.
    private func searchPeople() async {
        let q = typed
        guard !q.isEmpty, !lib.guest, Net.shared.online else { found = []; return }
        try? await Task.sleep(nanoseconds: 220_000_000)
        guard !Task.isCancelled else { return }
        let path = "/v1/search?type=users&q=" + (q.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? q)
        guard let r = try? await API.call(path, as: UserReply.self) else { return }
        guard !Task.isCancelled, typed == q else { return }
        found = (r.users ?? []).compactMap { u -> MsgPerson? in
            guard let h = u.handle, !h.isEmpty, u.me != true else { return nil }
            return MsgPerson(handle: h, name: u.name, avatar: u.avatar)
        }
    }
    private func makeSel(_ I: Info, order: [String]) {
        guard let sel = selNow(I) else { return }
        let title = sel["mode"] as? String == "custom" ? (pickTitle.trimmingCharacters(in: .whitespaces).isEmpty ? I.title + " (selection)" : pickTitle) : I.title + " (" + (sel["discs"] as? [String] ?? []).joined(separator: ", ") + ")"
        run(nil) {
            var b = body(I, withCover: true); newPerms(I).forEach { b[$0.key] = $0.value }; b["title"] = title; b["sel"] = sel
            let j = try await API.json("/v1/shares", method: "POST", body: b)
            guard let s = j["share"] as? [String: Any] else { throw API.Failure(message: (j["error"] as? String) ?? "Could not make a link. Please try again.", status: 0) }
            putLocal(s); np = ["allowDownload": false, "allowAdd": false, "allowCollab": false]
            copy(s["url"] as? String ?? "", (j["existing"] as? Bool) == true ? "This part already had a link. Copied it." : "Link copied")
        }
    }
    private func put(_ id: String, _ patch: [String: Any], _ msg: String?) {
        run(msg) { if let s = try await API.json("/v1/shares/" + id, method: "PUT", body: patch)["share"] as? [String: Any] { putLocal(s) } }
    }
    private func reset(_ id: String) {
        if !armReset { armReset = true; Task { try? await Task.sleep(for: .seconds(4)); armReset = false }; return }
        armReset = false
        run("New link created. The previous link no longer works.") { if let s = try await API.json("/v1/shares/" + id + "/reset", method: "POST", body: [String: Any]())["share"] as? [String: Any] { putLocal(s, old: id) } }
    }
    private func turnOff(_ s: [String: Any], part: Bool) {
        guard let id = s["id"] as? String else { return }
        run("Link turned off.") {
            _ = try await API.json("/v1/shares/" + id, method: "DELETE")
            if part { links.removeAll { ($0["id"] as? String) == id } }
            else { wholes.removeAll { ($0["id"] as? String) == id }; share = nil }
            let u = (id: id, title: part ? (s["title"] as? String ?? "The link") : "The link"); undo = u
            Task { try? await Task.sleep(for: .seconds(8)); if undo?.id == u.id { undo = nil } }
        }
    }
    private func restore(_ id: String) {
        run("Link is back.") {
            defer { undo = nil }
            if let s = try await API.json("/v1/shares/" + id, method: "PUT", body: ["disabled": false])["share"] as? [String: Any] { putLocal(s) }
        }
    }
}


/// Export (owner, Dec 8): a song's own audio file, as it is (no conversion), named after the song, for iOS's share window.
enum FileExport {
    @MainActor static func song(_ tr: Track) async -> URL? {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("export-" + UUID().uuidString, isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let made: URL? = await song(tr, in: dir)
        if made == nil { try? FileManager.default.removeItem(at: dir) }
        return made
    }
    @MainActor private static func song(_ tr: Track, in dir: URL) async -> URL? {
        let name = safeName(tr.title).isEmpty ? "Untitled" : safeName(tr.title)
        // a file on this iPhone (without an account, or kept here): a copy of it
        if let f = LocalFiles.file(tr.fileKey) {
            let out = dir.appendingPathComponent(name + "." + (f.pathExtension.isEmpty ? tr.ext : f.pathExtension))
            return (try? FileManager.default.copyItem(at: f, to: out)) != nil ? out : nil
        }
        // the downloaded copy when offline (owner, Dec 8: export works offline if the song is downloaded); online the
        // original file, never the streaming copy, and the download if that fails
        func kept() -> URL? {
            guard let f = Offline.shared.file(tr.fileKey) else { return nil }
            let out = dir.appendingPathComponent(name + "." + (f.pathExtension.isEmpty ? tr.ext : f.pathExtension))
            return (try? FileManager.default.copyItem(at: f, to: out)) != nil ? out : nil
        }
        if !Net.shared.online { return kept() }
        guard let u = await Library.shared.links([tr.fileKey])[tr.fileKey], let (tmp, res) = try? await URLSession.shared.download(from: u) else { return kept() }
        // an error page is not the song (as ReleaseZip's download)
        if let code = (res as? HTTPURLResponse)?.statusCode, !(200..<300).contains(code) {
            try? FileManager.default.removeItem(at: tmp)
            return kept()
        }
        let out = dir.appendingPathComponent(name + "." + ReleaseZip.fileExt(tr))
        return (try? FileManager.default.moveItem(at: tmp, to: out)) != nil ? out : nil
    }

    /// Deletes a file made for exporting, with the folder it was made in (export-… or release-…).
    static func discard(_ u: URL) {
        let dir = u.deletingLastPathComponent()
        let n = dir.lastPathComponent
        let own: Bool = n.hasPrefix("export-") || n.hasPrefix("release-")
        try? FileManager.default.removeItem(at: own ? dir : u)
    }
}

/// The share window's last answer from the server per song or project (its links and which files the cloud has), kept
/// on the phone so the window opens at once and offline (owner, Dec 8).
enum ShareMemo {
    private static var dir: URL { KeptDir.url("shares") }
    private static func file(_ k: String) -> URL { dir.appendingPathComponent(k.replacingOccurrences(of: "[^A-Za-z0-9._-]", with: "_", options: .regularExpression) + ".json") }
    static func read(_ k: String) -> [String: Any]? { (try? Data(contentsOf: file(k))).flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] } }
    static func write(_ k: String, _ m: [String: Any]) { if let d = try? JSONSerialization.data(withJSONObject: m) { try? d.write(to: file(k), options: .atomic) } }
}

/// Hold to export (owner, Dec 9): a long press on a Share key, outside the share window. A song: its audio file, made
/// as Export makes it, straight to iOS's share window. A project: its release zip (ReleaseZip), deleted again when the
/// share window closes. A tap still opens the share window: the key's action goes through `ShareHold.tap`, which lets
/// the tap that ends a hold go.
enum ShareHold {
    /// A hold just fired: the tap that ends it does not open the share window too.
    @MainActor static var swallow = false
    /// An export from a held Share key is being made: one at a time, from any key.
    @MainActor static var exporting = false
    /// A Share key's tap: opens the share window unless the press was a hold.
    @MainActor static func tap(_ open: () -> Void) {
        if swallow { swallow = false; return }
        open()
    }
    /// A project's hold: the release zip, as the desktop's export for release makes it.
    @MainActor static func project(_ c: Col, progress: @escaping (Double, String) -> Void) async throws -> URL {
        try await ReleaseZip.make(c, progress: progress)
    }
}

extension View {
    /// Hold to export on a Share key (see ShareHold). `pressing` tells the caller a press began (true) or ended.
    func shareHold(track: Track?, col: Col?, pressing: ((Bool) -> Void)? = nil) -> some View {
        modifier(ShareHoldKey(track: track, col: col, pressing: pressing))
    }
}

@MainActor private struct ShareHoldKey: ViewModifier {
    var track: Track?
    var col: Col?
    var pressing: ((Bool) -> Void)?
    @GestureState private var down = false
    @State private var making = false
    @State private var file: URL?
    @State private var part: Double?      // the release zip's progress, 0...1 (nil: a song, the ring only turns)
    @State private var made: URL?         // the file made, deleted when the share window is done with it
    @State private var job: Task<Void, Never>?
    @Environment(\.theme) private var t

    func body(content: Content) -> some View {
        content
            .overlay { if making { ring } }
            .simultaneousGesture(hold)
            .onChange(of: down) { _, d in
                if d { ShareHold.swallow = false } else { releaseSoon() }
                pressing?(d)
            }
            .accessibilityAction(named: "Export") { start(fromHold: false) }
            .onDisappear { job?.cancel(); job = nil }
            .sheet(item: $file, onDismiss: { cleanUp() }) { u in ShareSheet(items: [u], done: { cleanUp() }) }
    }

    /// Hold 0.5 s; the drag after it keeps `down` set until the finger lifts, slides off or the touch is cancelled.
    private var hold: some Gesture {
        LongPressGesture(minimumDuration: 0.5)
            .onEnded { _ in start(fromHold: true) }
            .sequenced(before: DragGesture(minimumDistance: 0))
            .updating($down) { _, s, _ in s = true }
    }
    /// The touch is over: a hold's swallow must not eat a later tap or VoiceOver activation.
    private func releaseSoon() {
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(300))
            ShareHold.swallow = false
        }
    }

    /// A ring round the key while the file is made: turning for a song, filling for a release zip.
    private var ring: some View {
        TimelineView(.animation) { ctx in arc(ctx.date) }
            .padding(-3).allowsHitTesting(false).accessibilityHidden(true)
    }
    private func arc(_ d: Date) -> some View {
        let turn: Double = d.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1) * 360
        let to: CGFloat = part.map { CGFloat(max(0.04, min(1, $0))) } ?? 0.3
        let angle: Double = part == nil ? turn : -90
        return Circle().trim(from: 0, to: to)
            .stroke(t.accent, style: StrokeStyle(lineWidth: 3, lineCap: .round))
            .rotationEffect(.degrees(angle))
    }
    private func cleanUp() {
        guard let u = made else { return }
        made = nil
        FileExport.discard(u)
    }

    private func start(fromHold: Bool) {
        guard track != nil || col != nil else { return }
        // first: a hold while an export runs must not open the share window either
        if fromHold { ShareHold.swallow = true }
        guard !ShareHold.exporting else { Haptic.tap(); return }
        ShareHold.exporting = true
        Haptic.hold()
        making = true
        if let tr = track { job = Task { @MainActor in await song(tr) } }
        else if let c = col { part = 0; job = Task { @MainActor in await release(c) } }
    }
    private func song(_ tr: Track) async {
        let u = await FileExport.song(tr)
        let name: String = tr.title.isEmpty ? "Untitled" : tr.title
        finish(u, failed: u == nil ? name + " could not be exported. Download it to this iPhone to export it offline." : nil)
    }
    private func release(_ c: Col) async {
        var said = ""
        do {
            let u = try await ShareHold.project(c) { p, line in
                part = p
                if line != said { said = line; Uploads.shared.say(line) }
            }
            finish(u, failed: nil)
        } catch {
            let m: String? = Task.isCancelled ? nil : FeedAPI.message(error, fallback: "The release zip could not be made. Please try again.")
            finish(nil, failed: m)
        }
    }
    /// Shows what was made; when the key has gone meanwhile (the task cancelled), deletes it instead.
    private func finish(_ u: URL?, failed: String?) {
        making = false; part = nil; job = nil
        ShareHold.exporting = false
        if Task.isCancelled {
            if let u { FileExport.discard(u) }
            Uploads.shared.say("Export stopped.")
            return
        }
        if let u { made = u; file = u } else if let m = failed { Uploads.shared.say(m) }
    }
}
