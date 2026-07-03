export const SWING_PLANE_XY = 'xy'
export const SWING_PLANE_ZY = 'zy'

export const BALL_MATERIALS = {
  metal: {
    density: 1,
    hertzK: 95000,
    transferScale: 1,
    dampingScale: 1,
    airResistance: 0.04,
    restitution: 0.98,
    pivotFriction: 0.03,
    frameBounce: 0.85
  },
  rubber: {
    density: 0.38,
    hertzK: 14000,
    transferScale: 0.6,
    dampingScale: 2.4,
    airResistance: 0.12,
    restitution: 0.55,
    pivotFriction: 0.08,
    frameBounce: 0.35
  },
  plastic: {
    density: 0.62,
    hertzK: 48000,
    transferScale: 0.85,
    dampingScale: 1.5,
    airResistance: 0.07,
    restitution: 0.82,
    pivotFriction: 0.05,
    frameBounce: 0.55
  }
}

export function getMaterialPhysicsPreset(type) {
  const props = BALL_MATERIALS[type] ?? BALL_MATERIALS.metal

  return {
    airResistance: props.airResistance,
    restitution: props.restitution,
    pivotFriction: props.pivotFriction,
    frameBounce: props.frameBounce
  }
}

const REFERENCE_VOLUME = (4 / 3) * Math.PI * Math.pow(0.5, 3)

export class Moving {
  constructor(world, options = {}) {
    this.world = world
    this.balls = []
    this.substeps = options.substeps ?? 16
    this.pendingTransfer = null
    this.activeOutgoingGroup = null
    this.materialType = 'metal'
    this.restitution = options.restitution ?? 0.98
    this.hertzK = 95000
    this.transferScale = 1
    this.frameInnerLeft = null
    this.frameInnerRight = null
    this.frameOuterLeft = null
    this.frameOuterRight = null
    this.frameInnerFront = null
    this.frameInnerBack = null
    this.frameOuterFront = null
    this.frameOuterBack = null
    this.frameBallMargin = 0.01
    this.frameBounce = 0.85
    this.collisionEvents = []

    this.setMaterial(options.material ?? 'metal')
  }

  clearCollisionEvents() {
    this.collisionEvents = []
  }

  consumeCollisionEvents() {
    const events = this.collisionEvents
    this.collisionEvents = []
    return events
  }

  recordCollision(pairIndex, intensity) {
    if (intensity < 0.05) return

    this.collisionEvents.push({
      pairIndex,
      intensity: Math.min(1, intensity)
    })
  }

  getBallMass(radius = 0.5) {
    const props = BALL_MATERIALS[this.materialType] ?? BALL_MATERIALS.metal
    const volume = (4 / 3) * Math.PI * radius * radius * radius
    return props.density * (volume / REFERENCE_VOLUME)
  }

  getMaxAngularVelocity(ball) {
    const ballIndex = this.balls.indexOf(ball)

    if (this.pendingTransfer?.active) {
      const incoming = this.getIncomingGroupIndices()

      if (incoming?.includes(ballIndex)) {
        const releaseAngle = Math.abs(this.pendingTransfer.releaseAngle)

        if (releaseAngle > 0.01) {
          const height = ball.length * (1 - Math.cos(releaseAngle))
          const maxSpeed = Math.sqrt(2 * this.world.g * height) * 1.2
          return Math.max(maxSpeed / ball.length, 2)
        }

        const outerIndex =
          this.pendingTransfer.side === 'left'
            ? incoming[0]
            : incoming[incoming.length - 1]
        const outerBall = this.balls[outerIndex]
        if (outerBall) ball = outerBall
      }
    } else if (this.activeOutgoingGroup?.indices.includes(ballIndex)) {
      const leader = this.balls[this.activeOutgoingGroup.leaderIndex]
      if (leader) ball = leader
    }

    const { minAngle, maxAngle } = this.getBallAngleLimits(ball)
    const maxTheta = Math.max(Math.abs(minAngle), Math.abs(maxAngle), 0.05)
    const height = ball.length * (1 - Math.cos(maxTheta))
    const maxSpeed = Math.sqrt(2 * this.world.g * height) * 1.15
    return Math.max(maxSpeed / ball.length, 2)
  }

  clampAngularVelocity(ball, omega) {
    const limit = this.getMaxAngularVelocity(ball)
    return Math.max(-limit, Math.min(limit, omega))
  }

  isIdealEnvironment() {
    return (
      this.world.userC <= 0 &&
      this.world.userB <= 0 &&
      this.restitution >= 0.999
    )
  }

  setFrameBounds(bounds) {
    this.frameInnerLeft = bounds.innerLeft
    this.frameInnerRight = bounds.innerRight
    this.frameOuterLeft = bounds.outerLeft
    this.frameOuterRight = bounds.outerRight
    this.frameInnerFront = bounds.innerFront
    this.frameInnerBack = bounds.innerBack
    this.frameOuterFront = bounds.outerFront
    this.frameOuterBack = bounds.outerBack
  }

  isZyPlane(ball) {
    return ball.swingPlane === SWING_PLANE_ZY
  }

  getStrikeDisplacement(ball) {
    return ball.length * Math.sin(ball.angle)
  }

  getBallAngleLimits(ball) {
    const clearance = ball.radius + this.frameBallMargin
    const ballIndex = this.balls.indexOf(ball)
    const lastIndex = this.balls.length - 1
    const maxLiftAngle =
      Math.acos(Math.min(1, (ball.radius + 0.02) / ball.length)) - 0.003

    if (this.isZyPlane(ball)) {
      return {
        minAngle: -maxLiftAngle,
        maxAngle: maxLiftAngle
      }
    }

    if (
      this.frameInnerLeft == null ||
      this.frameInnerRight == null ||
      this.frameOuterLeft == null ||
      this.frameOuterRight == null
    ) {
      return { minAngle: -Math.PI / 2.2, maxAngle: Math.PI / 2.2 }
    }

    let minCenterX = this.frameInnerLeft + clearance
    let maxCenterX = this.frameInnerRight - clearance

    if (ballIndex === 0) {
      minCenterX = this.frameOuterLeft + clearance
    }

    if (ballIndex === lastIndex) {
      maxCenterX = this.frameOuterRight - clearance
    }

    const minSin = (minCenterX - ball.pivotX) / ball.length
    const maxSin = (maxCenterX - ball.pivotX) / ball.length
    const horizontalMin = Math.asin(Math.max(-1, Math.min(1, minSin)))
    const horizontalMax = Math.asin(Math.max(-1, Math.min(1, maxSin)))

    return {
      minAngle: Math.max(horizontalMin, -maxLiftAngle),
      maxAngle: Math.min(horizontalMax, maxLiftAngle)
    }
  }

