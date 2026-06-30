import * as THREE from 'three'
import { World } from '../physics/World.js'
import { Moving } from '../physics/Moving.js'
import { Main } from '../graphics/Main.js'
import { CRADLE_OFFSET } from '../graphics/DeskEnvironment.js'
import { computePivotY, getFrameLegHeight } from '../graphics/frameScale.js'

const CM_PER_UNIT = 10
const ENERGY_ZERO_THRESHOLD = 0.015
const DEFAULT_STRING_LENGTH_CM = 15

export class NewtonCradle {
  constructor(options = {}) {
    this.options = {
      ballCount: 5,
      ballRadius: 0.18,
      pivotY: null,
      baseGap: 0.12,
      minReleaseAngle: 0.12,
      ballMaterial: 'metal',
      g: 9.81,
      c: 0.04,
      b: 0.03,
      restitution: 0.98,
      substeps: 16,
      ...options
    }

    this.ballCount = this.options.ballCount ?? 5
    this.ballRadius = this.options.ballRadius ?? 0.18
    this.pivotY =
      this.options.pivotY ?? computePivotY(this.ballRadius)
    this.baseGap = this.options.baseGap
    this.minReleaseAngle = this.options.minReleaseAngle
    this.spacing = this.ballRadius * 2

    const stringLimits = this.getStringLengthLimits()

    this.options.stringLengthCm = THREE.MathUtils.clamp(
      options.stringLengthCm ?? DEFAULT_STRING_LENGTH_CM,
      stringLimits.minCm,
      stringLimits.maxCm
    )
    this.stringLengthCm = this.options.stringLengthCm

    this.clock = new THREE.Clock()
    this.main = new Main()
    this.world = new World({
      g: this.options.g,
      c: this.options.c,
      b: this.options.b
    })
    this.moving = new Moving(this.world, {
      substeps: this.options.substeps,
      material: this.options.ballMaterial,
      restitution: this.options.restitution
    })

    this.ballMaterial = this.options.ballMaterial ?? 'metal'
    this.stringLength = 0
    this.running = false

    this.raycaster = new THREE.Raycaster()
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
    this.intersection = new THREE.Vector3()
    this.mouse = new THREE.Vector2()
    this.hoveredIndex = -1
    this.draggingIndex = -1
    this.draggingIndices = []
    this.dragDirection = null
    this.physicsActive = false
    this.lastDragAngle = 0
    this.lastDragTime = 0
    this.dragVelocity = 0
    this.energyDisplay = null
    this.energyTracking = false
    this.energySessionStart = 0
    this.orbitCameraActive = false
    this.lastOrbitX = 0
    this.lastOrbitY = 0
    this.orbitSensitivity = 0.005

    this.initialize()
    this.setupInteraction()
  }

  setEnergyDisplay(display) {
    this.energyDisplay = display
  }

  startEnergyTracking() {
    this.energyTracking = true
    this.energySessionStart = performance.now()
    this.energyDisplay?.reset()
    this.energyDisplay?.show()
    this.recordEnergy()
  }

  stopEnergyTracking() {
    if (this.energyTracking && this.energyDisplay) {
      const elapsed = (performance.now() - this.energySessionStart) / 1000
      this.energyDisplay.update(
        { kinetic: 0, potential: 0, total: 0 },
        elapsed
      )
    }

    this.energyTracking = false
    this.energyDisplay?.hide()
  }

  isEnergyDepleted() {
    return this.moving.getEnergyState().total < ENERGY_ZERO_THRESHOLD
  }

  recordEnergy() {
    if (!this.energyDisplay || !this.energyTracking) return

    const elapsed = (performance.now() - this.energySessionStart) / 1000
    const energyState = this.moving.getEnergyState()
    this.energyDisplay.update(energyState, elapsed)
  }

  getStringLengthLimits() {
    const pivotY = this.pivotY ?? this.options.pivotY ?? computePivotY(this.ballRadius)
    const ballRadius = this.ballRadius ?? this.options.ballRadius ?? 0.18
    const frameLegHeight = getFrameLegHeight(ballRadius)
    const baseTopY = pivotY - frameLegHeight
    const maxUnits = pivotY - (baseTopY + ballRadius + 0.05)
    const minUnits = Math.max(ballRadius * 1.4, maxUnits * 0.72)

    return {
      minUnits,
      maxUnits,
      minCm: Math.ceil(minUnits * CM_PER_UNIT),
      maxCm: Math.floor(maxUnits * CM_PER_UNIT),
      defaultCm: THREE.MathUtils.clamp(
        DEFAULT_STRING_LENGTH_CM,
        Math.ceil(minUnits * CM_PER_UNIT),
        Math.floor(maxUnits * CM_PER_UNIT)
      )
    }
  }

