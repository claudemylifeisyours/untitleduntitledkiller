import SwiftUI
import UserNotifications
import UniformTypeIdentifiers

/// Uploads that run behind the Library (owner, Dec 8: "menus that trap you and make you wait on an upload"). Add music
/// and From your music library close at once; the island at the top center shows the work, then what came of it.
/// Songs that came in loose raise "Move the song to" over the Library; a double tap on the dimmed Library leaves them in
/// Undesignated. Outside the app, a finished album is a notification: "<Album> ready for listening".
@MainActor final class Uploads: ObservableObject {
    static let shared = Uploads()
    /// The island while working ("Uploading 2 of 5: intro")
    @Published var status: String?
    /// The island for a few seconds after
    @Published var notice: String?
    /// Songs listed on their album's page before their audio is here (owner, Dec 12): track id → how much is copied (0...1).
    /// They show dimmed with a ring and can't be played until they're gone from here.
    @Published var arriving: [String: Double] = [:]
    /// Albums being brought in: project id → the share of its songs here (the Library card's ring).
    @Published var arrivingAlbums: [String: Double] = [:]
    /// Songs waiting for Move to (track ids), the album they sit in without an account, and the first one's title
    @Published var moving: [String] = []
    var from: String?
    var firstTitle = ""
    /// One job at a time, in the order they were started
    private var last: Task<Void, Never>?
    private var noticeTask: Task<Void, Never>?
    private var bg = UIBackgroundTaskIdentifier.invalid
    private func endBackground() { if bg != .invalid { UIApplication.shared.endBackgroundTask(bg); bg = .invalid } }

    func say(_ s: String) {
        notice = s
        noticeTask?.cancel()
        noticeTask = Task { try? await Task.sleep(for: .seconds(3.5)); if !Task.isCancelled { notice = nil } }
    }

    /// Runs `work` after any job before it; iOS lets it go on for a while if the app is left.
    private func run(_ work: @escaping @MainActor () async -> Void) {
        let before = last
        last = Task {
            await before?.value
            // iOS ends the app if the time it gives runs out with the task still open: end it then (Cosmo's review);
            // the upload goes on when the app is opened again
            bg = UIApplication.shared.beginBackgroundTask(withName: "upload") { [weak self] in
                MainActor.assumeIsolated { self?.endBackground() }
            }
            await work()
            status = nil
            endBackground()
        }
    }

    /// "<Album> ready for listening": the island in the app, a notification outside it.
    private func ready(_ title: String) {
        let s = title + " ready for listening"
        if UIApplication.shared.applicationState == .active { say(s); return }
        Task {
            let c = UNUserNotificationCenter.current()
            guard (try? await c.requestAuthorization(options: [.alert, .sound])) == true else { return }
            let n = UNMutableNotificationContent()
            n.title = "Compass Music Player"; n.body = s; n.sound = .default
            try? await c.add(UNNotificationRequest(identifier: UUID().uuidString, content: n, trigger: nil))
        }
    }

    // MARK: From your music library

    /// No island while it comes in (owner, Dec 12): its page opens with every song listed, dimmed until each one's audio
    /// is here.
    func importAlbum(_ a: ITunesLibrary.Album, lib: Library) {
        run {
            do {
                let id = try await ITunesLibrary.importAlbum(a, lib: lib, listed: { colId in
                    await lib.load()
                    NotificationCenter.default.post(name: .compassOpenAlbum, object: AlbumRef.col(colId))
                })
                await lib.load()
                if UIApplication.shared.applicationState != .active { self.ready(a.title) }
                // its Compass Music Store counterpart, looked up now in the background, so Share answers at once (owner, Dec 12)
                Task { await StoreMatch.remember(id, title: a.title, artist: a.artist) }
            } catch {
                await lib.load()
                self.say(a.title + ": " + FeedAPI.message(error, fallback: "This album could not be imported. Please try again."))
            }
        }
    }

    // MARK: Add music

    private struct Got { var name: String; var file: URL; var tags: QuickAlbum.Tags; var order: Int }

