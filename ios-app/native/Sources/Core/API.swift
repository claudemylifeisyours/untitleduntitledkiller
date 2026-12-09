import Foundation

/// The Compass server. Every call carries the account's Firebase ID token.
enum API {
    struct Failure: LocalizedError { var message: String; var status: Int; var errorDescription: String? { message } }

    static func url(_ path: String) -> URL { URL(string: path, relativeTo: Config.api)!.absoluteURL }

    /// GET (body nil) or POST/PUT JSON; decodes the answer as T.
    static func call<T: Decodable>(_ path: String, method: String? = nil, body: Any? = nil, as: T.Type = T.self) async throws -> T {
        let data = try await raw(path, method: method, body: body)
        do { return try JSONDecoder().decode(T.self, from: data) }
        catch { throw Failure(message: "The Compass server sent something this app cannot read", status: 0) }
    }

    static func json(_ path: String, method: String? = nil, body: Any? = nil) async throws -> [String: Any] {
        let data = try await raw(path, method: method, body: body)
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    }

    static func raw(_ path: String, method: String? = nil, body: Any? = nil, contentType: String = "application/json", bytes: Data? = nil) async throws -> Data {
        var req = URLRequest(url: url(path))
        req.httpMethod = method ?? (body == nil && bytes == nil ? "GET" : "POST")
        req.timeoutInterval = 60
        let (signedIn, guest) = await MainActor.run { (Auth.shared.user != nil, Auth.shared.guest) }
        // Without an account nothing goes to the Compass server (owner: no cloud features at all).
        if guest && !signedIn { throw Failure(message: "Sign in to use this.", status: 401) }
        if signedIn { req.setValue("Bearer " + (try await Auth.shared.token()), forHTTPHeaderField: "Authorization") }
        if let bytes { req.setValue(contentType, forHTTPHeaderField: "Content-Type"); req.httpBody = bytes }
        else if let body { req.setValue("application/json", forHTTPHeaderField: "Content-Type"); req.httpBody = try JSONSerialization.data(withJSONObject: body) }
        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            let j = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
            throw Failure(message: (j?["error"] as? String) ?? "The Compass server answered \(code)", status: code)
        }
        return data
    }

    /// Uploads a file to the person's cloud (PUT /v1/cloud/file/<key>). Big files go up in parts.
    /// Without an account the file is copied onto this iPhone instead (LocalFiles), under the same key.
    static func upload(key: String, file: URL, type: String) async throws {
        if await MainActor.run(body: { Auth.shared.guest }) { try LocalFiles.put(key: key, file: file); return }
        let size = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int) ?? 0
        let enc = key.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed.subtracting(CharacterSet(charactersIn: ":"))) ?? key
        if size < 90 * 1_048_576 {
            _ = try await raw("/v1/cloud/file/" + enc, method: "PUT", contentType: type, bytes: try Data(contentsOf: file))
            return
        }
        // multipart: start, parts of 50 MB, done
        let start = try await json("/v1/cloud/mpu", body: ["key": key, "type": type, "size": size])
        guard let id = start["id"] as? String else { throw Failure(message: "The upload could not start", status: 0) }
        let qid = id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? id
        do {
            let h = try FileHandle(forReadingFrom: file); defer { try? h.close() }
            var parts: [[String: Any]] = []; var n = 1
            while let chunk = try h.read(upToCount: 50 * 1_048_576), !chunk.isEmpty {
                let d = try await raw("/v1/cloud/mpu/\(n)?key=\(enc)&id=\(qid)", method: "PUT", contentType: "application/octet-stream", bytes: chunk)
                let pj = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] ?? [:]
                parts.append(["n": n, "etag": pj["etag"] as? String ?? ""]); n += 1
            }
            _ = try await json("/v1/cloud/mpu/done", body: ["key": key, "id": id, "parts": parts])
        } catch {
            _ = try? await json("/v1/cloud/mpu/abort", body: ["key": key, "id": id]); throw error
        }
    }
}

