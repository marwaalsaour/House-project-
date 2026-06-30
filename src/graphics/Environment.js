import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const DEFAULT_MODEL_PATH = '/models/office_desk.glb'
const DEFAULT_TARGET_WIDTH = 12
const DEFAULT_FLOOR_Y = -1.1
const PHYSICS_CRADLE_WIDTH = 5.4

export class Environment {
  constructor(scene, envMap, options = {}) {
    this.scene = scene
    this.envMap = envMap
    this.floorY = options.floorY ?? DEFAULT_FLOOR_Y
    this.targetWidth = options.targetWidth ?? DEFAULT_TARGET_WIDTH
    this.modelPath = options.modelPath ?? DEFAULT_MODEL_PATH
    this.group = new THREE.Group()
    this.scene.add(this.group)
    this.model = null
  }

  async load() {
    try {
      const gltf = await new GLTFLoader().loadAsync(this.modelPath)
      const model = gltf.scene

      this.applyMeshSettings(model)
      this.fitModelToFloor(model)

      this.group.add(model)
      this.model = model
      return model
    } catch (error) {
      console.warn('تعذّر تحميل موديل البيئة:', this.modelPath, error)
      return null
    }
  }

  applyMeshSettings(object) {
    object.traverse((child) => {
      if (!child.isMesh) return

      child.castShadow = true
      child.receiveShadow = true

      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material]

      for (const material of materials) {
        if (!material) continue
        material.envMap = this.envMap
        material.needsUpdate = true
      }
    })
  }

  fitModelToFloor(model) {
    const bounds = new THREE.Box3().setFromObject(model)
    const size = bounds.getSize(new THREE.Vector3())
    const scale = this.targetWidth / Math.max(size.x, size.z, 0.001)
    model.scale.setScalar(scale)

    model.updateMatrixWorld(true)
    const fitted = new THREE.Box3().setFromObject(model)
    const center = fitted.getCenter(new THREE.Vector3())

    model.position.set(-center.x, this.floorY - fitted.min.y, -center.z)
  }

  setFloorY(y) {
    this.floorY = y
    if (!this.model) return

    this.model.updateMatrixWorld(true)
    const fitted = new THREE.Box3().setFromObject(this.model)
    this.model.position.y = this.floorY - fitted.min.y + this.model.position.y
  }

  getDeskPlacement(ballCount = 5) {
    if (!this.model) return null

    this.model.updateMatrixWorld(true)
    const modelBox = new THREE.Box3().setFromObject(this.model)
    const modelHeight = modelBox.max.y - modelBox.min.y
    const deskTop = this.findDeskSurface(modelBox, modelHeight)

    if (!deskTop) {
      const center = modelBox.getCenter(new THREE.Vector3())
      return {
        surfaceY: modelBox.min.y + modelHeight * 0.55,
        position: new THREE.Vector3(center.x, 0, center.z),
        visualScale: 0.2,
        ballCount
      }
    }

    const deskSurfaceY = deskTop.topY
    const deskObjects = this.collectDeskObjects(deskSurfaceY, deskTop, modelHeight)
    const phone = this.findPhone(deskObjects, deskTop)
    const obstacles = this.collectPlacementObstacles(
      deskObjects,
      deskSurfaceY,
      deskTop,
      phone
    )

    const visualScale = this.computeVisualScale(phone, deskTop, ballCount)
    const position = this.findCradlePosition({
      phone,
      deskTop,
      deskSurfaceY,
      visualScale,
      ballCount,
      obstacles
    })

    return {
      surfaceY: deskSurfaceY,
      position,
      visualScale,
      deskWidth: deskTop.size.x,
      deskBounds: {
        minX: deskTop.center.x - deskTop.size.x * 0.46,
        maxX: deskTop.center.x + deskTop.size.x * 0.46,
        minZ: deskTop.center.z - deskTop.size.z * 0.46,
        maxZ: deskTop.center.z + deskTop.size.z * 0.46
      },
      ballCount
    }
  }

  computeVisualScale(phone, deskTop, ballCount) {
    const cradlePhysicsWidth = (ballCount - 1) * 2 + 3.2
    const targetWidth = phone
      ? Math.max(phone.size.x, phone.size.z) * 2.35
      : Math.min(deskTop.size.x, deskTop.size.z) * 0.22

    return THREE.MathUtils.clamp(
      targetWidth / cradlePhysicsWidth,
      0.16,
      0.28
    )
  }

  findDeskSurface(modelBox, modelHeight) {
    const horizontalMeshes = []

    this.model.traverse((child) => {
      if (!child.isMesh) return

      const box = new THREE.Box3().setFromObject(child)
      const size = box.getSize(new THREE.Vector3())
      const area = size.x * size.z
      const maxHoriz = Math.max(size.x, size.z)
      const thin =
        size.y <= 0.14 && size.y <= maxHoriz * 0.1

      if (area < 0.8 || !thin) return

      horizontalMeshes.push({
        box,
        area,
        topY: box.max.y,
        minY: box.min.y,
        center: box.getCenter(new THREE.Vector3()),
        size
      })
    })

    horizontalMeshes.sort((a, b) => b.area - a.area)

    return (
      horizontalMeshes.find(
        (mesh) => mesh.topY > modelBox.min.y + modelHeight * 0.2
      ) ?? horizontalMeshes[0] ??
      null
    )
  }

  collectDeskObjects(deskSurfaceY, deskTop, modelHeight) {
    const items = []

    this.model.traverse((child) => {
      if (!child.isMesh) return

      const box = new THREE.Box3().setFromObject(child)
      const size = box.getSize(new THREE.Vector3())
      const area = size.x * size.z

      if (area >= deskTop.area * 0.85) return
      if (size.y < modelHeight * 0.003) return

      const center = box.getCenter(new THREE.Vector3())
      const sitsOnDesk =
        box.min.y >= deskSurfaceY - 0.12 && box.min.y <= deskSurfaceY + 0.02
      const stackedOnDesk =
        box.min.y > deskSurfaceY + 0.04 && box.min.y < deskSurfaceY + 0.35

      if (!sitsOnDesk && !stackedOnDesk) return

      const isBook =
        center.x < deskTop.center.x - deskTop.size.x * 0.18 ||
        (stackedOnDesk && size.y > 0.12) ||
        (sitsOnDesk && center.x < -2.2 && size.y > 0.14)

      items.push({
        name: child.name,
        box,
        size,
        area,
        center,
        minY: box.min.y,
        maxY: box.max.y,
        sitsOnDesk,
        stackedOnDesk,
        isBook
      })
    })

    return items
  }

  findPhone(deskObjects, deskTop) {
    const frontZ = deskTop.center.z + deskTop.size.z * 0.08

    const candidates = deskObjects.filter((item) => {
      if (!item.sitsOnDesk || item.isBook) return false
      if (item.center.z < frontZ) return false

      const foot = Math.max(item.size.x, item.size.z)
      const thin = Math.min(item.size.x, item.size.z)

      if (foot > 0.85 || foot < 0.25) return false
      if (item.size.y < 0.12 || item.size.y > 0.3) return false
      if (foot / thin > 2.4) return false
      if (item.size.y < 0.1 && foot > 0.65) return false

      return true
    })

    candidates.sort((a, b) => {
      const aScore =
        Math.abs(a.size.y - 0.18) * 3 +
        Math.abs(footprint(a) - 0.5) * 0.35 -
        a.center.z * 0.08
      const bScore =
        Math.abs(b.size.y - 0.18) * 3 +
        Math.abs(footprint(b) - 0.5) * 0.35 -
        b.center.z * 0.08
      return aScore - bScore
    })

    return candidates[0] ?? null

    function footprint(item) {
      return Math.max(item.size.x, item.size.z)
    }
  }

  collectPlacementObstacles(deskObjects, deskSurfaceY, deskTop, phone) {
    return deskObjects
      .filter((item) => {
        if (phone && item.name === phone.name) return false
        return item.sitsOnDesk || item.stackedOnDesk || item.isBook
      })
      .map((item) => ({
        minX: item.box.min.x,
        maxX: item.box.max.x,
        minZ: item.box.min.z,
        maxZ: item.box.max.z,
        topY: item.maxY
      }))
  }

  findCradlePosition({
    phone,
    deskTop,
    visualScale,
    ballCount,
    obstacles
  }) {
    const cradleWidth = PHYSICS_CRADLE_WIDTH * visualScale
    const cradleDepth = visualScale * 3.4
    const gap = visualScale * 1.2
    const halfW = cradleWidth * 0.5
    const halfD = cradleDepth * 0.5

    if (!phone) {
      return new THREE.Vector3(
        deskTop.center.x + deskTop.size.x * 0.08,
        0,
        deskTop.center.z + deskTop.size.z * 0.28
      )
    }

    const candidates = [
      new THREE.Vector3(
        phone.center.x - phone.size.x * 0.5 - halfW - gap,
        0,
        phone.center.z
      ),
      new THREE.Vector3(
        phone.center.x + phone.size.x * 0.5 + halfW + gap,
        0,
        phone.center.z
      )
    ]

    for (const spot of candidates) {
      if (this.isValidCradleSpot(spot, halfW, halfD, obstacles, deskTop)) {
        return spot
      }
    }

    return candidates[0]
  }

  isValidCradleSpot(spot, halfW, halfD, obstacles, deskTop) {
    const pad = suggestedPad(halfW)

    const cradleBox = {
      minX: spot.x - halfW - pad,
      maxX: spot.x + halfW + pad,
      minZ: spot.z - halfD - pad,
      maxZ: spot.z + halfD + pad
    }

    const deskBounds = {
      minX: deskTop.center.x - deskTop.size.x * 0.48,
      maxX: deskTop.center.x + deskTop.size.x * 0.48,
      minZ: deskTop.center.z - deskTop.size.z * 0.48,
      maxZ: deskTop.center.z + deskTop.size.z * 0.48
    }

    if (
      cradleBox.minX < deskBounds.minX ||
      cradleBox.maxX > deskBounds.maxX ||
      cradleBox.minZ < deskBounds.minZ ||
      cradleBox.maxZ > deskBounds.maxZ
    ) {
      return false
    }

    for (const obstacle of obstacles) {
      if (boxesOverlap(cradleBox, obstacle)) {
        return false
      }
    }

    return true

    function suggestedPad(halfWidth) {
      return Math.max(0.04, halfWidth * 0.08)
    }

    function boxesOverlap(a, b) {
      return !(
        a.maxX < b.minX ||
        a.minX > b.maxX ||
        a.maxZ < b.minZ ||
        a.minZ > b.maxZ
      )
    }
  }

  dispose() {
    if (!this.model) return

    this.model.traverse((child) => {
      if (!child.isMesh) return

      child.geometry?.dispose()

      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material]

      for (const material of materials) {
        material?.dispose()
      }
    })

    this.group.remove(this.model)
    this.model = null
  }
}
