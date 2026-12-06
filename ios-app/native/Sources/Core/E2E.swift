import Foundation
import CryptoKit
import CommonCrypto
import Security

/// Compass end-to-end encryption for messages: a byte-for-byte port of shared/e2e.js (the desktop app, the web app and the
/// phone web app all use that file), so a message sealed on any of them opens here and the other way round.
/// WebCrypto on their side, CryptoKit (and CommonCrypto's PBKDF2) here:
///  - keys: P-256 for ECDH and for ECDSA, published as JWK { kty, crv, x, y } (x and y are 32-byte base64url).
///    The account identity has the id "@<uid>"; each install is a device with a random 22-character id, certified by the
///    identity (ECDSA over ctx('device', identity id, device id, 'P-256.x.y' of both keys)).
///  - a message: one random AES-256-GCM key seals it (iv 12 bytes || ciphertext || tag, base64url; the additional data is
///    ctx('msg', chat, id, kind, device, sender key id, n)). For every recipient device (and identity) that key is wrapped
///    with AES-KW under HKDF-SHA-256(ECDH x-coordinate, salt 'compass-e2e-v1:wrap', info ctx('wrap', chat, id, from, to)).
///    The sender device signs ctx('sig', chat, id, device, base64url(SHA-256(ciphertext))) (raw r || s, 64 bytes).
///  - groups: a sender key (a 32-byte seed) gives message n the key HKDF(seed, 'compass-e2e-v1:skey', ctx('skey', chat,
///    device, key id, n)); the seed arrives as a normal wrapped message of kind 'skey'.
///  - the PIN backup of the identity: AES-256-GCM under PBKDF2-SHA-256(PIN || 32-byte server secret, salt, 600 000).
/// ctx(...) is UTF-8 of JSON.stringify(['compass-e2e-v1', ...parts]); `ctx` below writes exactly what JavaScript writes.
enum E2E {
    static let V = "compass-e2e-v1"
    static let pinIterations = 600_000

    struct Failure: LocalizedError {
        var message: String
        init(_ m: String) { message = m }
        var errorDescription: String? { message }
    }

    // MARK: - Bytes

    static func utf8(_ s: String) -> Data { Data(s.utf8) }

