import { World } from '../src/physics/World.js'
import { Moving } from '../src/physics/Moving.js'

function makeCradle() {
  const world = new World({ g: 9.81, c: 0, b: 0 })
  const moving = new Moving(world, {
    substeps: 16,
    material: 'metal',
    restitution: 1
  })

  const radius = 0.5
  const spacing = radius * 2
  const length = 2
  const ballCount = 5
  const startX = -((ballCount - 1) * spacing) / 2

  moving.setFrameBounds({
    innerLeft: -2.67,
    innerRight: 2.67,
    outerLeft: -4.07,
    outerRight: 4.07
  })

  for (let i = 0; i < ballCount; i++) {
    moving.addBall(
      startX + i * spacing,
      2.8,
      length,
      radius,
      moving.getBallMass(radius),
      0
    )
  }

  return moving
}

function firstPeakAfterTransfer(test) {
  const moving = makeCradle()
  const indices =
    test.side === 'left'
      ? Array.from({ length: test.count }, (_, i) => i)
      : Array.from({ length: test.count }, (_, i) => 5 - test.count + i)

  moving.setGroupAngles(indices, test.angle, test.side)
  moving.setPendingTransfer(test.count, test.side, test.angle)

  const expectedSpeed = Math.sqrt(
    2 * 9.81 * moving.balls[0].length * (1 - Math.cos(test.angle))
  )
  const expectedHeight = moving.balls[0].length * (1 - Math.cos(test.angle))

  let transferVx = null
  let transferStep = -1
  let transferAngle = null

  for (let step = 0; step < 5000; step++) {
    const hadPending = moving.pendingTransfer?.active
    moving.execute(1 / 120)

    if (hadPending && !moving.pendingTransfer) {
      transferStep = step
      const strikerIndex = test.side === 'left' ? test.count - 1 : 5 - test.count
      const striker = moving.balls[strikerIndex]
      const outgoingIndex = test.side === 'left' ? 4 : 0
      transferVx = moving.getHorizontalVelocity(moving.balls[outgoingIndex])
      transferAngle = striker.angle
      break
    }
  }

  let peakHeight = 0
  let peakStep = -1

  for (let step = transferStep + 1; step < transferStep + 2000; step++) {
    moving.execute(1 / 120)
    const outgoingIndex = test.side === 'left' ? 4 : 0
    const ball = moving.balls[outgoingIndex]
    const height = ball.length * (1 - Math.cos(ball.angle))

    if (height > peakHeight) {
      peakHeight = height
      peakStep = step
    }

    if (peakStep >= 0 && step > peakStep + 100) break
  }

  console.log(JSON.stringify({
    ...test,
    expectedSpeed: Number(expectedSpeed.toFixed(4)),
    transferVx: transferVx == null ? null : Number(transferVx.toFixed(4)),
    transferAngle: transferAngle == null ? null : Number(transferAngle.toFixed(4)),
    expectedHeight: Number(expectedHeight.toFixed(4)),
    peakHeight: Number(peakHeight.toFixed(4)),
    ratio: Number((peakHeight / expectedHeight).toFixed(3))
  }))
}

for (const test of [
  { count: 1, side: 'left', angle: -0.8 },
  { count: 1, side: 'left', angle: -0.7 },
  { count: 2, side: 'left', angle: -0.7 },
  { count: 1, side: 'right', angle: 0.8 },
  { count: 3, side: 'right', angle: 0.65 }
]) {
  firstPeakAfterTransfer(test)
}