  shouldClampBallToFrame(index) {
    if (this.pendingTransfer?.active) {
      const incoming = this.getIncomingGroupIndices()
      if (incoming?.includes(index)) {
        return index === this.getIncomingLeaderIndex()
      }
    }

    if (this.activeOutgoingGroup?.indices.includes(index)) {
      return index === this.activeOutgoingGroup.leaderIndex
    }

    return true
  }

  clampBallToFrame(ball) {
    let limits = this.getBallAngleLimits(ball)
    const ballIndex = this.balls.indexOf(ball)

    if (this.pendingTransfer?.active) {
      const incoming = this.getIncomingGroupIndices()

      if (
        incoming?.includes(ballIndex) &&
        ballIndex === this.getIncomingLeaderIndex()
      ) {
        limits = this.getBallAngleLimits(ball)
      }
    }

    const { minAngle, maxAngle } = limits

    if (ball.angle < minAngle) {
      ball.angle = minAngle
      if (ball.angularVelocity < 0) {
        ball.angularVelocity = this.isIdealEnvironment()
          ? -ball.angularVelocity
          : -ball.angularVelocity * this.restitution * 0.5
      }
    } else if (ball.angle > maxAngle) {
      ball.angle = maxAngle
      if (ball.angularVelocity > 0) {
        ball.angularVelocity = this.isIdealEnvironment()
          ? -ball.angularVelocity
          : -ball.angularVelocity * this.restitution * 0.5
      }
    }
  }

  clampAllBallsToFrame() {
    for (let i = 0; i < this.balls.length; i++) {
      if (this.shouldClampBallToFrame(i)) {
        this.clampBallToFrame(this.balls[i])
      }
    }
  }

  addBall(pivotX, pivotY, length, radius, mass, initialAngle = 0) {
    const ball = {
      pivotX,
      pivotY,
      pivotZ: 0,
      length,
      radius,
      mass,
      angle: initialAngle,
      swingPlane: SWING_PLANE_XY,
      angularVelocity: 0,
      gravityForce: 0,
      pendulumForce: 0,
      collisionForce: 0,
      totalForce: 0,
      acceleration: 0,
      momentum: 0,
      kineticEnergy: 0
    }

    this.balls.push(ball)
    return ball
  }

  getX(ball) {
    if (this.isZyPlane(ball)) return ball.pivotX

    return ball.pivotX + this.getStrikeDisplacement(ball)
  }

  getY(ball) {
    return ball.pivotY - ball.length * Math.cos(ball.angle)
  }

  getZ(ball) {
    if (this.isZyPlane(ball)) return ball.pivotZ + this.getStrikeDisplacement(ball)

    return ball.pivotZ
  }

  getCenterPosition(ball) {
    return {
      x: this.getX(ball),
      y: this.getY(ball),
      z: this.getZ(ball)
    }
  }

  getSwingTangent(ball) {
    const angle = ball.angle

    if (this.isZyPlane(ball)) {
      return { x: 0, y: Math.sin(angle), z: Math.cos(angle) }
    }

    return { x: Math.cos(angle), y: Math.sin(angle), z: 0 }
  }

  getCenterVelocity(ball) {
    const omega = ball.angularVelocity
    const L = ball.length
    const tangent = this.getSwingTangent(ball)

    return {
      x: tangent.x * L * omega,
      y: tangent.y * L * omega,
      z: tangent.z * L * omega
    }
  }

  uses3DContact(left, right) {
    return this.isZyPlane(left) || this.isZyPlane(right)
  }

  getCenterDistance(left, right) {
    const a = this.getCenterPosition(left)
    const b = this.getCenterPosition(right)

    return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
  }

  getPairSeparationNormal(left, right) {
    const a = this.getCenterPosition(left)
    const b = this.getCenterPosition(right)
    const dx = b.x - a.x
    const dy = b.y - a.y
    const dz = b.z - a.z
    const dist = Math.hypot(dx, dy, dz)

    if (dist < 1e-8) {
      return { nx: 1, ny: 0, nz: 0, dist: 0 }
    }

    return { nx: dx / dist, ny: dy / dist, nz: dz / dist, dist }
  }

  getPairApproachRate(left, right) {
    const { nx, ny, nz } = this.getPairSeparationNormal(left, right)
    const vLeft = this.getCenterVelocity(left)
    const vRight = this.getCenterVelocity(right)

    return (
      (vRight.x - vLeft.x) * nx +
      (vRight.y - vLeft.y) * ny +
      (vRight.z - vLeft.z) * nz
    )
  }

  getEffectiveMassAlongNormal(ball, nx, ny, nz) {
    const tangent = this.getSwingTangent(ball)
    const nDotT = tangent.x * nx + tangent.y * ny + tangent.z * nz

    if (Math.abs(nDotT) < 0.02) return Infinity

    const I = this.getMomentOfInertia(ball)
    const lever = ball.length * nDotT
    return I / (lever * lever)
  }

  applyImpulseToBall(ball, impulse, nx, ny, nz) {
    const tangent = this.getSwingTangent(ball)
    const nDotT = tangent.x * nx + tangent.y * ny + tangent.z * nz

    if (Math.abs(nDotT) < 0.02) return

    const deltaOmega = (impulse * ball.length * nDotT) / this.getMomentOfInertia(ball)
    ball.angularVelocity = this.clampAngularVelocity(
      ball,
      ball.angularVelocity + deltaOmega
    )
  }