    static func b64u(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    static func unb64u(_ s: String) throws -> Data {
        let ok = s.unicodeScalars.allSatisfy { u -> Bool in
            let v = u.value
            return (v >= 65 && v <= 90) || (v >= 97 && v <= 122) || (v >= 48 && v <= 57) || v == 45 || v == 95
        }
        guard ok, s.count % 4 != 1 else { throw Failure("Bad base64url") }
        var t = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        t += String(repeating: "=", count: (4 - t.count % 4) % 4)
        guard let d = Data(base64Encoded: t) else { throw Failure("Bad base64url") }
        return d
    }

    static func randomBytes(_ n: Int) -> Data {
        var b = [UInt8](repeating: 0, count: n)
        if SecRandomCopyBytes(kSecRandomDefault, n, &b) != errSecSuccess {
            // never expected; CryptoKit's generator is the fallback
            return SymmetricKey(size: SymmetricKeySize(bitCount: n * 8)).withUnsafeBytes { Data($0) }
        }
        return Data(b)
    }

    /// A random id (22 characters, base64url) for messages and devices.
    static func newId() -> String { b64u(randomBytes(16)) }

    static func sha256(_ d: Data) -> Data { Data(SHA256.hash(data: d)) }

    // MARK: - ctx: JSON.stringify(['compass-e2e-v1', ...parts]) as UTF-8

    enum Part { case s(String), i(Int), null }
    static func opt(_ s: String?) -> Part { s.map { .s($0) } ?? .null }
    static func opt(_ n: Int?) -> Part { n.map { .i($0) } ?? .null }

    static func ctx(_ parts: Part...) -> Data {
        var out = "[" + jsString(V)
        for p in parts {
            out += ","
            switch p {
            case .s(let s): out += jsString(s)
            case .i(let n): out += String(n)
            case .null: out += "null"
            }
        }
        return utf8(out + "]")
    }

    /// A string as JSON.stringify writes it: only ", \ and control characters are escaped (no \/ and no \u for non-ASCII).
    static func jsString(_ s: String) -> String {
        var o = "\""
        for u in s.unicodeScalars {
            switch u {
            case "\"": o += "\\\""
            case "\\": o += "\\\\"
            case "\u{08}": o += "\\b"
            case "\u{0C}": o += "\\f"
            case "\n": o += "\\n"
            case "\r": o += "\\r"
            case "\t": o += "\\t"
            default:
                if u.value < 0x20 { o += String(format: "\\u%04x", u.value) } else { o.unicodeScalars.append(u) }
            }
        }
        return o + "\""
    }

    // MARK: - Keys

    /// A P-256 key as JWK. `d` only in private key sets (the Keychain copy and the PIN backup).
    struct JWK: Codable, Equatable, Sendable {
        var kty: String = "EC"
        var crv: String = "P-256"
        var x: String
        var y: String
        var d: String? = nil
        var pub: JWK { JWK(kty: kty, crv: crv, x: x, y: y) }
        /// shared/e2e.js canon(): what a device certificate covers.
        var canon: String { "\(crv).\(x).\(y)" }
        var dict: [String: Any] { ["kty": kty, "crv": crv, "x": x, "y": y] }
    }

    /// Public key set as the server stores and hands it out: { id, ecdh, sign } (devices also carry cert and revoked).
    struct PubKeys: Codable, Equatable, Sendable {
        var id: String
        var ecdh: JWK
        var sign: JWK
        var cert: String? = nil
        var revoked: Double? = nil
        /// The same keys (shared/e2e.js wmSame).
        func same(_ o: PubKeys?) -> Bool {
            guard let o else { return false }
            return sign.x == o.sign.x && sign.y == o.sign.y && ecdh.x == o.ecdh.x && ecdh.y == o.ecdh.y
        }
    }

    /// Private key set as JSON (exportKeys / importKeys): { id, ecdh: JWK with d, sign: JWK with d }.
    struct PrivKeys: Codable, Sendable { var id: String; var ecdh: JWK; var sign: JWK }

    /// A key set: ECDH and ECDSA, both P-256.
    struct KeySet: @unchecked Sendable {
        let id: String
        let ecdh: P256.KeyAgreement.PrivateKey
        let sign: P256.Signing.PrivateKey
        var pub: PubKeys { PubKeys(id: id, ecdh: E2E.jwk(ecdh.publicKey.rawRepresentation), sign: E2E.jwk(sign.publicKey.rawRepresentation)) }
    }

    /// x || y (64 bytes, CryptoKit's raw form) as JWK.
    static func jwk(_ raw: Data, d: Data? = nil) -> JWK {
        JWK(x: b64u(Data(raw.prefix(32))), y: b64u(Data(raw.suffix(32))), d: d.map { b64u($0) })
    }

    private static func point(_ j: JWK) throws -> Data {
        guard j.kty == "EC", j.crv == "P-256" else { throw Failure("Not a P-256 key") }
        let x = try unb64u(j.x), y = try unb64u(j.y)
        guard x.count == 32, y.count == 32 else { throw Failure("Bad key") }
        return x + y
    }
    static func ecdhPub(_ j: JWK) throws -> P256.KeyAgreement.PublicKey { try P256.KeyAgreement.PublicKey(rawRepresentation: point(j)) }
    static func signPub(_ j: JWK) throws -> P256.Signing.PublicKey { try P256.Signing.PublicKey(rawRepresentation: point(j)) }

    static func createKeys(_ id: String) -> KeySet { KeySet(id: id, ecdh: P256.KeyAgreement.PrivateKey(), sign: P256.Signing.PrivateKey()) }
    /// A device key set (one per install).
    static func createDevice() -> KeySet { createKeys(newId()) }
    /// The account identity: "@<uid>".
    static func createIdentity(uid: String) -> KeySet { createKeys("@" + uid) }

    static func exportKeys(_ k: KeySet) -> PrivKeys {
        PrivKeys(id: k.id, ecdh: jwk(k.ecdh.publicKey.rawRepresentation, d: k.ecdh.rawRepresentation),
                 sign: jwk(k.sign.publicKey.rawRepresentation, d: k.sign.rawRepresentation))
    }

    /// Back from exportKeys (or the desktop's JWK export: key_ops and ext are ignored). The public half must match d.
    static func importKeys(_ p: PrivKeys) throws -> KeySet {
        guard let ed = p.ecdh.d, let sd = p.sign.d else { throw Failure("Damaged keys") }
        let e = try P256.KeyAgreement.PrivateKey(rawRepresentation: unb64u(ed))
        let s = try P256.Signing.PrivateKey(rawRepresentation: unb64u(sd))
        let k = KeySet(id: p.id, ecdh: e, sign: s)
        guard k.pub.ecdh.x == p.ecdh.x, k.pub.ecdh.y == p.ecdh.y, k.pub.sign.x == p.sign.x, k.pub.sign.y == p.sign.y else { throw Failure("Damaged keys") }
        return k
    }

    // MARK: - Signatures and device certificates

    static func signBytes(_ k: KeySet, _ data: Data) throws -> String { b64u(try k.sign.signature(for: data).rawRepresentation) }

    static func verifyBytes(_ j: JWK, _ sig: String?, _ data: Data) -> Bool {
        guard let sig, let key = try? signPub(j), let raw = try? unb64u(sig), raw.count == 64,
              let s = try? P256.Signing.ECDSASignature(rawRepresentation: raw) else { return false }
        return key.isValidSignature(s, for: data)
    }

    private static func deviceData(_ identityId: String, _ dev: PubKeys) -> Data {
        ctx(.s("device"), .s(identityId), .s(dev.id), .s(dev.ecdh.canon), .s(dev.sign.canon))
    }
    /// The identity signs a device's public keys; contacts accept a device only with this signature.
    static func certifyDevice(_ identity: KeySet, _ dev: PubKeys) throws -> String { try signBytes(identity, deviceData(identity.id, dev)) }
    static func verifyDevice(_ identity: PubKeys, _ dev: PubKeys, _ cert: String?) -> Bool { verifyBytes(identity.sign, cert, deviceData(identity.id, dev)) }

    /// GET /v1/msg/chats/:id/keys and GET /v1/msg/keys/:who.
    struct KeyList: Decodable {
        var epoch: Int?
        var members: [Member]
        struct Member: Decodable { var uid: String; var handle: String?; var role: String?; var identity: PubKeys?; var devices: [PubKeys]? }
    }
    struct Recipients {
        /// identities and active, certified devices: who to encrypt to
        var recipients: [PubKeys] = []
        /// device id (or identity id) -> public keys, revoked devices included (to check old messages)
        var senders: [String: PubKeys] = [:]
        var problems: [String] = []
        /// uid -> identity signing x (to notice changed keys)
        var identities: [String: String] = [:]
        var handles: [String: String] = [:]
    }
    /// shared/e2e.js verifiedRecipients: devices whose certificate does not check out are left out.
    static func verifiedRecipients(_ list: KeyList) -> Recipients {
        var r = Recipients()
        for m in list.members {
            if let h = m.handle { r.handles[m.uid] = h }
            guard let idn = m.identity else { r.problems.append(m.uid + ": no-identity"); continue }
            guard idn.id == "@" + m.uid else { r.problems.append(m.uid + ": identity-id"); continue }
            r.recipients.append(idn); r.senders[idn.id] = idn; r.identities[m.uid] = idn.sign.x
            for d in m.devices ?? [] {
                guard verifyDevice(idn, d, d.cert) else { r.problems.append(m.uid + ": bad-cert " + d.id); continue }
                r.senders[d.id] = d
                if d.revoked == nil { r.recipients.append(d) }
            }
        }
        return r
    }

    // MARK: - Messages

    /// A message as stored: what the additional data and the signature cover, plus my wrapped key when there is one.
    struct Sealed {
        var id: String
        var chatId: String
        var kind: String
        var device: String
        var ct: String
        var sig: String?
        var keyId: String? = nil
        var n: Int? = nil
        var wrapped: String? = nil
    }
    struct Envelope {
        var id: String
        var chatId: String
        var kind: String
        var device: String
        var ct: String
        var sig: String
        var keys: [(device: String, wrapped: String)]
    }

    private static func aad(_ m: Sealed) -> Data {
        ctx(.s("msg"), .s(m.chatId), .s(m.id), .s(m.kind), .s(m.device), opt(m.keyId), m.keyId == nil ? .null : opt(m.n))
    }
    private static func sigData(_ m: Sealed) throws -> Data {
        ctx(.s("sig"), .s(m.chatId), .s(m.id), .s(m.device), .s(b64u(sha256(try unb64u(m.ct)))))
    }
    private static func wrapInfo(_ chatId: String, _ msgId: String, _ from: String, _ to: String) -> Data {
        ctx(.s("wrap"), .s(chatId), .s(msgId), .s(from), .s(to))
    }
    /// HKDF-SHA-256 over the ECDH x-coordinate: the AES-KW key between two devices for one message.
    private static func kek(_ me: KeySet, _ their: JWK, _ info: Data) throws -> SymmetricKey {
        let shared = try me.ecdh.sharedSecretFromKeyAgreement(with: try ecdhPub(their))
        return shared.hkdfDerivedSymmetricKey(using: SHA256.self, salt: utf8(V + ":wrap"), sharedInfo: info, outputByteCount: 32)
    }

    private static func sealWith(_ key: SymmetricKey, _ m: Sealed, _ plaintext: Data) throws -> String {
        let box = try AES.GCM.seal(plaintext, using: key, nonce: try AES.GCM.Nonce(data: randomBytes(12)), authenticating: aad(m))
        guard let c = box.combined else { throw Failure("Could not encrypt the message") }
        return b64u(c)
    }
    private static func openWith(_ key: SymmetricKey, _ m: Sealed) throws -> Data {
        let raw = try unb64u(m.ct)
        guard raw.count >= 28 else { throw Failure("Message is damaged") }
        do { return try AES.GCM.open(try AES.GCM.SealedBox(combined: raw), using: key, authenticating: aad(m)) }
        catch { throw Failure("Message is damaged") }
    }

    static func signMessage(_ device: KeySet, _ m: Sealed) throws -> String { try signBytes(device, try sigData(m)) }
    static func verifyMessage(_ sender: PubKeys?, _ m: Sealed) -> Bool {
        guard let sender, sender.id == m.device, let sig = m.sig, let data = try? sigData(m) else { return false }
        return verifyBytes(sender.sign, sig, data)
    }

    /// Encrypt once for many devices (identities included). The server stores { id, chatId, kind, device, ct, sig, keys }.
    static func encryptMessage(chatId: String, id: String = newId(), kind: String = "msg", from: KeySet, to: [PubKeys], plaintext: Data) throws -> Envelope {
        let ck = SymmetricKey(size: .bits256)
        var m = Sealed(id: id, chatId: chatId, kind: kind, device: from.id, ct: "")
        m.ct = try sealWith(ck, m, plaintext)
        let sig = try signMessage(from, m)
        var seen = Set<String>(), keys: [(device: String, wrapped: String)] = []
        for r in to where !seen.contains(r.id) {
            seen.insert(r.id)
            let w = try kek(from, r.ecdh, wrapInfo(chatId, id, from.id, r.id))
            keys.append((device: r.id, wrapped: b64u(try AES.KeyWrap.wrap(ck, using: w))))
        }
        return Envelope(id: id, chatId: chatId, kind: kind, device: from.id, ct: m.ct, sig: sig, keys: keys)
    }

    /// Decrypt on this device (or with the identity, for history from before this device). Throws on a bad signature,
    /// a key not meant for me, or a changed ciphertext.
    static func decryptMessage(me: KeySet, msg: Sealed, sender: PubKeys) throws -> Data {
        guard verifyMessage(sender, msg) else { throw Failure("Bad signature") }
        guard let wrapped = msg.wrapped else { throw Failure("Not for this device") }
        let ck: SymmetricKey
        do {
            let w = try kek(me, sender.ecdh, wrapInfo(msg.chatId, msg.id, msg.device, me.id))
            ck = try AES.KeyWrap.unwrap(try unb64u(wrapped), using: w)
        } catch { throw Failure("Not for this device") }
        return try openWith(ck, msg)
    }

    // MARK: - Group sender keys (reading them; this app sends to groups with wrapped keys, as the phone web app does)

    struct SenderKey: Codable, Sendable { var v: Int = 1; var chatId: String; var device: String; var keyId: String; var seed: String; var n: Int }

    private static func chainKey(_ rec: SenderKey, _ n: Int) throws -> SymmetricKey {
        guard n >= 0, n <= 0xffff_ffff else { throw Failure("Bad counter") }
        return HKDF<SHA256>.deriveKey(inputKeyMaterial: SymmetricKey(data: try unb64u(rec.seed)), salt: utf8(V + ":skey"),
                                      info: ctx(.s("skey"), .s(rec.chatId), .s(rec.device), .s(rec.keyId), .i(n)), outputByteCount: 32)
    }

    /// A message of kind "skey": returns the sender key it carries.
    static func acceptSenderKey(me: KeySet, msg: Sealed, sender: PubKeys) throws -> SenderKey {
        guard msg.kind == "skey" else { throw Failure("Not a sender key") }
        var m = msg; m.keyId = nil; m.n = nil // the key id in the clear is checked below
        let pt = try decryptMessage(me: me, msg: m, sender: sender)
        guard let j = try JSONSerialization.jsonObject(with: pt) as? [String: Any], let chatId = j["chatId"] as? String, let device = j["device"] as? String,
              let keyId = j["keyId"] as? String, let seed = j["seed"] as? String else { throw Failure("Sender key does not match its message") }
        guard chatId == msg.chatId, device == msg.device, msg.keyId == nil || msg.keyId == keyId else { throw Failure("Sender key does not match its message") }
        return SenderKey(chatId: chatId, device: device, keyId: keyId, seed: seed, n: (j["n"] as? Int) ?? 0)
    }

    static func groupDecrypt(record: SenderKey, msg: Sealed, sender: PubKeys) throws -> Data {
        guard verifyMessage(sender, msg) else { throw Failure("Bad signature") }
        guard let n = msg.n, msg.keyId == record.keyId, msg.device == record.device, msg.chatId == record.chatId else { throw Failure("Unknown sender key") }
        guard n >= record.n else { throw Failure("Message is older than this sender key") }
        return try openWith(try chainKey(record, n), msg)
    }

    // MARK: - Public channels: signed, not encrypted (ct is the plaintext in base64url)

    static func signPlain(chatId: String, id: String = newId(), kind: String = "msg", from: KeySet, plaintext: Data) throws -> Envelope {
        let m = Sealed(id: id, chatId: chatId, kind: kind, device: from.id, ct: b64u(plaintext))
        return Envelope(id: id, chatId: chatId, kind: kind, device: from.id, ct: m.ct, sig: try signMessage(from, m), keys: [])
    }
    static func openPlain(msg: Sealed, sender: PubKeys) throws -> Data {
        guard verifyMessage(sender, msg) else { throw Failure("Bad signature") }
        return try unb64u(msg.ct)
    }

    // MARK: - PIN backup of the identity

    private static func pinOk(_ pin: String) -> Bool { pin.utf16.count >= 4 && pin.utf16.count <= 64 }

    /// PBKDF2-HMAC-SHA-256, 32 bytes (WebCrypto deriveBits 256).
    static func pbkdf2(_ password: Data, salt: Data, iterations: Int) throws -> Data {
        var out = [UInt8](repeating: 0, count: 32)
        let status: Int32 = password.withUnsafeBytes { pw in
            salt.withUnsafeBytes { sl in
                CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2),
                                     pw.baseAddress?.assumingMemoryBound(to: CChar.self), pw.count,
                                     sl.baseAddress?.assumingMemoryBound(to: UInt8.self), sl.count,
                                     CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), UInt32(iterations),
                                     &out, 32)
            }
        }
        guard status == Int32(kCCSuccess) else { throw Failure("Could not derive the PIN key") }
        return Data(out)
    }

    /// What proves the PIN to the server (its own salt, so it says nothing about the backup key).
    static func pinVerifier(_ pin: String, vsalt: String, iterations: Int = pinIterations) throws -> String {
        guard pinOk(pin) else { throw Failure("The PIN must be 4 to 64 characters.") }
        return b64u(try pbkdf2(utf8(V + ":pin-verifier:") + utf8(pin), salt: try unb64u(vsalt), iterations: iterations))
    }

    /// The body for PUT /v1/msg/backup.
    struct BackupBody: Sendable {
        var blob: String, secret: String, verifier: String, vsalt: String, iter: Int
        var dict: [String: Any] { ["blob": blob, "secret": secret, "verifier": verifier, "vsalt": vsalt, "iter": iter] }
    }

    /// Encrypt the identity under PBKDF2(PIN || 32-byte server secret, salt). Slow on purpose (600 000 rounds): call off the main thread.
    static func createPinBackup(_ identity: KeySet, pin: String, iterations: Int = pinIterations) throws -> BackupBody {
        guard pinOk(pin) else { throw Failure("The PIN must be 4 to 64 characters.") }
        let secret = randomBytes(32), salt = randomBytes(16), vsalt = randomBytes(16), iv = randomBytes(12)
        let key = SymmetricKey(data: try pbkdf2(utf8(pin) + secret, salt: salt, iterations: iterations))
        let enc = JSONEncoder(); enc.outputFormatting = [.withoutEscapingSlashes]
        let box = try AES.GCM.seal(try enc.encode(exportKeys(identity)), using: key, nonce: try AES.GCM.Nonce(data: iv), authenticating: ctx(.s("backup"), .s(identity.id)))
        let inner: [String: Any] = ["v": 1, "id": identity.id, "salt": b64u(salt), "iv": b64u(iv), "iter": iterations, "ct": b64u(box.ciphertext + box.tag)]
        let blob = b64u(try JSONSerialization.data(withJSONObject: inner))
        return BackupBody(blob: blob, secret: b64u(secret), verifier: try pinVerifier(pin, vsalt: b64u(vsalt), iterations: iterations), vsalt: b64u(vsalt), iter: iterations)
    }

    /// Open the backup with the PIN and the secret the server released after the verifier check.
    static func openPinBackup(pin: String, blob: String, secret: String) throws -> KeySet {
        do {
            guard let b = try JSONSerialization.jsonObject(with: try unb64u(blob)) as? [String: Any], let id = b["id"] as? String, let salt = b["salt"] as? String,
                  let iv = b["iv"] as? String, let iter = b["iter"] as? Int, let ct = b["ct"] as? String else { throw Failure("Wrong PIN") }
            let password = try utf8(pin) + unb64u(secret)
            let key = SymmetricKey(data: try pbkdf2(password, salt: try unb64u(salt), iterations: iter))
            let raw = try unb64u(ct)
            guard raw.count >= 16 else { throw Failure("Wrong PIN") }
            let box = try AES.GCM.SealedBox(nonce: try AES.GCM.Nonce(data: try unb64u(iv)), ciphertext: raw.prefix(raw.count - 16), tag: raw.suffix(16))
            let plain = try AES.GCM.open(box, using: key, authenticating: ctx(.s("backup"), .s(id)))
            return try importKeys(try JSONDecoder().decode(PrivKeys.self, from: plain))
        } catch { throw Failure("Wrong PIN") }
    }

    // MARK: - Attachments (reading): chunked AES-256-GCM, iv = 8 zero bytes || chunk index (big-endian), aad ctx('att', i, last)

    struct AttRef: Equatable, Sendable { var id: String; var k: String; var size: Int; var cs: Int; var hash: String; var type: String; var name: String }

    /// shared/e2e.js ATTACHMENT_CHUNK: 1 MiB of plaintext a chunk.
    static let attachmentChunk = 1 << 20

    /// shared/e2e.js encryptAttachment: a fresh AES-256-GCM key per file, chunks of 1 MiB, each sealed with
    /// iv = 8 zero bytes || chunk index (big-endian) and aad ctx('att', i, last). Upload `blob`; put `k`, `size`, `cs`
    /// and `hash` (base64url SHA-256 of the blob) inside the encrypted message, next to the id the server gives.
    static func encryptAttachment(_ data: Data, chunkSize: Int = attachmentChunk) throws -> (blob: Data, k: String, size: Int, cs: Int, hash: String) {
        let raw = randomBytes(32), key = SymmetricKey(data: raw)
        let src = Data(data), n = max(1, (src.count + chunkSize - 1) / chunkSize)
        var out = Data(capacity: src.count + 16 * n)
        for i in 0..<n {
            let a = i * chunkSize, b = min(src.count, a + chunkSize)
            var iv = Data(count: 12)
            iv[8] = UInt8((i >> 24) & 0xff); iv[9] = UInt8((i >> 16) & 0xff); iv[10] = UInt8((i >> 8) & 0xff); iv[11] = UInt8(i & 0xff)
            let box = try AES.GCM.seal(src.subdata(in: a..<b), using: key, nonce: try AES.GCM.Nonce(data: iv), authenticating: ctx(.s("att"), .i(i), .i(i == n - 1 ? 1 : 0)))
            out.append(box.ciphertext); out.append(box.tag)
        }
        return (out, b64u(raw), src.count, chunkSize, b64u(sha256(out)))
    }

    static func decryptAttachment(_ blob: Data, _ ref: AttRef) throws -> Data {
        guard ref.cs > 0, ref.size >= 0 else { throw Failure("The attachment is damaged.") }
        let src = Data(blob), n = max(1, (ref.size + ref.cs - 1) / ref.cs)
        guard src.count == ref.size + 16 * n, b64u(sha256(src)) == ref.hash else { throw Failure("The attachment is damaged.") }
        let key = SymmetricKey(data: try unb64u(ref.k))
        var out = Data(capacity: ref.size)
        for i in 0..<n {
            let len = min(ref.cs, ref.size - i * ref.cs), start = i * (ref.cs + 16)
            let part = src.subdata(in: start..<(start + len + 16))
            var iv = Data(count: 12)
            iv[8] = UInt8((i >> 24) & 0xff); iv[9] = UInt8((i >> 16) & 0xff); iv[10] = UInt8((i >> 8) & 0xff); iv[11] = UInt8(i & 0xff)
            do {
                let box = try AES.GCM.SealedBox(nonce: try AES.GCM.Nonce(data: iv), ciphertext: part.prefix(len), tag: part.suffix(16))
                let p = try AES.GCM.open(box, using: key, authenticating: ctx(.s("att"), .i(i), .i(i == n - 1 ? 1 : 0)))
                out.append(p)
            } catch { throw Failure("The attachment is damaged.") }
        }
        return out
    }
}

