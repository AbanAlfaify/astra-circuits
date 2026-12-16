import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
const PI = Math.PI,
  TAU = 2 * PI,
  vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const x = (row) => (row - 32) * 2.54,
  z = (col) =>
    [13.97, 11.43, 8.89, 6.35, 3.81, -3.81, -6.35, -8.89, -11.43, -13.97]['ABCDEFGHIJ'.indexOf(col)]
const hole = (s, h = 0) => [x(+s.slice(1)), h, z(s[0])]
function tex(w, h, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d')
  draw(g, w, h)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}
export function boardModel() {
  const root = new T.Group()
  root.name = 'Astra | AM receiver'
  const pieces = {},
    positions = {},
    hits = [],
    signals = []
  function group(name, point) {
    const a = new T.Group()
    a.name = name
    a.userData.key = name
    root.add(a)
    pieces[name] = a
    positions[name] = vec(...point)
    return a
  }
  const plastic = (color, roughness = 0.58, metalness = 0.015, options = {}) =>
    new T.MeshStandardMaterial({ color, roughness, metalness, ...options })
  const white = plastic(0xf2f1e9),
    sand = plastic(0xd9dbd5),
    black = plastic(0x171b20, 0.5),
    rubber = plastic(0x25292b, 0.88)
  const silver = plastic(0xc6cbd1, 0.26, 0.82),
    steel = plastic(0x69747c, 0.32, 0.73),
    copper = plastic(0xd47230, 0.24, 0.73)
  const brass = plastic(0xd4a351, 0.31, 0.76),
    gold = plastic(0xf0bd63, 0.27, 0.64),
    graphite = plastic(0x303438, 0.38, 0.15)
  const blue = plastic(0x1676ce, 0.37),
    teal = plastic(0x068b85, 0.45),
    red = plastic(0xd7312c, 0.42)
  function mesh(g, geometry, material, p, rot, shadow = true) {
    const obj = new T.Mesh(geometry, material)
    obj.castShadow = shadow
    obj.receiveShadow = true
    obj.position.set(...p)
    if (rot) obj.rotation.set(...rot)
    g.add(obj)
    return obj
  }
  const block = (g, p, s, m, r = 0, rot) =>
    mesh(g, r ? new RoundedBoxGeometry(...s, 2, r) : new T.BoxGeometry(...s), m, p, rot)
  const cylinder = (g, p, r, h, m, rt = r, rot, segments = 48) =>
    mesh(g, new T.CylinderGeometry(rt, r, h, segments), m, p, rot)
  const ring = (g, p, r, d, m, rot = [PI / 2, 0, 0]) => mesh(g, new T.TorusGeometry(r, d, 12, 80), m, p, rot)
  const sphere = (g, p, r, m) => mesh(g, new T.SphereGeometry(r, 36, 20), m, p)
  function bar(g, p1, p2, r, m, n = 16) {
    let a = vec(...p1),
      b = vec(...p2),
      obj = cylinder(g, a.clone().lerp(b, 0.5).toArray(), r, a.distanceTo(b), m, r, null, n)
    obj.quaternion.setFromUnitVectors(vec(0, 1, 0), b.sub(a).normalize())
    return obj
  }
  function wire(g, pts, r, m, seg = 42) {
    const curve = new T.CatmullRomCurve3(
      pts.map((p) => vec(...p)),
      false,
      'centripetal',
    )
    const tube = mesh(g, new T.TubeGeometry(curve, seg, r, 10, false), m, [0, 0, 0])
    return { tube, curve }
  }
  function label(g, p, w, h, map, rot = [-PI / 2, 0, 0], tint = 0xffffff) {
    const m = plastic(tint, 0.59, 0.02, {
      map,
      transparent: true,
      alphaTest: 0.18,
      depthWrite: false,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
    return mesh(g, new T.PlaneGeometry(w, h), m, p, rot, false)
  }
  function lettering(t, px, ink = '#f6f3e6', font = 'bold') {
    return tex(512, 128, (c, w, h) => {
      c.fillStyle = ink
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.font = font + ' ' + px + 'px Arial'
      c.fillText(t, w / 2, h * 0.52, w * 0.96)
    })
  }
  function cap(g, p, r, m) {
    const b = sphere(g, p, r, m)
    b.scale.y = 0.25
    return b
  }
  function pad(g, s, mat = black, h = 3.6) {
    const [X, _, Z] = hole(s)
    bar(g, [X, -0.45, Z], [X, 1, Z], 0.26, silver, 8)
    block(g, [X, 1 + h * 0.5, Z], [1.54, h, 1.54], mat, 0.16)
    return [X, 1 + h, Z]
  }
  function jumper(g, a, b, m, points, r = 0.56, live = false) {
    const start = pad(g, a),
      end = pad(g, b)
    const { curve } = wire(g, [start, ...points, end], r, m, 48)
    if (live) signals.push(curve)
    return curve
  }
  // A conventional 63-row, two-bank, 2.54 mm pitch breadboard. A faces the viewer.
  const board = group('board', [5, 0, 20])
  const width = 165,
    depth = 55
  block(board, [0, -7.8, 0], [164.4, 1.45, 54.6], plastic(0xadbbb9), 0.62)
  block(board, [0, -4.2, 0], [width, 6.9, depth], white, 0.78)
  block(board, [0, -0.86, 0], [164.5, 1.3, 54.6], sand, 0.3)
  for (const side of [-1, 1]) {
    block(board, [0, -1.5, side * 9.79], [164.92, 2.94, 15.63], white, 0.27)
    block(board, [0, -1.5, side * 22.65], [164.92, 2.94, 9.25], white, 0.27)
    for (const end of [-1, 1]) {
      for (const i of [-1, 0, 1])
        block(board, [end * (40 + i * 34), -4, side * 27.53], [4.15, 3.1, 1.16], white, 0.22)
    }
  }
  block(board, [0, -0.73, 0], [164.56, 0.57, 3.72], plastic(0xc8cac4), 0.19)
  const toptex = tex(4096, 1370, (c, w, h) => {
    c.translate(w / 2, h / 2)
    c.scale(w / width, h / depth)
    function print(t, a, b, font, ink, turn = 0) {
      c.save()
      c.translate(a, b)
      c.rotate(turn)
      c.scale(0.01, 0.01)
      c.font = font
      c.fillStyle = ink
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(t, 0, 6)
      c.restore()
    }
    function port(X, Z) {
      c.fillStyle = 'rgba(255,255,255,.9)'
      c.fillRect(X - 0.79, Z - 0.7, 1.58, 1.58)
      c.fillStyle = '#bec1bb'
      c.fillRect(X - 0.8, Z - 0.8, 1.6, 1.6)
      c.fillStyle = '#989c94'
      c.beginPath()
      c.moveTo(X - 0.8, Z + 0.8)
      c.lineTo(X - 0.8, Z - 0.8)
      c.lineTo(X + 0.8, Z - 0.8)
      c.lineTo(X + 0.56, Z - 0.54)
      c.lineTo(X - 0.53, Z - 0.46)
      c.lineTo(X - 0.53, Z + 0.62)
      c.fill()
      c.fillStyle = '#393e3e'
      c.fillRect(X - 0.54, Z - 0.54, 1.08, 1.08)
      c.fillStyle = '#191f23'
      c.fillRect(X - 0.47, Z - 0.52, 0.94, 0.69)
      c.fillStyle = '#737878'
      c.fillRect(X - 0.45, Z + 0.32, 0.9, 0.13)
    }
    for (let i = 1; i <= 63; i++) {
      for (const col of 'ABCDEFGHIJ') port(x(i), z(col))
      if (i % 5 === 0 || i === 1 || i === 63) {
        for (const side of [1, -1]) print(i, x(i), side * 16.37, 'bold 131px Arial', '#505d63')
      }
    }
    for (const side of [1, -1]) {
      for (const col of 'ABCDEFGHIJ') print(col, side * 80.66, z(col), 'bold 130px Arial', '#4b565c')
      for (let j = 0; j < 2; j++) {
        const sign = j === 0 ? -1 : 1,
          ink = sign === 1 ? '#de453d' : '#2874b5'
        c.fillStyle = ink
        c.fillRect(-76.8, side * (22.52 + sign * 3.59) - 0.16, 153.6, 0.32)
        for (const k of [-1, 1])
          print(j === 0 ? '−' : '+', k * 79.3, side * (22.5 + sign * 1.79), 'bold 222px Arial', ink)
        for (let i = 0; i < 50; i++) {
          let X = (i + Math.floor(i / 5) - 29) * 2.54
          port(X, side * (22.48 + sign * 1.27))
        }
      }
    }
  })
  label(board, [0, 0.012, 0], 165, 55, toptex)
  // Small, soft occlusion at the feet and bodied parts. All jumper ends use the same coordinate map.
  function contact(g, a, b, w, d, alpha = 0.44) {
    const map = tex(160, 160, (c) => {
      c.translate(80, 80)
      let gr = c.createRadialGradient(0, 0, 6, 0, 0, 80)
      gr.addColorStop(0, 'rgba(14,23,35,' + alpha + ')')
      gr.addColorStop(0.52, 'rgba(20,33,48,' + alpha * 0.48 + ')')
      gr.addColorStop(1, 'rgba(22,31,43,0)')
      c.fillStyle = gr
      c.fillRect(-80, -80, 160, 160)
    })
    const mat = new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    })
    let o = mesh(g, new T.PlaneGeometry(w, d), mat, [a, 0.04, b], [-PI / 2, 0, 0], false)
    o.receiveShadow = false
    o.renderOrder = 1
  }
  const battery = group('battery', [-66.4, 17.65, 1])
  const BX = -66.4
  contact(battery, BX, 0, 44, 72, 0.72)
  block(battery, [BX, 8.94, 0], [26, 17.56, 44], plastic(0x202b33, 0.36, 0.16), 2.0)
  block(battery, [BX, 8.95, -15], [26.22, 17.68, 14.65], copper, 1.7)
  block(battery, [BX, 8.94, -21.6], [25.5, 16.95, 1.2], steel, 0.59)
  block(battery, [BX, 8.94, -22.2], [24.7, 16.36, 1.38], black, 0.59)
  block(battery, [BX, 8.94, 21.55], [25.18, 16.74, 1.5], steel, 0.71)
  block(battery, [BX, 8.94, 21.98], [23.84, 15.38, 1.1], rubber, 0.46)
  block(battery, [BX, 8.96, -7.9], [26, 17.71, 0.76], gold, 0.16)
  const bmap = tex(512, 662, (c) => {
    c.textAlign = 'center'
    c.fillStyle = '#f3f5ee'
    c.font = 'bold 261px Arial'
    c.fillText('9V', 256, 258, 455)
    c.font = 'bold 52px Arial'
    c.fillStyle = '#ffb675'
    c.fillText('A L K A L I N E', 256, 357, 416)
    c.fillStyle = '#eef4f5'
    c.fillRect(47, 413, 418, 4)
    c.font = 'bold 76px Arial'
    c.fillText('ASTRA', 256, 522)
    c.font = '32px Arial'
    c.fillText('6LR61    •    MN1604', 256, 594, 425)
  })
  label(battery, [BX, 17.755, 6.61], 22, 26.8, bmap)
  for (let sign of [-1, 1]) {
    let a = BX + sign * 6.12
    cylinder(battery, [a, 8.94, -23.82], 3.22, 2.42, silver, 3.22, [PI / 2, 0, 0], sign < 0 ? 8 : 36)
    cylinder(battery, [a, 8.94, -24.75], 3.46, 0.84, steel, 3.44, [PI / 2, 0, 0])
    label(battery, [a, 17.815, -14], 7.1, 5.75, lettering(sign < 0 ? '−' : '+', 127, '#32211b'))
  }
  block(battery, [BX, 8.94, -25.89], [21.45, 10.22, 2.5], rubber, 1.15)
  wire(
    battery,
    [
      [BX + 4, 9, -26.3],
      [-57, 10, -30],
      [-41, 11, -32],
      [-24, 10, -26],
      [-17.8, 7.5, -16],
      hole('H26', 1.65),
    ],
    0.68,
    red,
  )
  wire(
    battery,
    [
      [BX - 3, 8, -26.3],
      [-58, 7, -32.4],
      [-52.55, 5.3, -23],
      [-52, 4.25, -4],
      [-51, 3.8, 21],
      [-43, 6.3, 25],
      [-20, 7.3, 23],
      [-12, 4, 21],
      [-9.6, 3.8, 15.45],
      [-10.35, 3.2, 11.5],
      hole('B27', 1.55),
    ],
    0.65,
    black,
  )
  for (let s of ['H26', 'B27']) bar(battery, hole(s, -0.25), hole(s, 1.9), 0.32, silver)
  const coil = group('coil', [x(16.5), 10.5, 15.65]),
    IX = x(16.5)
  contact(coil, IX, 15.8, 13, 12)
  for (let i of [-1, 1])
    wire(
      coil,
      [
        hole(i < 0 ? 'A15' : 'A18'),
        [IX + i * 3.81, 1.25, 14],
        [IX + i * 3.3, 2.3, 15.7],
        [IX + i * 2.2, 2.85, 15.7],
      ],
      0.28,
      silver,
    )
  cylinder(coil, [IX, 6.1, 15.87], 2.92, 8.45, graphite)
  for (let h of [2.59, 10.05]) cylinder(coil, [IX, h, 15.87], 4.04, 1.42, black)
  cylinder(coil, [IX, 10.74, 15.87], 3.61, 0.34, graphite)
  const wind = []
  for (let i = 0; i <= 400; i++) {
    let t = i / 400,
      phi = t * TAU * 12
    wind.push([IX + 3.34 * Math.sin(phi), 3.37 + 5.96 * t, 15.87 + 3.34 * Math.cos(phi)])
  }
  wire(coil, wind, 0.244, plastic(0xe67b35, 0.23, 0.68), 500)
  label(coil, [IX, 10.96, 15.87], 5.75, 2.81, lettering('101', 112, '#f0e6cd'))
  const trim = group('trim', [x(16), 8.8, 5.32]),
    TX = x(16)
  contact(trim, TX, 5, 10, 9)
  for (let p of ['D15', 'D17']) bar(trim, hole(p), hole(p, 3.5), 0.285, silver)
  block(trim, [TX, 4.12, 5.43], [6.45, 5.76, 4.68], blue, 0.66)
  cylinder(trim, [TX, 7, 5.43], 2.82, 1.02, plastic(0xe5e7da))
  ring(trim, [TX, 7.64, 5.43], 2.43, 0.24, silver)
  const screw = new T.Group()
  trim.add(screw)
  screw.position.set(TX, 7.71, 5.43)
  cylinder(screw, [0, 0, 0], 1.94, 0.92, brass)
  block(screw, [0, 0.452, 0], [0.55, 0.13, 3.66], plastic(0x5c4320), 0.056)
  block(screw, [0, 0.452, 0], [2.04, 0.13, 0.53], plastic(0x5c4320), 0.05)
  wire(
    trim,
    [hole('C17'), hole('C17', 1.22), [x(17.5), 1.72, z('C')], hole('C18', 1.22), hole('C18')],
    0.325,
    teal,
  )
  const plus = group('extra', [-49.16, 9.6, 8.6])
  for (const [s, ox] of [
    ['B15', -1.64],
    ['A17', 1.64],
  ])
    wire(
      plus,
      [
        hole(s),
        hole(s, 0.75),
        [-46.4, 1.65, ox < 0 ? 8.5 : 11.5],
        [-49.16 + ox, 2.73, 9.12],
        [-49.16 + ox, 5.8, 9.12],
      ],
      0.21,
      silver,
    )
  const disc = sphere(plus, [-49.16, 7.5, 9.12], 3.15, plastic(0xf0872b, 0.27))
  disc.scale.z = 0.38
  label(plus, [-49.16, 7.47, 10.35], 4.35, 1.93, lettering('221', 114, '#462309'), [0, 0, 0])
  contact(plus, -49, 9.1, 8, 6)

  const detect = group('detector', [x(19), 3.6, 1.08])
  const DX = x(19),
    RX = x(19.5)
  contact(detect, DX, 1, 11, 5.5)
  contact(detect, RX, 11.4, 10.3, 4.8)
  const along = [0, 0, -PI / 2]
  wire(
    detect,
    [
      hole('E15'),
      [x(15), 0.65, 3.6],
      [-42.9, 1.07, 1.93],
      [-41.9, 2.6, 1.22],
      [-40, 2.9, 1.14],
      [DX - 1.7, 2.9, 1.14],
    ],
    0.213,
    silver,
  )
  wire(
    detect,
    [[DX + 1.55, 2.9, 1.14], [x(21) - 0.82, 2.9, 1.14], hole('E21', 1.55), hole('E21')],
    0.21,
    silver,
  )
  cylinder(detect, [DX, 2.9, 1.14], 0.982, 4.53, plastic(0xe05823, 0.17, 0.25), 0.982, along)
  for (let o of [-2.15, 2.15])
    cylinder(detect, [DX + o, 2.9, 1.14], 0.9, 0.41, plastic(0x9e542c, 0.32, 0.5), 0.9, along)
  cylinder(detect, [DX + 1.18, 2.9, 1.14], 1.01, 0.74, black, 1.01, along)
  wire(
    detect,
    [
      hole('B18'),
      hole('B18', 1.78),
      [RX - 2.6, 2.42, 11.43],
      [RX + 2.6, 2.42, 11.43],
      hole('B21', 1.78),
      hole('B21'),
    ],
    0.23,
    silver,
  )
  const body = plastic(0xe3bf85, 0.54)
  cylinder(detect, [RX, 2.42, 11.43], 1.08, 5.38, body, 1.08, along)
  for (let k of [-1, 1]) {
    let bb = sphere(detect, [RX + 2 * k, 2.42, 11.43], 1.21, body)
    bb.scale.x = 0.79
  }
  for (let [o, col] of [
    [-2.14, 0x78401c],
    [-0.86, 0x191512],
    [0.27, 0xf06916],
    [2.04, 0xb78f35],
  ]) {
    let r = Math.abs(o) > 1.6 ? 1.222 : 1.103
    cylinder(detect, [RX + o, 2.42, 11.43], r, 0.46, plastic(col, 0.33, 0.22), r, along)
  }
  const ant = group('antenna', [-33.75, 17, -27])
  const lead = pad(ant, 'C15', black, 4.25)
  const antennaPath = wire(
    ant,
    [
      lead,
      [-45.2, 13.35, 7.85],
      [-45, 20.75, -4],
      [-39, 20.3, -20],
      [-27.6, 17.3, -32],
      [-10.6, 15.5, -38.3],
      [11, 14.7, -40.4],
      [22, 14, -39.5],
    ],
    0.59,
    teal,
    90,
  )
  bar(ant, [21.5, 14, -39.5], [26, 13.68, -39.11], 1.05, black, 8)
  bar(ant, [25.8, 13.68, -39.15], [29.95, 13.4, -38.75], 0.35, silver, 10)
  const chip = group('chip', [x(25.5), 5.6, -0.1]),
    CX = x(25.5)
  contact(chip, CX, 0, 19.2, 13, 0.68)
  block(chip, [CX, 3.28, 0], [10.04, 4.41, 6.42], plastic(0x191c20, 0.59), 0.39)
  block(chip, [CX, 3.46, 0], [10.17, 0.29, 6.52], graphite, 0.074)
  for (let i = 0; i < 4; i++)
    for (let a of [-1, 1]) {
      const X = x(i + 24)
      block(chip, [X, 3.15, a * 3.26], [1.2, 0.26, 1.37], silver, 0.09)
      block(chip, [X, 2.26, a * 3.81], [0.94, 1.88, 0.27], silver, 0.09)
      block(chip, [X, 0.55, a * 3.81], [0.53, 1.73, 0.25], silver, 0.065)
    }
  const chiplabel = tex(512, 304, (c) => {
    c.textAlign = 'center'
    c.fillStyle = '#d9d4bf'
    c.font = 'bold 89px Arial'
    c.fillText('LM386', 265, 130)
    c.font = '48px monospace'
    c.fillText('N-1   •   8P', 287, 211)
    c.beginPath()
    c.arc(41, 260, 13, 0, TAU)
    c.fill()
    c.fillStyle = '#060708'
    c.beginPath()
    c.arc(-5, 152, 46, -PI / 2, PI / 2)
    c.fill()
    c.strokeStyle = '#53565b'
    c.lineWidth = 6
    c.stroke()
  })
  label(chip, [CX, 5.5, 0], 9.81, 5.95, chiplabel)
  const wires = group('leads', [x(21), 9.85, 14.92])
  jumper(
    wires,
    'D18',
    'C25',
    plastic(0x343c44, 0.43),
    [
      [-35.2, 7.45, 6.2],
      [-29.2, 8.45, 6.3],
      [-22.5, 7.33, 7.85],
      [-18.2, 6.65, 8.88],
    ],
    0.484,
  )
  jumper(
    wires,
    'E18',
    'C27',
    plastic(0x3f4851, 0.43),
    [
      [-35.58, 9.5, 4.5],
      [-31.3, 11.3, 7.7],
      [-23.3, 13.7, 13.5],
      [-15, 12.3, 13.6],
      [-12.25, 8.4, 10.9],
    ],
    0.467,
  )
  jumper(
    wires,
    'C21',
    'C26',
    plastic(0xe89c1a, 0.35),
    [
      [-27.7, 7.9, 11.65],
      [-24, 9.6, 14.79],
      [-18.41, 9.4, 14.38],
      [-15.3, 6.7, 11.42],
    ],
    0.56,
    true,
  )
  const output = group('output', [x(28.5), 16.9, -7.12]),
    OX = x(28.5)
  contact(output, OX, -7.17, 16, 15, 0.55)
  for (const row of [27, 30])
    wire(
      output,
      [
        hole('H' + row),
        hole('H' + row, 1.19),
        [OX + (row === 27 ? -1.83 : 1.83), 2.32, -6.78],
        [OX + (row === 27 ? -1.83 : 1.83), 4.21, -6.78],
      ],
      0.265,
      silver,
    )
  cylinder(output, [OX, 2.94, -7.12], 4.01, 0.97, rubber)
  const coat = tex(1024, 512, (c) => {
    c.fillStyle = '#122239'
    c.fillRect(0, 0, 1024, 512)
    c.fillStyle = '#e0e2de'
    c.fillRect(180, 0, 147, 512)
    c.fillStyle = '#3d4750'
    c.font = 'bold 86px Arial'
    c.textAlign = 'center'
    for (let h of [94, 252, 410]) {
      c.fillText('−', 253, h)
      c.beginPath()
      c.moveTo(199, h + 3)
      c.lineTo(253, h + 36)
      c.lineTo(307, h + 3)
      c.lineWidth = 10
      c.strokeStyle = '#354251'
      c.stroke()
    }
    c.fillStyle = '#f0e9d5'
    c.font = 'bold 80px Arial'
    for (const pt of [510, 855]) {
      c.fillText('150µF', pt, 160)
      c.font = 'bold 91px Arial'
      c.fillText('63 V', pt, 276)
      c.font = 'bold 80px Arial'
    }
    c.font = '52px Arial'
    c.fillText('105°C    •    150µF    •    63V', 659, 412)
  })
  const shell = cylinder(output, [OX, 9.53, -7.12], 4.22, 12.92, plastic(0xffffff, 0.31, 0.2, { map: coat }))
  for (let h of [3.79, 15.76]) ring(output, [OX, h, -7.12], 4.02, 0.234, plastic(0x0f1a24))
  cylinder(output, [OX, 16, -7.12], 3.71, 0.27, silver)
  for (let side of [1, -1])
    block(output, [OX, 16.128, -7.12], [6.13, 0.046, 0.17], steel, 0.03, [0, side * 0.792, 0])
  const sp = group('speaker', [45, 15, 0]),
    SX = 45
  contact(sp, SX, 0, 57, 54, 0.7)
  const tin = plastic(0xe2b459, 0.36, 0.75),
    dk = plastic(0x171a1f, 0.78)
  cylinder(sp, [SX, 2.93, 0], 10.3, 5.5, steel)
  cylinder(sp, [SX, 3.33, 0], 10.55, 2.77, graphite)
  cylinder(sp, [SX, 6.56, 0], 11.95, 1.97, tin)
  cylinder(sp, [SX, 8.21, 0], 9.04, 2.04, black)
  for (let j = 0; j < 5; j++) ring(sp, [SX, 8.08 + j * 0.36, 0], 9.08, 0.193, copper)
  const speakerHole = (r, phi, h) => [SX + Math.cos(phi) * r, h, Math.sin(phi) * r]
  for (let i = 0; i < 12; i++) {
    const a = (TAU * i) / 12
    const pr = new T.Group()
    sp.add(pr)
    pr.position.set(SX, 0, 0)
    pr.rotation.y = -a
    block(pr, [15.83, 10.2, 0], [11.37, 0.68, 4.98], tin, 0.28, [0, 0, 0.55])
  }
  function rimSection(profile, mat) {
    return mesh(
      sp,
      new T.LatheGeometry(
        profile.map(([r, h]) => new T.Vector2(r, h)),
        112,
      ),
      mat,
      [SX, 0, 0],
    )
  }
  rimSection(
    [
      [18.95, 12.82],
      [20.94, 12.82],
      [21.13, 13.88],
      [19.12, 13.88],
      [18.95, 12.82],
    ],
    tin,
  )
  ring(sp, [SX, 13.89, 0], 20.62, 0.67, brass)
  rimSection(
    [
      [18.3, 13.51],
      [20.02, 13.51],
      [20.02, 14.72],
      [18.3, 14.72],
      [18.3, 13.51],
    ],
    dk,
  )
  ring(sp, [SX, 14.68, 0], 19.34, 0.73, graphite)
  for (let i = 0; i < 8; i++) {
    const a = (TAU * i) / 8 + 0.19
    cylinder(sp, speakerHole(20.47, a, 14.52), 0.48, 0.12, steel, 0.48, null, 14)
  }
  const membrane = new T.Group()
  membrane.position.set(SX, 0, 0)
  sp.add(membrane)
  const pulp = tex(512, 256, (c, w, h) => {
    const data = c.createImageData(w, h)
    let seed = 83461
    for (let i = 0; i < w * h; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0
      const n = 128 + Math.round(100 * (seed / 4294967296 - 0.5))
      data.data[i * 4] = data.data[i * 4 + 1] = data.data[i * 4 + 2] = n
      data.data[i * 4 + 3] = 255
    }
    c.putImageData(data, 0, 0)
  })
  pulp.colorSpace = T.NoColorSpace
  const paper = plastic(0x383b41, 0.76, 0.02, { side: T.DoubleSide, bumpMap: pulp, bumpScale: 0.052 })
  const pts = [
    [0.1, 9.6],
    [5.5, 9.88],
    [9, 11.29],
    [12, 12.69],
    [14.7, 14],
    [15.7, 14.43],
    [16.3, 14.41],
    [16.75, 14.3],
    [16.97, 14.32],
    [17.41, 14.84],
    [18, 14.92],
    [18.74, 14.68],
    [19.23, 14.6],
  ]
  mesh(
    membrane,
    new T.LatheGeometry(
      pts.map(([r, h]) => new T.Vector2(r, h)),
      96,
    ),
    paper,
    [0, 0, 0],
  )
  ring(membrane, [0, 14.48, 0], 17.27, 1.254, plastic(0x181b1e, 0.51))
  ring(membrane, [0, 14.63, 0], 18.85, 0.22, rubber)
  for (let q of [10.55, 11.58, 12.65, 13.74])
    ring(membrane, [0, 11.94 + (q - 10.55) * 0.46, 0], q, 0.15, plastic(0x282c31, 0.76))
  const dome = sphere(membrane, [0, 10.5, 0], 6.29, plastic(0x161b20, 0.39))
  dome.scale.y = 0.61
  ring(membrane, [0, 10.34, 0], 6.36, 0.32, black)
  for (let a of [-1, 1]) {
    wire(
      membrane,
      [
        [-5.38, 10.8, a * 3.26],
        [-7.2, 11.71, a * 4.43],
        [-8, 12.01, a * 5.76],
      ],
      0.14,
      graphite,
    )
    cap(membrane, [-8, 11.99, a * 5.76], 0.73, black)
  }
  block(sp, [SX - 20.9, 9.51, 0], [6.41, 1.3, 13.14], plastic(0x145346), 0.34)
  for (let sign of [-1, 1]) {
    block(sp, [SX - 21.83, 10.32, 4.11 * sign], [3.54, 0.39, 3.38], gold, 0.18)
    cap(sp, [SX - 22.24, 10.65, 4.11 * sign], 1.18, silver)
    block(sp, [SX - 20.42, 10.59, 4.04 * sign], [0.26, 0.07, 1.48], white)
    if (sign < 0) block(sp, [SX - 20.42, 10.59, 4.04 * sign], [1.34, 0.08, 0.26], white)
  }
  const leadPos = wire(
    sp,
    [
      pad(sp, 'I30'),
      [-4.93, 7.43, -14.59],
      [2, 8.14, -15.36],
      [12.7, 6.88, -11.57],
      [19.34, 9.51, -5.19],
      [22.94, 10.97, -4.11],
    ],
    0.64,
    plastic(0xd9412a, 0.33),
  )
  const leadNeg = wire(
    sp,
    [
      pad(sp, 'A27'),
      [-12.2, 7.67, 16.84],
      [-2.3, 8.41, 18.47],
      [11.43, 5.93, 14.3],
      [18.2, 7.46, 7.55],
      [22.8, 10.97, 4.11],
    ],
    0.63,
    black,
  )
  signals.push(leadPos.curve)
  for (const [name, g] of Object.entries(pieces))
    g.traverse((o) => {
      if (o.isMesh) {
        o.userData.part = name
        hits.push(o)
      }
    })
  return { root, pieces, positions, hits, signals, membrane, screw }
}