/// Changes to the cloud library go to the server as edits (POST /v1/cloud/edits); the desktop applies them to its library,
/// and the phone applies them to its own copy right away. Without an account they are applied on this iPhone only. Ids are made here, like the desktop's.
enum Edits {
    static func newId(_ n: Int = 12) -> String {
        let a = Array("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")
        return String((0..<n).map { _ in a.randomElement()! })
    }
    static func send(_ ops: [[String: Any]]) async throws {
        let withIds = ops.map { o -> [String: Any] in var o = o; if o["id"] == nil { o["id"] = newId(16) }; o["at"] = Int(Date().timeIntervalSince1970 * 1000); return o }
        // Without an account the edits are applied to the library on this iPhone (LocalLibrary), never sent.
        if await MainActor.run(body: { Auth.shared.guest }) {
            let data = try JSONSerialization.data(withJSONObject: withIds)
            await MainActor.run { Library.shared.applyGuest(json: data) }
            return
        }
        // ?device=: the account's other devices are told about the change at once, this phone isn't told about its own
        let dev = await MainActor.run { Hub.shared.deviceId }
        // offline (owner, Dec 8: the app needed the cloud for everything): the change stays on the phone, as made, and
        // goes up when the connection is back; only the server saying no is an error
        let online = await MainActor.run { Net.shared.online }
        if !online { Outbox.add(withIds); return }
        do { _ = try await API.json("/v1/cloud/edits?device=" + dev, body: ["ops": withIds]) }
        catch let f as API.Failure where (400..<500).contains(f.status) { throw f }
        catch where Library.isCancel(error) { throw error }
        catch { Outbox.add(withIds) }
    }
    /// Sends what was changed offline, oldest first. A batch the server refuses is dropped, so one bad change can't
    /// hold the rest back; on no connection everything waits for the next try.
    static func flush() async {
        let dev = await MainActor.run { Hub.shared.deviceId }
        while let batch = Outbox.first() {
            do { _ = try await API.json("/v1/cloud/edits?device=" + dev, body: ["ops": batch]); Outbox.dropFirst() }
            catch let f as API.Failure where (400..<500).contains(f.status) && f.status != 401 { Outbox.dropFirst() }
            catch { return }
        }
    }
}

/// Songs added on this iPhone whose audio is still going up (owner, Dec 9: "it should be instant"): the song shows in
/// its project at once and plays from the phone, and each load lays these over the cloud's library until the upload is
/// done and the change is sent. Kept in memory only: a song whose upload never finished does not linger.
enum Uploading {
    private static let lock = NSLock()
    private static var list: [[String: Any]] = []
    static func add(_ op: [String: Any]) { lock.lock(); defer { lock.unlock() }; list.append(op) }
    static func remove(_ trackId: String) {
        lock.lock(); defer { lock.unlock() }
        list.removeAll { (($0["track"] as? [String: Any])?["id"] as? String) == trackId }
    }
    static var ops: [[String: Any]] { lock.lock(); defer { lock.unlock() }; return list }
}

/// Changes made with no connection, kept on the phone in the order made (KeptDir "outbox"), until Edits.flush sends
/// them. Until then each load lays them over the server's library, so they never vanish.
enum Outbox {
    private static let lock = NSLock()
    private static var file: URL { KeptDir.url("outbox").appendingPathComponent("edits.json") }
    private static func read() -> [[[String: Any]]] { (try? Data(contentsOf: file)).flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [[[String: Any]]] } ?? [] }
    private static func write(_ b: [[[String: Any]]]) {
        if b.isEmpty { try? FileManager.default.removeItem(at: file); return }
        if let d = try? JSONSerialization.data(withJSONObject: b) { try? d.write(to: file, options: .atomic) }
    }
    static func add(_ ops: [[String: Any]]) { lock.lock(); defer { lock.unlock() }; write(read() + [ops]) }
    static func first() -> [[String: Any]]? { lock.lock(); defer { lock.unlock() }; return read().first }
    static func dropFirst() { lock.lock(); defer { lock.unlock() }; write(Array(read().dropFirst())) }
    /// Every waiting change, in order.
    static var ops: [[String: Any]] { lock.lock(); defer { lock.unlock() }; return read().flatMap { $0 } }
}
