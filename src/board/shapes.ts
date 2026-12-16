import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export type Triplet = [number, number, number]
export const up: Triplet = [-Math.PI / 2, 0, 0]
export const across: Triplet = [0, 0, Math.PI / 2]
export const tau = Math.PI * 2
export const vec = (xyz: Triplet) => new T.Vector3(...xyz)

export function finish(color: T.ColorRepresentation, roughness = 0.52, metalness = 0.03) {
  return new T.MeshStandardMaterial({ color, roughness, metalness })
}

// Each assembly owns its resources. Materials are shared within a part, never across viewers.
export function finishes() {
  return {
    resin: finish(0x1b2025, 0.52),
    dark: finish(0x303942, 0.47),
    solder: finish(0xcdced1, 0.28, 0.8),
    steel: finish(0x85909c, 0.37, 0.77),
    brass: finish(0xeeba5c, 0.29, 0.75),
    copper: finish(0xd77435, 0.31, 0.74),
    enamel: finish(0xe9f2ef, 0.6),
    red: finish(0xcf3336, 0.4),
  }
}
export type Finishes = ReturnType<typeof finishes>

export function mesh<M extends T.Material>(
  group: T.Object3D,
  shape: T.BufferGeometry,
  material: M,
  position: Triplet,
  rotation?: Triplet,
  shadow = true,
) {
  const piece = new T.Mesh(shape, material)
  piece.position.set(...position)
  if (rotation) piece.rotation.set(...rotation)
  piece.castShadow = shadow
  piece.receiveShadow = true
  group.add(piece)
  return piece
}

export function block<M extends T.Material>(
  group: T.Object3D,
  at: Triplet,
  size: Triplet,
  material: M,
  bevel = 0,
  rotate?: Triplet,
) {
  const shape = bevel ? new RoundedBoxGeometry(...size, 1, bevel) : new T.BoxGeometry(...size)
  return mesh(group, shape, material, at, rotate)
}

export function cylinder<M extends T.Material>(
  group: T.Object3D,
  at: Triplet,
  r: number,
  height: number,
  material: M,
  rotation?: Triplet,
  rTop = r,
  sides = 32,
) {
  return mesh(group, new T.CylinderGeometry(rTop, r, height, sides), material, at, rotation)
}

export function torus(
  group: T.Object3D,
  at: Triplet,
  radius: number,
  tube: number,
  material: T.Material,
  rotate: Triplet = up,
  sides = 42,
) {
  return mesh(group, new T.TorusGeometry(radius, tube, 8, sides), material, at, rotate)
}

export function bead(group: T.Object3D, at: Triplet, radius: number, material: T.Material, scale?: Triplet) {
  const part = mesh(group, new T.SphereGeometry(radius, 24, 14), material, at)
  if (scale) part.scale.set(...scale)
  return part
}

export function rod(group: T.Object3D, from: Triplet, to: Triplet, r: number, mat: T.Material, sides = 12) {
  const a = vec(from)
  const b = vec(to)
  const midpoint = a.clone().lerp(b, 0.5)
  const shaft = cylinder(group, midpoint.toArray(), r, a.distanceTo(b), mat, undefined, r, sides)
  shaft.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.sub(a).normalize())
  return shaft
}

export function tube(
  group: T.Object3D,
  coordinates: Triplet[],
  r: number,
  mat: T.Material,
  steps = 20,
  sides = 8,
) {
  const path = new T.CatmullRomCurve3(coordinates.map(vec))
  return mesh(group, new T.TubeGeometry(path, steps, r, sides), mat, [0, 0, 0])
}

export function lathe<M extends T.Material>(
  group: T.Object3D,
  profile: [number, number][],
  material: M,
  at: Triplet = [0, 0, 0],
  rotation?: Triplet,
) {
  const shape = new T.LatheGeometry(
    profile.map(([r, h]) => new T.Vector2(r, h)),
    48,
  )
  return mesh(group, shape, material, at, rotation)
}

export type Paint = (ctx: CanvasRenderingContext2D, width: number, height: number) => void

export function ink(width: number, height: number, paint: Paint) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  paint(ctx, width, height)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

/** A flat, printed legend, projected along the local Y axis by default. */
export function print(
  group: T.Object3D,
  at: Triplet,
  width: number,
  height: number,
  paint: Paint,
  rotation: Triplet = up,
) {
  const texture = ink(384, Math.max(48, Math.min(512, Math.round((384 * height) / width))), paint)
  if (!texture) return
  const mat = new T.MeshStandardMaterial({
    map: texture,
    alphaTest: 0.14,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  })
  const label = mesh(group, new T.PlaneGeometry(width, height), mat, at, rotation, false)
  label.renderOrder = 1
}

export function inscription(text: string, color = '#f1f2df'): Paint {
  return (ctx, w, h) => {
    ctx.font = 'bold ' + Math.round(h * 0.86) + 'px Arial'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = color
    ctx.fillText(text, w / 2, h * 0.54, w * 0.96)
  }
}

export function disposeObject(object: T.Object3D) {
  const geometries = new Set<T.BufferGeometry>()
  const materials = new Set<T.Material>()
  const textures = new Set<T.Texture>()
  object.traverse((obj) => {
    if (!(obj instanceof T.Mesh || obj instanceof T.Sprite || obj instanceof T.Line)) return
    if (obj instanceof T.InstancedMesh) obj.dispose()
    // Three.js sprites share one built-in geometry.
    if (!(obj instanceof T.Sprite)) geometries.add(obj.geometry)
    const list = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const m of list) materials.add(m)
  })
  for (const mat of materials) {
    for (const property of Object.values(mat)) if (property instanceof T.Texture) textures.add(property)
    mat.dispose()
  }
  for (const geometry of geometries) geometry.dispose()
  for (const texture of textures) texture.dispose()
}

export function smallNumber(n: number, suffix = '') {
  const scales = [1e-12, 1e-9, 1e-6, 1e-3, 1, 1e3, 1e6, 1e9]
  let index = n === 0 ? 4 : 0
  while (index < scales.length - 1 && Math.abs(n) >= scales[index + 1]) index++
  const prefix = ['p', 'n', 'µ', 'm', '', 'k', 'M', 'G']
  return String(Number((n / scales[index]).toPrecision(3))) + prefix[index] + suffix
}
