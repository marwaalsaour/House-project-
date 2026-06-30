import { World } from '../src/physics/World.js'
import { Moving } from '../src/physics/Moving.js'

function makeCradle() {
  const world = new World({ g: 9.81, c: 0, b: 0 })
  const moving = new Moving(world, { substeps: 16, material: 'metal', restitution: 1 })
  const radius = 0.5
  const spacing = radius * 2
  const length = 2
  const startX = -2
  moving.setFrameBounds({ innerLeft: -2.67, innerRight: 2.67, outerLeft: -4.07, outerRight: 4.07 })
  for (let i = 0; i < 5; i++) {
    moving.addBall(startX + i * spacing, 2.8, length, radius, moving.getBallMass(radius), 0)
  }
  return moving
}

function freeSwing(count, angle, withPending) {
  const moving = makeCradle()
  const indices = Array.from({ length: count }, (_, i) => i)
  moving.setGroupAngles(indices, angle, 'left')

  if (withPending) {
    moving.setPendingTransfer(count, 'left', angle)
  }

  const strikerIndex = count - 1

  for (let step = 0; step < 5000; step++) {
    moving.execute(1 / 120)
    const ball = moving.balls[strikerIndex]
    if (ball.angle > -0.05) {
      return {
        count,
        withPending,
        step,
        angle: ball.angle,
        vx: moving.getHorizontalVelocity(ball)
      }
    }
  }
}

console.log('1-ball no pending', freeSwing(1, -0.7, false))
console.log('1-ball pending', freeSwing(1, -0.7, true))
console.log('2-ball no pending', freeSwing(2, -0.7, false))
console.log('2-ball pending', freeSwing(2, -0.7, true))
