import SceneKit
import UIKit

/// The island city from the web version: the same hash, the same buildings in the same cells, the same collision rules.
/// A building is one box until something breaks into it; from then on it is a grid of 4 m blocks with the broken ones
/// left out (the web version's voxel buildings; its later hollow shells with floors are simplified to solid blocks here).
struct FFBuilding {
    var cx: Float, cz: Float, w: Float, d: Float, h: Float, st: Int, t: Int, u: Float, ix: Int, iz: Int
    var x0: Float { cx - w / 2 }
    var x1: Float { cx + w / 2 }
    var z0: Float { cz - d / 2 }
    var z1: Float { cz + d / 2 }
}

final class FFCarved {
    let nx: Int, ny: Int, nz: Int, sx: Float, sy: Float, sz: Float
    var mask: [UInt8]
    init(_ b: FFBuilding) {
        nx = max(2, Int((b.w / FFCity.VS).rounded())); nz = max(2, Int((b.d / FFCity.VS).rounded())); ny = max(1, Int((b.h / FFCity.VS).rounded()))
        sx = b.w / Float(nx); sy = b.h / Float(ny); sz = b.d / Float(nz)
        mask = [UInt8](repeating: 1, count: nx * ny * nz)
    }
    @inline(__always) func at(_ i: Int, _ j: Int, _ k: Int) -> Bool {
        i >= 0 && i < nx && j >= 0 && j < ny && k >= 0 && k < nz && mask[(j * nz + k) * nx + i] == 1
    }
}

final class FFCity {
    static let CELL: Float = 60, CH = 4, TILE: Float = 24, ISLAND: Float = 1300, VS: Float = 4
    static var CHS: Float { CELL * Float(CH) }
    let root = SCNNode()
    private var chunks: [String: SCNNode] = [:]
    private var pending: [(Int, Int)] = []
    private(set) var carved: [String: FFCarved] = [:]
    private var dirty = Set<String>(), broken = Set<String>()
    var carvedCount = 0          // blocks broken this run
    var piercedCount = 0         // buildings broken into this run
    let CR = 4                   // chunks drawn round the player (about 960 m)
    private var lastCX = Int.min, lastCZ = Int.min
    private let mats: [SCNMaterial]
    private let roofMat: SCNMaterial

    static let TINTS: [[UIColor]] = [["#ffffff", "#e8eef5", "#dde5ea", "#f3f5f3"], ["#ffffff", "#f0e8da", "#e4e0da", "#dad3c6"],
                                     ["#ffffff", "#ead0bb", "#d9bba4", "#f1ddc9"], ["#ffffff", "#d6dee6", "#c9d1d9"]].map { $0.map { UIColor(ffHex: $0) } }
    static let BASE: [UIColor] = ["#a9bccc", "#d6cebf", "#b07a60", "#55626f"].map { UIColor(ffHex: $0) }
    static let ROOF = V3(0x8b / 255.0, 0x88 / 255.0, 0x82 / 255.0)

    init() {
        mats = (0..<4).map { st in
            let m = SCNMaterial(); m.diffuse.contents = FFCity.facade(st); m.diffuse.wrapS = .repeat; m.diffuse.wrapT = .repeat
            m.diffuse.mipFilter = .linear; m.diffuse.maxAnisotropy = 8; m.lightingModel = .lambert; return m
        }
        roofMat = SCNMaterial(); roofMat.diffuse.contents = UIColor.white; roofMat.lightingModel = .lambert
    }

    // MARK: layout (identical to the web version)
    static func coastR(_ a: Float) -> Float { ISLAND + 110 * sin(3 * a + 0.7) + 60 * sin(7 * a + 2.1) + 35 * sin(13 * a) }
    static func onIsland(_ x: Float, _ z: Float, _ m: Float = 0) -> Bool { hypot2(x, z) < coastR(atan2(z, x)) - m }