    /// Reads every file, makes the albums (files sharing an album tag), then adds the rest as songs and asks where they go.
    /// The files are copied first, while Files still lets the app read them.
    func addFiles(_ urls: [URL], lib: Library, askMove: Bool) {
        var unread: [String] = []
        var copied: [(URL, String, Int)] = []
        for u in urls {
            let name = u.deletingPathExtension().lastPathComponent
            do { copied.append((try ImportedFile.copy(u), name, QuickAlbum.order(u))) }
            catch { unread.append(name + ": " + FeedAPI.message(error, fallback: "The file could not be read.")) }
        }
        let copiedFiles = copied, early = unread
        status = urls.count > 1 ? "Reading \(urls.count) files…" : "Reading the file…"
        let started = Date()
        run {
            var failed = early
            var got: [Got] = []
            for (i, (f0, name, order)) in copiedFiles.enumerated() {
                self.status = copiedFiles.count > 1 ? "Reading \(i + 1) of \(copiedFiles.count)…" : "Reading the file…"
                do {
                    var f = f0
                    let tags = await QuickAlbum.tags(f)
                    if UTType(filenameExtension: f.pathExtension)?.conforms(to: .movie) == true {
                        self.status = "Taking the audio out of the video…"
                        f = try await AudioOnly.extract(f)
                    }
                    got.append(Got(name: name, file: f, tags: tags, order: order))
                } catch let e as API.Failure where e.status == 0 {
                    failed.append(name + ": " + e.message) // AudioOnly's own messages are written for this place
                } catch {
                    failed.append(name + ": " + FeedAPI.message(error, fallback: "The file could not be read."))
                }
            }

            // albums: two or more files with the same album tag
            var keys: [String] = []
            var groups: [String: [Int]] = [:]
            for (i, g) in got.enumerated() {
                guard let al = g.tags.album else { continue }
                let k = al.lowercased()
                if groups[k] == nil { keys.append(k) }
                groups[k, default: []].append(i)
            }
            var inAlbum = Set<Int>()
            var albums: [String] = []
            for k in keys {
                guard let idx = groups[k], idx.count > 1 else { continue }
                let members: [Got] = idx.map { got[$0] }.sorted { $0.order < $1.order }
                let title: String = members.first?.tags.album ?? "Untitled album"
                let by: String = members.compactMap { $0.tags.artist }.first ?? ""
                let art: UIImage? = members.compactMap { $0.tags.art }.first
                let songs: [QuickAlbum.Song] = members.map { QuickAlbum.Song(file: $0.file, title: $0.tags.title ?? $0.name, dur: $0.tags.dur) }
                for i in idx { inAlbum.insert(i) }
                do {
                    _ = try await QuickAlbum.make(name: title, artist: by, cover: art, songs: songs, made: QuickAlbum.Made(), lib: lib) { s in self.status = s }
                    albums.append(title)
                } catch { failed.append(title + ": " + FeedAPI.message(error, fallback: "The album could not be finished. Please try again.")) }
            }

            // the rest: songs named after their files, artist empty
            let loose: [Got] = got.indices.filter { !inAlbum.contains($0) }.map { got[$0] }
            var added: [String] = []
            var to: String? = nil
            var first = ""
            if !loose.isEmpty {
                var ok = true
                if lib.guest {
                    do { to = try await lib.importedAlbum() }
                    catch { ok = false; failed.append(FeedAPI.message(error, fallback: "The songs could not be added. Please try again.")) }
                }
                if ok {
                    for (n, g) in loose.enumerated() {
                        self.status = (lib.guest ? "Saving " : "Uploading ") + (loose.count > 1 ? "\(n + 1) of \(loose.count): " : "") + g.name
                        do {
                            let id = try await lib.addSong(file: g.file, title: g.name, artist: "", dur: g.tags.dur, to: to, place: "tracks", reload: false)
                            if added.isEmpty { first = g.name }
                            added.append(id)
                        } catch { failed.append(g.name + ": " + FeedAPI.message(error, fallback: "The song could not be added. Please try again.")) }
                    }
                }
                await lib.load()
            }

            for a in albums { self.ready(a) }
            if let f = failed.first { self.say(failed.count > 1 ? f + " (and \(failed.count - 1) more)" : f) }
            guard !added.isEmpty else { return }
            if !askMove { if failed.isEmpty && albums.isEmpty { self.say(added.count == 1 ? first + " added" : "\(added.count) songs added") }; return }
            // the Add music window may still be sliding away: a pop-up raised under it would not show
            let wait = 0.8 - Date().timeIntervalSince(started)
            if wait > 0 { try? await Task.sleep(for: .seconds(wait)) }
            self.from = to; self.firstTitle = first
            self.status = nil
            self.moving = added
        }
    }

    /// Move to: the songs waiting into a project (out of Imported songs without an account).
    func move(to colId: String, name: String, lib: Library) {
        let ids = moving
        moving = []
        move(ids, to: colId, name: name, lib: lib)
    }
    private func move(_ ids: [String], to colId: String, name: String, lib: Library) {
        let old = from
        Task {
            var ops: [[String: Any]] = []
            for id in ids {
                guard let tr = lib.track(id) else { continue }
                ops.append(["op": "addTrack", "colId": colId, "track": trackPayload(tr)])
                if let o = old { ops.append(["op": "removeTrack", "colId": o, "trackId": id]) }
            }
            if !ops.isEmpty { await lib.apply(ops) }
            await lib.load()
            say((ids.count == 1 ? "Track Moved To " : "Tracks Moved To ") + name)
        }
    }
    /// Create new project: made at once, named after the first song (else "Untitled project").
    func moveToNew(lib: Library) {
        let name = firstTitle.isEmpty ? "Untitled project" : firstTitle
        let ids = moving
        moving = [] // the picker closes now; the project is made behind it
        Task {
            do { let id = try await lib.newProject(name: name); move(ids, to: id, name: name, lib: lib) }
            catch { say(FeedAPI.message(error, fallback: "The project could not be made. Please try again.")) }
        }
    }
    /// Left where they came in: Undesignated (Imported songs without an account).
    func leave(lib: Library) {
        guard !moving.isEmpty else { return }
        let n = moving.count
        moving = []
        say((n == 1 ? "Track Moved To " : "Tracks Moved To ") + (lib.guest ? Library.importedName : "Undesignated Songs"))
    }
}

/// The island at the top center, grown out of the iPhone's own: the upload at work, then what came of it.
struct UploadIsland: View {
    @ObservedObject var up = Uploads.shared
    var body: some View {
        let text = up.status ?? up.notice
        ZStack {
            if let text {
                HStack(spacing: 10) {
                    if up.status != nil { ProgressView().tint(.white) }
                    else { Image(systemName: "checkmark.circle.fill").foregroundStyle(Color(hex: 0x78bcff)) }
                    Text(text).font(.compass(15, .bold)).foregroundStyle(.white).lineLimit(2)
                }
                .padding(.horizontal, 20).padding(.top, 44).padding(.bottom, 14)
                .frame(maxWidth: 360)
                .background(RoundedRectangle(cornerRadius: 30, style: .continuous).fill(.black))
                .padding(.top, 11).padding(.horizontal, 12)
                .transition(.scale(scale: 0.4, anchor: .top).combined(with: .opacity))
                .accessibilityElement(children: .combine)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .ignoresSafeArea()
        .animation(.spring(duration: 0.4, bounce: 0.25), value: text)
        .allowsHitTesting(false)
    }
}