  apply3DPairCollision(leftIndex, rightIndex) {
    const left = this.balls[leftIndex]
    const right = this.balls[rightIndex]
    if (!left || !right) return false

    const { nx, ny, nz, dist } = this.getPairSeparationNormal(left, right)
    const overlap = 2 * left.radius - dist
    const contactSlack = this.isIdealEnvironment() ? 0.05 : 0.002

    if (overlap < -contactSlack) return false

    const approachRate = this.getPairApproachRate(left, right)
    if (approachRate > -0.04) return false

    const vLeft = this.getCenterVelocity(left)
    const vRight = this.getCenterVelocity(right)
    const vRelN =
      (vRight.x - vLeft.x) * nx +
      (vRight.y - vLeft.y) * ny +
      (vRight.z - vLeft.z) * nz

    const mEffLeft = this.getEffectiveMassAlongNormal(left, nx, ny, nz)
    const mEffRight = this.getEffectiveMassAlongNormal(right, nx, ny, nz)

    if (!Number.isFinite(mEffLeft) || !Number.isFinite(mEffRight)) {
      return false
    }

    const invMassSum = 1 / mEffLeft + 1 / mEffRight
    const restitution = this.restitution
    const impulse = (-(1 + restitution) * vRelN) / invMassSum

    if (Math.abs(impulse) < 0.001) return false

    left.swingPlane = SWING_PLANE_ZY
    right.swingPlane = SWING_PLANE_ZY

    this.applyImpulseToBall(left, -impulse, nx, ny, nz)
    this.applyImpulseToBall(right, impulse, nx, ny, nz)

    const referenceMass = this.getBallMass(0.5)
    this.recordCollision(
      leftIndex,
      Math.min(1, Math.abs(impulse) / (referenceMass * 2.2))
    )

    return true
  }

  getPairGap(left, right) {
    const spacing = right.pivotX - left.pivotX

    return (
      spacing +
      this.getStrikeDisplacement(right) -
      this.getStrikeDisplacement(left)
    )
  }

  getMomentOfInertia(ball) {
    const rodInertia = ball.mass * ball.length * ball.length
    const spinInertia = 0.4 * ball.mass * ball.radius * ball.radius
    return rodInertia + spinInertia
  }

  getTangentialVelocity(ball) {
    return ball.angularVelocity * ball.length
  }

  getAngularAcceleration(ball, externalForces) {
    const tangentialForce =
      ball.pendulumForce +
      externalForces.airResistance +
      externalForces.pivotFriction
    const torque = tangentialForce * ball.length
    return torque / this.getMomentOfInertia(ball)
  }

  integrateAngularEuler(ball, deltaTime, externalForces) {
    const alpha = this.getAngularAcceleration(ball, externalForces)

    ball.angularAcceleration = alpha
    ball.angularVelocity = this.clampAngularVelocity(
      ball,
      ball.angularVelocity + alpha * deltaTime
    )
    ball.angle += ball.angularVelocity * deltaTime
    ball.acceleration = alpha * ball.length
  }

  getHorizontalVelocity(ball) {
    return this.getStrikeVelocity(ball)
  }

  getStrikeVelocity(ball) {
    const velocity = this.getTangentialVelocity(ball)
    return velocity * Math.cos(ball.angle)
  }

  setHorizontalVelocity(ball, vx) {
    this.setStrikeVelocity(ball, vx)
  }

  setStrikeVelocity(ball, strikeVelocity) {
    const cosAngle = Math.cos(ball.angle)

    if (Math.abs(cosAngle) < 0.06) return

    const omega = strikeVelocity / (ball.length * cosAngle)
    ball.angularVelocity = this.clampAngularVelocity(ball, omega)
  }

  weight(ball) {
    ball.gravityForce = this.world.calc_gravity(ball.mass)
    return ball.gravityForce
  }

  pendulum_force(ball) {
    ball.pendulumForce =
      -ball.mass * this.world.g * Math.sin(ball.angle)
    return ball.pendulumForce
  }

  calc_compression(d, r) {
    return Math.max(0, 2 * r - d)
  }

  hertz_contact(x, k = 50000) {
    if (x <= 0) return 0
    return k * Math.pow(x, 1.5)
  }

  momentum(ball) {
    const velocity = this.getTangentialVelocity(ball)
    ball.momentum = ball.mass * velocity
    return ball.momentum
  }

  angularMomentum(ball) {
    return this.getMomentOfInertia(ball) * ball.angularVelocity
  }

  kinetic_energy(ball) {
    const I = this.getMomentOfInertia(ball)
    ball.kineticEnergy = 0.5 * I * ball.angularVelocity * ball.angularVelocity
    return ball.kineticEnergy
  }

  potential_energy(ball) {
    const height = ball.length * (1 - Math.cos(ball.angle))
    ball.potentialEnergy = ball.mass * this.world.g * height
    return ball.potentialEnergy
  }

  getEnergyState() {
    let kinetic = 0
    let potential = 0

    for (const ball of this.balls) {
      kinetic += this.kinetic_energy(ball)
      potential += this.potential_energy(ball)
    }

    return {
      kinetic,
      potential,
      total: kinetic + potential
    }
  }

  setMaterial(type) {
    const props = BALL_MATERIALS[type] ?? BALL_MATERIALS.metal

    this.materialType = BALL_MATERIALS[type] ? type : 'metal'
    this.hertzK = props.hertzK
    this.transferScale = props.transferScale
    this.frameBounce = props.frameBounce ?? 0.85
    this.world.setMaterialDamping(props.dampingScale)

    if (props.airResistance != null) {
      this.world.setAirResistanceCoefficient(props.airResistance)
    }
    if (props.pivotFriction != null) {
      this.world.setPivotFrictionCoefficient(props.pivotFriction)
    }
    if (props.restitution != null) {
      this.setRestitution(props.restitution)
    }

    for (const ball of this.balls) {
      ball.mass = this.getBallMass(ball.radius)
    }

    return this.materialType
  }

  setRestitution(e) {
    this.restitution = Math.max(0, Math.min(1, Number(e)))
    return this.restitution
  }

  getRestitution() {
    return this.restitution
  }

  setPendingTransfer(indices, side, releaseAngle = 0, swingPlane = SWING_PLANE_XY) {
    const incoming = Array.isArray(indices)
      ? [...indices].sort((a, b) => a - b)
      : side === 'left'
        ? Array.from({ length: indices }, (_, i) => i)
        : Array.from(
            { length: indices },
            (_, i) => this.balls.length - indices + i
          )

    const plane =
      swingPlane === SWING_PLANE_ZY
        ? SWING_PLANE_ZY
        : this.balls[incoming[0]]?.swingPlane ?? SWING_PLANE_XY

    this.pendingTransfer = {
      indices: incoming,
      count: incoming.length,
      side,
      swingPlane: plane,
      transferMode: 'cradle',
      targetNeighbor: null,
      active: true,
      releaseAngle
    }
  }

