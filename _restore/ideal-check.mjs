import { World } from '../src/physics/World.js'
import { Moving } from '../src/physics/Moving.js'

function makeIdealCradle() {
  const world = new World({ g: 9.81, c: 0, b: 0 })
  const moving = new Moving(world, {
    substeps: 16,
    material: 'metal',
    restitution: 1
  })
  const radius = 0.5
  const spacing = radius * 2
  const length = 2
  const startX = -2
  moving.setFrameBounds({
    innerLeft: -2.67,
    innerRight: 2.67,
    outerLeft: -4.07,
    outerRight: 4.07
  })
  for (let i = 0; i < 5; i++) {
    moving.addBall(startX + i * spacing, 2.8, length, radius, moving.getBallMass(radius), 0)
  }
  return moving
}

function simulateOnce(angle = -0.7) {
  const moving = makeIdealCradle()
  moving.setGroupAngles([0], angle, 'left')
  moving.setPendingTransfer(1, 'left', angle)

  const log = []
  let transferCount = 0
  let lastTransferStep = -1

  for (let step = 0; step < 12000; step++) {
    const energyBefore = moving.getEnergyState().total
    moving.execute(1 / 120)
    const energy = moving.getEnergyState().total

    const activeBall = moving.balls.findIndex(
      (b) => Math.abs(b.angle) > 0.05 || Math.abs(b.angularVelocity) > 0.2
    )

    if (step % 200 === 0) {
      log.push({
        step,
        energy: Number(energy.toFixed(4)),
        activeBall,
        angles: moving.balls.map((b) => Number(b.angle.toFixed(3)))
      })
    }

    const ball4 = moving.balls[4]
    if (
      lastTransferStep >= 0 &&
      step > lastTransferStep + 50 &&
      Math.abs(ball4.angle) > 0.4
    ) {
      return {
        transferCount,
        firstReturnPeak: Number(
          (ball4.length * (1 - Math.cos(ball4.angle))).toFixed(4)
        ),
        releaseHeight: Number(
          (moving.balls[0].length * (1 - Math.cos(Math.abs(angle)))).toFixed(4)
        ),
        finalEnergy: Number(energy.toFixed(4)),
        initialEnergy: Number(
          (
            moving.balls[0].mass *
            9.81 *
            moving.balls[0].length *
            (1 - Math.cos(Math.abs(angle)))
          ).toFixed(4)
        ),
        log: log.slice(0, 8)
      }
    }

    if (transferCount === 0 && !moving.pendingTransfer && step > 10) {
      transferCount = 1
      lastTransferStep = step
    }
  }

  return { transferCount, timeout: true }
}

function simulateFullCycle() {
  const moving = makeIdealCradle()
  const angle = -0.7
  const releaseH = moving.balls[0].length * (1 - Math.cos(Math.abs(angle)))

  moving.setGroupAngles([0], angle, 'left')
  moving.setPendingTransfer(1, 'left', angle)

  const peaks = []
  let transfers = 0
  let prevPending = true

  for (let step = 0; step < 20000; step++) {
    const hadPending = moving.pendingTransfer?.active
    moving.execute(1 / 120)

    if (prevPending && !moving.pendingTransfer) transfers++

    const e = moving.getEnergyState().total
    const h0 = moving.balls[0].length * (1 - Math.cos(moving.balls[0].angle))
    const h4 = moving.balls[4].length * (1 - Math.cos(moving.balls[4].angle))
    const maxH = Math.max(h0, h4)

    if (maxH > releaseH * 0.5) {
      const last = peaks[peaks.length - 1]
      if (!last || step - last.step > 80) {
        peaks.push({
          step,
          transfers,
          h0: Number(h0.toFixed(4)),
          h4: Number(h4.toFixed(4)),
          energy: Number(e.toFixed(4))
        })
      }
    }

    prevPending = !!moving.pendingTransfer?.active

    if (moving.isAtRest()) {
      return { transfers, peaks: peaks.slice(0, 6), stoppedAt: step, energy: e }
    }
  }

  return { transfers, peaks: peaks.slice(0, 6), timeout: true }
}

console.log('=== First swing return ===')
console.log(JSON.stringify(simulateOnce(), null, 2))
console.log('=== Full cycle ===')
console.log(JSON.stringify(simulateFullCycle(), null, 2))