export class Viewer {
  constructor(canvas, select = () => {}, onRender = () => {}, exporting = false) {
    this.canvas = canvas
    const renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: exporting,
    })
    this.gl = renderer
    renderer.outputColorSpace = T.SRGBColorSpace
    renderer.toneMapping = T.NeutralToneMapping
    renderer.toneMappingExposure = 0.83
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFSoftShadowMap
    renderer.shadowMap.autoUpdate = false
    const scene = new T.Scene()
    this.scene = scene
    const pm = new T.PMREMGenerator(renderer),
      room = new RoomEnvironment()
    scene.environment = pm.fromScene(room, 0.035).texture
    scene.environmentIntensity = 0.71
    pm.dispose()
    room.dispose()
    const cam = new T.OrthographicCamera(-120, 120, 75, -75, 1, 900)
    this.cam = cam
    this.model = boardModel()
    scene.add(this.model.root)
    const key = new T.DirectionalLight(0xfff4e3, 2.25)
    key.position.set(-65, 173, 58)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    Object.assign(key.shadow.camera, { top: 84, bottom: -84, left: -104, right: 104, near: 10, far: 420 })
    key.shadow.camera.updateProjectionMatrix()
    key.shadow.bias = -0.00015
    key.shadow.normalBias = 0.075
    key.shadow.radius = 3
    scene.add(key)
    const fill = new T.DirectionalLight(0xd4e7ff, 0.78)
    fill.position.set(55, 100, -62)
    scene.add(fill)
    const rim = new T.DirectionalLight(0xfffcf3, 1.24)
    rim.position.set(93, 54, -55)
    scene.add(rim)
    scene.add(new T.HemisphereLight(0xf1f6ff, 0xfff4ec, 0.45))
    const shadow = tex(1024, 512, (g, w, h) => {
      g.fillStyle = 'rgba(35,46,60,1)'
      g.shadowColor = 'rgba(26,38,54,.40)'
      g.shadowBlur = 38
      g.fillRect(114, 126, w - 228, h - 252)
      g.shadowBlur = 54
      g.shadowColor = 'rgba(33,52,74,.28)'
      g.fillRect(122, 136, w - 244, h - 272)
    })
    let plane = new T.Mesh(
      new T.PlaneGeometry(211, 108),
      new T.MeshBasicMaterial({ map: shadow, opacity: 0.58, transparent: true, depthWrite: false }),
    )
    plane.rotation.x = -PI / 2
    plane.position.set(1.3, -8.6, -1.5)
    scene.add(plane)
    let ground = new T.Mesh(
      new T.PlaneGeometry(260, 240),
      new T.ShadowMaterial({ opacity: 0.14, transparent: true, depthWrite: false }),
    )
    ground.rotation.x = -PI / 2
    ground.position.y = -8.57
    ground.receiveShadow = true
    scene.add(ground)
    this.onRender = onRender
    this.select = select
    this.yaw = -0.32
    this.pitch = 0.879
    this.zoom = 1
    this.target = vec(-0.35, 4.75, -2.55)
    this.current = null
    this.width = 1
    this.height = 1
    this.dirty = true
    this.gl.shadowMap.needsUpdate = true
    const dots = new T.Group()
    scene.add(dots)
    const smat = new T.MeshBasicMaterial({ color: 0xffeb9a })
    this.pulses = this.model.signals.map((p, i) => {
      const o = new T.Mesh(new T.SphereGeometry(0.705, 14, 9), smat)
      dots.add(o)
      return o
    })
    this.motionGroup = dots
    dots.visible = false
    if (!exporting) this.bind()
  }
  bind() {
    const c = this.canvas,
      ray = new T.Raycaster()
    const pick = (e) => {
      const r = c.getBoundingClientRect()
      ray.setFromCamera(
        { x: (2 * (e.clientX - r.left)) / r.width - 1, y: 1 - (2 * (e.clientY - r.top)) / r.height },
        this.cam,
      )
      let hit = ray
        .intersectObjects(this.model.hits, false)
        .find((h) => this.model.pieces[h.object.userData.part].visible)
      return hit?.object.userData.part || null
    }
    let ptr = new Map(),
      dragged = false,
      d0 = 0,
      z0 = 1,
      originalXY
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      c.setPointerCapture(e.pointerId)
      this.anim = null
      ptr.set(e.pointerId, [e.clientX, e.clientY])
      originalXY = [e.clientX, e.clientY]
      dragged = ptr.size > 1
      if (ptr.size === 2) {
        const [a, b] = ptr.values()
        d0 = Math.hypot(a[0] - b[0], a[1] - b[1])
        z0 = this.zoom
      }
      c.classList.add('turning')
    })
    c.addEventListener('pointermove', (e) => {
      let prev = ptr.get(e.pointerId)
      if (!prev) {
        if (e.pointerType === 'mouse') {
          const k = pick(e)
          c.style.cursor = k && k !== 'board' ? 'pointer' : 'grab'
        }
        return
      }
      ptr.set(e.pointerId, [e.clientX, e.clientY])
      if (ptr.size === 2) {
        const [a, b] = ptr.values()
        this.magnify((z0 * Math.hypot(a[0] - b[0], a[1] - b[1])) / Math.max(d0, 1))
        dragged = true
        return
      }
      if (Math.hypot(e.clientX - originalXY[0], e.clientY - originalXY[1]) > 4) dragged = true
      if (!dragged) return
      if (e.shiftKey || e.altKey) {
        const delta = vec(-(e.clientX - prev[0]), e.clientY - prev[1], 0)
          .applyQuaternion(this.cam.quaternion)
          .multiplyScalar((this.cam.right - this.cam.left) / (this.width * this.zoom))
        this.target.add(delta)
        this.target.clamp(vec(-76, -5, -26), vec(76, 20, 26))
      } else {
        this.yaw -= (e.clientX - prev[0]) * 0.008
        this.pitch = T.MathUtils.clamp(this.pitch + (e.clientY - prev[1]) * 0.0075, 0.14, 1.567)
      }
      this.draw()
    })
    const end = (e) => {
      if (!ptr.has(e.pointerId)) return
      ptr.delete(e.pointerId)
      c.classList.remove('turning')
      if (!dragged && e.type === 'pointerup') this.select(pick(e))
    }
    c.addEventListener('pointerup', end)
    c.addEventListener('pointercancel', end)
    c.addEventListener('lostpointercapture', end)
    c.addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0.1) {
          e.preventDefault()
          this.magnify(this.zoom * Math.exp(-e.deltaY * 0.0015))
        }
      },
      { passive: false },
    )
    c.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === 'Home') {
        this.home()
        e.preventDefault()
        return
      }
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-'].includes(e.key)) return
      e.preventDefault()
      this.anim = null
      if (e.key === '+' || e.key === '=') this.magnify(this.zoom * 1.15)
      else if (e.key === '-') this.magnify(this.zoom / 1.15)
      else {
        this.yaw += e.key === 'ArrowLeft' ? -0.14 : e.key === 'ArrowRight' ? 0.14 : 0
        this.pitch = T.MathUtils.clamp(
          this.pitch + (e.key === 'ArrowUp' ? 0.12 : e.key === 'ArrowDown' ? -0.12 : 0),
          0.14,
          1.567,
        )
        this.draw()
      }
    })
  }
  size(w, h, dpr = Math.min(2.5, window.devicePixelRatio || 1)) {
    if (w < 2 || h < 2) return
    this.width = w
    this.height = h
    this.gl.setPixelRatio(dpr)
    this.gl.setSize(w, h, false)
    const a = w / h,
      span = Math.max(196, 110 * a)
    Object.assign(this.cam, { left: -span / 2, right: span / 2, top: span / a / 2, bottom: -span / a / 2 })
    this.draw()
  }
  setParts(trim, extra) {
    this.model.screw.rotation.y = ((trim - 2.5) / 57.5) * PI * 1.62
    if (this.model.pieces.extra.visible !== extra) this.gl.shadowMap.needsUpdate = true
    this.model.pieces.extra.visible = extra
    this.draw()
  }
  magnify(z) {
    this.anim = null
    this.zoom = T.MathUtils.clamp(z, 0.67, 4)
    this.draw()
  }
  pos(part) {
    const q = this.model.positions[part].clone().project(this.cam)
    return [(q.x * 0.5 + 0.5) * this.width, (-q.y * 0.5 + 0.5) * this.height]
  }
  easeTo(yaw, pitch, zoom, focus, duration = 450) {
    const at = performance.now(),
      previous = [this.yaw, this.pitch, this.zoom, this.target.clone()]
    const next = (this.anim = {})
    let turn = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw))
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) duration = 1
    const move = (t) => {
      if (next !== this.anim) return
      const a = Math.min(1, (t - at) / duration),
        b = a * a * (3 - 2 * a)
      this.yaw = previous[0] + turn * b
      this.pitch = previous[1] + (pitch - previous[1]) * b
      this.zoom = previous[2] + (zoom - previous[2]) * b
      this.target.lerpVectors(previous[3], focus, b)
      this.draw()
      if (a < 1) requestAnimationFrame(move)
      else this.anim = null
    }
    requestAnimationFrame(move)
  }
  home() {
    this.easeTo(-0.32, 0.879, 1, vec(-0.35, 4.75, -2.55))
  }
  overhead() {
    this.easeTo(0, 1.566, 1, vec(0, 4, -3.3))
  }
  focus(part) {
    if (!part || part === 'board') {
      this.home()
      return
    }
    const far = ['battery', 'speaker', 'antenna'].includes(part)
    const p = this.model.positions[part].clone()
    p.y = Math.min(p.y, 10)
    this.easeTo(
      part === 'output' ? 0.58 : part === 'extra' ? -1.23 : part === 'speaker' ? -0.15 : -0.29,
      far ? 0.95 : 1.1,
      far ? 1.57 : 2.65,
      p,
    )
  }
  audio(t, level) {
    this.model.membrane.position.y = level * 0.72 * Math.sin(2 * PI * 4.1 * t)
    this.motionGroup.visible = level > 0.011
    this.pulses.forEach((o, i) => {
      o.position.copy(this.model.signals[i].getPointAt((t * 0.85) % 1))
      o.scale.setScalar(0.92 + level * 0.34)
    })
    this.draw()
  }
  draw() {
    const yaw = this.yaw,
      pitch = this.pitch
    this.cam.position
      .copy(this.target)
      .add(
        vec(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(
          288,
        ),
      )
    this.cam.zoom = this.zoom
    this.cam.lookAt(this.target)
    this.cam.updateProjectionMatrix()
    this.cam.updateMatrixWorld()
    this.gl.render(this.scene, this.cam)
    this.onRender(this)
  }
}
