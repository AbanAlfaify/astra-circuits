import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Circuit } from '../types'
import { Assembly } from './assembly'
import { frame, home } from './frame'
import { Labels } from './labels'
import { disposeObject } from './parts'

export type BoardProps = {
  circuit: Circuit
  selected: string | null
  onSelect: (id: string | null) => void
  levels: Record<string, number>
  labels: boolean
  resetKey: number
  zoomKey: number
  onFallback: () => void
}

function studio(renderer: T.WebGLRenderer) {
  const room = new RoomEnvironment()
  const pmrem = new T.PMREMGenerator(renderer)
  try {
    return pmrem.fromScene(room, 0.035)
  } finally {
    room.dispose()
    pmrem.dispose()
  }
}

export class BoardView {
  private readonly scene = new T.Scene()
  private readonly board = new Assembly()
  private readonly camera = new T.OrthographicCamera()
  private readonly key = new T.DirectionalLight(0xfff6e4, 2.25)
  private readonly renderer: T.WebGLRenderer
  private readonly environment: T.WebGLRenderTarget
  private readonly controls: OrbitControls
  private readonly labels: Labels
  private readonly ray = new T.Raycaster()
  private readonly observer: ResizeObserver
  private dirtyLabels = true
  private animation = 0
  private width = 1
  private height = 1
  private props?: BoardProps
  private press?: { x: number; y: number; id: number }