    private var bcache: [Int64: FFBuilding?] = [:]
    func buildingAt(_ ix: Int, _ iz: Int) -> FFBuilding? {
        let key = Int64(ix) << 32 | Int64(UInt32(truncatingIfNeeded: iz))
        if let c = bcache[key] { return c }
        let b = FFCity.makeBuilding(ix, iz)
        if bcache.count > 20000 { bcache.removeAll(keepingCapacity: true) }
        bcache[key] = b
        return b
    }
    static func makeBuilding(_ ix: Int, _ iz: Int) -> FFBuilding? {
        let C = CELL
        let ccx: Float = Float(ix) * C + C / 2, ccz: Float = Float(iz) * C + C / 2
        if !onIsland(ccx, ccz, 45) { return nil }
        if hash3(ix, iz, 1) < 0.1 { return nil }
        let d0: Float = hypot2(ccx, ccz) / 520
        let down: Float = 0.42 + 1.15 * Float(exp(Double(-d0 * d0)))
        let w: Float = 24 + hash3(ix, iz, 2) * 22, d: Float = 24 + hash3(ix, iz, 3) * 22
        let cx: Float = ccx + (hash3(ix, iz, 4) - 0.5) * (C - w - 8)
        let cz: Float = ccz + (hash3(ix, iz, 5) - 0.5) * (C - d - 8)
        let hp: Float = Float(pow(Double(hash3(ix, iz, 6)), 2.2))
        let h: Float = max(12, (16 + hp * 175) * down), sv = hash3(ix, iz, 10)
        let st: Int
        if h > 120 { st = sv < 0.42 ? 0 : sv < 0.72 ? 3 : 1 }
        else if h > 50 { st = sv < 0.38 ? 1 : sv < 0.64 ? 2 : sv < 0.86 ? 0 : 3 }
        else { st = sv < 0.6 ? 2 : 1 }
        let t = Int(hash3(ix, iz, 7) * Float(TINTS[st].count))
        return FFBuilding(cx: cx, cz: cz, w: w, d: d, h: h, st: st, t: min(t, TINTS[st].count - 1), u: hash3(ix, iz, 9) * 8, ix: ix, iz: iz)
    }
    static func key(_ ix: Int, _ iz: Int) -> String { "\(ix),\(iz)" }
    @inline(__always) static func cellOf(_ v: Float) -> Int { Int(floor(v / CELL)) }

    /// The floor under a point: the street (the sea off the island), an intact roof, or the top of the blocks below.
    func floorAt(_ x: Float, _ y: Float, _ z: Float) -> Float {
        let g: Float = FFCity.onIsland(x, z) ? 0 : -0.7
        guard let b = buildingAt(FFCity.cellOf(x), FFCity.cellOf(z)), x > b.x0, x < b.x1, z > b.z0, z < b.z1 else { return g }
        guard let R = carved[FFCity.key(b.ix, b.iz)] else { return y >= b.h - 0.6 ? b.h : g }
        let a = Int(clampf(floor((x - b.x0) / R.sx), 0, Float(R.nx - 1))), k = Int(clampf(floor((z - b.z0) / R.sz), 0, Float(R.nz - 1)))
        var j = min(R.ny - 1, Int(floor((y + 0.6) / R.sy)) - 1)
        while j >= 0 { if R.at(a, j, k) { return Float(j + 1) * R.sy }; j -= 1 }
        return g
    }

    /// The building a sphere at (x, y, z) of radius r is inside, if any.
    func solidAt(_ x: Float, _ y: Float, _ z: Float, _ r: Float) -> FFBuilding? {
        let i0 = FFCity.cellOf(x - r), i1 = FFCity.cellOf(x + r), j0 = FFCity.cellOf(z - r), j1 = FFCity.cellOf(z + r)
        for i in i0...i1 { for j in j0...j1 {
            guard let b = buildingAt(i, j) else { continue }
            if y - r < b.h && x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1 {
                guard let R = carved[FFCity.key(i, j)] else { return b }
                let a0 = Int(clampf(floor((x - r - b.x0) / R.sx), 0, Float(R.nx - 1))), a1 = Int(clampf(floor((x + r - b.x0) / R.sx), 0, Float(R.nx - 1)))
                let c0 = Int(clampf(floor((y - r) / R.sy), 0, Float(R.ny - 1))), c1 = Int(clampf(floor((y + r) / R.sy), 0, Float(R.ny - 1)))
                let k0 = Int(clampf(floor((z - r - b.z0) / R.sz), 0, Float(R.nz - 1))), k1 = Int(clampf(floor((z + r - b.z0) / R.sz), 0, Float(R.nz - 1)))
                for c in c0...c1 { for k in k0...k1 { for a in a0...a1 where R.at(a, c, k) { return b } } }
            }
        } }
        return nil
    }