  setPendingZyStrike(index, side, releaseAngle = 0) {
    const targetNeighbor = side === 'right' ? index + 1 : index - 1

    this.pendingTransfer = {
      indices: [index],
      count: 1,
      side,
      swingPlane: SWING_PLANE_ZY,
      transferMode: 'zy-pair',
      targetNeighbor,
      active: true,
      releaseAngle
    }
  }

  setGroupSwingPlane(indices, plane = SWING_PLANE_XY) {
    const swingPlane = plane === SWING_PLANE_ZY ? SWING_PLANE_ZY : SWING_PLANE_XY

    for (const index of indices) {
      const ball = this.balls[index]
      if (!ball) continue

      ball.swingPlane = swingPlane
    }

    if (this.pendingTransfer?.active) {
      this.pendingTransfer.swingPlane = swingPlane
    }

    return swingPlane
  }

  clearPendingTransfer() {
    this.pendingTransfer = null
  }

  getGroupReferenceBall(indices, direction = null) {
    if (!indices?.length) return null

    const outerIndex =
      direction === 'right'
        ? indices[indices.length - 1]
        : indices[0]

    return this.balls[outerIndex] ?? this.balls[indices[0]]
  }

  computeHertzForces() {
    const forces = new Array(this.balls.length).fill(0)

    for (let i = 0; i < this.balls.length - 1; i++) {
      const left = this.balls[i]
      const right = this.balls[i + 1]
      const distance = this.getPairGap(left, right)
      const compression = this.calc_compression(distance, left.radius)

      if (compression <= 0) continue

      const force = this.hertz_contact(compression, this.hertzK)
      forces[i] += force
      forces[i + 1] -= force
    }

    return forces
  }

  getStrikeHorizontalVelocity(striker, releaseAngle = 0) {
    const measured = this.getHorizontalVelocity(striker)

    if (Math.abs(measured) > 0.12) {
      return measured
    }

    const angle = Math.abs(releaseAngle) > 0.001
      ? releaseAngle
      : striker.angle
    const height = striker.length * (1 - Math.cos(angle))
    const speed = Math.sqrt(Math.max(0, 2 * this.world.g * height))
    const sign =
      striker.angularVelocity !== 0
        ? Math.sign(striker.angularVelocity)
        : angle < 0
          ? 1
          : angle > 0
            ? -1
            : 1

    return sign * speed
  }

  getPendingReleaseVelocity(striker, releaseAngle, side) {
    const angle = Math.abs(releaseAngle)
    const height = striker.length * (1 - Math.cos(angle))
    const speed = Math.sqrt(Math.max(0, 2 * this.world.g * height))
    return side === 'left' ? speed : -speed
  }

  getStationaryIndices() {
    if (this.activeOutgoingGroup) {
      const stationary = new Set()

      for (let i = 0; i < this.balls.length; i++) {
        if (!this.activeOutgoingGroup.indices.includes(i)) {
          stationary.add(i)
        }
      }

      return stationary
    }

    if (!this.pendingTransfer?.active) return null

    const incoming = new Set(this.getIncomingGroupIndices() ?? [])
    const stationary = new Set()

    for (let i = 0; i < this.balls.length; i++) {
      if (!incoming.has(i)) {
        stationary.add(i)
      }
    }

    return stationary
  }

  shouldIntegrateBall(index, incomingSet) {
    if (this.activeOutgoingGroup?.indices.includes(index)) {
      return index === this.activeOutgoingGroup.leaderIndex
    }

    if (incomingSet?.has(index) && incomingSet.size > 1) {
      return index === this.getIncomingLeaderIndex()
    }

    if (
      incomingSet?.has(index) &&
      incomingSet.size === 1 &&
      this.pendingTransfer?.transferMode === 'zy-pair'
    ) {
      return true
    }

    return true
  }

  isZyPairTransferActive() {
    return (
      this.pendingTransfer?.active &&
      this.pendingTransfer.transferMode === 'zy-pair'
    )
  }

  getPairClearance(left, right) {
    if (this.uses3DContact(left, right)) {
      return this.getCenterDistance(left, right) - 2 * left.radius
    }

    return this.getPairGap(left, right) - 2 * left.radius
  }

  isPairInContact(left, right) {
    const clearance = this.getPairClearance(left, right)
    const threshold = this.isIdealEnvironment() ? 0.05 : 0.002

    if (this.uses3DContact(left, right)) {
      return clearance <= threshold
    }

    if (left.swingPlane !== right.swingPlane) return false

    return clearance <= threshold
  }

  getStrikeNearBottomLimit() {
    return this.isIdealEnvironment() ? 0.22 : 0.18
  }

  getIncomingLeaderIndex() {
    if (!this.pendingTransfer?.active) return -1

    const incoming = this.getIncomingGroupIndices()
    if (!incoming?.length) return -1
    const { side } = this.pendingTransfer

    if (side === 'left') return incoming[0]

    return incoming[incoming.length - 1]
  }

  getContactStrikerIndex() {
    if (!this.pendingTransfer?.active) return -1

    const incoming = this.getIncomingGroupIndices()
    if (!incoming?.length) return -1
    const { side } = this.pendingTransfer

    if (side === 'left') return incoming[incoming.length - 1]

    return incoming[0]
  }

  getIncomingGroupIndices() {
    if (!this.pendingTransfer?.active) return null

    return this.pendingTransfer.indices ?? null
  }

  synchronizeIncomingGroup() {
    if (!this.pendingTransfer?.active) return

    const leaderIndex = this.getIncomingLeaderIndex()
    const leader = this.balls[leaderIndex]
    if (!leader) return

    const memberIndices = this.getIncomingGroupIndices() ?? []

    for (const i of memberIndices) {
      if (i === leaderIndex) continue

      this.balls[i].angle = leader.angle
      this.balls[i].angularVelocity = leader.angularVelocity
      this.balls[i].swingPlane = leader.swingPlane
    }
  }

