import SwiftUI

/// The Launcher on the phone (owner, Dec 7): your projects as the desktop Launcher shows them, and, while Compass Music
/// Player is open on your computer, open a project in its DAW there, or open a DAW on its own. It goes through Compass
/// Connect (the server's device hub): `daw-open {trackId}` opens a song's linked project the Launcher's own way;
/// `daw-launch {daw}` opens the DAW. A page: no back key, the ☰ key is the way out (CLAUDE.md, pages vs screens).
struct LauncherView: View {
    var close: () -> Void
    var openSide: () -> Void
    @EnvironmentObject private var lib: Library
    @ObservedObject private var hub = Hub.shared
    @Environment(\.theme) private var t
    @State private var note: String?
    @State private var open: Set<String> = []
    @State private var find = ""
    @State private var findOpen = false

    /// A project with the songs in it that have a DAW project linked.
    private struct Entry: Identifiable { var col: Col; var songs: [Track]; var id: String { col.id } }
    private var entries: [Entry] {
        let cols = lib.cloud.cols.filter { !$0.isFolder && !$0.isLocalAlbum && $0.archived != true }
        let all: [Entry] = cols.compactMap { c in
            let s = (c.tracks + c.cuts + c.inst).compactMap(lib.track).filter { $0.daw != nil }
            return s.isEmpty ? nil : Entry(col: c, songs: s)
        }
        if find.isEmpty { return all }
        return all.filter { e in Search.hit(find, e.col.name, e.col.artistLine) || e.songs.contains { Search.hit(find, $0.title) } }
    }
    /// The DAWs your projects use, most used first.
    private var daws: [Track.DAW] {
        var n: [String: Int] = [:]
        for e in entries { for s in e.songs { if let d = s.daw { n[d.id, default: 0] += 1 } } }
        return n.sorted { $0.value > $1.value }.map { Track.DAW(id: $0.key, file: "") }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 10) {
                    Button { close(); DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { openSide() } } label: {
                        Image(systemName: "line.3.horizontal").font(.system(size: 18, weight: .bold))
                    }.buttonStyle(.key(42)).accessibilityLabel("Menu")
                    Text("Launcher").font(.compass(26, .bold))
                    Spacer()
                    if !findOpen && hub.computer != nil { SearchKey { withAnimation(.spring(duration: 0.3)) { findOpen = true } } }
                }
                if hub.computer == nil {
                    // no computer: one card with what to do, instead of a list of keys that cannot work (owner, Dec 8: simpler)
                    connectCard
                } else {
                    if findOpen {
                        SearchField(text: $find, prompt: "Search projects", cancel: { withAnimation(.spring(duration: 0.3)) { findOpen = false } })
                    }
                    computerCard
                    if let note { Text(note).font(.compass(15, .bold)).foregroundStyle(t.ink2).transition(.opacity) }
                    if !daws.isEmpty {
                        Text("Open a DAW").font(.compass(14, .heavy)).foregroundStyle(t.ink3).textCase(.uppercase)
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 10) { ForEach(daws, id: \.id) { d in dawKey(d) } }
                        }
                    }
                    Text("Projects").font(.compass(14, .heavy)).foregroundStyle(t.ink3).textCase(.uppercase).padding(.top, 4)
                    if entries.isEmpty {
                        Text(find.isEmpty ? "No projects with a DAW file yet. Link one from the Launcher on your computer." : "Nothing matches “\(find)”.")
                            .font(.compass(16)).foregroundStyle(t.ink3).padding(.top, 10)
                    }
                    LazyVStack(spacing: 10) { ForEach(entries) { e in projectRow(e) } }
                }
            }
            .padding(.horizontal, 20).padding(.top, 6).padding(.bottom, 130)
        }
        .background(t.ground.ignoresSafeArea())
        .task { await hub.refresh() }
        .refreshable { await hub.refresh() }
    }

    /// Which computer the projects open on, and whether it is there.
    private var computerCard: some View {
        let pc = hub.computer
        return HStack(spacing: 14) {
            NavIcon(name: "cube", size: 26).foregroundStyle(pc == nil ? t.ink3 : t.accent)
            VStack(alignment: .leading, spacing: 3) {
                Text(pc?.name ?? "Your computer").font(.compass(18, .bold)).foregroundStyle(t.ink)
                Text(pc == nil ? "Not connected. Open Compass Music Player on your computer, signed in to this account."
                               : "Connected. Projects open there.")
                    .font(.compass(14)).foregroundStyle(t.ink3).fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
            Circle().fill(pc == nil ? t.ink3.opacity(0.5) : Color(hex: 0x2fcf4f)).frame(width: 10, height: 10)
        }
        .padding(16).island(18)
    }

    /// Without a computer: how to connect one, in one card.
    private var connectCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 14) {
                NavIcon(name: "cube", size: 26).foregroundStyle(t.ink3)
                Text("Connect your computer").font(.compass(20, .bold)).foregroundStyle(t.ink)
            }
            VStack(alignment: .leading, spacing: 10) {
                step(1, "Open Compass Music Player on your computer.")
                step(2, "Sign in there with this same account.")
                step(3, "Your projects with a DAW file appear here. Tap Open to open one in its DAW on the computer.")
            }
            Button { Task { await hub.refresh() } } label: { Text("Check again").font(.compass(16, .bold)).frame(maxWidth: .infinity) }
                .buttonStyle(.silver)
        }
        .padding(18).frame(maxWidth: .infinity, alignment: .leading).island(18)
    }

    private func step(_ n: Int, _ text: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Text("\(n)").font(.compass(15, .heavy)).foregroundStyle(t.ink2).frame(width: 22, alignment: .leading)
            Text(text).font(.compass(16)).foregroundStyle(t.ink2).fixedSize(horizontal: false, vertical: true)
        }
    }

    private func dawKey(_ d: Track.DAW) -> some View {
        Button { launch(d) } label: {
            HStack(spacing: 8) { DawMark(id: d.id); Text(d.name).font(.compass(15, .bold)) }
        }
        .buttonStyle(.key).disabled(hub.computer == nil).opacity(hub.computer == nil ? 0.5 : 1)
    }

    private func projectRow(_ e: Entry) -> some View {
        let isOpen = open.contains(e.id)
        return VStack(spacing: 0) {
            Button { withAnimation(.spring(duration: 0.3)) { if isOpen { open.remove(e.id) } else { open.insert(e.id) } } } label: {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(e.col.name).font(.compass(18, .bold)).foregroundStyle(t.ink).lineLimit(2)
                        Text(e.songs.count == 1 ? "1 song with a project file" : "\(e.songs.count) songs with project files")
                            .font(.compass(14)).foregroundStyle(t.ink3)
                    }
                    Spacer(minLength: 0)
                    if e.songs.count == 1, let s = e.songs.first { openKey(s) }
                    else { Image(systemName: "chevron.right").font(.system(size: 14, weight: .heavy)).foregroundStyle(t.ink3).rotationEffect(.degrees(isOpen ? 90 : 0)) }
                }
                .padding(.horizontal, 16).frame(minHeight: 64).contentShape(Rectangle())
            }.buttonStyle(.plain)
            if isOpen && e.songs.count > 1 {
                ForEach(e.songs) { s in
                    HStack(spacing: 12) {
                        if let d = s.daw { DawMark(id: d.id) }
                        VStack(alignment: .leading, spacing: 1) {
                            Text(s.title.isEmpty ? "Untitled" : s.title).font(.compass(16, .bold)).foregroundStyle(t.ink).lineLimit(2)
                            if let d = s.daw, !d.file.isEmpty { Text(d.file).font(.compass(13)).foregroundStyle(t.ink3).lineLimit(1) }
                        }
                        Spacer(minLength: 0)
                        openKey(s)
                    }
                    .padding(.horizontal, 16).padding(.vertical, 8)
                    .overlay(Rectangle().fill(t.line).frame(height: 1), alignment: .top)
                }
            }
        }
        .island(18)
    }

    /// "Open": the song's project in its DAW, on the computer.
    private func openKey(_ s: Track) -> some View {
        Button { openProject(s) } label: { Text("Open").font(.compass(15, .bold)) }
            .buttonStyle(.key).disabled(hub.computer == nil).opacity(hub.computer == nil ? 0.5 : 1)
            .accessibilityLabel("Open \(s.title) on your computer")
    }

    private func say(_ s: String) { withAnimation { note = s }; DispatchQueue.main.asyncAfter(deadline: .now() + 4) { withAnimation { if note == s { note = nil } } } }
    private func openProject(_ s: Track) {
        Task {
            do { let pc = try await hub.openInDAW(trackId: s.id); say("Opening \(s.title) on \(pc)…") }
            catch { say(FeedAPI.message(error, fallback: "Could not reach your computer. Please try again.")) }
        }
    }
    private func launch(_ d: Track.DAW) {
        guard let pc = hub.computer else { return }
        Task {
            do {
                _ = try await API.json("/v1/hub/cmd", method: "POST", body: ["device": hub.deviceId, "to": pc.id, "cmd": "daw-launch", "args": ["daw": d.id]])
                say("Opening \(d.name) on \(pc.name)…")
            } catch { say(FeedAPI.message(error, fallback: "Could not reach your computer. Please try again.")) }
        }
    }
}

/// A DAW's own mark (daw-<id> in the assets) or its first letter on a disc when there is none.
struct DawMark: View {
    var id: String
    @Environment(\.theme) private var t
    var body: some View {
        if UIImage(named: "daw-" + id) != nil { Image("daw-" + id).resizable().scaledToFit().frame(width: 24, height: 24) }
        else {
            Text(String((Track.DAW.names[id] ?? id).prefix(1))).font(.compass(13, .heavy)).foregroundStyle(t.ink)
                .frame(width: 24, height: 24).background(Circle().fill(t.sel))
        }
    }
}