    /// Breaks the blocks within rw of a point. Returns how many broke.
    @discardableResult
    func carveAt(_ px: Float, _ py: Float, _ pz: Float, _ rw: Float = 6.6) -> Int {
        var n = 0
        let i0 = FFCity.cellOf(px - rw), i1 = FFCity.cellOf(px + rw), j0 = FFCity.cellOf(pz - rw), j1 = FFCity.cellOf(pz + rw)
        for i in i0...i1 { for j in j0...j1 {
            guard let b = buildingAt(i, j), py - rw < b.h, px + rw > b.x0, px - rw < b.x1, pz + rw > b.z0, pz - rw < b.z1 else { continue }
            let k = FFCity.key(i, j)
            let R: FFCarved
            if let r0 = carved[k] { R = r0 } else { R = FFCarved(b); carved[k] = R }
            let before = n
            let a0 = Int(clampf(floor((px - rw - b.x0) / R.sx), 0, Float(R.nx - 1))), a1 = Int(clampf(floor((px + rw - b.x0) / R.sx), 0, Float(R.nx - 1)))
            let c0 = Int(clampf(floor((py - rw) / R.sy), 0, Float(R.ny - 1))), c1 = Int(clampf(floor((py + rw) / R.sy), 0, Float(R.ny - 1)))
            let k0 = Int(clampf(floor((pz - rw - b.z0) / R.sz), 0, Float(R.nz - 1))), k1 = Int(clampf(floor((pz + rw - b.z0) / R.sz), 0, Float(R.nz - 1)))
            for c in c0...c1 { for kk in k0...k1 { for a in a0...a1 {
                let idx = (c * R.nz + kk) * R.nx + a
                guard R.mask[idx] == 1 else { continue }
                let cx: Float = b.x0 + (Float(a) + 0.5) * R.sx, cy: Float = (Float(c) + 0.5) * R.sy, cz: Float = b.z0 + (Float(kk) + 0.5) * R.sz
                let dx = cx - px, dy = cy - py, dz = cz - pz
                if dx * dx + dy * dy + dz * dz < rw * rw { R.mask[idx] = 0; n += 1 }
            } } }
            if n > before { dirty.insert(chunkKey(i, j)); if broken.insert(k).inserted { piercedCount += 1 } }
        } }
        carvedCount += n
        return n
    }

    /// Mends every broken building (only their chunks are rebuilt, so a new run starts without a stall).
    func reset() {
        let keys = Set(carved.keys.map { k -> String in let p = k.split(separator: ",").compactMap { Int($0) }; return p.count == 2 ? chunkKey(p[0], p[1]) : "" })
        carved.removeAll(); dirty.removeAll(); broken.removeAll(); carvedCount = 0; piercedCount = 0
        for k in keys where chunks[k] != nil { let p = k.split(separator: ",").compactMap { Int($0) }; if p.count == 2 { place(p[0], p[1]) } }
    }

    private func chunkKey(_ ix: Int, _ iz: Int) -> String {
        let cx = Int(floor(Float(ix) / Float(FFCity.CH))), cz = Int(floor(Float(iz) / Float(FFCity.CH)))
        return FFCity.key(cx, cz)
    }