  synchronizeOutgoingGroup() {
    if (!this.activeOutgoingGroup) return

    const { indices, leaderIndex } = this.activeOutgoingGroup
    const leader = this.balls[leaderIndex]
    if (!leader) return

    for (const i of indices) {
      if (i === leaderIndex) continue

      this.balls[i].angle = leader.angle
      this.balls[i].angularVelocity = leader.angularVelocity
      this.balls[i].swingPlane = leader.swingPlane
    }
  }

  synchronizeActiveGroups() {
    this.synchronizeIncomingGroup()
    this.synchronizeOutgoingGroup()
  }

  setActiveOutgoingGroup(n, side) {
    const total = this.balls.length

    if (n <= 0 || n > total) {
      this.activeOutgoingGroup = null
      return
    }

    const indices =
      side === 'left'
        ? Array.from({ length: n }, (_, i) => total - n + i)
        : Array.from({ length: n }, (_, i) => i)

    const swingPlane =
      this.pendingTransfer?.swingPlane ??
      this.balls[indices[0]]?.swingPlane ??
      SWING_PLANE_XY

    this.activeOutgoingGroup = {
      indices,
      leaderIndex: side === 'left' ? total - 1 : 0,
      swingPlane
    }
  }

  clearActiveOutgoingGroup() {
    this.activeOutgoingGroup = null
  }

  isPairApproaching(left, right) {
    if (this.uses3DContact(left, right)) {
      return this.getPairApproachRate(left, right) < -0.04
    }

    const leftVx = this.getStrikeVelocity(left)
    const rightVx = this.getStrikeVelocity(right)
    return leftVx > rightVx + 0.05
  }

  applyZyPairCollision(leftIndex, rightIndex) {
    return this.apply3DPairCollision(leftIndex, rightIndex)
  }

  resolveStrikeVelocities(v1, v2, m1, m2, restitution = this.restitution) {
    const e = restitution
    const invMassSum = 1 / (m1 + m2)

    return {
      v1: v1 - (1 + e) * m2 * invMassSum * (v1 - v2),
      v2: v2 + (1 + e) * m1 * invMassSum * (v1 - v2)
    }
  }

  applyMomentumTransfer(n, vx, side) {
    const total = this.balls.length
    const ideal = this.isIdealEnvironment()
    const transferScale = ideal ? 1 : this.transferScale
    const incomingIndices = this.pendingTransfer?.indices?.length
      ? [...this.pendingTransfer.indices]
      : side === 'left'
        ? Array.from({ length: n }, (_, i) => i)
        : Array.from({ length: n }, (_, i) => total - n + i)
    const count = incomingIndices.length
    const outgoingIndices =
      side === 'left'
        ? Array.from({ length: count }, (_, i) => total - count + i)
        : Array.from({ length: count }, (_, i) => i)

    const incomingMass = incomingIndices.reduce(
      (sum, index) => sum + (this.balls[index]?.mass ?? 0),
      0
    )
    const outgoingMass = outgoingIndices.reduce(
      (sum, index) => sum + (this.balls[index]?.mass ?? 0),
      0
    )
    const strikerIndex =
      side === 'left'
        ? incomingIndices[incomingIndices.length - 1]
        : incomingIndices[0]
    const striker = this.balls[strikerIndex]
    const swingPlane =
      striker?.swingPlane ??
      this.pendingTransfer?.swingPlane ??
      SWING_PLANE_XY
    const strikeVx =
      Math.abs(vx) > 0.08
        ? vx
        : striker
          ? this.getHorizontalVelocity(striker)
          : 0
    const outgoingVx =
      outgoingMass > 0
        ? (incomingMass * strikeVx * this.restitution * transferScale) /
          outgoingMass
        : 0

    this.setActiveOutgoingGroup(count, side)

    const incomingSet = new Set(incomingIndices)
    const outgoingSet = new Set(outgoingIndices)

    for (let i = 0; i < total; i++) {
      if (incomingSet.has(i) || outgoingSet.has(i)) continue

      this.balls[i].angle = 0
      this.balls[i].angularVelocity = 0
    }

    for (const i of incomingIndices) {
      this.balls[i].angle = ideal ? 0 : this.balls[i].angle
      this.balls[i].angularVelocity = 0
    }

    for (const i of outgoingIndices) {
      const ball = this.balls[i]
      if (!ball) continue

      ball.swingPlane = swingPlane

      if (ideal) {
        ball.angle = 0
      }
      this.setStrikeVelocity(ball, outgoingVx)
    }

    const referenceMass = this.getBallMass(0.5)
    this.recordCollision(
      Math.max(0, strikerIndex),
      Math.min(1, Math.abs(incomingMass * strikeVx) / (referenceMass * 2.5))
    )
  }

  tryAutoMomentumTransfer() {
    if (this.pendingTransfer?.active) return false

    for (let i = 0; i < this.balls.length - 1; i++) {
      const left = this.balls[i]
      const right = this.balls[i + 1]
      const zyPair = this.isZyPlane(left) || this.isZyPlane(right)

      if (!this.isPairInContact(left, right)) continue

      if (zyPair) {
        if (
          this.isPairApproaching(left, right) &&
          this.applyZyPairCollision(i, i + 1)
        ) {
          return true
        }
        continue
      }

      const nearBottom =
        Math.abs(left.angle) < this.getStrikeNearBottomLimit() &&
        Math.abs(right.angle) < this.getStrikeNearBottomLimit()

      if (!nearBottom) continue

      if (left.swingPlane !== right.swingPlane) continue

      const leftVx = this.getHorizontalVelocity(left)
      const rightVx = this.getHorizontalVelocity(right)
      const leftApproaching =
        leftVx > 0.08 && leftVx > rightVx + 0.08
      const rightApproaching =
        rightVx < -0.08 && rightVx < leftVx - 0.08

      if (leftApproaching) {
        const measuredVx = this.getHorizontalVelocity(left)
        const vx =
          measuredVx > 0.08
            ? measuredVx
            : Math.abs(left.angularVelocity) * left.length
        const hasSpeed =
          !this.isIdealEnvironment() ||
          Math.abs(left.angularVelocity) > 0.8

        if (vx > 0.08 && hasSpeed) {
          this.applyMomentumTransfer(i + 1, vx, 'left')
          return true
        }
      } else if (rightApproaching) {
        const measuredVx = this.getHorizontalVelocity(right)
        const vx =
          measuredVx < -0.08
            ? measuredVx
            : -Math.abs(right.angularVelocity) * right.length
        const hasSpeed =
          !this.isIdealEnvironment() ||
          Math.abs(right.angularVelocity) > 0.8

        if (vx < -0.08 && hasSpeed) {
          this.applyMomentumTransfer(this.balls.length - (i + 1), vx, 'right')
          return true
        }
      }
    }

    return false
  }