  constructor(
    private canvas: HTMLCanvasElement,
    overlay: HTMLDivElement,
  ) {
    const context = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    })
    if (!context) throw Error('3D preview requires WebGL 2.')
    const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
    this.renderer = renderer
    renderer.outputColorSpace = T.SRGBColorSpace
    renderer.toneMapping = T.NeutralToneMapping
    renderer.toneMappingExposure = 0.84
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFSoftShadowMap
    renderer.shadowMap.autoUpdate = false
    const scene = this.scene
    try {
      this.environment = studio(renderer)
    } catch (error) {
      renderer.dispose()
      throw error
    }
    scene.environment = this.environment.texture
    scene.environmentIntensity = 0.7

    this.key.castShadow = true
    const mapSize = Math.min(2048, renderer.capabilities.maxTextureSize)
    this.key.shadow.mapSize.set(mapSize, mapSize)
    this.key.shadow.bias = -0.00014
    this.key.shadow.normalBias = 0.04
    const fill = new T.DirectionalLight(0xd4e7ff, 0.78)
    fill.position.set(55, 100, -62)
    const rim = new T.DirectionalLight(0xfffcf3, 1.18)
    rim.position.set(93, 54, -55)
    scene.add(
      this.key,
      this.key.target,
      fill,
      rim,
      new T.HemisphereLight(0xf1f6ff, 0xfff4ec, 0.45),
      this.board.root,
    )
    this.labels = new Labels(overlay, (id) => this.props?.onSelect(id))

    this.camera.position.set(0, 2, 1)
    const controls = new OrbitControls(this.camera, canvas)
    controls.minPolarAngle = 0.035
    controls.maxPolarAngle = Math.PI * 0.463
    controls.minZoom = 0.32
    controls.maxZoom = 11
    controls.rotateSpeed = 0.64
    controls.zoomSpeed = 0.85
    controls.zoomToCursor = true
    controls.screenSpacePanning = true
    controls.addEventListener('change', this.invalidate)
    this.controls = controls

    canvas.addEventListener('pointerdown', this.down)
    canvas.addEventListener('pointermove', this.move)
    canvas.addEventListener('pointerup', this.up)
    canvas.addEventListener('pointercancel', this.cancel)
    canvas.addEventListener('keydown', this.keydown)
    canvas.addEventListener('webglcontextlost', this.lost)
    this.observer = new ResizeObserver(this.resize)
    this.observer.observe(canvas)
  }

  private lost = () => {
    this.props?.onFallback()
  }

  private resize = () => {
    if (!this.props) return
    const width = (this.width = Math.max(1, this.canvas.clientWidth))
    const height = (this.height = Math.max(1, this.canvas.clientHeight))
    const ratio = Math.min(window.devicePixelRatio || 1, 2.25, Math.sqrt(4_500_000 / (width * height)))
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height, false)
    frame(this.camera, this.board.panel, width, height)
    this.invalidate()
  }

  private fit() {
    home(this.camera, this.controls.target, this.board.panel)
    this.controls.update()
    this.resize()
  }

  private zoom(steps: number) {
    const { minZoom, maxZoom } = this.controls
    this.camera.zoom = T.MathUtils.clamp(this.camera.zoom * Math.pow(1.235, steps), minZoom, maxZoom)
    this.camera.updateProjectionMatrix()
    this.controls.update()
    this.invalidate()
  }

  private light() {
    const { w, d, x, z } = this.board.panel
    const span = Math.hypot(w, d) * 0.54 + 3
    this.key.position.set(x - 0.93 * span, 2.63 * span, z + 0.91 * span)
    this.key.target.position.set(x, 0, z)
    const camera = this.key.shadow.camera
    Object.assign(camera, { top: span, bottom: -span, left: -span, right: span, near: 1, far: span * 5 })
    camera.updateProjectionMatrix()
    this.renderer.shadowMap.needsUpdate = true
  }

  sync(next: BoardProps) {
    const prev = this.props
    this.props = next
    let fit = !prev || prev.resetKey !== next.resetKey
    const oldPanel = prev && this.board.panel
    const changed = prev?.circuit !== next.circuit && this.board.load(next.circuit)
    if (changed) {
      this.light()
      this.labels.load(next.circuit.parts)
      const { x, z, w, d } = this.board.panel
      const target = this.controls.target
      const ratio = oldPanel ? Math.hypot(oldPanel.w, oldPanel.d) / Math.hypot(w, d) : 1
      if (
        ratio > 1.8 ||
        ratio < 0.55 ||
        Math.abs(target.x - x) > 0.35 * w ||
        Math.abs(target.z - z) > 0.35 * d
      )
        fit = true
      frame(this.camera, this.board.panel, this.width, this.height)
    }
    if (fit) this.fit()
    else if (prev && prev.zoomKey !== next.zoomKey) this.zoom(next.zoomKey - prev.zoomKey)
    if (changed || prev?.selected !== next.selected || prev?.labels !== next.labels) {
      this.board.select(next.selected)
      this.invalidate()
    }
    if (this.board.update(next.levels)) this.requestFrame()
  }

  private requestFrame() {
    if (!this.animation) this.animation = requestAnimationFrame(this.draw)
  }

  private invalidate = () => {
    this.dirtyLabels = true
    this.requestFrame()
  }

  private draw = () => {
    this.animation = 0
    if (!this.props || this.width <= 1 || this.height <= 1 || this.renderer.getContext().isContextLost())
      return
    this.renderer.render(this.scene, this.camera)
    if (this.dirtyLabels) {
      this.labels.draw(this.camera, this.width, this.height, this.props.selected, this.props.labels)
      this.dirtyLabels = false
    }
  }

  private pick(event: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect()
    this.ray.setFromCamera(
      new T.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((event.clientY - rect.top) / rect.height) * 2,
      ),
      this.camera,
    )
    return this.board.pick(this.ray)
  }

  private down = (event: PointerEvent) => {
    this.canvas.style.cursor = 'grabbing'
    if (event.isPrimary && event.button === 0 && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
      this.press = { x: event.clientX, y: event.clientY, id: event.pointerId }
    } else this.press = undefined
  }

  private move = (event: PointerEvent) => {
    if (this.press && Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) > 5) {
      this.press = undefined
    }
    if (!event.buttons && event.pointerType === 'mouse') {
      this.canvas.style.cursor = this.pick(event) ? 'pointer' : 'grab'
    }
  }

  private cancel = () => {
    this.press = undefined
    this.canvas.style.cursor = 'grab'
  }

  private up = (event: PointerEvent) => {
    if (this.press?.id === event.pointerId) this.props?.onSelect(this.pick(event))
    this.cancel()
  }

  private keydown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const { key } = event
    const x = Number(key === 'ArrowRight') - Number(key === 'ArrowLeft')
    const y = Number(key === 'ArrowUp') - Number(key === 'ArrowDown')
    if (key === 'Home' || key === '0') this.fit()
    else if (key === '+' || key === '=' || key === '-') this.zoom(key === '-' ? -1 : 1)
    else if (x || y) {
      const { target } = this.controls
      if (event.shiftKey) {
        const pan = new T.Vector3(x, y, 0).applyQuaternion(this.camera.quaternion)
        pan.multiplyScalar((this.camera.top * 0.11) / this.camera.zoom)
        this.camera.position.add(pan)
        target.add(pan)
      } else {
        const spherical = new T.Spherical().setFromVector3(this.camera.position.clone().sub(target))
        spherical.theta += x * 0.12
        spherical.phi = T.MathUtils.clamp(spherical.phi - y * 0.12, 0.035, Math.PI * 0.463)
        this.camera.position.setFromSpherical(spherical).add(target)
      }
      this.controls.update()
      this.invalidate()
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  dispose() {
    this.props = undefined
    this.observer.disconnect()
    this.controls.removeEventListener('change', this.invalidate)
    this.controls.dispose()
    this.canvas.removeEventListener('pointerdown', this.down)
    this.canvas.removeEventListener('pointermove', this.move)
    this.canvas.removeEventListener('pointerup', this.up)
    this.canvas.removeEventListener('pointercancel', this.cancel)
    this.canvas.removeEventListener('keydown', this.keydown)
    this.canvas.removeEventListener('webglcontextlost', this.lost)
    this.labels.clear()
    cancelAnimationFrame(this.animation)
    disposeObject(this.board.root)
    this.key.shadow.dispose()
    this.environment.dispose()
    const gl = this.renderer.getContext()
    this.renderer.dispose()
    if (!this.canvas.isConnected && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