    /// Keeps the chunks round (px, pz) built, a couple per frame so the frame never stalls.
    func update(_ px: Float, _ pz: Float) {
        let cx = Int(floor(px / FFCity.CHS)), cz = Int(floor(pz / FFCity.CHS))
        if cx != lastCX || cz != lastCZ {
            lastCX = cx; lastCZ = cz
            for (k, n) in chunks {
                let p = k.split(separator: ",").compactMap { Int($0) }
                if p.count == 2 && (abs(p[0] - cx) > CR + 1 || abs(p[1] - cz) > CR + 1) { n.removeFromParentNode(); chunks[k] = nil }
            }
            pending.removeAll()
            for i in (cx - CR)...(cx + CR) { for j in (cz - CR)...(cz + CR) where chunks[FFCity.key(i, j)] == nil { pending.append((i, j)) } }
            pending.sort { a, b in
                let da = (a.0 - cx) * (a.0 - cx) + (a.1 - cz) * (a.1 - cz), db = (b.0 - cx) * (b.0 - cx) + (b.1 - cz) * (b.1 - cz)
                return da > db   // nearest last, popped first
            }
        }
        var budget = chunks.isEmpty ? 200 : 2
        while budget > 0, let c = pending.popLast() { budget -= 1; place(c.0, c.1) }
        if !dirty.isEmpty {
            for k in dirty {
                let p = k.split(separator: ",").compactMap { Int($0) }
                if p.count == 2, chunks[k] != nil { place(p[0], p[1]) }
            }
            dirty.removeAll()
        }
    }

    private func place(_ cx: Int, _ cz: Int) {
        let k = FFCity.key(cx, cz)
        chunks[k]?.removeFromParentNode()
        let n = buildChunk(cx, cz)
        root.addChildNode(n); chunks[k] = n
    }

    // MARK: meshes
    private final class Acc {
        var pos: [Float] = [], nor: [Float] = [], uv: [Float] = [], col: [Float] = [], idx: [UInt32] = []
        func quad(_ P: [V3], _ n: V3, _ u0: Float, _ u1: Float, _ v0: Float, _ v1: Float, _ c: V3, roof: Bool) {
            let vi = UInt32(pos.count / 3)
            let U: [Float] = [u0, u1, u1, u0], V: [Float] = [v0, v0, v1, v1]
            for k in 0..<4 {
                let y = P[k].y
                // baked occlusion: walls darken toward the street, where the sky is mostly hidden
                let f: Float = roof ? 1 : (y >= 42 ? 1 : 0.56 + 0.44 * (max(0, y) / 42).squareRoot())
                pos += [P[k].x, P[k].y, P[k].z]; nor += [n.x, n.y, n.z]; uv += [U[k], V[k]]; col += [c.x * f, c.y * f, c.z * f]
            }
            idx += [vi, vi + 1, vi + 2, vi, vi + 2, vi + 3]
        }
    }

    static func color(_ b: FFBuilding) -> V3 {
        var r: CGFloat = 0, g: CGFloat = 0, bl: CGFloat = 0, a: CGFloat = 0, r2: CGFloat = 0, g2: CGFloat = 0, b2: CGFloat = 0
        BASE[b.st].getRed(&r, green: &g, blue: &bl, alpha: &a); TINTS[b.st][b.t].getRed(&r2, green: &g2, blue: &b2, alpha: &a)
        return V3(Float(r * r2), Float(g * g2), Float(bl * b2))
    }

