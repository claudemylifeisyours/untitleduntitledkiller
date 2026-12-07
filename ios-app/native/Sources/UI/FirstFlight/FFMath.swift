import Foundation
import simd

/// Small maths shared by First Flight. Coordinates match the web version (three.js): y up, the camera looks down -z.
typealias V3 = SIMD3<Float>
typealias Q4 = simd_quatf

let fPI: Float = Float.pi

@inline(__always) func clampf(_ v: Float, _ a: Float, _ b: Float) -> Float { v < a ? a : (v > b ? b : v) }
@inline(__always) func lerpf(_ a: Float, _ b: Float, _ t: Float) -> Float { a + (b - a) * t }
@inline(__always) func rnd(_ a: Float, _ b: Float) -> Float { a + Float.random(in: 0..<1) * (b - a) }
@inline(__always) func smooth3(_ x: Float) -> Float { x * x * (3 - 2 * x) }
@inline(__always) func expK(_ dt: Float, _ k: Float) -> Float { 1 - Float(exp(Double(-dt * k))) }

/// a + the shortest turn from a to b, times t
func lerpAngle(_ a: Float, _ b: Float, _ t: Float) -> Float {
    let tau: Float = 2 * fPI
    var d: Float = (b - a + fPI).truncatingRemainder(dividingBy: tau)
    d = (d + tau).truncatingRemainder(dividingBy: tau) - fPI
    return a + d * t
}

/// The direction for a yaw and pitch (yaw 0 looks down -z).
func dirFrom(_ yaw: Float, _ pitch: Float) -> V3 {
    let cp: Float = cos(pitch)
    return V3(-sin(yaw) * cp, sin(pitch), -cos(yaw) * cp)
}

func qAxis(_ axis: V3, _ a: Float) -> Q4 { simd_quatf(angle: a, axis: axis) }
let AX_X = V3(1, 0, 0), AX_Y = V3(0, 1, 0), AX_Z = V3(0, 0, 1)

/// three.js Euler in its default 'XYZ' order: q = qx * qy * qz
func qEuler(_ e: V3) -> Q4 {
    let qx = qAxis(AX_X, e.x), qy = qAxis(AX_Y, e.y), qz = qAxis(AX_Z, e.z)
    return qx * qy * qz
}

/// Same hash as the web version, so the island city has the same buildings in the same places.
func hash3(_ a: Int, _ b: Int, _ c: Int) -> Float {
    let ua = UInt32(truncatingIfNeeded: a), ub = UInt32(truncatingIfNeeded: b), uc = UInt32(truncatingIfNeeded: c)
    var h: UInt32 = ua &* 374761393
    h = h &+ (ub &* 668265263)
    h = h &+ (uc &* 1274126177)
    h = (h ^ (h >> 13)) &* 2246822519
    h = (h ^ (h >> 15)) &* 3266489917
    h ^= h >> 16
    return Float(Double(h) / 4294967296.0)
}

func hypot2(_ x: Float, _ z: Float) -> Float { (x * x + z * z).squareRoot() }

extension SIMD3 where Scalar == Float {
    var len: Float { simd_length(self) }
    var norm: V3 { let l = simd_length(self); return l > 1e-6 ? self / l : V3(0, 0, 0) }
    var hlen: Float { (x * x + z * z).squareRoot() }
}