  getStringLengthCm() {
    return this.stringLengthCm
  }

  computeStringLength() {
    const limits = this.getStringLengthLimits()
    const lengthUnits = this.stringLengthCm / CM_PER_UNIT

    return THREE.MathUtils.clamp(
      lengthUnits,
      limits.minUnits,
      limits.maxUnits
    )
  }

  initialize() {
    const totalWidth = (this.ballCount - 1) * this.spacing
    const startX = -totalWidth / 2

    const { group: frame, layout } =
      this.main.createFrame(totalWidth, this.ballRadius)

    this.stringLength = this.computeStringLength()

    frame.position.set(CRADLE_OFFSET.x, this.pivotY, CRADLE_OFFSET.z)
    this.main.addFrame(frame)

    this.main.createBalls(this.ballRadius, this.ballCount, this.ballMaterial)
    this.main.createStrings(this.ballCount, this.ballRadius)

    this.moving.setFrameBounds({
      innerLeft: layout.frameInnerLeft + CRADLE_OFFSET.x,
      innerRight: layout.frameInnerRight + CRADLE_OFFSET.x,
      outerLeft: layout.frameOuterLeft + CRADLE_OFFSET.x,
      outerRight: layout.frameOuterRight + CRADLE_OFFSET.x
    })

    for (let i = 0; i < this.ballCount; i++) {
      const pivotX = startX + i * this.spacing + CRADLE_OFFSET.x

      this.moving.addBall(
        pivotX,
        this.pivotY,
        this.stringLength,
        this.ballRadius,
        this.moving.getBallMass(this.ballRadius),
        0
      )
    }

    const state = this.moving.getState()
    this.main.updateBalls(state, this.pivotY)
    this.main.render()
  }

  setupInteraction() {
    const canvas = this.main.renderer.domElement

    this.onPointerDown = this.onPointerDown.bind(this)
    this.onPointerMove = this.onPointerMove.bind(this)
    this.onPointerUp = this.onPointerUp.bind(this)
    this.onWheel = this.onWheel.bind(this)

    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerup', this.onPointerUp)
    canvas.addEventListener('pointerleave', this.onPointerUp)
    canvas.addEventListener('wheel', this.onWheel, { passive: false })
    canvas.style.cursor = 'default'
  }

  onWheel(event) {
    event.preventDefault()

    const zoomAmount = event.deltaY * 0.006 * this.main.cameraDistance
    this.main.zoomCamera(zoomAmount)
  }

  updatePointer(event) {
    const rect = this.main.renderer.domElement.getBoundingClientRect()
    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
  }

  getWorldPoint() {
    this.raycaster.setFromCamera(this.mouse, this.main.camera)

    if (!this.raycaster.ray.intersectPlane(this.dragPlane, this.intersection)) {
      return null
    }

    return this.intersection
  }

  getBallIndexFromPointer() {
    this.raycaster.setFromCamera(this.mouse, this.main.camera)
    const hits = this.raycaster.intersectObjects(this.main.ballMeshes)

    if (hits.length === 0) return -1
    return hits[0].object.userData.ballIndex
  }

  getDragGroup(grabbedIndex, direction) {
    if (direction === 'left') {
      return Array.from({ length: grabbedIndex + 1 }, (_, i) => i)
    }

    return Array.from(
      { length: this.ballCount - grabbedIndex },
      (_, i) => grabbedIndex + i
    )
  }

  getLeadBallIndex(direction) {
    if (direction === 'left') return this.draggingIndices[0]
    return this.draggingIndices[this.draggingIndices.length - 1]
  }

  angleFromPoint(point, leadBall) {
    const dx = point.x - leadBall.pivotX
    const dy = this.pivotY - point.y

    if (dy <= 0.001) return 0

    return Math.atan2(dx, dy)
  }

  clearGroupHighlight(indices) {
    for (let i = 0; i < this.ballCount; i++) {
      this.main.setBallHighlight(i, indices.includes(i))
    }
  }

