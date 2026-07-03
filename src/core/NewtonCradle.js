import * as THREE from 'three'
import { World } from '../physics/World.js'
import { Moving, getMaterialPhysicsPreset, SWING_PLANE_XY, SWING_PLANE_ZY } from '../physics/Moving.js'
import { Main } from '../graphics/Main.js'
import { CollisionSound } from '../audio/CollisionSound.js'

const CM_PER_UNIT = 10
const ENERGY_ZERO_THRESHOLD = 0.015
const DEFAULT_STRING_LENGTH_CM = 20

export class NewtonCradle {
  constructor(options = {}) {
    this.options = {
      ballCount: 5,
      ballRadius: 0.5,
      pivotY: 2.8,
      baseGap: 0.12,
      minReleaseAngle: 0.12,
      ballMaterial: 'metal',
      g: 9.81,
      c: 0.04,
      b: 0.03,
      restitution: 0.98,
      substeps: 16,
      liftBallCount: null,
      ...options
    }

    this.ballCount = this.options.ballCount ?? 5
    this.liftBallCount = this.options.liftBallCount ?? this.ballCount - 1
    this.ballRadius = this.options.ballRadius ?? 0.5
    this.pivotY = this.options.pivotY ?? 2.8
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
    this.frameLegHeight = null
    this.visualScale = 1
    this.running = false

    this.raycaster = new THREE.Raycaster()
    this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
    this.intersection = new THREE.Vector3()
    this.mouse = new THREE.Vector2()
    this.hoveredIndex = -1
    this.draggingIndex = -1
    this.draggingIndices = []
    this.dragDirection = null
    this.dragSwingPlane = SWING_PLANE_XY
    this.physicsActive = false
    this.lastDragAngle = 0
    this.lastDragTime = 0
    this.dragVelocity = 0
    this.zyDragStartClientY = 0
    this.zyDragStartAngle = 0
    this.zyDragPixelsPerRadian = 110
    this.energyDisplay = null
    this.energyTracking = false
    this.energySessionStart = 0
    this.orbitCameraActive = false
    this.lastOrbitX = 0
    this.lastOrbitY = 0
    this.orbitSensitivity = 0.005
    this.collisionSound = new CollisionSound()
    this.relocatingCradle = false
    this.relocateOffset = new THREE.Vector3()
    this.deskMovePlane = new THREE.Plane()
    this.cradleLocalPoint = new THREE.Vector3()
    this.dragPlanePoint = new THREE.Vector3()

    this.ready = this.main.whenEnvironmentReady().then((placement) => {
      if (placement) {
        this.applyDeskPlacement(placement)
      } else {
        this.initialize()
      }

      return this
    })

    this.setupInteraction()
  }

