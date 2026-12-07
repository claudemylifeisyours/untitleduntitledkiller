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
        _ = try await API.json("/v1/cloud/edits?device=" + dev, body: ["ops": withIds])
    }
}
