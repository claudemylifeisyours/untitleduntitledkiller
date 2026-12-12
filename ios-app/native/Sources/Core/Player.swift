import Foundation
import AVFoundation
import MediaPlayer
import UIKit
import Combine

/// One song in the queue. `resolve` gives a playable URL (a saved file, or a fresh streaming link).
struct QueueItem: Identifiable, Equatable {
    var id: String
    var title: String
    var artist: String
    var album: String
    var art: URL?
    var trackId: String?       // a cloud song
    var colId: String?
    var release: String?       // a digital album
    var file: String?          // the file in that album
    var explicit = false
    /// The song file's own extension, from the library ("mp3", "wav"): a cloud file is stored under a bare key, and one
    /// stored as application/octet-stream did not play at all (owner, Dec 9: Sugar Honey Iced Tea)
    var ext: String? = nil
    /// What its waveform is kept under: the file's version, so a new version of the song gets its own (nil: the id).
    /// Before `resolve`, so a trailing closure still fills `resolve`.
    var peakKey: String? = nil
    var resolve: () async throws -> URL
    var waveKey: String { peakKey ?? id }
    static func == (a: QueueItem, b: QueueItem) -> Bool { a.id == b.id }
}

/// Playback: one AVPlayer, a queue, shuffle and repeat, the lock screen and the remote.
@MainActor final class Player: ObservableObject {
    static let shared = Player()

    enum Repeat { case off, all, one }
    @Published private(set) var queue: [QueueItem] = []
    @Published private(set) var index = -1
    @Published private(set) var playing = false
    /// Where the song is. NOT published: the 4-a-second tick used to redraw every screen that watches the player (the
    /// full player with its 3D case, the island, the CD Player), which made screens glitch. The tick feeds `clock`; only
    /// the small readouts that show the time watch it. Any other change of place (seek, new song, stop) still publishes.
    private(set) var time: Double = 0 { didSet { if clock.time != time { clock.time = time } } }
    let clock = PlayClock()
    @Published private(set) var duration: Double = 0
    @Published private(set) var peaks: [Float] = []
    @Published var shuffle = false
    @Published var repeatMode: Repeat = .off { didSet { refreshPreload() } }
    @Published var volume: Float = 1 { didSet { av.volume = volume } }
    @Published var error: String?
    /// The song is loading (shown as a spinner instead of pause, so a song that cannot start does not look like it plays).
    @Published private(set) var waiting = false { didSet { if waiting != oldValue { nowPlaying() } } }
    /// Sleep timer: when the music pauses (nil: off), or at the end of the song playing.
    @Published private(set) var sleepAt: Date?
    @Published private(set) var sleepAtEnd = false { didSet { if sleepAtEnd != oldValue { refreshPreload() } } }
    private var sleepTask: Task<Void, Never>?

    var current: QueueItem? { queue.indices.contains(index) ? queue[index] : nil }

    /// A queue player: the next song waits behind the one playing, so it starts with no gap (owner: gapless playback).
    private let av = AVQueuePlayer()
    /// Where the song is this instant (the published time ticks four times a second; the island's waveform moves every frame).
    var liveTime: Double { if let t = seekingTo { return t }; let s = CMTimeGetSeconds(av.currentTime()); return s.isFinite ? s : time }
    /// Where a seek is going, until it has landed: the waveform and clock stay there instead of jumping back to the old
    /// place for a moment and then forward again (owner, Dec 8: scrubbing bounced).
    private var seekingTo: Double?
    private var seekGen = 0
    /// The next song, already loaded behind this one: its place in the queue and its id.
    private var pre: (index: Int, id: String, item: AVPlayerItem)?
    private var preTask: Task<Void, Never>?
    private var itemSub: AnyCancellable?
    private var tick: Any?
    /// Follows the real audio at once (owner's rule: pause shows while it plays, play while it does not).
    private var statusObs: NSKeyValueObservation?
    private var interruptObs: NSObjectProtocol?
    private var resetObs: NSObjectProtocol?
    /// The audio session is already active: it is activated once, not on every load or play (an interruption or a
    /// deactivation clears it, so playback after a call activates it again).
    private var sessionActive = false
    /// It was playing when a call (or another app) took the sound: it starts again when that ends.
    private var resumeAfterInterruption = false
    /// A song is being fetched: it shows pause from the tap, whatever the previous song's audio does meanwhile.
    private var fetching = false
    /// Paused while the song was still being fetched (the key, the lock screen, the sleep timer): when it is ready it
    /// waits instead of starting anyway.
    private var holdPlay = false
    /// Songs in a row that could not start: with Repeat all and nothing playable (offline) it stops instead of looping.
    private var failRun = 0
    private var endObs: NSObjectProtocol?
    private var resignObs: NSObjectProtocol?
    /// After a relaunch: the restored song and where it picks up once play is pressed (owner: the queue and the place
    /// are kept). Nothing loads, and the audio session is left alone, until then, so other apps' sound is not stopped.
    private var resumeAt: Double?
    private var resumeId: String?
    private static let resumeKey = "player.resume"
    private var order: [Int] = [] { didSet { refreshPreload() } }
    private var artwork: MPMediaItemArtwork?
    private var artKey: String?