  applyDeskPlacement(placement) {
    this.visualScale = placement.visualScale ?? 0.2
    this.ballRadius = this.options.ballRadius ?? 0.5
    this.pivotY = this.options.pivotY ?? 2.8
    this.spacing = this.ballRadius * 2
    this.frameLegHeight = 3

    this.main.applyDeskPlacement(placement)

    this.main.clearCradle()
    this.moving.balls = []
    this.moving.clearPendingTransfer()
    this.physicsActive = false
    this.initialize()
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
    const pivotY = this.pivotY ?? this.options.pivotY ?? 2.8
    const ballRadius = this.ballRadius ?? this.options.ballRadius ?? 0.5
    const legHeight = this.frameLegHeight ?? ballRadius * 6
    const baseTopY = pivotY - legHeight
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

    this.frameLegHeight = layout.legHeight
    this.stringLength = this.computeStringLength()

    frame.position.set(0, this.pivotY, 0)
    this.main.addFrame(frame)

    this.main.createBalls(this.ballRadius, this.ballCount, this.ballMaterial)
    this.main.createStrings(this.ballCount, this.ballRadius)

    this.moving.setFrameBounds({
      innerLeft: layout.frameInnerLeft,
      innerRight: layout.frameInnerRight,
      outerLeft: layout.frameOuterLeft,
      outerRight: layout.frameOuterRight,
      innerFront: layout.frameInnerFront,
      innerBack: layout.frameInnerBack,
      outerFront: layout.frameOuterFront,
      outerBack: layout.frameOuterBack
    })

    for (let i = 0; i < this.ballCount; i++) {
      const pivotX = startX + i * this.spacing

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
    this.main.alignCradleBaseToDesk()

    if (this.main.deskPlacement) {
      this.main.focusCameraOnCradle(this.main.deskPlacement)
    }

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

  setDragPlaneForBall(ball, plane = SWING_PLANE_XY) {
    if (plane === SWING_PLANE_ZY) {
      this.dragPlanePoint.set(ball.pivotX, 0, ball.pivotZ ?? 0)
      this.main.cradleContent.localToWorld(this.dragPlanePoint)
      this.dragPlane.setFromNormalAndCoplanarPoint(
        new THREE.Vector3(1, 0, 0),
        this.dragPlanePoint
      )
      return
    }

    this.dragPlanePoint.set(0, 0, 0)
    this.main.cradleContent.localToWorld(this.dragPlanePoint)
    this.dragPlane.setFromNormalAndCoplanarPoint(
      new THREE.Vector3(0, 0, 1),
      this.dragPlanePoint
    )
  }

  getWorldPoint() {
    this.raycaster.setFromCamera(this.mouse, this.main.camera)

    if (!this.raycaster.ray.intersectPlane(this.dragPlane, this.intersection)) {
      return null
    }

    return this.intersection
  }

  getCradleLocalDragPoint() {
    const worldPoint = this.getWorldPoint()
    if (!worldPoint) return null

    this.cradleLocalPoint.copy(worldPoint)
    this.main.cradleContent.worldToLocal(this.cradleLocalPoint)
    return this.cradleLocalPoint
  }

  updateDragAngularVelocity(angle, now) {
    const dragDt = (now - this.lastDragTime) / 1000

    if (dragDt <= 0 || dragDt > 0.2) return

    const instantOmega = (angle - this.lastDragAngle) / dragDt
    const blend = 0.45

    this.dragVelocity =
      Math.abs(this.dragVelocity) < 1e-6
        ? instantOmega
        : this.dragVelocity * (1 - blend) + instantOmega * blend
  }

  getReleaseAngularVelocity(ballIndex, direction = null) {
    const ball =
      this.moving.balls[ballIndex] ??
      this.moving.getGroupReferenceBall(this.draggingIndices, direction)

    if (!ball) return this.dragVelocity

    if (Math.abs(this.dragVelocity) < 0.02) {
      return 0
    }

    return this.moving.clampAngularVelocity(ball, this.dragVelocity)
  }

  getBallIndexFromPointer() {
    this.raycaster.setFromCamera(this.mouse, this.main.camera)
    const hits = this.raycaster.intersectObjects(this.main.ballMeshes)

    if (hits.length === 0) return -1
    return hits[0].object.userData.ballIndex
  }

  getCradlePickHit() {
    this.raycaster.setFromCamera(this.mouse, this.main.camera)
    const hits = this.raycaster.intersectObjects(this.main.getCradlePickMeshes())

    return hits.length > 0 ? hits[0] : null
  }

  getDeskPlanePoint() {
    const surfaceY = this.main.getDeskSurfaceY()
    this.deskMovePlane.set(new THREE.Vector3(0, 1, 0), -surfaceY)
    this.raycaster.setFromCamera(this.mouse, this.main.camera)

    if (!this.raycaster.ray.intersectPlane(this.deskMovePlane, this.intersection)) {
      return null
    }

    return this.intersection
  }

  getCradleFootprint() {
    const scale = this.visualScale ?? 1
    const margin = this.ballRadius * 2.2 * scale
    const halfW = ((this.ballCount - 1) * this.spacing) * 0.5 * scale + margin
    const halfD = margin

    return { halfW, halfD }
  }

  beginCradleRelocate(event) {
    const point = this.getDeskPlanePoint()
    if (!point) return false

    this.relocatingCradle = true
    this.physicsActive = false
    this.relocateOffset.set(
      this.main.cradleContent.position.x - point.x,
      0,
      this.main.cradleContent.position.z - point.z
    )

    const canvas = this.main.renderer.domElement
    canvas.setPointerCapture(event.pointerId)
    canvas.style.cursor = 'move'
    return true
  }

  getDragGroup(grabbedIndex, direction) {
    if (direction === 'left') {
      const naturalCount = grabbedIndex + 1
      const count = Math.min(naturalCount, this.liftBallCount)
      return Array.from({ length: count }, (_, i) => i)
    }

    const naturalCount = this.ballCount - grabbedIndex
    const count = Math.min(naturalCount, this.liftBallCount)
    const start = this.ballCount - count

    return Array.from({ length: count }, (_, i) => start + i)
  }

  getLeadBallIndex(direction) {
    if (direction === 'left') return this.draggingIndices[0]
    return this.draggingIndices[this.draggingIndices.length - 1]
  }

  angleFromScreenDragZy(clientY, startClientY, startAngle, ballIndex) {
    const deltaScreenY = clientY - startClientY
    const angle = startAngle + deltaScreenY / this.zyDragPixelsPerRadian
    return this.moving.clampSingleBallAngle(ballIndex, angle)
  }

  angleFromPoint(point, leadBall, plane = SWING_PLANE_XY) {
    const dy = this.pivotY - point.y

    if (dy <= 0.001) return 0

    if (plane === SWING_PLANE_ZY) {
      const dz = point.z - leadBall.pivotZ
      return Math.atan2(dz, dy)
    }

    const dx = point.x - leadBall.pivotX
    return Math.atan2(dx, dy)
  }

  clearGroupHighlight(indices) {
    for (let i = 0; i < this.ballCount; i++) {
      this.main.setBallHighlight(i, indices.includes(i))
    }
  }

  onPointerDown(event) {
    this.collisionSound.resume()
    this.updatePointer(event)

    if (event.shiftKey && this.getCradlePickHit()) {
      if (this.beginCradleRelocate(event)) return
    }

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
    this.dragSwingPlane = event.ctrlKey ? SWING_PLANE_ZY : SWING_PLANE_XY

    if (this.dragSwingPlane === SWING_PLANE_ZY) {
      this.dragDirection = null
      this.draggingIndices = [index]
      this.zyDragStartClientY = event.clientY
      this.zyDragStartAngle = this.moving.balls[index]?.angle ?? 0
    } else if (index === 0) {
      this.dragDirection = 'left'
      this.draggingIndices = this.getDragGroup(index, this.dragDirection)
    } else if (index === this.ballCount - 1) {
      this.dragDirection = 'right'
      this.draggingIndices = this.getDragGroup(index, this.dragDirection)
    } else {
      this.dragDirection = null
      this.draggingIndices = [index]
    }

    this.moving.setGroupSwingPlane(this.draggingIndices, this.dragSwingPlane)
    this.setDragPlaneForBall(this.moving.balls[index], this.dragSwingPlane)

    this.clearGroupHighlight(this.draggingIndices)

    const canvas = this.main.renderer.domElement
    canvas.setPointerCapture(event.pointerId)
    canvas.style.cursor = 'grabbing'
  }

  onPointerMove(event) {
    this.updatePointer(event)

    if (this.relocatingCradle) {
      const point = this.getDeskPlanePoint()
      if (!point) return

      const { halfW, halfD } = this.getCradleFootprint()
      this.main.moveCradleOnDesk(
        point.x + this.relocateOffset.x,
        point.z + this.relocateOffset.z,
        halfW,
        halfD
      )
      return
    }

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
      const point = this.getCradleLocalDragPoint()
      if (!point) return

      const grabbedBall = this.moving.balls[this.draggingIndex]

      if (this.dragSwingPlane === SWING_PLANE_ZY) {
        let angle = this.angleFromScreenDragZy(
          event.clientY,
          this.zyDragStartClientY,
          this.zyDragStartAngle,
          this.draggingIndex
        )

        const now = performance.now()
        this.updateDragAngularVelocity(angle, now)
        this.moving.setBallAngle(this.draggingIndex, angle)
        this.lastDragAngle = angle
        this.lastDragTime = now

        if (Math.abs(angle) >= 0.02) {
          this.dragDirection = angle < 0 ? 'right' : 'left'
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

      if (!this.dragDirection) {
        const dx = point.x - grabbedBall.pivotX
        const dz = point.z - grabbedBall.pivotZ
        let angle = this.angleFromPoint(
          point,
          grabbedBall,
          this.dragSwingPlane
        )

        angle = this.moving.clampGroupAngle(
          this.draggingIndices,
          angle,
          this.dragDirection
        )

        const now = performance.now()
        this.updateDragAngularVelocity(angle, now)
        this.moving.setGroupAngles(this.draggingIndices, angle, this.dragDirection)
        this.lastDragAngle = angle
        this.lastDragTime = now

        if (this.dragSwingPlane === SWING_PLANE_ZY) {
          if (Math.abs(dz) > 0.04) {
            this.dragDirection = dz < 0 ? 'right' : 'left'
          }
        } else if (Math.abs(dx) > 0.04) {
          this.dragDirection = dx < 0 ? 'left' : 'right'
          this.draggingIndices = this.getDragGroup(
            this.draggingIndex,
            this.dragDirection
          )
          this.moving.setGroupSwingPlane(
            this.draggingIndices,
            this.dragSwingPlane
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

      let angle = this.angleFromPoint(point, leadBall, this.dragSwingPlane)

      angle = this.moving.clampGroupAngle(
        this.draggingIndices,
        angle,
        this.dragDirection
      )

      const now = performance.now()
      this.updateDragAngularVelocity(angle, now)
      this.moving.setGroupAngles(
        this.draggingIndices,
        angle,
        this.dragDirection
      )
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

      if (event.shiftKey && this.getCradlePickHit()) {
        canvas.style.cursor = 'move'
      } else if (index >= 0) {
        this.main.setBallHighlight(index, true)
        canvas.style.cursor = 'grab'
      } else {
        canvas.style.cursor = 'default'
      }
    } else if (event.shiftKey && this.getCradlePickHit()) {
      canvas.style.cursor = 'move'
    }
  }

  onPointerUp(event) {
    const canvas = this.main.renderer.domElement

    if (this.relocatingCradle) {
      this.relocatingCradle = false

      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId)
      }

      canvas.style.cursor = 'default'
      return
    }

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
        if (this.dragSwingPlane === SWING_PLANE_ZY) {
          const strikerIndex = this.draggingIndex
          const side =
            this.dragDirection ?? (angle < 0 ? 'right' : 'left')
          const neighborIndex =
            side === 'right' ? strikerIndex + 1 : strikerIndex - 1
          const hasNeighbor =
            neighborIndex >= 0 && neighborIndex < this.ballCount

          this.moving.setBallAngle(strikerIndex, angle)
          this.moving.setGroupSwingPlane([strikerIndex], SWING_PLANE_ZY)

          if (hasNeighbor) {
            this.moving.setPendingZyStrike(strikerIndex, side, angle)
          } else {
            this.moving.clearPendingTransfer()
          }

          this.moving.setBallAngularVelocity(
            strikerIndex,
            this.getReleaseAngularVelocity(strikerIndex)
          )
        } else {
          const side = this.dragDirection ?? (angle < 0 ? 'left' : 'right')
          const leadIndex = this.getLeadBallIndex(side)

          this.moving.setGroupAngles(this.draggingIndices, angle, side)
          this.moving.setPendingTransfer(
            [...this.draggingIndices],
            side,
            angle,
            this.dragSwingPlane
          )
          this.moving.setGroupAngularVelocity(
            this.draggingIndices,
            this.getReleaseAngularVelocity(leadIndex, side),
            side
          )
        }

        this.physicsActive = true

        const releaseState = this.moving.execute(1 / 60)
        this.main.updateBalls(releaseState, this.pivotY)
        this.playCollisionSounds()

        if (!this.energyTracking) {
          this.startEnergyTracking()
        } else {
          this.recordEnergy()
        }
      } else {
        if (this.dragSwingPlane === SWING_PLANE_ZY) {
          this.moving.setBallAngle(this.draggingIndex, 0)
        } else {
          this.moving.setGroupAngles(this.draggingIndices, 0)
        }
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
    this.dragSwingPlane = SWING_PLANE_XY

    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId)
    }

    canvas.style.cursor = 'default'

    const state = this.moving.getState()
    this.main.updateBalls(state, this.pivotY)
  }

  playCollisionSounds() {
    const events = this.moving.consumeCollisionEvents()
    this.collisionSound.play(events)
  }

  tick() {
    const deltaTime = Math.min(this.clock.getDelta(), 1 / 30)

    if (this.draggingIndex < 0 && this.physicsActive) {
      const state = this.moving.execute(deltaTime)
      this.main.updateBalls(state, this.pivotY)
      this.playCollisionSounds()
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
    const preset = getMaterialPhysicsPreset(material)

    this.ballMaterial = material
    this.options.ballMaterial = material
    this.world.setAirResistanceCoefficient(preset.airResistance)
    this.world.setPivotFrictionCoefficient(preset.pivotFriction)
    this.moving.setRestitution(preset.restitution)
    this.options.c = preset.airResistance
    this.options.b = preset.pivotFriction
    this.options.restitution = preset.restitution
    this.main.setBallMaterial(material)
    this.collisionSound.setMaterial(material)

    return { material, preset }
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

  setLiftBallCount(count) {
    const maxLift = Math.max(1, this.ballCount - 1)
    const next = Math.max(1, Math.min(maxLift, Math.round(count)))

    this.liftBallCount = next
    this.options.liftBallCount = next
    return next
  }

  getLiftBallCount() {
    return this.liftBallCount
  }

  setBallCount(count) {
    const nextCount = Math.max(2, Math.min(12, Math.round(count)))

    if (nextCount === this.ballCount) return nextCount

    this.ballCount = nextCount
    this.options.ballCount = nextCount
    this.liftBallCount = Math.min(
      this.liftBallCount ?? nextCount - 1,
      nextCount - 1
    )
    this.options.liftBallCount = this.liftBallCount
    this.rebuild()
    return nextCount
  }

  rebuild() {
    this.draggingIndex = -1
    this.draggingIndices = []
    this.dragDirection = null
    this.dragSwingPlane = SWING_PLANE_XY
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
    this.dragSwingPlane = SWING_PLANE_XY
    this.physicsActive = false
    this.energyTracking = false
    this.moving.reset()
    this.clearGroupHighlight([])
    this.energyDisplay?.reset()
    const state = this.moving.getState()
    this.main.updateBalls(state, this.pivotY)
  }
}
