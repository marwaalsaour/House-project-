import { World } from '../src/physics/World.js'
import { Moving } from '../src/physics/Moving.js'

function makeCradle(opts = {}) {
  const world = new World({
    g: 9.81,
    c: opts.c ?? 0,
    b: opts.b ?? 0
  })
  const m = new Moving(world, {
    substeps: 16,
    material: 'metal',
    restitution: opts.e ?? 1
  })
  const r = 0.5
  const s = 1
  const l = 2
  const startX = -2
  m.setFrameBounds({
    innerLeft: -2.67,
    innerRight: 2.67,
    outerLeft: -4.07,
    outerRight: 4.07
  })
  for (let i = 0; i < 5; i++) {
    m.addBall(startX + i * s, 2.8, l, r, m.getBallMass(r), 0)
  }
  return m
}

function pendulumForceAt(angle, m = 1, g = 9.81, L = 2) {
  return -m * g * Math.sin(angle)
}

function testPendulumForce() {
  const m = makeCradle()
  const ball = m.balls[0]
  ball.angle = 0.5
  const f = m.pendulum_force(ball)
  const expected = pendulumForceAt(0.5, ball.mass)
  return Math.abs(f - expected) < 1e-9
}

function testAirAndPivot() {
  const world = new World({ g: 9.81, c: 0.5, b: 0.3 })
  return (
    Math.abs(world.calc_air_resistance(2) - -1) < 1e-9 &&
    Math.abs(world.calc_pivot_friction(2) - -0.6) < 1e-9
  )
}

function testHorizontalVelocity() {
  const m = makeCradle()
  const ball = m.balls[0]
  ball.angle = 0.4
  ball.angularVelocity = 1.2
  const v = m.getVelocity(ball)
  const vx = m.getHorizontalVelocity(ball)
  return Math.abs(vx - v * Math.cos(0.4)) < 1e-9
}

function testEnergyFormulas() {
  const m = makeCradle()
  const ball = m.balls[0]
  ball.angle = -0.6
  ball.angularVelocity = 1.1
  const pe = m.potential_energy(ball)
  const ke = m.kinetic_energy(ball)
  const v = ball.angularVelocity * ball.length
  const h = ball.length * (1 - Math.cos(-0.6))
  return (
    Math.abs(pe - ball.mass * 9.81 * h) < 1e-6 &&
    Math.abs(ke - 0.5 * ball.mass * v * v) < 1e-6
  )
}

function simulateTransfer({ n, side, angle, ideal = true }) {
  const m = makeCradle({ c: ideal ? 0 : 0.04, b: ideal ? 0 : 0.03, e: ideal ? 1 : 0.98 })
  const indices =
    side === 'left'
      ? Array.from({ length: n }, (_, i) => i)
      : Array.from({ length: n }, (_, i) => 5 - n + i)

  m.setGroupAngles(indices, angle, side)
  m.setPendingTransfer(n, side, angle)

  const releaseH = m.balls[0].length * (1 - Math.cos(Math.abs(angle)))
  let transferVx = null

  for (let step = 0; step < 6000; step++) {
    const had = m.pendingTransfer?.active
    m.execute(1 / 120)
    if (had && !m.pendingTransfer) {
      const out = side === 'left' ? 4 : 0
      transferVx = m.getHorizontalVelocity(m.balls[out])
      break
    }
  }

  let peak = 0
  const out = side === 'left' ? 4 : 0
  for (let step = 0; step < 4000; step++) {
    m.execute(1 / 120)
    const h = m.balls[out].length * (1 - Math.cos(m.balls[out].angle))
    peak = Math.max(peak, h)
  }

  const expectedVx = Math.sqrt(2 * 9.81 * m.balls[0].length * (1 - Math.cos(Math.abs(angle))))

  return {
    n,
    side,
    releaseH,
    peak,
    ratio: peak / releaseH,
    transferVx,
    expectedVx,
    vxRatio: transferVx == null ? 0 : Math.abs(transferVx) / expectedVx
  }
}