  checkMomentumTransfer() {
    if (!this.pendingTransfer?.active) return false

    if (this.pendingTransfer.transferMode === 'zy-pair') {
      const strikerIndex = this.pendingTransfer.indices[0]
      const neighborIndex = this.pendingTransfer.targetNeighbor

      if (
        strikerIndex < 0 ||
        neighborIndex < 0 ||
        neighborIndex >= this.balls.length
      ) {
        return false
      }

      const leftIndex = Math.min(strikerIndex, neighborIndex)
      const rightIndex = Math.max(strikerIndex, neighborIndex)
      const leftBall = this.balls[leftIndex]
      const rightBall = this.balls[rightIndex]
      const striker = this.balls[strikerIndex]
      const { side } = this.pendingTransfer

      if (!leftBall || !rightBall || !striker) return false
      if (!this.isPairInContact(leftBall, rightBall)) return false
      if (!this.isPairApproaching(leftBall, rightBall)) return false

      const hasMotion =
        Math.abs(striker.angularVelocity) > 0.08 ||
        Math.abs(this.getPairApproachRate(leftBall, rightBall)) > 0.06

      if (!hasMotion) return false

      if (this.applyZyPairCollision(leftIndex, rightIndex)) {
        this.pendingTransfer = null
        return true
      }

      return false
    }

    const { count, side } = this.pendingTransfer
    const strikerIndex = this.getContactStrikerIndex()
    const neighborIndex = side === 'left' ? strikerIndex + 1 : strikerIndex - 1

    if (strikerIndex < 0 || neighborIndex < 0 || neighborIndex >= this.balls.length) {
      return false
    }

    const striker = this.balls[strikerIndex]
    const neighbor = this.balls[neighborIndex]
    const leftBall = strikerIndex < neighborIndex ? striker : neighbor
    const rightBall = strikerIndex < neighborIndex ? neighbor : striker

    if (!this.isPairInContact(leftBall, rightBall)) return false

    const releaseVx = this.getPendingReleaseVelocity(
      striker,
      this.pendingTransfer.releaseAngle,
      side
    )
    const measuredVx = this.getStrikeHorizontalVelocity(
      striker,
      this.pendingTransfer.releaseAngle
    )
    const measuredApproaching =
      side === 'left' ? measuredVx > 0.08 : measuredVx < -0.08
    const vx = measuredApproaching ? measuredVx : releaseVx
    const approaching = side === 'left' ? vx > 0.08 : vx < -0.08
    const nearBottom =
      Math.abs(striker.angle) < this.getStrikeNearBottomLimit()
    const hasSpeed =
      !this.isIdealEnvironment() ||
      Math.abs(striker.angularVelocity) > 0.8

    if (!approaching || !nearBottom || !hasSpeed) return false

    this.applyMomentumTransfer(count, vx, side)
    this.pendingTransfer = null
    return true
  }

  collision() {
    if (this.checkMomentumTransfer()) {
      return []
    }

    if (this.pendingTransfer?.active) {
      return []
    }

    if (this.tryAutoMomentumTransfer()) {
      return []
    }

    if (this.isIdealEnvironment()) {
      return []
    }

    const collisionForces = new Array(this.balls.length).fill(0)

    for (let i = 0; i < this.balls.length - 1; i++) {
      const left = this.balls[i]
      const right = this.balls[i + 1]
      const zyPair = this.uses3DContact(left, right)
      const distance = zyPair
        ? this.getCenterDistance(left, right)
        : this.getPairGap(left, right)
      const compression = this.calc_compression(distance, left.radius)

      if (compression <= 0) continue

      if (zyPair) {
        if (this.isPairApproaching(left, right)) {
          this.applyZyPairCollision(i, i + 1)
        }
        continue
      }

      if (left.swingPlane !== right.swingPlane) continue

      const nearBottom =
        Math.abs(left.angle) < 0.2 && Math.abs(right.angle) < 0.2

      if (!nearBottom) continue

      const leftVx = this.getHorizontalVelocity(left)
      const rightVx = this.getHorizontalVelocity(right)

      if (leftVx > rightVx + 0.08) {
        const { v1: leftOut, v2: rightOut } = this.resolveStrikeVelocities(
          leftVx,
          rightVx,
          left.mass,
          right.mass
        )

        this.setStrikeVelocity(left, leftOut)
        this.setStrikeVelocity(right, rightOut)
      }

      collisionForces[i] = this.hertz_contact(compression, this.hertzK)
    }

    for (let i = 0; i < this.balls.length; i++) {
      this.balls[i].collisionForce = collisionForces[i]
    }

    return collisionForces
  }

