import SwiftUI

/// Settings › Storage (owner: "manage their storage, cloud or local: what's taking the most space, what can be deleted
/// from the device and what's backed up"). The cloud's use against the plan (GET /v1/cloud/files: every file with its
/// size), this iPhone's (downloads, songs kept only here, cached covers), and every project and album by size with where
/// its songs are. Downloads of songs that are in the cloud can be removed here; songs kept only on this iPhone are marked
/// as not backed up. Each project can be saved to this iPhone, have its downloads removed, or be deleted (owner, Dec 8);
/// taking a project out of the cloud while keeping it here, and the reverse, wait on the Compass server (asked of Cosmo).
struct StorageView: View {
    @EnvironmentObject private var lib: Library
    @EnvironmentObject private var offline: Offline
    @Environment(\.theme) private var t
    @State private var cloud: [String: Int64] = [:]
    @State private var used: Int64 = 0
    @State private var limit: Int64 = 0
    @State private var phone: [String: Int64] = [:]   // key → bytes of its file on this iPhone (downloads and kept-here songs)
    @State private var local: Set<String> = []        // keys whose file is kept here only (no cloud copy needed to play)
    @State private var covers: Int64 = 0
    @State private var loading = true
    @State private var err: String?
    /// Only the projects with songs that are not backed up (the banner's Show); otherwise everything, biggest first.
    @State private var onlyUnsafe = false
    @State private var ask: Row?
    @State private var askDelete: Row?
    @State private var saving: Set<String> = []       // projects being saved to this iPhone
    /// Groups the owner has closed (owner, Dec 9: Projects, Local albums and Digital albums each drop down)
    @State private var shut: Set<String> = []

    struct Row: Identifiable {
        var c: Col
        var keys: [String]          // its songs' files
        var cloudBytes: Int64
        var phoneBytes: Int64
        var up: Int                 // songs in the cloud
        var here: Int               // songs with a file on this iPhone
        var notBacked: Int          // songs only on this iPhone
        var removable: [String]     // downloads whose song is safe in the cloud
        var songs: [Track] = []
        var toSave: Int = 0         // songs in the cloud and not yet on this iPhone
        var id: String { c.id }
    }

    private var allRows: [Row] {
        // in steps: one long chain took the compiler too long to type-check (Intel Macs)
        // every kind of project (owner, Dec 8: "projects of all types"): albums, EPs, singles, local albums, shared and
        // archived ones, empty ones too; their tracklist, Undesignated, instrumentals and alternates
        let all: [Row] = lib.cloud.cols.filter { !$0.isFolder }.map { (c: Col) -> Row in
            var seen = Set<String>()
            let ids = (c.tracks + c.cuts + c.inst + c.alt).filter { seen.insert($0).inserted }
            var keys: [String] = []
            for id in ids { keys.append(id); if let tr = lib.track(id) { keys += tr.versions.map(\.id) } }
            keys = Array(Set(keys))
            let songs = ids.compactMap(lib.track)
            let inCloud: (String) -> Bool = { cloud[$0] != nil }
            var cb: Int64 = 0
            for k in keys { cb += (cloud[k] ?? 0) + (cloud["s:" + k] ?? 0) }
            for cv in c.covers { cb += cloud["art:" + cv.id] ?? 0 }
            var pb: Int64 = 0
            for k in keys { pb += phone[k] ?? 0 }
            let up: Int = songs.filter { inCloud($0.fileKey) }.count
            let here: Int = songs.filter { phone[$0.fileKey] != nil }.count
            let notBacked: Int = songs.filter { (t: Track) -> Bool in
                guard phone[t.fileKey] != nil, !inCloud(t.fileKey) else { return false }
                return lib.guest || local.contains(t.fileKey)
            }.count
            let removable: [String] = keys.filter { offline.has($0) && inCloud($0) }
            let toSave: Int = songs.filter { inCloud($0.fileKey) && phone[$0.fileKey] == nil }.count
            return Row(c: c, keys: keys, cloudBytes: cb, phoneBytes: pb, up: up, here: here, notBacked: notBacked, removable: removable, songs: songs, toSave: toSave)
        }
        return all.sorted { (a: Row, b: Row) -> Bool in
            let sa = a.cloudBytes + a.phoneBytes, sb = b.cloudBytes + b.phoneBytes
            return sa != sb ? sa > sb : a.c.name < b.c.name
        }
    }
    private var phoneTotal: Int64 { phone.values.reduce(0, +) + covers }