  onPointerDown(event) {
    this.updatePointer(event)
    const index = this.getBallIndexFromPointer()

    if (index < 0) {
      this.orbitCameraActive = true
      this.lastOrbitX = event.clientX
      this.lastOrbitY = event.clientY

      const canvas = this.main.renderer.domElement
      canvas.setPointerCapture(event.pointerId)
      canvas.style.cursor = 'grabbing'
      return
    }

    this.draggingIndex = index
    this.dragVelocity = 0
    this.lastDragAngle = 0
    this.lastDragTime = performance.now()
    this.physicsActive = false

    if (index === 0) {
      this.dragDirection = 'left'
    } else if (index === this.ballCount - 1) {
      this.dragDirection = 'right'
    } else {
      this.dragDirection = null
    }

    this.draggingIndices = this.dragDirection
      ? this.getDragGroup(index, this.dragDirection)
      : [index]

    this.clearGroupHighlight(this.draggingIndices)

    const canvas = this.main.renderer.domElement
    canvas.setPointerCapture(event.pointerId)
    canvas.style.cursor = 'grabbing'
  }

  onPointerMove(event) {
    this.updatePointer(event)

    if (this.orbitCameraActive) {
      const dx = event.clientX - this.lastOrbitX
      const dy = event.clientY - this.lastOrbitY

      this.lastOrbitX = event.clientX
      this.lastOrbitY = event.clientY

      this.main.orbitCamera(
        -dx * this.orbitSensitivity,
        dy * this.orbitSensitivity
      )
      return
    }

    if (this.draggingIndex >= 0) {
      const point = this.getWorldPoint()
      if (!point) return

      const grabbedBall = this.moving.balls[this.draggingIndex]

      if (!this.dragDirection) {
        const dx = point.x - grabbedBall.pivotX
        let angle = this.angleFromPoint(point, grabbedBall)

        angle = this.moving.clampGroupAngle(
          this.draggingIndices,
          angle,
          this.dragDirection
        )

        const now = performance.now()
        const dragDt = (now - this.lastDragTime) / 1000
        const prevAngle = this.lastDragAngle

        if (dragDt > 0) {
          this.dragVelocity = (angle - prevAngle) / dragDt
        }

        this.moving.setGroupAngles(this.draggingIndices, angle, side)
        this.lastDragAngle = angle
        this.lastDragTime = now

        if (Math.abs(dx) > 0.04) {
          this.dragDirection = dx < 0 ? 'left' : 'right'
          this.draggingIndices = this.getDragGroup(
            this.draggingIndex,
            this.dragDirection
          )
          this.clearGroupHighlight(this.draggingIndices)
        }

        if (!this.energyTracking && Math.abs(angle) >= 0.02) {
          this.startEnergyTracking()
        } else if (this.energyTracking) {
          this.recordEnergy()
        }

        const state = this.moving.getState()
        this.main.updateBalls(state, this.pivotY)
        return
      }

      const leadIndex = this.getLeadBallIndex(this.dragDirection)
      const leadBall = this.moving.balls[leadIndex]

      let angle = this.angleFromPoint(point, leadBall)

      angle = this.moving.clampGroupAngle(this.draggingIndices, angle)

      const now = performance.now()
      const dragDt = (now - this.lastDragTime) / 1000

      if (dragDt > 0) {
        this.dragVelocity = (angle - this.lastDragAngle) / dragDt
      }

      this.moving.setGroupAngles(this.draggingIndices, angle)
      this.lastDragAngle = angle
      this.lastDragTime = now

      if (!this.energyTracking && Math.abs(angle) >= 0.02) {
        this.startEnergyTracking()
      } else if (this.energyTracking) {
        this.recordEnergy()
      }

      const state = this.moving.getState()
      this.main.updateBalls(state, this.pivotY)
      return
    }

    const index = this.getBallIndexFromPointer()
    const canvas = this.main.renderer.domElement

    if (index !== this.hoveredIndex) {
      if (this.hoveredIndex >= 0) {
        this.main.setBallHighlight(this.hoveredIndex, false)
      }

      this.hoveredIndex = index

      if (index >= 0) {
        this.main.setBallHighlight(index, true)
        canvas.style.cursor = 'grab'
      } else {
        canvas.style.cursor = 'default'
      }
    }
  }

  onPointerUp(event) {
    const canvas = this.main.renderer.domElement

    if (this.orbitCameraActive) {
      this.orbitCameraActive = false

      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId)
      }

