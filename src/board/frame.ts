import * as T from 'three'
import type { Panel } from './perfboard'

const yaw = -0.31
const elevation = 0.95

export function home(camera: T.OrthographicCamera, target: T.Vector3, panel: Panel) {
  const radius = Math.hypot(panel.w, panel.d) * 2.18 + 12
  target.set(panel.x, 0.55, panel.z)
  camera.position.setFromSphericalCoords(radius, Math.PI / 2 - elevation, yaw).add(target)
  camera.lookAt(target)
  camera.zoom = 1
}

export function frame(camera: T.OrthographicCamera, panel: Panel, width: number, height: number) {
  const c = Math.cos(yaw),
    s = Math.abs(Math.sin(yaw))
  const across = panel.w * c + panel.d * s
  const tall = (panel.w * s + panel.d * c) * Math.sin(elevation) + 3.55
  const scale = Math.max(across / (width * 0.89), tall / (height * 0.837))
  camera.left = (-scale * width) / 2
  camera.right = -camera.left
  camera.top = (scale * height) / 2
  camera.bottom = -camera.top
  camera.near = 0.2
  camera.far = Math.hypot(panel.w, panel.d) * 7 + 85
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}