    var body: some View {
        // biggest first, no filter; a banner only when songs are not backed up (owner, Dec 8: simpler)
        let every: [Row] = allRows
        let unsafeSongs: Int = every.reduce(0) { $0 + $1.notBacked }
        let list: [Row] = onlyUnsafe ? every.filter { $0.notBacked > 0 } : every
        let top: Int64 = max(1, list.map { max($0.cloudBytes, $0.phoneBytes) }.max() ?? 1)
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if !lib.guest {
                    Meter(title: "Compass cloud", icon: "icloud", value: used, limit: limit,
                          note: loading ? "Checking your cloud…" : err != nil ? "Not checked" : limit > 0 ? "\(Self.b(used)) of \(Self.b(limit)) used" : "\(Self.b(used)) used")
                }
                Meter(title: "This iPhone", icon: "iphone", value: phoneTotal, limit: 0,
                      note: "\(Self.b(phoneTotal)) · songs \(Self.b(phone.values.reduce(0, +))), covers \(Self.b(covers))")
                if let err { Text(err).font(.compass(15)).foregroundStyle(t.danger) }
                if !lib.guest && (unsafeSongs > 0 || onlyUnsafe) {
                    Button { withAnimation(.spring(duration: 0.25)) { onlyUnsafe.toggle() } } label: {
                        HStack(spacing: 10) {
                            Image(systemName: "exclamationmark.triangle.fill").font(.system(size: 16, weight: .semibold)).foregroundStyle(t.danger)
                            Text(unsafeSongs == 1 ? "1 song not backed up" : "\(unsafeSongs) songs not backed up").font(.compass(15, .bold)).foregroundStyle(t.ink)
                            Spacer(minLength: 4)
                            Text(onlyUnsafe ? "Show all" : "Show").font(.compass(15, .bold)).foregroundStyle(t.accent)
                        }
                        .padding(12).frame(maxWidth: .infinity, alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(t.panel2))
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                Text(lib.guest ? "Without an account your songs are kept only on this iPhone. Sign in to back them up."
                     : "Biggest first. Removing a download frees room on this iPhone; the song stays in your cloud and plays from there.")
                    .font(.compass(14)).foregroundStyle(t.ink3)
                if list.isEmpty && !loading {
                    Text(onlyUnsafe ? "Everything on this iPhone is backed up." : "Nothing here.")
                        .font(.compass(16)).foregroundStyle(t.ink3).frame(maxWidth: .infinity).padding(.top, 20)
                }
                group("projects", "Projects", list.filter { !$0.c.isLocalAlbum }, one: "project", many: "projects", top: top)
                group("local", "Local albums", list.filter { $0.c.isLocalAlbum }, one: "album", many: "albums", top: top)
                if !onlyUnsafe { owned }
                cacheRow
            }
            .padding(16)
        }
        .background(t.ground.ignoresSafeArea())
        .navigationTitle("Storage").navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .refreshable { await load() }
        .confirmationDialog(ask.map { "Remove the downloads of \($0.c.name)?" } ?? "", isPresented: Binding(get: { ask != nil }, set: { if !$0 { ask = nil } }), titleVisibility: .visible) {
            if let r = ask {
                Button("Remove Downloads (\(Self.b(r.removable.reduce(0) { $0 + (phone[$1] ?? 0) })))", role: .destructive) {
                    for k in r.removable { offline.remove(k) }
                    Task { await scanPhone() }
                }
            }
            Button("Cancel", role: .cancel) {}
        } message: { Text("The songs stay in your Compass cloud and play from there.") }
        .confirmationDialog(askDelete.map { "Delete \($0.c.name)?" } ?? "", isPresented: Binding(get: { askDelete != nil }, set: { if !$0 { askDelete = nil } }), titleVisibility: .visible) {
            if let r = askDelete {
                Button(r.c.isLocalAlbum ? "Delete album" : "Delete project", role: .destructive) {
                    Task { await lib.apply(["op": "deleteProject", "colId": r.c.id]); for k in r.removable { offline.remove(k) }; await scanPhone() }
                }
            }
            Button("Cancel", role: .cancel) {}
        } message: { Text(lib.guest ? "It is deleted from this iPhone. This cannot be undone." : "It is deleted from your library on every device, with its downloads on this iPhone.") }
    }