function testGroupSyncDuringSwing(n = 2) {
  const m = makeCradle()
  m.setGroupAngles([0, 1], -0.65, 'left')
  m.setPendingTransfer(2, 'left', -0.65)
  let maxGap = 0
  for (let step = 0; step < 2000; step++) {
    m.execute(1 / 120)
    maxGap = Math.max(maxGap, Math.abs(m.balls[0].angle - m.balls[1].angle))
  }
  return maxGap < 1e-6
}

function testDragGroupUniform() {
  const m = makeCradle()
  m.setGroupAngles([0, 1, 2], -0.55, 'left')
  const gaps = []
  for (let i = 0; i < 2; i++) {
    gaps.push(Math.abs(m.balls[i].angle - m.balls[i + 1].angle))
  }
  const dist01 = m.getX(m.balls[1]) - m.getX(m.balls[0])
  const dist12 = m.getX(m.balls[2]) - m.getX(m.balls[1])
  return (
    gaps.every((g) => g < 1e-9) &&
    Math.abs(dist01 - 1) < 1e-6 &&
    Math.abs(dist12 - 1) < 1e-6
  )
}

function testReleaseOmegaUniform() {
  const m = makeCradle()
  m.setGroupAngles([0, 1], -0.5, 'left')
  m.setGroupAngularVelocity([0, 1], 2.5, 'left')
  return (
    Math.abs(m.balls[0].angularVelocity - m.balls[1].angularVelocity) < 1e-9
  )
}

function testIdealCycles() {
  const m = makeCradle()
  m.setGroupAngles([0], -0.7, 'left')
  m.setPendingTransfer(1, 'left', -0.7)
  const releaseH = m.balls[0].length * (1 - Math.cos(0.7))
  const peaks = []

  for (let cycle = 0; cycle < 4; cycle++) {
    const active = cycle % 2 === 0 ? 0 : 4
    if (cycle === 0) {
      peaks.push(releaseH)
      continue
    }
    let maxH = 0
    let started = false
    for (let step = 0; step < 5000; step++) {
      m.execute(1 / 120)
      const h = m.balls[active].length * (1 - Math.cos(m.balls[active].angle))
      if (h > 0.1) started = true
      if (started) maxH = Math.max(maxH, h)
      if (started && h < 0.02 && Math.abs(m.balls[active].angularVelocity) < 0.1) break
    }
    peaks.push(maxH)
  }

  return {
    peaks,
    minRatio: Math.min(...peaks.slice(1)) / releaseH
  }
}

function testMiddleBallsStill() {
  const m = makeCradle()
  m.setGroupAngles([0], -0.7, 'left')
  m.setPendingTransfer(1, 'left', -0.7)
  let maxMid = 0
  for (let step = 0; step < 4000; step++) {
    m.execute(1 / 120)
    for (const i of [1, 2, 3]) {
      maxMid = Math.max(maxMid, Math.abs(m.balls[i].angle))
    }
  }
  return maxMid < 0.02
}

const results = {
  pendulumForce: testPendulumForce(),
  airAndPivot: testAirAndPivot(),
  horizontalVelocity: testHorizontalVelocity(),
  energyFormulas: testEnergyFormulas(),
  dragGroupUniform: testDragGroupUniform(),
  releaseOmegaUniform: testReleaseOmegaUniform(),
  groupSyncSwing2: testGroupSyncDuringSwing(2),
  middleBallsStill: testMiddleBallsStill(),
  transfer1Left: simulateTransfer({ n: 1, side: 'left', angle: -0.7 }),
  transfer2Left: simulateTransfer({ n: 2, side: 'left', angle: -0.65 }),
  transfer1Right: simulateTransfer({ n: 1, side: 'right', angle: 0.7 }),
  idealCycles: testIdealCycles()
}

console.log(JSON.stringify(results, null, 2))
