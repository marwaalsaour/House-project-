export const BALL_MATERIALS = {
  metal: {
    density: 1,
    hertzK: 95000,
    transferScale: 1,
    dampingScale: 1
  },
  rubber: {
    density: 0.38,
    hertzK: 14000,
    transferScale: 0.6,
    dampingScale: 2.4
  },
  plastic: {
    density: 0.62,
    hertzK: 48000,
    transferScale: 0.85,
    dampingScale: 1.5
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
    this.frameBallMargin = 0.01
    this.frameBounce = 0.35

    this.setMaterial(options.material ?? 'metal')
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
  }

  getBallAngleLimits(ball) {
    if (
      this.frameInnerLeft == null ||
      this.frameInnerRight == null ||
      this.frameOuterLeft == null ||
      this.frameOuterRight == null
    ) {
      return { minAngle: -Math.PI / 2.2, maxAngle: Math.PI / 2.2 }
    }

    const clearance = ball.radius + this.frameBallMargin
    const ballIndex = this.balls.indexOf(ball)
    const lastIndex = this.balls.length - 1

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
    const maxLiftAngle =
      Math.acos(Math.min(1, (ball.radius + 0.02) / ball.length)) - 0.003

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
      length,
      radius,
      mass,
      angle: initialAngle,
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
    return ball.pivotX + ball.length * Math.sin(ball.angle)
  }

  getY(ball) {
    return ball.pivotY - ball.length * Math.cos(ball.angle)
  }

  getVelocity(ball) {
    return ball.angularVelocity * ball.length
  }

  getHorizontalVelocity(ball) {
    const velocity = this.getVelocity(ball)
    return velocity * Math.cos(ball.angle)
  }

  setHorizontalVelocity(ball, vx) {
    const cosAngle = Math.cos(ball.angle)

    if (Math.abs(cosAngle) < 0.06) return

    const omega = vx / (ball.length * cosAngle)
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
    const velocity = this.getVelocity(ball)
    ball.momentum = ball.mass * velocity
    return ball.momentum
  }

  kinetic_energy(ball) {
    const velocity = this.getVelocity(ball)
    ball.kineticEnergy = 0.5 * ball.mass * velocity * velocity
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
    this.world.setMaterialDamping(props.dampingScale)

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

  setPendingTransfer(count, side, releaseAngle = 0) {
    this.pendingTransfer = { count, side, active: true, releaseAngle }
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
      const distance = this.getX(right) - this.getX(left)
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
    if (!this.pendingTransfer?.active) return null

    const { count, side } = this.pendingTransfer
    const total = this.balls.length

    if (side === 'left') {
      return new Set(
        Array.from({ length: total - count }, (_, i) => i + count)
      )
    }

    return new Set(Array.from({ length: total - count }, (_, i) => i))
  }

  getPairGap(left, right) {
    return this.getX(right) - this.getX(left) - 2 * left.radius
  }

  isPairInContact(left, right) {
    const gap = this.getPairGap(left, right)

    if (this.isIdealEnvironment()) {
      return gap <= 0.05
    }

    return gap <= 0.001
  }

  getStrikeNearBottomLimit() {
    return this.isIdealEnvironment() ? 0.22 : 0.18
  }

  getIncomingLeaderIndex() {
    if (!this.pendingTransfer?.active) return -1

    const { side } = this.pendingTransfer

    if (side === 'left') return 0

    return this.balls.length - 1
  }

  getContactStrikerIndex() {
    if (!this.pendingTransfer?.active) return -1

    const { count, side } = this.pendingTransfer

    if (side === 'left') return count - 1

    return this.balls.length - count
  }

  getIncomingGroupIndices() {
    if (!this.pendingTransfer?.active) return null

    const { count, side } = this.pendingTransfer
    const total = this.balls.length

    if (side === 'left') {
      return Array.from({ length: count }, (_, i) => i)
    }

    return Array.from({ length: count }, (_, i) => total - count + i)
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

    this.activeOutgoingGroup = {
      indices,
      leaderIndex: side === 'left' ? total - 1 : 0
    }
  }

  clearActiveOutgoingGroup() {
    this.activeOutgoingGroup = null
  }

  applyMomentumTransfer(n, vx, side) {
    const total = this.balls.length
    const ideal = this.isIdealEnvironment()
    const transferScale = ideal ? 1 : this.transferScale
    const outgoingVx = vx * this.restitution * transferScale

    this.setActiveOutgoingGroup(n, side)

    for (let i = n; i < total - n; i++) {
      this.balls[i].angle = 0
      this.balls[i].angularVelocity = 0
    }

    if (side === 'left') {
      for (let i = 0; i < n; i++) {
        this.balls[i].angle = ideal ? 0 : this.balls[i].angle
        this.balls[i].angularVelocity = 0
      }

      for (let i = total - n; i < total; i++) {
        if (ideal) {
          this.balls[i].angle = 0
        }
        this.setHorizontalVelocity(this.balls[i], outgoingVx)
      }
    } else {
      for (let i = total - n; i < total; i++) {
        this.balls[i].angle = ideal ? 0 : this.balls[i].angle
        this.balls[i].angularVelocity = 0
      }

      for (let i = 0; i < n; i++) {
        if (ideal) {
          this.balls[i].angle = 0
        }
        this.setHorizontalVelocity(this.balls[i], outgoingVx)
      }
    }
  }

  tryAutoMomentumTransfer() {
    if (this.pendingTransfer?.active) return false

    for (let i = 0; i < this.balls.length - 1; i++) {
      const left = this.balls[i]
      const right = this.balls[i + 1]

      if (!this.isPairInContact(left, right)) continue

      const nearBottom =
        Math.abs(left.angle) < this.getStrikeNearBottomLimit() &&
        Math.abs(right.angle) < this.getStrikeNearBottomLimit()

      if (!nearBottom) continue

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

    const { count, side } = this.pendingTransfer
    const strikerIndex = this.getContactStrikerIndex()
    const neighborIndex = side === 'left' ? count : strikerIndex - 1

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
      const distance = this.getX(right) - this.getX(left)
      const compression = this.calc_compression(distance, left.radius)

      if (compression <= 0) continue

      const nearBottom =
        Math.abs(left.angle) < 0.2 && Math.abs(right.angle) < 0.2

      if (!nearBottom) continue

      const leftVx = this.getHorizontalVelocity(left)
      const rightVx = this.getHorizontalVelocity(right)

      if (leftVx > rightVx + 0.08) {
        const average = (leftVx + rightVx) * 0.5
        const halfRelative = (leftVx - rightVx) * 0.5
        const leftOut = average - halfRelative * this.restitution
        const rightOut = average + halfRelative * this.restitution

        this.setHorizontalVelocity(left, leftOut)
        this.setHorizontalVelocity(right, rightOut)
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

    for (let pass = 0; pass < 6; pass++) {
      for (let i = 0; i < this.balls.length - 1; i++) {
        if (incomingSet?.has(i) && incomingSet?.has(i + 1)) continue
        if (outgoingSet?.has(i) && outgoingSet?.has(i + 1)) continue

        const left = this.balls[i]
        const right = this.balls[i + 1]
        const distance = this.getX(right) - this.getX(left)
        const compression = this.calc_compression(distance, left.radius)

        if (compression <= 0) continue

        left.angle -= (compression * 0.5) / left.length
        right.angle += (compression * 0.5) / right.length
      }
    }
  }

  applyForce(ball, externalForces) {
    ball.totalForce =
      ball.pendulumForce +
      externalForces.airResistance +
      externalForces.pivotFriction

    return ball.totalForce
  }

  acceleration(ball) {
    ball.acceleration = ball.totalForce / ball.mass
    return ball.acceleration
  }

  velocity(ball, deltaTime) {
    const currentVelocity = this.getVelocity(ball)
    const newVelocity = currentVelocity + ball.acceleration * deltaTime
    const omega = newVelocity / ball.length

    ball.angularVelocity = this.clampAngularVelocity(ball, omega)

    return newVelocity
  }

  position(ball, deltaTime) {
    ball.angle += ball.angularVelocity * deltaTime
    return ball.angle
  }

  execute(deltaTime) {
    const stepDt = deltaTime / this.substeps

    for (let step = 0; step < this.substeps; step++) {
      for (const ball of this.balls) {
        this.weight(ball)
        this.pendulum_force(ball)
      }

      const incoming = this.getIncomingGroupIndices()
      const incomingSet = incoming ? new Set(incoming) : null
      const stationarySet = this.getStationaryIndices()
      const outgoingSet = this.activeOutgoingGroup
        ? new Set(this.activeOutgoingGroup.indices)
        : null

      for (let i = 0; i < this.balls.length; i++) {
        if (stationarySet?.has(i)) continue

        const ball = this.balls[i]
        const externalForces = this.world.getExternalForces(
          ball.mass,
          this.getVelocity(ball)
        )

        ball.collisionForce = 0
        this.applyForce(ball, externalForces)
        this.acceleration(ball)
        this.velocity(ball, stepDt)
        this.position(ball, stepDt)

        if (this.shouldClampBallToFrame(i)) {
          this.clampBallToFrame(ball)
        }
      }

      if (incoming?.length || this.activeOutgoingGroup) {
        this.synchronizeActiveGroups()
      }

      if (this.isIdealEnvironment()) {
        this.collision()
      }
    }

    if (!this.isIdealEnvironment()) {
      this.collision()
    }
    this.separateOverlaps()
    this.clampAllBallsToFrame()
    this.synchronizeActiveGroups()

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
      angle: ball.angle,
      x: this.getX(ball),
      y: this.getY(ball),
      angularVelocity: ball.angularVelocity,
      horizontalVelocity: this.getHorizontalVelocity(ball),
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

    if (rightmostIndex < this.balls.length - 1) {
      const inner = this.balls[rightmostIndex]
      const neighborX = this.balls[rightmostIndex + 1].pivotX
      const maxSin = (neighborX - diameter - inner.pivotX) / length
      const neighborMax = Math.asin(Math.max(-1, Math.min(1, maxSin)))
      maxAngle = Math.min(maxAngle, neighborMax)
    }

    if (leftmostIndex > 0) {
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