    init() {
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
        av.automaticallyWaitsToMinimizeStalling = true
        tick = av.addPeriodicTimeObserver(forInterval: CMTime(value: 1, timescale: 4), queue: .main) { [weak self] t in
            MainActor.assumeIsolated {
                guard let self else { return }
                if self.seekingTo == nil { self.time = t.seconds.isFinite ? t.seconds : 0 } // only `clock` publishes this
                // the lock screen and Control Center learn the length only from nowPlaying(): it wasn't known yet when
                // the song started, so the panel showed "--:--" and an empty bar (owner)
                var refresh = false
                if let d = self.av.currentItem?.duration.seconds, d.isFinite, d > 0, abs(d - self.duration) > 0.5 { self.duration = d; refresh = true }
                let p = self.av.timeControlStatus != .paused
                if !self.fetching, p != self.playing { refresh = true; self.playing = p }
                if refresh { self.nowPlaying() }
                let w = self.av.timeControlStatus == .waitingToPlayAtSpecifiedRate
                if self.waiting != w { self.waiting = w }
                if let it = self.av.currentItem, it.status == .failed {
                    self.av.pause(); self.playing = false; self.waiting = false
                    if self.error == nil { self.error = "This song could not be played." }
                }
            }
        }
        // the keys follow the audio itself, at once: a pause from the lock screen, headphones, a call or a stall shows
        // play, and the sound starting shows pause (owner's rule)
        statusObs = av.observe(\.timeControlStatus, options: [.new]) { [weak self] _, _ in
            Task { @MainActor in self?.syncPlaying() }
        }
        interruptObs = NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in
            MainActor.assumeIsolated {
                guard let self, let raw = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                      let kind = AVAudioSession.InterruptionType(rawValue: raw) else { return }
                if kind == .began {
                    self.sessionActive = false
                    self.resumeAfterInterruption = self.playing
                    self.playing = false; self.waiting = false; self.nowPlaying()
                } else {
                    let o = AVAudioSession.InterruptionOptions(rawValue: (n.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt) ?? 0)
                    if self.resumeAfterInterruption, o.contains(.shouldResume), self.current != nil {
                        self.activateSession(); self.av.play()
                    }
                    self.resumeAfterInterruption = false
                    self.syncPlaying()
                }
            }
        }
        resetObs = NotificationCenter.default.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated {
                self?.sessionActive = false
                try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default) // the reset drops the category
            }
        }
        endObs = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: nil, queue: .main) { [weak self] n in
            MainActor.assumeIsolated { guard let self, (n.object as? AVPlayerItem) === self.av.currentItem else { return }; self.ended() }
        }
        // the queue player moved on to the song loaded behind: that song is now the one playing
        itemSub = av.publisher(for: \.currentItem).receive(on: DispatchQueue.main).sink { [weak self] item in
            MainActor.assumeIsolated { guard let self, let p = self.pre, let item, item === p.item else { return }; self.adopt(p) }
        }
        // the place is written as the app leaves the screen (each new song writes the queue too)
        resignObs = NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.saveResume() }
        }
        remote()
    }

    // MARK: resume after a relaunch

    /// The queue (songs that can be found again: cloud songs and Store albums), the song and the place.
    func saveResume() {
        var rows: [[String: String]] = []
        var at = -1
        for (i, q) in queue.enumerated() {
            var d: [String: String] = [:]
            if let t = q.trackId { d["t"] = t; if let c = q.colId { d["c"] = c } }
            else if let r = q.release, let f = q.file { d["r"] = r; d["f"] = f }
            else { continue }
            if i == index { at = rows.count }
            rows.append(d)
        }
        // an empty queue (the app opening, before restore) keeps last time's save; Stop clears it
        guard at >= 0 else { if !queue.isEmpty { UserDefaults.standard.removeObject(forKey: Self.resumeKey) }; return }
        let t: Double = resumeAt ?? liveTime
        let d: [String: Any] = ["q": rows, "i": at, "t": t, "s": shuffle, "d": duration]
        UserDefaults.standard.set(d, forKey: Self.resumeKey)
    }
    /// Once the library has loaded: last time's queue and song, paused. Play picks up at the same place.
    func restore(_ lib: Library) async {
        guard queue.isEmpty, let d = UserDefaults.standard.dictionary(forKey: Self.resumeKey),
              let rows = d["q"] as? [[String: String]], let at = d["i"] as? Int else { return }
        var items: [QueueItem] = []
        var idx = -1
        var arts: [String: URL] = [:]
        for (i, r) in rows.enumerated() {
            var it: QueueItem? = nil
            if let tid = r["t"], let t = lib.track(tid) {
                let c: Col? = r["c"].flatMap { lib.col($0) }
                var a: URL? = nil
                if let c {
                    if let known = arts[c.id] { a = known } else {
                        a = await lib.coverURL(c)
                        if let got = a { arts[c.id] = got }
                    }
                }
                it = Offline.item(t, in: c, art: a)
            } else if let rel = r["r"], let f = r["f"], let o = lib.owned.first(where: { $0.release == rel }), let n = o.songs.firstIndex(of: f) {
                it = Offline.item(o, file: f, n: n)
            }
            guard let q = it else { continue }
            if i == at { idx = items.count }
            items.append(q)
        }
        // something was played meanwhile, or last time's song is gone: nothing to bring back
        guard queue.isEmpty, idx >= 0 else { return }
        queue = items
        shuffle = d["s"] as? Bool ?? false
        makeOrder(start: idx)
        index = idx
        playing = false
        peaks = Self.peakCache[items[idx].waveKey] ?? Self.standIn(items[idx].id)
        let t: Double = d["t"] as? Double ?? 0
        resumeId = items[idx].id
        resumeAt = t > 1 ? t : nil
        // the island's waveform needs the song's length before it is loaded, or it draws nothing (owner: empty waveform)
        var len: Double = d["d"] as? Double ?? 0
        if len <= 0, at < rows.count, let tid = rows[at]["t"], let tr = lib.track(tid) { len = tr.dur }
        duration = max(0, len)
        objectWillChange.send(); time = len > 0 ? min(t, len) : t
        // Control Center shows the paused song and its cover again after a relaunch, not just "Music Player" (owner, Dec 12)
        nowPlaying(); loadArt(items[idx])
        let key = items[idx].waveKey, id = items[idx].id
        if Self.peakCache[key] == nil, let got = await Self.readStoredPeaks(key) {
            Self.peakCache[key] = got
            if current?.id == id { peaks = got }
        }
    }

    // MARK: queue

    func play(_ items: [QueueItem], at i: Int = 0, shuffled: Bool = false) {
        guard !items.isEmpty else { return } // nothing to play: the queue playing stays as it is
        if Hub.shared.routePlay(items, at: i, shuffled: shuffled) { return } // another device is the one playing: it plays there (Compass Connect)
        queue = items; shuffle = shuffled; makeOrder(start: i); failRun = 0 // a new queue: earlier failures do not count
        load(shuffled ? order.first ?? i : i)
    }
    // with shuffle on, the order is changed in place: making it again reshuffled the whole queue
    func addToQueue(_ items: [QueueItem]) {
        if queue.isEmpty { play(items); return }
        let start = queue.count
        queue.append(contentsOf: items)
        if shuffle { order += Array(start..<queue.count) } else { makeOrder(start: index) }
    }
    func playNext(_ items: [QueueItem]) {
        if queue.isEmpty { play(items); return }
        let at = index + 1, k = items.count
        queue.insert(contentsOf: items, at: at)
        if shuffle {
            var o = order.map { $0 >= at ? $0 + k : $0 }
            let after = o.firstIndex(of: index).map { $0 + 1 } ?? 0
            o.insert(contentsOf: Array(at..<at + k), at: after)
            order = o
        } else { makeOrder(start: index) }
    }
    /// The queue's places in the order they play (the Queue sheet lists them so).
    var playOrder: [Int] { order }

    /// Plays the song at `i` in the current queue, keeping the queue, its order and shuffle (the Queue sheet).
    func jump(to i: Int) {
        guard queue.indices.contains(i) else { return }
        failRun = 0
        load(i)
    }

    /// Shuffle on or off from the Music Player: the song playing stays, the rest is reshuffled (or put back in order).
    func toggleShuffle() { shuffle.toggle(); if index >= 0 { makeOrder(start: index) } }
    /// Off, then the whole queue, then this song.
    func cycleRepeat() { repeatMode = repeatMode == .off ? .all : repeatMode == .all ? .one : .off }
    /// Takes a song out of the queue (the Queue sheet). The song playing cannot be taken out.
    func remove(at i: Int) {
        guard queue.indices.contains(i), i != index else { return }
        queue.remove(at: i); if i < index { index -= 1 }
        if shuffle { order = order.filter { $0 != i }.map { $0 > i ? $0 - 1 : $0 } } else { makeOrder(start: index) }
    }
    /// Moves songs in the queue (the Queue sheet's drag handles); the song playing keeps playing.
    /// The offsets are places in playOrder: with shuffle on, only the order they play in changes.
    func move(from: IndexSet, to: Int) {
        if shuffle { objectWillChange.send(); var o = order; o.move(fromOffsets: from, toOffset: to); order = o; return } // order is not published
        let playingId = current.map { _ in index }
        var ids = Array(queue.indices); ids.move(fromOffsets: from, toOffset: to)
        queue = ids.map { queue[$0] }
        if let pi = playingId, let n = ids.firstIndex(of: pi) { index = n }
        makeOrder(start: index)
    }
    /// Clears everything after the song playing.
    func clearUpNext() {
        guard queue.indices.contains(index) else { return }
        if shuffle, let pos = order.firstIndex(of: index) {
            // shuffled: what comes after it in the order it plays, as the Queue sheet lists it
            let keep = Array(order[...pos])
            queue = keep.map { queue[$0] }; index = pos; order = Array(keep.indices)
            return
        }
        queue = Array(queue[...index]); makeOrder(start: index)
    }

    private func makeOrder(start: Int) {
        order = Array(queue.indices)
        if shuffle { order.removeAll { $0 == start }; order.shuffle(); order.insert(start, at: 0) }
    }

    func toggle() {
        if Hub.shared.drive(.toggle) { return }
        if current == nil { return }
        // the song restored after a relaunch (or one that failed to load): play loads it now
        if av.currentItem == nil, !fetching { load(index); return }
        // still being fetched: the key only says whether it starts when ready (there is no audio to play or pause yet)
        if fetching { holdPlay = playing; if holdPlay { av.pause() }; playing = !holdPlay; nowPlaying(); return } // follows what the key shows; the player is held too (the lock screen may have started it)
        if av.timeControlStatus == .paused { activateSession(); av.play() } else { av.pause() }
        playing = av.timeControlStatus != .paused; nowPlaying()
        settleCheck()
    }
    /// The keys from the audio's own state (not while a song is still being fetched: it shows pause from the tap).
    private func syncPlaying() {
        guard av.currentItem != nil, !fetching else { return }
        let st = av.timeControlStatus, p = st != .paused, w = st == .waitingToPlayAtSpecifiedRate
        if p != playing { playing = p; nowPlaying() }
        if w != waiting { waiting = w }
    }
    /// Asked to play but no sound came (during a call iOS refuses it): the key goes back to play instead of showing
    /// pause over silence.
    private func settleCheck() {
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(1.2))
            if playing, av.timeControlStatus == .paused { playing = false; waiting = false; nowPlaying() }
        }
    }
    func pause() { if fetching { holdPlay = true }; av.pause(); playing = false; nowPlaying() }
    /// The song restored after a relaunch: where it was, once the item can take a seek (an item not yet ready can throw).
    private func seekWhenReady(_ pi: AVPlayerItem, to s: Double) {
        objectWillChange.send(); seekingTo = s; time = s
        Task { @MainActor [weak self] in
            var n = 0
            while pi.status == .unknown, n < 100 { try? await Task.sleep(for: .milliseconds(100)); n += 1 }
            guard let self else { return }
            if self.av.currentItem === pi, pi.status == .readyToPlay { self.seek(s) } else if self.seekingTo == s { self.seekingTo = nil }
        }
    }
    /// Play from the lock screen, Control Center or headphones.
    private func remotePlay() {
        if current != nil, av.currentItem == nil, !fetching { load(index); return }
        holdPlay = false; activateSession(); av.play(); playing = true; nowPlaying(); settleCheck()
    }
    /// Pauses after this many minutes; nil turns the sleep timer off.
    func sleep(after minutes: Double?) {
        sleepTask?.cancel(); sleepTask = nil; sleepAt = nil; sleepAtEnd = false
        guard let m = minutes, m > 0 else { return }
        sleepAt = Date().addingTimeInterval(m * 60)
        sleepTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(m * 60))
            guard !Task.isCancelled, let self else { return }
            self.sleepAt = nil; self.sleepTask = nil; self.pause()
        }
    }
    /// Pauses when the song playing ends.
    func sleepAtSongEnd() { sleep(after: nil); sleepAtEnd = true }
    /// Everything stops and the queue empties: the mini player goes away (owner: hold the island for ten seconds).
    func stopAll() {
        dropPreload(); av.pause(); av.removeAllItems(); sleep(after: nil)
        queue = []; order = []; index = -1; resumeAt = nil; resumeId = nil
        UserDefaults.standard.removeObject(forKey: Self.resumeKey)
        playing = false; waiting = false; fetching = false; time = 0; seekingTo = nil; duration = 0; peaks = []; artwork = nil; artKey = nil; error = nil
        nowPlaying()
        sessionActive = false
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
    /// Activates the audio session only when it is not active already.
    private func activateSession() {
        if sessionActive { return }
        do { try AVAudioSession.sharedInstance().setActive(true); sessionActive = true } catch {}
    }
    func seek(_ s: Double) {
        if Hub.shared.drive(.seek(s)) { return }
        // the restored song before play: the place it will start from
        if av.currentItem == nil, resumeId != nil, resumeId == current?.id { objectWillChange.send(); resumeAt = s; time = s; return }
        seekGen += 1; let gen = seekGen; seekingTo = s
        // a few hundredths either way: an exact seek in a streamed file waits for a full decode and stutters
        let tol = CMTime(value: 1, timescale: 20)
        av.seek(to: CMTime(seconds: s, preferredTimescale: 600), toleranceBefore: tol, toleranceAfter: tol) { [weak self] _ in
            Task { @MainActor [weak self] in guard let self, self.seekGen == gen else { return }; self.seekingTo = nil }
        }
        objectWillChange.send(); time = s; nowPlaying()
        Hub.shared.push(claim: false)
    }

    /// The next key (and a song that ended): a fresh start, so earlier failures do not count.
    func next() { failRun = 0; advance() }
    /// On to the next song; a song that failed to start comes here directly, so its failure keeps counting.
    private func advance() {
        if Hub.shared.drive(.next) { return }
        guard !queue.isEmpty else { return }
        let p = order.firstIndex(of: index) ?? 0
        if p + 1 < order.count { load(order[p + 1]) } else if repeatMode == .all { makeOrder(start: order.first ?? 0); load(order[0]) } else { pause(); seek(0) }
    }
    /// The songs either side of this one, in the order they play (the Music Player's cover swipe shows their covers).
    var nextItem: QueueItem? {
        guard let p = order.firstIndex(of: index), p + 1 < order.count, queue.indices.contains(order[p + 1]) else { return nil }
        return queue[order[p + 1]]
    }
    var previousItem: QueueItem? {
        guard let p = order.firstIndex(of: index), p > 0, queue.indices.contains(order[p - 1]) else { return nil }
        return queue[order[p - 1]]
    }
    /// restart: past 3 seconds the first press starts the song again (the previous key); a swipe always goes back.
    func previous(restart: Bool = true) {
        if Hub.shared.drive(.prev) { return }
        failRun = 0
        if restart && time > 3 { seek(0); return }
        let p = order.firstIndex(of: index) ?? 0
        if p > 0 { load(order[p - 1]) } else { seek(0) }
    }
    /// Gets the next song's link (and cover) ready while this one plays, so it starts at once.
    /// Songs made ready while their page is open (as Spotify does): the link is fetched and the file's opening read, so
    /// a tap starts at once. Kept ten minutes; a song is taken out when it plays.
    /// A streamed song also gets its first 15 seconds buffered (owner, Dec 12): an item held by a silent player that is
    /// never played, handed to the real player when the song starts.
    private var warmed: [String: (url: URL, asset: AVURLAsset, at: Date, item: AVPlayerItem?, holder: AVPlayer?)] = [:]
    func warm(_ items: [QueueItem], first: Int = 6) {
        warmed = warmed.filter { Date().timeIntervalSince($0.value.at) < 600 }
        for it in items.prefix(first) where warmed[it.id] == nil && current?.id != it.id {
            Task {
                guard let url = try? await it.resolve() else { return }
                let a = Self.asset(url, ext: it.ext)
                _ = try? await a.load(.isPlayable)
                var item: AVPlayerItem?, holder: AVPlayer?
                if !url.isFileURL {
                    let pi = AVPlayerItem(asset: a); pi.preferredForwardBufferDuration = 15
                    let h = AVPlayer(playerItem: pi); h.isMuted = true
                    item = pi; holder = h
                }
                self.warmed[it.id] = (url, a, Date(), item, holder)
                // the newest dozen keep their buffer; older ones keep only the link
                let held = self.warmed.filter { $0.value.holder != nil }.sorted { $0.value.at > $1.value.at }
                for (k, v) in held.dropFirst(12) { v.holder?.replaceCurrentItem(with: nil); self.warmed[k] = (v.url, v.asset, v.at, nil, nil) }
            }
        }
        primeWaves(items)
    }

    /// Every song on the page gets its waveform in memory before it plays (owner, Dec 12: "a few moments when the waveform
    /// isn't loaded"): the kept one read from the phone, else made from the file once (a streamed song is downloaded one at
    /// a time, only while the song playing has a reserve) and kept on the phone for next time.
    private var waveJobs: Set<String> = []
    private func primeWaves(_ items: [QueueItem]) {
        let todo = items.filter { Self.peakCache[$0.waveKey] == nil && !waveJobs.contains($0.waveKey) }
        guard !todo.isEmpty else { return }
        for it in todo { waveJobs.insert(it.waveKey) }
        Task {
            var missing: [QueueItem] = []
            for it in todo {
                if let p = await Self.readStoredPeaks(it.waveKey) {
                    Self.peakCache[it.waveKey] = p; waveJobs.remove(it.waveKey)
                    if current?.id == it.id { peaks = p }
                } else { missing.append(it) }
            }
            for it in missing {
                defer { waveJobs.remove(it.waveKey) }
                guard Self.peakCache[it.waveKey] == nil, let url = try? await it.resolve() else { continue }
                if !url.isFileURL {
                    // the song playing keeps the bandwidth first
                    while playing, let ci = av.currentItem, Self.bufferedAhead(ci) < 20, !Self.fullyBuffered(ci) { try? await Task.sleep(for: .seconds(1)) }
                }
                guard Self.peakCache[it.waveKey] == nil else { continue }
                let key: String = it.waveKey, id: String = it.id
                await Task.detached(priority: .utility) { await self.makePeaks(url, key: key, for: id) }.value
            }
        }
    }

    private func warmNext() {
        let p = order.firstIndex(of: index) ?? 0
        guard p + 1 < order.count, queue.indices.contains(order[p + 1]) else { return }
        let nx = queue[order[p + 1]]
        Task { _ = try? await nx.resolve() }
        if let a = nx.art { Task { _ = await CoverCache.shared.fetch(a, key: CoverCache.key(a)) } }
    }
    private func ended() {
        if sleepAtEnd { pause(); seek(0); sleepAtEnd = false; return } // the sleep timer: nothing was loaded behind it
        if repeatMode == .one { seek(0); av.play() }
        else if pre == nil { next() } // with the next song loaded behind, the queue player has already gone on to it
    }

    // MARK: gapless

    /// The song that plays after this one, by the queue's order and repeat.
    private var upcoming: Int? {
        // the sleep timer stops at the end of this song: nothing waits behind it, so the queue player does not go on
        guard repeatMode != .one, !sleepAtEnd, index >= 0, let p = order.firstIndex(of: index) else { return nil }
        if p + 1 < order.count { return order[p + 1] }
        return repeatMode == .all && !shuffle && !order.isEmpty ? order[0] : nil
    }
    private func dropPreload() {
        preTask?.cancel(); preTask = nil
        if let p = pre { av.remove(p.item) }
        pre = nil; av.actionAtItemEnd = .pause
    }
    /// Loads the next song behind the one playing (again when the queue, its order or repeat changed).
    private func refreshPreload() {
        guard av.currentItem != nil, !fetching else { return }
        let want = upcoming.flatMap { queue.indices.contains($0) ? ($0, queue[$0].id) : nil }
        if let p = pre, let w = want, p.index == w.0, p.id == w.1 { return }
        dropPreload()
        guard let (i, id) = want else { return }
        let it = queue[i]
        preTask = Task {
            guard let url = try? await it.resolve(), !Task.isCancelled, self.upcoming == i, self.queue.indices.contains(i), self.queue[i].id == id,
                  let cur = self.av.currentItem else { return }
            let item = AVPlayerItem(asset: Self.asset(url, ext: it.ext)); item.preferredForwardBufferDuration = 10 // the next song: enough for gapless, not a rival to the stream
            self.av.insert(item, after: cur)
            self.pre = (i, id, item); self.av.actionAtItemEnd = .advance
        }
    }
    /// The song loaded behind is playing now: everything else follows it, as when a song is loaded.
    private func adopt(_ p: (index: Int, id: String, item: AVPlayerItem)) {
        pre = nil; preTask = nil; av.actionAtItemEnd = .pause
        guard queue.indices.contains(p.index) else { return }
        let it = queue[p.index]
        index = p.index; time = 0; duration = 0; error = nil
        saveResume()
        // it is the song playing now, no longer the light one behind: the same 30 s reserve as a loaded song (its
        // streamed waveform also waits for 25 s ahead, which a 10 s reserve never reaches)
        p.item.preferredForwardBufferDuration = 30
        peaks = Self.peakCache[it.waveKey] ?? Self.standIn(it.id)
        if it.art.map(CoverCache.key) != artKey { artwork = nil; artKey = nil }
        nowPlaying(); loadArt(it); warmNext(); refreshPreload()
        // the real waveform, as load() makes it (stored one read off the main thread, a streamed one once buffered)
        if let u = (p.item.asset as? AVURLAsset)?.url { loadPeaks(it, url: u, item: p.item) }
        else if Self.peakCache[it.waveKey] == nil { loadStoredPeaks(it.waveKey, for: it.id) }
    }

    private func load(_ i: Int) {
        guard queue.indices.contains(i) else { return }
        // playing from the tap, while the link loads: keys turn to pause at once (owner: the play key stayed "static")
        let it = queue[i]
        let from: Double? = resumeId == it.id ? resumeAt : nil
        if resumeId != it.id { resumeAt = nil; resumeId = nil }
        // until its own waveform is known: a quiet stand-in drawn from the song's id, never a flat line (as the desktop)
        index = i; time = 0; seekingTo = nil; duration = 0; peaks = Self.peakCache[it.waveKey] ?? Self.standIn(it.id); if it.art.map(CoverCache.key) != artKey { artwork = nil; artKey = nil }; playing = true; fetching = true; holdPlay = false
        av.pause() // the last song stops now: it kept playing under the new title while the new one loaded (tester, Dec 8)
        // and leaves the player: its time showed under the new title on the clock and the lock screen while the link loaded
        dropPreload(); av.removeAllItems(); nowPlaying(); saveResume()
        Task {
            do {
                let w = warmed.removeValue(forKey: it.id).flatMap { Date().timeIntervalSince($0.at) < 600 ? $0 : nil }
                let url: URL
                if let w { url = w.url } else { url = try await it.resolve() }
                guard current?.id == it.id else { return }
                fetching = false
                // an active playback session is what puts the song on the lock screen and in the Dynamic Island (owner)
                try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
                activateSession()
                // a warmed song: its item with the first seconds already buffered, taken from the silent player that held it
                if w?.item != nil { w?.holder?.replaceCurrentItem(with: nil) }
                let pi = w?.item ?? AVPlayerItem(asset: w?.asset ?? Self.asset(url, ext: it.ext)); pi.preferredForwardBufferDuration = 30 // a longer reserve ahead, so a slow moment in the stream does not stall
                av.automaticallyWaitsToMinimizeStalling = true
                dropPreload(); av.removeAllItems(); av.insert(pi, after: nil); av.volume = volume; error = nil; failRun = 0
                if from != nil { resumeAt = nil; resumeId = nil }
                if let from { seekWhenReady(pi, to: from) }
                if holdPlay { holdPlay = false; av.pause(); playing = false } else { av.play(); playing = true; settleCheck() } // paused while it loaded: it waits, ready
                nowPlaying(); loadArt(it); warmNext(); refreshPreload()
                loadPeaks(it, url: url, item: pi)
            } catch {
                guard current?.id == it.id else { return }
                fetching = false; self.error = error.localizedDescription; failRun += 1
                // paused while it loaded: it does not go on to start the next song either
                // two songs in a row that cannot load: it stops and says why, instead of racing through the album (owner, Dec 10)
                if !holdPlay, queue.count > 1, failRun < min(2, queue.count) { advance() } else { holdPlay = false; failRun = 0; dropPreload(); av.removeAllItems(); playing = false; nowPlaying() } // never the old song under this title
            }
        }
    }

    /// The song's real waveform: kept on the phone (read off the main thread), else made from its file. Both the
    /// loaded song and one that starts gaplessly come here.
    private func loadPeaks(_ it: QueueItem, url: URL, item pi: AVPlayerItem) {
        let id = it.id, key = it.waveKey
        if let p = Self.peakCache[key] { if current?.id == id { peaks = p }; return }
        Task {
            // the waveform reads the file, so only a song already on the phone: downloading a streamed song a second
            // time for it took the bandwidth the song itself needed, and playback stalled (owner)
            let stored: [Float]? = await Self.readStoredPeaks(key)
            guard self.current?.id == id else { return }
            if let p = stored { self.peaks = p; Self.peakCache[key] = p; return }
            if url.isFileURL { Task.detached(priority: .userInitiated) { await self.makePeaks(url, key: key, for: id) }; return }
            // a streamed song gets its waveform too (owner: "fix wave form it's flat"). The second download waits so
            // the song keeps the bandwidth first: until 25 s ahead of the playhead are buffered, or the whole song.
            // The waveform is then kept on the phone.
            while true {
                try? await Task.sleep(for: .milliseconds(500))
                guard self.current?.id == id else { return }
                // near the end (a seek into the last 25 s) there is less than 25 s left to buffer
                let left: Double = pi.duration.seconds - pi.currentTime().seconds
                let need: Double = left.isFinite ? min(25, left - 0.5) : 25
                if Self.bufferedAhead(pi) >= need { break }
                if Self.fullyBuffered(pi) { break }
            }
            guard self.current?.id == id else { return }
            Task.detached(priority: .utility) { await self.makePeaks(url, key: key, for: id) }
        }
    }

    /// Seconds buffered ahead of the playhead (the end of the loaded range it is in, minus where it is).
    private static func bufferedAhead(_ item: AVPlayerItem) -> Double {
        let now: Double = item.currentTime().seconds
        guard now.isFinite else { return 0 }
        var ahead: Double = 0
        for v in item.loadedTimeRanges {
            let r = v.timeRangeValue
            let start: Double = r.start.seconds
            let end: Double = start + r.duration.seconds
            if start <= now + 0.5, end > now, end - now > ahead { ahead = end - now }
        }
        return ahead
    }
    /// The item's loaded ranges cover the whole song.
    private static func fullyBuffered(_ item: AVPlayerItem) -> Bool {
        let d = item.duration.seconds
        guard d.isFinite, d > 0 else { return false }
        for v in item.loadedTimeRanges {
            let r = v.timeRangeValue
            let start: Double = r.start.seconds
            let end: Double = start + r.duration.seconds
            if start <= 0.5, end >= d - 0.5 { return true }
        }
        return false
    }

    /// The server's links carry no file extension, and the type it sends is the one saved with the upload (often none,
    /// sent as audio/mpeg, or application/octet-stream). AVPlayer then cannot read a WAV, M4A or FLAC and sits at 0:00
    /// (owner). The file name is inside the signed link, so the real type is given to AVPlayer from its extension.
    static func asset(_ url: URL, ext: String? = nil) -> AVURLAsset {
        guard !url.isFileURL, let m = mime(url, ext: ext) else { return AVURLAsset(url: url) }
        return AVURLAsset(url: url, options: ["AVURLAssetOverrideMIMETypeKey": m])
    }
    /// The file extension of the file a server link stands for (its name is inside the signed link).
    nonisolated static func linkExt(_ url: URL) -> String? {
        guard url.path.contains("/v1/s/"), let tok = url.path.components(separatedBy: "/v1/s/").last, let body = tok.split(separator: ".").first else { return nil }
        var b = body.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while b.count % 4 != 0 { b += "=" }
        guard let d = Data(base64Encoded: b), let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any], let n = j["n"] as? String else { return nil }
        let e = (n as NSString).pathExtension.lowercased()
        return e.isEmpty ? nil : e
    }
    static func mime(_ url: URL, ext known: String? = nil) -> String? {
        var ext = url.pathExtension.lowercased()
        if url.path.contains("/v1/s/"), let tok = url.path.components(separatedBy: "/v1/s/").last, let body = tok.split(separator: ".").first {
            var b = body.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
            while b.count % 4 != 0 { b += "=" }
            if let d = Data(base64Encoded: b), let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any], let n = j["n"] as? String {
                ext = (n as NSString).pathExtension.lowercased()
                // a bare key: the streaming copy (s:<key>) is always an MP3; the song's own file has the library's extension
                if ext.isEmpty { ext = n.hasPrefix("files/s:") ? "mp3" : (known ?? "").lowercased() }
            }
        }
        switch ext {
        case "mp3": return "audio/mpeg"
        case "m4a", "aac", "alac", "m4b": return "audio/mp4"
        case "wav", "wave": return "audio/wav"
        case "aif", "aiff", "aifc": return "audio/aiff"
        case "flac": return "audio/flac"
        case "caf": return "audio/x-caf"
        case "mp4", "m4v": return "video/mp4"
        case "mov": return "video/quicktime"
        default: return nil
        }
    }

    // MARK: waveform (the mini player's and the Music Player's scrubber)

    nonisolated private func makePeaks(_ url: URL, key: String, for id: String) async {
        var local = url
        if !url.isFileURL {
            guard let (tmp, _) = try? await URLSession.shared.download(from: url) else { return }
            let ext = Self.linkExt(url) ?? (url.pathExtension.isEmpty ? "mp3" : url.pathExtension)
            let dst = FileManager.default.temporaryDirectory.appendingPathComponent("peaks-" + UUID().uuidString + "." + ext)
            try? FileManager.default.moveItem(at: tmp, to: dst); local = dst
        }
        let p = Waveform.peaks(of: local, count: 1600) // fine enough for the island's zoomed waveform (owner: more detail)
        if !url.isFileURL { try? FileManager.default.removeItem(at: local) }
        if !p.isEmpty { Self.storePeaks(p, key) }
        await MainActor.run { if !p.isEmpty { Self.peakCache[key] = p }; if self.current?.id == id { self.peaks = p } }
    }
    /// A quiet waveform made from the song's id (the same every time), shown until the real one is ready.
    static func standIn(_ id: String) -> [Float] {
        var h: UInt64 = 0xcbf29ce484222325
        for b in id.utf8 { h = (h ^ UInt64(b)) &* 0x100000001b3 }
        var out: [Float] = [], prev: Float = 0.4
        for _ in 0..<160 {
            h = h &* 6364136223846793005 &+ 1442695040888963407
            let r = Float((h >> 33) % 1000) / 1000
            prev = prev * 0.55 + (0.22 + r * 0.36) * 0.45
            out.append(prev)
        }
        return out
    }
    /// Waveforms already made this session, so a song played again shows its waveform at once.
    private static var peakCache: [String: [Float]] = [:]
    /// Waveforms are kept on the phone (Caches), so a song played before shows its waveform at once after a relaunch.
    /// The folder is made once (playerPeakDir below).
    nonisolated private static var peakDir: URL { playerPeakDir }
    /// The stored waveform, read off the main thread.
    private static func readStoredPeaks(_ id: String) async -> [Float]? {
        let t = Task.detached(priority: .userInitiated) { () -> [Float]? in Player.storedPeaks(id) }
        return await t.value
    }
    /// A song that came in behind: its stored waveform replaces the stand-in when read.
    private func loadStoredPeaks(_ key: String, for id: String) {
        Task {
            guard let p = await Self.readStoredPeaks(key) else { return }
            Self.peakCache[key] = p
            if self.current?.id == id { self.peaks = p }
        }
    }
    nonisolated private static func peakFile(_ id: String) -> URL {
        peakDir.appendingPathComponent((id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? String(id.hashValue)) + "-1600").appendingPathExtension("bin")
    }
    nonisolated private static func storePeaks(_ p: [Float], _ id: String) {
        let d = p.withUnsafeBufferPointer { Data(buffer: $0) }
        try? d.write(to: peakFile(id), options: .atomic)
    }
    nonisolated private static func storedPeaks(_ id: String) -> [Float]? {
        guard let d = try? Data(contentsOf: peakFile(id)), d.count >= 4 * 16, d.count % 4 == 0 else { return nil }
        return d.withUnsafeBytes { Array($0.bindMemory(to: Float.self)) }
    }

    // MARK: lock screen and remote

    private func loadArt(_ it: QueueItem) {
        guard let u = it.art else { return }
        let k = CoverCache.key(u)
        // the same cover as the song before (same project): keep it, nothing is loaded again (owner)
        if k == artKey, artwork != nil { return }
        // from memory, then this iPhone, and from the server only the first time (owner: no reload per song)
        if let img = CoverCache.shared.memory(k) { artKey = k; artwork = MPMediaItemArtwork(boundsSize: img.size) { _ in img }; nowPlaying(); return }
        Task {
            var img = await CoverCache.shared.disk(k)
            if img == nil { img = await CoverCache.shared.fetch(u, key: k) }
            guard let img, current?.id == it.id else { return }
            artKey = k; artwork = MPMediaItemArtwork(boundsSize: img.size) { _ in img }; nowPlaying()
        }
    }
    private func nowPlaying() {
        guard let it = current else { MPNowPlayingInfoCenter.default().nowPlayingInfo = nil; return }
        var d: [String: Any] = [MPMediaItemPropertyTitle: it.title, MPMediaItemPropertyArtist: it.artist, MPMediaItemPropertyAlbumTitle: it.album,
                                // rate 0 while loading or buffering: the lock screen's clock would run on over silence
                                MPNowPlayingInfoPropertyElapsedPlaybackTime: liveTime, MPNowPlayingInfoPropertyPlaybackRate: playing && !waiting && !fetching ? 1.0 : 0.0]
        if duration > 0 { d[MPMediaItemPropertyPlaybackDuration] = duration }
        if let artwork { d[MPMediaItemPropertyArtwork] = artwork }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = d
    }
    private func remote() {
        let c = MPRemoteCommandCenter.shared()
        c.playCommand.addTarget { [weak self] _ in MainActor.assumeIsolated { self?.remotePlay() }; return .success }
        c.pauseCommand.addTarget { [weak self] _ in MainActor.assumeIsolated { self?.pause() }; return .success }
        c.togglePlayPauseCommand.addTarget { [weak self] _ in MainActor.assumeIsolated { self?.toggle() }; return .success }
        c.nextTrackCommand.addTarget { [weak self] _ in MainActor.assumeIsolated { self?.next() }; return .success }
        c.previousTrackCommand.addTarget { [weak self] _ in MainActor.assumeIsolated { self?.previous() }; return .success }
        c.changePlaybackPositionCommand.addTarget { [weak self] e in
            if let e = e as? MPChangePlaybackPositionCommandEvent { MainActor.assumeIsolated { self?.seek(e.positionTime) } }; return .success }
    }
}