    /// Save to this iPhone (owner, Dec 8): every song of the project that is in the cloud, downloaded to play offline.
    private func save(_ r: Row) {
        saving.insert(r.id)
        Task {
            for tr in r.songs where cloud[tr.fileKey] != nil && !offline.has(tr.fileKey) {
                if let u = try? await Offline.item(tr, in: r.c, art: nil).resolve() { try? await offline.save(tr.fileKey, from: u) }
            }
            saving.remove(r.id); await scanPhone()
        }
    }

    /// One group (Projects or Local albums), biggest first, under a header that hides or shows all of it.
    @ViewBuilder private func group(_ id: String, _ title: String, _ rows: [Row], one: String, many: String, top: Int64) -> some View {
        if !rows.isEmpty {
            let size: Int64 = rows.reduce(0) { $0 + max($1.cloudBytes, $1.phoneBytes) }
            let warn: Int = rows.reduce(0) { $0 + $1.notBacked }
            groupHead(id, title, (rows.count == 1 ? "1 " + one : "\(rows.count) " + many) + " · " + Self.b(size), warn: warn)
            if !shut.contains(id) {
                LazyVStack(spacing: 10) {
                    ForEach(rows) { r in
                        RowView(r: r, top: top, guest: lib.guest, saving: saving.contains(r.id), remove: { ask = r }, save: { save(r) }, delete: { askDelete = r })
                    }
                }
            }
        }
    }
    /// A group's header: its name, how many and how big, and the drop-down key. Closed, it still says when songs are
    /// not backed up.
    private func groupHead(_ id: String, _ title: String, _ meta: String, warn: Int) -> some View {
        let open: Bool = !shut.contains(id)
        return Button {
            withAnimation(.spring(duration: 0.25)) { if open { shut.insert(id) } else { shut.remove(id) } }
        } label: {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(title).font(.compass(17, .bold)).foregroundStyle(t.ink)
                    Text(meta).font(.compass(13)).foregroundStyle(t.ink3)
                    if warn > 0 && !open {
                        Label(warn == 1 ? "1 song not backed up" : "\(warn) songs not backed up", systemImage: "exclamationmark.triangle.fill")
                            .font(.compass(13, .bold)).foregroundStyle(t.danger)
                    }
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.down").font(.system(size: 14, weight: .bold)).foregroundStyle(t.ink)
                    .rotationEffect(.degrees(open ? 180 : 0))
                    .frame(width: 32, height: 32).compassSurface(Circle(), theme: t)
            }
            .padding(12).frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(t.panel2))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).padding(.top, 6)
        .accessibilityLabel(title + ", " + meta).accessibilityHint(open ? "Hides this group" : "Shows this group")
    }

    /// Digital albums (bought or added from the Store): their downloads on this iPhone. They are not in your cloud space.
    @ViewBuilder private var owned: some View {
        let list = lib.owned.filter { $0.hold != "removed" }
        if !list.isEmpty {
            groupHead("digital", "Digital albums", list.count == 1 ? "1 album" : "\(list.count) albums", warn: 0)
            if !shut.contains("digital") {
                LazyVStack(spacing: 10) { ForEach(list) { o in OwnedRow(o: o) { Task { await scanPhone() } } } }
            }
        }
    }
    private struct OwnedRow: View {
        var o: Owned
        var changed: () -> Void
        @EnvironmentObject private var offline: Offline
        @Environment(\.theme) private var t
        @State private var busy = false
        var body: some View {
            let keys = o.songs.indices.map { Offline.ownedKey(o, n: $0) }, here = keys.filter(offline.has)
            HStack(alignment: .top, spacing: 12) {
                Cover(url: Library.shared.coverURL(o)).frame(width: 52, height: 52).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                VStack(alignment: .leading, spacing: 5) {
                    Text(o.title).font(.compass(16, .bold)).foregroundStyle(t.ink).lineLimit(1)
                    Text(here.isEmpty ? "Plays from the Compass Store · \(keys.count) songs" : "\(here.count) of \(keys.count) on this iPhone · \(StorageView.b(offline.size(here)))")
                        .font(.compass(13)).foregroundStyle(t.ink3)
                    HStack(spacing: 8) {
                        if here.count < keys.count {
                            Button(busy ? "Saving…" : "Save to this iPhone") {
                                busy = true
                                Task { for (i, it) in PlayActions.items(owned: o).enumerated() where !offline.has(keys[i]) { if let u = try? await it.resolve() { try? await offline.save(keys[i], from: u) } }; busy = false; changed() }
                            }.buttonStyle(.key).disabled(busy)
                        }
                        if !here.isEmpty { Button("Remove downloads") { for k in here { offline.remove(k) }; changed() }.buttonStyle(.key) }
                    }.padding(.top, 2)
                }
                Spacer(minLength: 0)
            }
            .padding(12).frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(t.panel2))
        }
    }

    private var cacheRow: some View {
        HStack(spacing: 12) {
            Image(systemName: "photo.stack").font(.system(size: 18, weight: .semibold)).frame(width: 44, height: 44).foregroundStyle(t.ink2)
            VStack(alignment: .leading, spacing: 2) {
                Text("Cached covers").font(.compass(16, .bold)).foregroundStyle(t.ink)
                Text("\(Self.b(covers)) · fetched again when needed").font(.compass(13)).foregroundStyle(t.ink3)
            }
            Spacer()
            Button("Clear") { CoverCache.shared.clearDisk(); Task { await scanPhone() } }.buttonStyle(.key).disabled(covers == 0)
        }
        .padding(12).background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(t.panel2))
    }

    private func load() async {
        await scanPhone()
        guard !lib.guest else { loading = false; return }
        do {
            let j = try await API.json("/v1/cloud/files")
            var m: [String: Int64] = [:]
            for f in j["files"] as? [[Any]] ?? [] { if let k = f.first as? String, let n = (f.last as? NSNumber)?.int64Value { m[k] = n } }
            cloud = m
            used = (j["bytes"] as? NSNumber)?.int64Value ?? m.values.reduce(0, +)
            limit = (j["limit"] as? NSNumber)?.int64Value ?? 0
            err = nil
        } catch { err = FeedAPI.message(error, fallback: "Your Compass cloud could not be checked. Pull down to try again.") }
        loading = false
    }

    private func scanPhone() async {
        let r = await Task.detached(priority: .userInitiated) { () -> ([String: Int64], Set<String>, Int64) in
            let fm = FileManager.default, sup = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            func files(_ d: URL) -> [(String, Int64)] {
                ((try? fm.contentsOfDirectory(at: d, includingPropertiesForKeys: [.fileSizeKey])) ?? []).map {
                    ($0.deletingPathExtension().lastPathComponent, Int64((try? $0.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0)) }
            }
            var m: [String: Int64] = [:]
            for (k, n) in files(sup.appendingPathComponent("Offline", isDirectory: true)) { m[k, default: 0] += n }
            let kept = files(LocalFiles.dir)
            for (k, n) in kept { m[k, default: 0] += n }
            let cov = files(KeptDir.url("covers")).reduce(Int64(0)) { $0 + $1.1 }
            return (m, Set(kept.map(\.0)), cov)
        }.value
        // the kept-here files are named with ':' and '/' as '_' (LocalFiles.name): map them back to song keys
        var p = r.0, l = Set<String>()
        for tr in lib.cloud.cols.flatMap({ $0.tracks + $0.cuts + $0.inst + $0.alt }).compactMap(lib.track) {
            for k in [tr.id] + tr.versions.map(\.id) {
                let n = LocalFiles.name(k)
                if n != k, let v = r.0[n] { p[k] = v; p[n] = nil }
                if r.1.contains(n) { l.insert(k) }
            }
        }
        phone = p; local = l.union(LocalMigration.phoneOnly); covers = r.2
    }

    static func b(_ n: Int64) -> String { ByteCountFormatter.string(fromByteCount: n, countStyle: .file) }

    private struct Meter: View {
        var title: String, icon: String, value: Int64, limit: Int64, note: String
        @Environment(\.theme) private var t
        var body: some View {
            VStack(alignment: .leading, spacing: 8) {
                Label(title, systemImage: icon).font(.compass(17, .bold)).foregroundStyle(t.ink)
                if limit > 0 {
                    let f = min(1, Double(value) / Double(limit))
                    GeometryReader { g in
                        Capsule().fill(t.field).overlay(alignment: .leading) {
                            Capsule().fill(f > 0.9 ? t.danger : t.accent).frame(width: max(6, g.size.width * f))
                        }
                    }.frame(height: 10)
                }
                Text(note).font(.compass(14)).foregroundStyle(t.ink2)
            }
            .padding(14).frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(t.panel2))
        }
    }

    private struct RowView: View {
        var r: Row, top: Int64, guest: Bool, saving: Bool
        var remove: () -> Void, save: () -> Void, delete: () -> Void
        @EnvironmentObject private var lib: Library
        @Environment(\.theme) private var t
        @State private var art: URL?
        var body: some View {
            let songs = r.songs.count
            HStack(alignment: .top, spacing: 12) {
                Cover(url: art, key: r.c.cover.map { "art:" + $0 }).frame(width: 52, height: 52)
                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                VStack(alignment: .leading, spacing: 5) {
                    Text(r.c.name).font(.compass(16, .bold)).foregroundStyle(t.ink).lineLimit(1)
                    status(songs)
                    if saving { Text("Saving to this iPhone…").font(.compass(13)).foregroundStyle(t.ink3) }
                    if r.cloudBytes > 0 { bar("icloud", r.cloudBytes, t.accent) }
                    if r.phoneBytes > 0 { bar("iphone", r.phoneBytes, t.ink2) }
                }
                // per project (owner, Dec 8): save it here, free this iPhone, or delete it, in a ⋯ menu (owner, Dec 8:
                // simpler). Taking it out of the cloud while keeping it here waits on the Compass server (asked of Cosmo).
                let canSave: Bool = !guest && r.toSave > 0 && !saving
                if canSave || !r.removable.isEmpty || r.c.co == nil {
                    Menu {
                        if canSave { Button(action: save) { Label("Save to this iPhone", systemImage: "arrow.down.circle") } }
                        if !r.removable.isEmpty { Button(action: remove) { Label("Remove downloads", systemImage: "minus.circle") } }
                        if r.c.co == nil { Button(role: .destructive, action: delete) { Label("Delete", systemImage: "trash") } }
                    } label: { Image(systemName: "ellipsis").font(.system(size: 16, weight: .bold)) }
                        .buttonStyle(.key(40)).accessibilityLabel("Actions for " + r.c.name)
                }
            }
            .padding(12).frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(t.panel2))
            .task(id: r.c.cover) { art = await lib.coverURL(r.c) }
        }
        @ViewBuilder private func status(_ songs: Int) -> some View {
            if r.notBacked > 0 {
                Label(r.notBacked == songs ? "Only on this iPhone · not backed up" : "\(r.notBacked) of \(songs) songs only on this iPhone · not backed up",
                      systemImage: "exclamationmark.triangle.fill").font(.compass(13, .bold)).foregroundStyle(t.danger)
            } else if guest || songs == 0 {
                Text(songs == 0 ? "No songs" : "\(songs) songs").font(.compass(13)).foregroundStyle(t.ink3)
            } else {
                Label(r.up == songs ? "All songs backed up in the cloud" : r.up > 0 ? "\(r.up) of \(songs) songs in the cloud" : "Name, cover and tracklist only",
                      systemImage: r.up == songs ? "checkmark.icloud" : "icloud").font(.compass(13)).foregroundStyle(t.ink3)
            }
            if r.here > 0 && !guest { Text("\(r.here) of \(songs) on this iPhone").font(.compass(13)).foregroundStyle(t.ink3) }
        }
        private func bar(_ icon: String, _ n: Int64, _ c: Color) -> some View {
            HStack(spacing: 8) {
                Image(systemName: icon).font(.system(size: 12, weight: .semibold)).foregroundStyle(t.ink3).frame(width: 18)
                GeometryReader { g in
                    Capsule().fill(t.field).overlay(alignment: .leading) { Capsule().fill(c).frame(width: max(4, g.size.width * Double(n) / Double(top))) }
                }.frame(height: 6)
                Text(StorageView.b(n)).font(.compass(13, .bold)).foregroundStyle(t.ink2).monospacedDigit().frame(minWidth: 64, alignment: .trailing)
            }
        }
    }
}