  separateOverlaps() {
    const incoming = this.getIncomingGroupIndices()
    const incomingSet = incoming ? new Set(incoming) : null
    const outgoingSet = this.activeOutgoingGroup
      ? new Set(this.activeOutgoingGroup.indices)
      : null
    const stationarySet = this.getStationaryIndices()

    for (let pass = 0; pass < 6; pass++) {
      for (let i = 0; i < this.balls.length - 1; i++) {
        if (incomingSet?.has(i) && incomingSet?.has(i + 1)) continue
        if (outgoingSet?.has(i) && outgoingSet?.has(i + 1)) continue

        const left = this.balls[i]
        const right = this.balls[i + 1]
        const use3D = this.uses3DContact(left, right)
        const distance = use3D
          ? this.getCenterDistance(left, right)
          : this.getPairGap(left, right)
        const compression = this.calc_compression(distance, left.radius)

        if (compression <= 0) continue

        if (use3D) {
          const { nx, ny, nz } = this.getPairSeparationNormal(left, right)
          const tLeft = this.getSwingTangent(left)
          const tRight = this.getSwingTangent(right)
          const leftCoupling = Math.abs(
            tLeft.x * nx + tLeft.y * ny + tLeft.z * nz
          )
          const rightCoupling = Math.abs(
            tRight.x * nx + tRight.y * ny + tRight.z * nz
          )
          const couplingSum = Math.max(leftCoupling + rightCoupling, 0.04)
          const leftShare = rightCoupling / couplingSum
          const rightShare = leftCoupling / couplingSum

          if (leftCoupling > 0.02 && !stationarySet?.has(i)) {
            left.angle -=
              (compression * leftShare) / (left.length * leftCoupling)
          }
          if (rightCoupling > 0.02 && !stationarySet?.has(i + 1)) {
            right.angle +=
              (compression * rightShare) / (right.length * rightCoupling)
          }
          continue
        }

        const leftInertia = this.getMomentOfInertia(left)
        const rightInertia = this.getMomentOfInertia(right)
        const inertiaSum = leftInertia + rightInertia
        const leftShare = rightInertia / inertiaSum
        const rightShare = leftInertia / inertiaSum

        if (!stationarySet?.has(i)) {
          left.angle -= (compression * leftShare) / left.length
        }
        if (!stationarySet?.has(i + 1)) {
          right.angle += (compression * rightShare) / right.length
        }
      }
    }

    if (incomingSet?.size) {
      this.synchronizeIncomingGroup()
    }
  }

  applyForce(ball, externalForces) {
    ball.totalForce =
      ball.pendulumForce +
      externalForces.airResistance +
      externalForces.pivotFriction

    return ball.totalForce
  }

  velocity(ball, deltaTime) {
    return this.getTangentialVelocity(ball)
  }

  position(ball, deltaTime) {
    return ball.angle
  }

  clearXyPendingIfMissed() {
    if (!this.pendingTransfer?.active) return
    if (this.pendingTransfer.transferMode === 'zy-pair') return
    if (this.pendingTransfer.swingPlane === SWING_PLANE_ZY) return

    const incoming = this.getIncomingGroupIndices()
    if (!incoming?.length) return

    const leaderIndex = this.getIncomingLeaderIndex()
    const strikerIndex = this.getContactStrikerIndex()
    const leader = this.balls[leaderIndex]
    const striker = this.balls[strikerIndex]

    if (!leader || !striker) {
      this.clearPendingTransfer()
      return
    }

    const releaseAngle = this.pendingTransfer.releaseAngle ?? leader.angle
    const crossedBottom =
      Math.abs(releaseAngle) > 0.05 &&
      Math.sign(leader.angle) !== Math.sign(releaseAngle) &&
      Math.abs(leader.angle) < this.getStrikeNearBottomLimit()

    const neighborIndex =
      this.pendingTransfer.side === 'left'
        ? strikerIndex + 1
        : strikerIndex - 1
    const neighbor = this.balls[neighborIndex]
    const inContact =
      neighbor &&
      this.isPairInContact(
        this.balls[Math.min(strikerIndex, neighborIndex)],
        this.balls[Math.max(strikerIndex, neighborIndex)]
      )

    if (crossedBottom && !inContact) {
      this.clearPendingTransfer()
      return
    }

    const groupSettled = incoming.every((index) => {
      const ball = this.balls[index]
      return (
        Math.abs(ball.angle) < 0.03 &&
        Math.abs(ball.angularVelocity) < 0.04
      )
    })

    if (groupSettled && !inContact) {
      this.clearPendingTransfer()
    }
  }

  clearZyPendingIfMissed() {
    if (!this.isZyPairTransferActive()) return

    const strikerIndex = this.pendingTransfer.indices[0]
    const neighborIndex = this.pendingTransfer.targetNeighbor
    const striker = this.balls[strikerIndex]
    const neighbor = this.balls[neighborIndex]

    if (!striker || !neighbor) {
      this.clearPendingTransfer()
      return
    }

    const releaseAngle = this.pendingTransfer.releaseAngle
    const crossedBottom =
      Math.abs(releaseAngle) > 0.08 &&
      Math.sign(striker.angle) !== Math.sign(releaseAngle)
    const inContact = this.isPairInContact(
      this.balls[Math.min(strikerIndex, neighborIndex)],
      this.balls[Math.max(strikerIndex, neighborIndex)]
    )

    if (crossedBottom && !inContact) {
      this.clearPendingTransfer()
      return
    }

    if (
      Math.abs(striker.angle) < 0.025 &&
      Math.abs(striker.angularVelocity) < 0.04 &&
      !inContact
    ) {
      this.clearPendingTransfer()
    }
  }

  execute(deltaTime) {
    this.clearCollisionEvents()
    const stepDt = deltaTime / this.substeps

    for (let step = 0; step < this.substeps; step++) {
      const incoming = this.getIncomingGroupIndices()
      const incomingSet = incoming ? new Set(incoming) : null
      const stationarySet = this.getStationaryIndices()

      for (let i = 0; i < this.balls.length; i++) {
        if (stationarySet?.has(i)) continue
        if (!this.shouldIntegrateBall(i, incomingSet)) continue

        const ball = this.balls[i]
        const tangentialSpeed = this.getTangentialVelocity(ball)
        const externalForces = this.world.getExternalForces(
          ball.mass,
          tangentialSpeed
        )

        ball.collisionForce = 0
        this.weight(ball)
        this.pendulum_force(ball)
        this.applyForce(ball, externalForces)
        this.integrateAngularEuler(ball, stepDt, externalForces)

        if (this.shouldClampBallToFrame(i)) {
          this.clampBallToFrame(ball)
        }
      }

      if (incoming?.length || this.activeOutgoingGroup) {
        this.synchronizeActiveGroups()
      }

      this.collision()
    }

    this.separateOverlaps()
    this.enforceStationaryBalls(this.getStationaryIndices())
    this.clampAllBallsToFrame()
    this.synchronizeActiveGroups()
    this.clearZyPendingIfMissed()
    this.clearXyPendingIfMissed()

    for (const ball of this.balls) {
      this.momentum(ball)
      this.kinetic_energy(ball)
    }

    return this.getState()
  }