    private func buildChunk(_ cx: Int, _ cz: Int) -> SCNNode {
        let B = (0..<5).map { _ in Acc() }
        let T = FFCity.TILE
        for ix in (cx * FFCity.CH)..<(cx * FFCity.CH + FFCity.CH) { for iz in (cz * FFCity.CH)..<(cz * FFCity.CH + FFCity.CH) {
            guard let b = buildingAt(ix, iz) else { continue }
            let c = FFCity.color(b), W = B[b.st], R = B[4]
            if let V = carved[FFCity.key(ix, iz)] {
                let ri = FFCity.ROOF * 0.6
                for j in 0..<V.ny { for k in 0..<V.nz { for i in 0..<V.nx where V.at(i, j, k) {
                    let x0: Float = b.x0 + Float(i) * V.sx, x1: Float = x0 + V.sx, y0: Float = Float(j) * V.sy, y1: Float = y0 + V.sy
                    let z0: Float = b.z0 + Float(k) * V.sz, z1: Float = z0 + V.sz, v0: Float = y0 / T, v1: Float = y1 / T, uo = b.u
                    let inside = { (a: Int, jj: Int, kk: Int) -> Bool in a >= 0 && a < V.nx && jj >= 0 && jj < V.ny && kk >= 0 && kk < V.nz }
                    if !V.at(i + 1, j, k) { let n = inside(i + 1, j, k); (n ? R : W).quad([V3(x1, y0, z1), V3(x1, y0, z0), V3(x1, y1, z0), V3(x1, y1, z1)], V3(1, 0, 0), uo + (b.z1 - z1) / T, uo + (b.z1 - z0) / T, v0, v1, n ? ri : c, roof: n) }
                    if !V.at(i - 1, j, k) { let n = inside(i - 1, j, k); (n ? R : W).quad([V3(x0, y0, z0), V3(x0, y0, z1), V3(x0, y1, z1), V3(x0, y1, z0)], V3(-1, 0, 0), uo + (z0 - b.z0) / T, uo + (z1 - b.z0) / T, v0, v1, n ? ri : c, roof: n) }
                    if !V.at(i, j, k + 1) { let n = inside(i, j, k + 1); (n ? R : W).quad([V3(x0, y0, z1), V3(x1, y0, z1), V3(x1, y1, z1), V3(x0, y1, z1)], V3(0, 0, 1), uo + (x0 - b.x0) / T, uo + (x1 - b.x0) / T, v0, v1, n ? ri : c, roof: n) }
                    if !V.at(i, j, k - 1) { let n = inside(i, j, k - 1); (n ? R : W).quad([V3(x1, y0, z0), V3(x0, y0, z0), V3(x0, y1, z0), V3(x1, y1, z0)], V3(0, 0, -1), uo + (b.x1 - x1) / T, uo + (b.x1 - x0) / T, v0, v1, n ? ri : c, roof: n) }
                    if !V.at(i, j + 1, k) { R.quad([V3(x0, y1, z1), V3(x1, y1, z1), V3(x1, y1, z0), V3(x0, y1, z0)], V3(0, 1, 0), 0, 0, 0, 0, inside(i, j + 1, k) ? ri : FFCity.ROOF, roof: true) }
                    if j > 0 && !V.at(i, j - 1, k) { R.quad([V3(x0, y0, z0), V3(x1, y0, z0), V3(x1, y0, z1), V3(x0, y0, z1)], V3(0, -1, 0), 0, 0, 0, 0, ri, roof: true) }
                } } }
                continue
            }
            var cuts: [Float] = [0]
            for y: Float in [3, 8, 16, 28, 42] where y > 0.5 && y < b.h - 0.5 { cuts.append(y) }
            cuts.append(b.h)
            let x0 = b.x0, x1 = b.x1, z0 = b.z0, z1 = b.z1, uo = b.u
            for q in 0..<(cuts.count - 1) {
                let ya = cuts[q], yb = cuts[q + 1], v0 = ya / T, v1 = yb / T
                W.quad([V3(x1, ya, z1), V3(x1, ya, z0), V3(x1, yb, z0), V3(x1, yb, z1)], V3(1, 0, 0), uo, uo + (z1 - z0) / T, v0, v1, c, roof: false)
                W.quad([V3(x0, ya, z0), V3(x0, ya, z1), V3(x0, yb, z1), V3(x0, yb, z0)], V3(-1, 0, 0), uo, uo + (z1 - z0) / T, v0, v1, c, roof: false)
                W.quad([V3(x0, ya, z1), V3(x1, ya, z1), V3(x1, yb, z1), V3(x0, yb, z1)], V3(0, 0, 1), uo, uo + (x1 - x0) / T, v0, v1, c, roof: false)
                W.quad([V3(x1, ya, z0), V3(x0, ya, z0), V3(x0, yb, z0), V3(x1, yb, z0)], V3(0, 0, -1), uo, uo + (x1 - x0) / T, v0, v1, c, roof: false)
            }
            R.quad([V3(x0, b.h, z1), V3(x1, b.h, z1), V3(x1, b.h, z0), V3(x0, b.h, z0)], V3(0, 1, 0), 0, 0, 0, 0, FFCity.ROOF, roof: true)
        } }
        let node = SCNNode()
        for (i, a) in B.enumerated() where !a.idx.isEmpty {
            let n = a.pos.count / 3
            let pd = a.pos.withUnsafeBufferPointer { Data(buffer: $0) }, nd = a.nor.withUnsafeBufferPointer { Data(buffer: $0) }
            let ud = a.uv.withUnsafeBufferPointer { Data(buffer: $0) }, cd = a.col.withUnsafeBufferPointer { Data(buffer: $0) }
            let s4 = MemoryLayout<Float>.size
            let srcs = [
                SCNGeometrySource(data: pd, semantic: .vertex, vectorCount: n, usesFloatComponents: true, componentsPerVector: 3, bytesPerComponent: s4, dataOffset: 0, dataStride: s4 * 3),
                SCNGeometrySource(data: nd, semantic: .normal, vectorCount: n, usesFloatComponents: true, componentsPerVector: 3, bytesPerComponent: s4, dataOffset: 0, dataStride: s4 * 3),
                SCNGeometrySource(data: ud, semantic: .texcoord, vectorCount: n, usesFloatComponents: true, componentsPerVector: 2, bytesPerComponent: s4, dataOffset: 0, dataStride: s4 * 2),
                SCNGeometrySource(data: cd, semantic: .color, vectorCount: n, usesFloatComponents: true, componentsPerVector: 3, bytesPerComponent: s4, dataOffset: 0, dataStride: s4 * 3)]
            let el = SCNGeometryElement(indices: a.idx, primitiveType: .triangles)
            let g = SCNGeometry(sources: srcs, elements: [el])
            g.materials = [i < 4 ? mats[i] : roofMat]
            let m = SCNNode(geometry: g); m.castsShadow = false
            node.addChildNode(m)
        }
        return node
    }