/// The message keys on this phone, in the Keychain (this device only, never in a backup or iCloud Keychain):
/// the account identity and this install's device keys, and the group sender keys received.
enum MsgVault {
    private struct Saved: Codable { var identity: E2E.PrivKeys; var device: E2E.PrivKeys? }

    static func load(uid: String) -> (identity: E2E.KeySet, device: E2E.KeySet?)? {
        guard let s = Keychain.get("msg.keys." + uid), let d = s.data(using: .utf8), let v = try? JSONDecoder().decode(Saved.self, from: d),
              let idk = try? E2E.importKeys(v.identity) else { return nil }
        return (idk, v.device.flatMap { try? E2E.importKeys($0) })
    }

    static func save(uid: String, identity: E2E.KeySet, device: E2E.KeySet?) {
        let v = Saved(identity: E2E.exportKeys(identity), device: device.map { E2E.exportKeys($0) })
        guard let d = try? JSONEncoder().encode(v) else { return }
        Keychain.set("msg.keys." + uid, String(data: d, encoding: .utf8))
    }

    static func clear(uid: String) { Keychain.set("msg.keys." + uid, nil); Keychain.set("msg.skeys." + uid, nil) }

    static func senderKeys(uid: String) -> [String: E2E.SenderKey] {
        guard let s = Keychain.get("msg.skeys." + uid), let d = s.data(using: .utf8) else { return [:] }
        return (try? JSONDecoder().decode([String: E2E.SenderKey].self, from: d)) ?? [:]
    }

    static func saveSenderKeys(uid: String, _ k: [String: E2E.SenderKey]) {
        guard let d = try? JSONEncoder().encode(k) else { return }
        Keychain.set("msg.skeys." + uid, String(data: d, encoding: .utf8))
    }
}