  getState() {
    return this.balls.map((ball, index) => ({
      index,
      pivotX: ball.pivotX,
      pivotY: ball.pivotY,
      pivotZ: ball.pivotZ,
      swingPlane: ball.swingPlane,
      angle: ball.angle,
      x: this.getX(ball),
      y: this.getY(ball),
      z: this.getZ(ball),
      angularVelocity: ball.angularVelocity,
      horizontalVelocity: this.getStrikeVelocity(ball),
      momentum: ball.momentum,
      kineticEnergy: ball.kineticEnergy
    }))
  }

  setBallAngle(index, angle) {
    const ball = this.balls[index]
    if (!ball) return

    const limits = this.getBallAngleLimits(ball)
    ball.angle = Math.max(
      limits.minAngle,
      Math.min(limits.maxAngle, angle)
    )
    ball.angularVelocity = 0
    ball.collisionForce = 0
    ball.totalForce = 0
    ball.acceleration = 0
  }

  clampSingleBallAngle(index, angle) {
    const ball = this.balls[index]
    if (!ball) return angle

    const limits = this.getBallAngleLimits(ball)
    return Math.max(limits.minAngle, Math.min(limits.maxAngle, angle))
  }

  getSingleBallAngleLimits(index) {
    const ball = this.balls[index]
    if (!ball) return { minAngle: -Math.PI / 2.2, maxAngle: Math.PI / 2.2 }

    return this.getBallAngleLimits(ball)
  }

  setBallAngularVelocity(index, omega) {
    const ball = this.balls[index]
    if (!ball) return

    ball.angularVelocity = this.clampAngularVelocity(ball, omega)
  }

  setGroupAngles(indices, angle, direction = null) {
    const clamped = this.clampGroupAngle(indices, angle, direction)

    for (const index of indices) {
      const ball = this.balls[index]
      if (!ball) continue

      ball.angle = clamped
      ball.angularVelocity = 0
      ball.collisionForce = 0
      ball.totalForce = 0
      ball.acceleration = 0
    }

    this.synchronizeLiftedGroup(indices, direction)
    this.resetBallsOutside(indices)
  }

  synchronizeLiftedGroup(indices, direction = null) {
    if (!indices?.length) return

    const leader = this.getGroupReferenceBall(indices, direction)
    if (!leader) return

    for (const index of indices) {
      const ball = this.balls[index]
      if (!ball) continue

      ball.angle = leader.angle
      ball.swingPlane = leader.swingPlane
      ball.angularVelocity = 0
    }
  }

  resetBallsOutside(activeIndices) {
    const active = new Set(activeIndices)

    for (let i = 0; i < this.balls.length; i++) {
      if (active.has(i)) continue

      const ball = this.balls[i]
      ball.angle = 0
      ball.angularVelocity = 0
      ball.collisionForce = 0
      ball.totalForce = 0
      ball.acceleration = 0
    }
  }

  enforceStationaryBalls(stationarySet) {
    if (!stationarySet?.size) return

    for (const index of stationarySet) {
      const ball = this.balls[index]
      if (!ball) continue

      ball.angle = 0
      ball.angularVelocity = 0
    }
  }

  setGroupAngularVelocity(indices, omega, direction = null) {
    const reference = this.getGroupReferenceBall(indices, direction)
    const clamped = reference
      ? this.clampAngularVelocity(reference, omega)
      : omega

    for (const index of indices) {
      const ball = this.balls[index]
      if (!ball) continue

      ball.angularVelocity = clamped
    }
  }

  clampGroupAngle(indices, angle, direction = null) {
    if (!indices.length) return angle

    const leftmostIndex = indices[0]
    const rightmostIndex = indices[indices.length - 1]
    const length = this.balls[leftmostIndex].length
    const diameter = this.balls[leftmostIndex].radius * 2
    const ballRadius = this.balls[leftmostIndex].radius

    const maxLiftAngle =
      Math.acos(Math.min(1, (ballRadius + 0.02) / length)) - 0.003

    let minAngle = -maxLiftAngle
    let maxAngle = maxLiftAngle

    const swingLeft =
      direction === 'left' || (direction !== 'right' && angle <= 0)
    const swingRight =
      direction === 'right' || (direction !== 'left' && angle >= 0)

    if (swingLeft) {
      const outerLimits = this.getBallAngleLimits(this.balls[leftmostIndex])
      minAngle = Math.max(minAngle, outerLimits.minAngle)
    }

    if (swingRight) {
      const outerLimits = this.getBallAngleLimits(this.balls[rightmostIndex])
      maxAngle = Math.min(maxAngle, outerLimits.maxAngle)
    }

    if (rightmostIndex < this.balls.length - 1 && !this.isZyPlane(this.balls[leftmostIndex])) {
      const inner = this.balls[rightmostIndex]
      const neighborX = this.balls[rightmostIndex + 1].pivotX
      const maxSin = (neighborX - diameter - inner.pivotX) / length
      const neighborMax = Math.asin(Math.max(-1, Math.min(1, maxSin)))
      maxAngle = Math.min(maxAngle, neighborMax)
    }

    if (leftmostIndex > 0 && !this.isZyPlane(this.balls[leftmostIndex])) {
      const inner = this.balls[leftmostIndex]
      const neighborX = this.balls[leftmostIndex - 1].pivotX
      const minSin = (neighborX + diameter - inner.pivotX) / length
      const neighborMin = Math.asin(Math.max(-1, Math.min(1, minSin)))
      minAngle = Math.max(minAngle, neighborMin)
    }

    return Math.max(minAngle, Math.min(maxAngle, angle))
  }

  isAtRest() {
    return this.balls.every(
      (ball) =>
        Math.abs(ball.angle) < 0.002 &&
        Math.abs(ball.angularVelocity) < 0.002
    )
  }

  hasMotion() {
    return this.balls.some(
      (ball) =>
        Math.abs(ball.angle) > 0.002 ||
        Math.abs(ball.angularVelocity) > 0.002
    )
  }

  reset(initialAngles = []) {
    for (let i = 0; i < this.balls.length; i++) {
      const ball = this.balls[i]
      ball.angle = initialAngles[i] ?? 0
      ball.swingPlane = SWING_PLANE_XY
      ball.angularVelocity = 0
      ball.collisionForce = 0
      ball.totalForce = 0
      ball.acceleration = 0
      ball.momentum = 0
      ball.kineticEnergy = 0
    }

    this.clearPendingTransfer()
    this.clearActiveOutgoingGroup()
  }
}