    // MARK: facade pictures (one 24 m tile each, after the web version's canvas textures)
    static func facade(_ style: Int) -> UIImage {
        let size: CGFloat = 512, n = 8, cell: CGFloat = 64
        let r = UIGraphicsImageRenderer(size: CGSize(width: size, height: size))
        return r.image { ctx in
            let g = ctx.cgContext
            func fill(_ c: UIColor, _ rc: CGRect) { g.setFillColor(c.cgColor); g.fill(rc) }
            func glass(_ rc: CGRect, _ hi: UIColor, _ lo: UIColor) {
                let cs = CGColorSpaceCreateDeviceRGB()
                if let gr = CGGradient(colorsSpace: cs, colors: [hi.cgColor, lo.cgColor] as CFArray, locations: [0, 1]) {
                    g.saveGState(); g.clip(to: rc); g.drawLinearGradient(gr, start: CGPoint(x: 0, y: rc.minY), end: CGPoint(x: 0, y: rc.maxY), options: []); g.restoreGState()
                }
                if Float.random(in: 0..<1) < 0.18 { fill(UIColor(white: 0.88, alpha: 0.55), CGRect(x: rc.minX, y: rc.minY, width: rc.width, height: rc.height * CGFloat.random(in: 0.2...0.6))) }
            }
            func v(_ a: CGFloat) -> CGFloat { a * CGFloat.random(in: 0.88...1.12) }
            switch style {
            case 0:   // silver curtain wall: tall panes, slim mullions, a dark spandrel at each slab
                fill(UIColor(ffHex: "#d6dee6"), CGRect(x: 0, y: 0, width: size, height: size))
                for rr in 0..<n { for cc in 0..<n {
                    let x = CGFloat(cc) * cell, y = CGFloat(rr) * cell
                    glass(CGRect(x: x + 3, y: y + 3, width: cell - 6, height: cell - 16), UIColor(red: v(0.78), green: v(0.86), blue: v(0.94), alpha: 1), UIColor(red: v(0.38), green: v(0.48), blue: v(0.6), alpha: 1))
                    fill(UIColor(ffHex: "#7d8a98"), CGRect(x: x + 3, y: y + cell - 13, width: cell - 6, height: 10))
                } }
            case 1:   // concrete with ribbon windows
                fill(UIColor(ffHex: "#e2dccf"), CGRect(x: 0, y: 0, width: size, height: size))
                for rr in 0..<n {
                    let y = CGFloat(rr) * cell
                    for cc in 0..<(n * 2) { glass(CGRect(x: CGFloat(cc) * 32 + 2, y: y + 20, width: 28, height: 30), UIColor(red: v(0.69), green: v(0.77), blue: v(0.84), alpha: 1), UIColor(red: v(0.24), green: v(0.32), blue: v(0.41), alpha: 1)) }
                    fill(UIColor(red: 0.16, green: 0.14, blue: 0.12, alpha: 0.35), CGRect(x: 0, y: y + 20, width: size, height: 4))
                    fill(UIColor(ffHex: "#f3efe6"), CGRect(x: 0, y: y + 50, width: size, height: 3))
                    for cc in 0...(n * 2) { fill(UIColor(ffHex: "#cfc8ba"), CGRect(x: CGFloat(cc) * 32 - 1, y: y + 20, width: 3, height: 30)) }
                }
            case 2:   // brick with stone lintels and sash windows
                fill(UIColor(ffHex: "#d4c2ae"), CGRect(x: 0, y: 0, width: size, height: size))
                for row in 0..<Int(size / 8) { for bx in -1..<Int(size / 22 + 1) {
                    let x = CGFloat(bx) * 22 + (row % 2 == 1 ? 11 : 0)
                    fill(UIColor(red: v(0.69), green: v(0.41), blue: v(0.31), alpha: 1), CGRect(x: x + 1, y: CGFloat(row) * 8 + 1, width: 20, height: 6))
                } }
                for rr in 0..<n { for cc in 0..<(n / 2 * 2) {
                    let x = CGFloat(cc) * cell + 16, y = CGFloat(rr) * cell + 12
                    fill(UIColor(ffHex: "#e8e0d2"), CGRect(x: x - 3, y: y - 5, width: 38, height: 5))
                    glass(CGRect(x: x, y: y, width: 32, height: 40), UIColor(red: v(0.6), green: v(0.66), blue: v(0.72), alpha: 1), UIColor(red: v(0.2), green: v(0.24), blue: v(0.28), alpha: 1))
                    fill(UIColor(ffHex: "#efe8dc"), CGRect(x: x, y: y + 19, width: 32, height: 2))
                } }
            default:  // dark steel tower: a tight grid of tinted glass
                fill(UIColor(ffHex: "#8c949c"), CGRect(x: 0, y: 0, width: size, height: size))
                for rr in 0..<(n * 2) { for cc in 0..<(n * 2) {
                    let x = CGFloat(cc) * 32, y = CGFloat(rr) * 32
                    glass(CGRect(x: x + 2, y: y + 2, width: 28, height: 24), UIColor(red: v(0.55), green: v(0.62), blue: v(0.7), alpha: 1), UIColor(red: v(0.16), green: v(0.2), blue: v(0.25), alpha: 1))
                } }
            }
        }
    }
}

extension UIColor {
    convenience init(ffHex: String) {
        var s = ffHex; if s.hasPrefix("#") { s.removeFirst() }
        let v = UInt32(s, radix: 16) ?? 0
        self.init(red: CGFloat((v >> 16) & 255) / 255, green: CGFloat((v >> 8) & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
    }
    convenience init(ffRGB v: UInt32) {
        self.init(red: CGFloat((v >> 16) & 255) / 255, green: CGFloat((v >> 8) & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
    }
}