/// The folder the waveforms are kept in, made once.
private let playerPeakDir: URL = {
    let d = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("peaks", isDirectory: true)
    try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
    return d
}()

/// Peak levels of an audio file (for the waveform strips).
enum Waveform {
    static func peaks(of url: URL, count: Int) -> [Float] {
        guard let f = try? AVAudioFile(forReading: url), f.length > 0,
              let buf = AVAudioPCMBuffer(pcmFormat: f.processingFormat, frameCapacity: 65536) else { return [] }
        let per = max(1, Int(f.length) / count); var out: [Float] = []; var cur: Float = 0; var n = 0
        while f.framePosition < f.length {
            do { try f.read(into: buf) } catch { break }
            guard let ch = buf.floatChannelData else { break }
            for i in 0..<Int(buf.frameLength) {
                cur = max(cur, abs(ch[0][i])); n += 1
                if n >= per { out.append(cur); cur = 0; n = 0 }
            }
        }
        if n > 0 { out.append(cur) }
        let m = out.max() ?? 1
        return m > 0 ? out.map { $0 / m } : out
    }
}

/// The player's place in the song, published on its own (4 times a second while playing): only the views that show the
/// time watch it, so the tick never redraws a whole screen.
@MainActor final class PlayClock: ObservableObject {
    @Published var time: Double = 0
}