      canvas.style.cursor = 'default'
      return
    }

    if (this.draggingIndex < 0) return

    if (this.draggingIndices.length > 0) {
      const angle = this.lastDragAngle

      if (Math.abs(angle) >= this.minReleaseAngle) {
        const side = this.dragDirection ?? (angle < 0 ? 'left' : 'right')

        this.moving.setGroupAngles(this.draggingIndices, angle, side)
        this.moving.setPendingTransfer(
          this.draggingIndices.length,
          side,
          angle
        )
        this.moving.setGroupAngularVelocity(
          this.draggingIndices,
          this.dragVelocity,
          side
        )
        this.physicsActive = true

        const releaseState = this.moving.execute(1 / 60)
        this.main.updateBalls(releaseState, this.pivotY)

        if (!this.energyTracking) {
          this.startEnergyTracking()
        } else {
          this.recordEnergy()
        }
      } else {
        this.moving.setGroupAngles(this.draggingIndices, 0)
        this.moving.clearPendingTransfer()
        this.physicsActive = this.moving.hasMotion()

        if (!this.physicsActive) {
          this.stopEnergyTracking()
        }
      }
    }

    this.clearGroupHighlight([])
    this.draggingIndex = -1
    this.draggingIndices = []
    this.dragDirection = null

    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId)
    }

    canvas.style.cursor = 'default'

    const state = this.moving.getState()
    this.main.updateBalls(state, this.pivotY)
  }

  tick() {
    const deltaTime = Math.min(this.clock.getDelta(), 1 / 30)

    if (this.draggingIndex < 0 && this.physicsActive) {
      const state = this.moving.execute(deltaTime)
      this.main.updateBalls(state, this.pivotY)
      this.recordEnergy()

      if (this.moving.isAtRest()) {
        this.physicsActive = false
        this.moving.reset()
        this.stopEnergyTracking()
      } else if (
        !this.moving.isIdealEnvironment() &&
        this.isEnergyDepleted()
      ) {
        this.physicsActive = false
        this.moving.reset()
        this.stopEnergyTracking()
      }
    }

    this.main.render()
  }

  start() {
    if (this.running) return

    this.running = true
    this.clock.start()

    const loop = () => {
      if (!this.running) return

      requestAnimationFrame(loop)
      this.tick()
    }

    loop()
  }

  setStringLengthCm(cm) {
    const limits = this.getStringLengthLimits()
    const next = Math.round(
      THREE.MathUtils.clamp(Number(cm), limits.minCm, limits.maxCm)
    )

    if (next === this.stringLengthCm) return next

    this.stringLengthCm = next
    this.options.stringLengthCm = next
    this.rebuild()
    return next
  }

  setBallMaterial(type) {
    const material = this.moving.setMaterial(type)
    this.ballMaterial = material
    this.options.ballMaterial = material
    this.main.setBallMaterial(material)
    return material
  }

  setAirResistance(c) {
    const value = this.world.setAirResistanceCoefficient(Number(c))
    this.options.c = value
    return value
  }

  getAirResistance() {
    return this.world.getAirResistanceCoefficient()
  }

  setRestitution(e) {
    const value = this.moving.setRestitution(e)
    this.options.restitution = value
    return value
  }

  getRestitution() {
    return this.moving.getRestitution()
  }

  setPivotFriction(b) {
    const value = this.world.setPivotFrictionCoefficient(Number(b))
    this.options.b = value
    return value
  }

  getPivotFriction() {
    return this.world.getPivotFrictionCoefficient()
  }

  setBallCount(count) {
    const nextCount = Math.max(2, Math.min(12, Math.round(count)))

    if (nextCount === this.ballCount) return nextCount

    this.ballCount = nextCount
    this.options.ballCount = nextCount
    this.rebuild()
    return nextCount
  }

  rebuild() {
    this.draggingIndex = -1
    this.draggingIndices = []
    this.dragDirection = null
    this.physicsActive = false
    this.hoveredIndex = -1
    this.energyTracking = false
    this.energyDisplay?.reset()

    this.main.clearCradle()
    this.moving.balls = []
    this.moving.clearPendingTransfer()
    this.initialize()
  }

  reset() {
    this.draggingIndex = -1
    this.draggingIndices = []
    this.dragDirection = null
    this.physicsActive = false
    this.energyTracking = false
    this.moving.reset()
    this.clearGroupHighlight([])
    this.energyDisplay?.reset()
    const state = this.moving.getState()
    this.main.updateBalls(state, this.pivotY)
  }
}
