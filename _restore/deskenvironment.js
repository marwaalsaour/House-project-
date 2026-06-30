import * as THREE from 'three'

// 1 وحدة = 10 سم (متوافقة مع CM_PER_UNIT في الفيزياء)
export const DESK_TOP_Y = -0.44
export const CRADLE_OFFSET = { x: 5.55, z: 0.38 }

export function createDeskEnvironment(envMap) {
  const group = new THREE.Group()
  const mats = createMaterials(envMap)

  createFloor(group, mats)
  createWalls(group, mats)
  createWindow(group, mats)
  createCredenza(group, mats, envMap)
  createExecutiveDesk(group, mats)
  createOfficeChair(group, mats)
  createDeskMat(group, mats)

  addMinimalLamp(group, envMap, -5.8, DESK_TOP_Y + 0.02, 0.15)
  addOpenLaptop(group, envMap, -1.8, DESK_TOP_Y + 0.02, 0.42)
  addBookStack(group, envMap, 6.65, DESK_TOP_Y + 0.02, 0.42, 0x8a8d90, 0xe8e6e1)
  addPenHolder(group, envMap, 7.45, DESK_TOP_Y + 0.02, 0.48)

  return group
}

function createMaterials(envMap) {
  return {
    woodDark: new THREE.MeshPhysicalMaterial({
      color: 0x3d2817,
      metalness: 0.04,
      roughness: 0.62,
      clearcoat: 0.25,
      clearcoatRoughness: 0.45,
      envMap,
      envMapIntensity: 0.32
    }),
    woodTop: new THREE.MeshPhysicalMaterial({
      color: 0x4a3220,
      metalness: 0.03,
      roughness: 0.55,
      clearcoat: 0.35,
      clearcoatRoughness: 0.4,
      envMap,
      envMapIntensity: 0.38
    }),
    floorWood: new THREE.MeshStandardMaterial({
      color: 0xc8b89a,
      roughness: 0.78,
      metalness: 0.02
    }),
    wallPanel: new THREE.MeshStandardMaterial({
      color: 0xe8e4dc,
      roughness: 0.92,
      metalness: 0
    }),
    wallSeam: new THREE.MeshStandardMaterial({
      color: 0xd8d4cc,
      roughness: 0.95,
      metalness: 0
    }),
    leather: new THREE.MeshStandardMaterial({
      color: 0x8a8f94,
      roughness: 0.82,
      metalness: 0.02
    }),
    deskMat: new THREE.MeshStandardMaterial({
      color: 0x1a1a1c,
      roughness: 0.88,
      metalness: 0.04
    }),
    metalDark: new THREE.MeshPhysicalMaterial({
      color: 0x2a2a2e,
      metalness: 0.85,
      roughness: 0.35,
      envMap,
      envMapIntensity: 0.7
    }),
    metalLight: new THREE.MeshPhysicalMaterial({
      color: 0xb8bcc2,
      metalness: 0.95,
      roughness: 0.22,
      envMap,
      envMapIntensity: 1
    }),
    ceramic: new THREE.MeshStandardMaterial({
      color: 0xf0eeea,
      roughness: 0.55,
      metalness: 0
    })
  }
}

function createFloor(group, mats) {
  const floorY = DESK_TOP_Y - 0.82

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(28, 28),
    mats.floorWood
  )
  floor.rotation.x = -Math.PI / 2
  floor.position.y = floorY
  floor.receiveShadow = true
  group.add(floor)

  for (let i = -14; i <= 14; i++) {
    const seam = new THREE.Mesh(
      new THREE.PlaneGeometry(28, 0.018),
      new THREE.MeshStandardMaterial({ color: 0xb8a88a, roughness: 0.9 })
    )
    seam.rotation.x = -Math.PI / 2
    seam.position.set(0, floorY + 0.002, i * 0.55)
    group.add(seam)
  }
}

function createWalls(group, mats) {
  const backWall = new THREE.Group()

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6; col++) {
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(3.45, 2.05, 0.08),
        mats.wallPanel
      )
      panel.position.set(-8.6 + col * 3.55, 1.2 + row * 2.1, -5.6)
      panel.receiveShadow = true
      backWall.add(panel)
    }
  }

  const backBase = new THREE.Mesh(
    new THREE.BoxGeometry(22, 0.16, 0.12),
    mats.wallSeam
  )
  backBase.position.set(0, 0.08, -5.52)
  backWall.add(backBase)

  group.add(backWall)

  const rightWall = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 8.5, 22),
    mats.wallPanel
  )
  rightWall.position.set(9.2, 3.2, 0)
  rightWall.receiveShadow = true
  group.add(rightWall)
}

function createWindow(group, mats) {
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x2a2a2e,
    roughness: 0.6,
    metalness: 0.2
  })

  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 5.2, 3.8),
    frameMat
  )
  frame.position.set(9.1, 2.8, 1.2)
  frame.castShadow = true
  group.add(frame)

  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(3.5, 4.9),
    new THREE.MeshPhysicalMaterial({
      color: 0xd8ecff,
      metalness: 0,
      roughness: 0.04,
      transmission: 0.55,
      thickness: 0.1,
      transparent: true,
      opacity: 0.65
    })
  )
  glass.position.set(9.02, 2.8, 1.2)
  glass.rotation.y = Math.PI / 2
  group.add(glass)

  const skyGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.5, 4.9),
    new THREE.MeshBasicMaterial({ color: 0xe8f4ff })
  )
  skyGlow.position.set(9.3, 2.8, 1.2)
  skyGlow.rotation.y = Math.PI / 2
  group.add(skyGlow)
}

function createCredenza(group, mats, envMap) {
  const z = -3.55
  const y = DESK_TOP_Y - 0.18

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(14, 0.55, 0.55),
    mats.woodDark
  )
  body.position.set(0, y, z)
  body.castShadow = true
  body.receiveShadow = true
  group.add(body)

  const top = new THREE.Mesh(
    new THREE.BoxGeometry(14.1, 0.04, 0.58),
    mats.woodTop
  )
  top.position.set(0, y + 0.28, z)
  top.castShadow = true
  top.receiveShadow = true
  group.add(top)

  addCredenzaPlant(group, envMap, -5.2, y + 0.32, z)
  addVase(group, mats, 4.8, y + 0.34, z - 0.05)
  addVase(group, mats, 5.35, y + 0.32, z + 0.08, 0.85)
}

function createExecutiveDesk(group, mats) {
  const deskW = 18
  const deskD = 8
  const topT = 0.1
  const legW = 0.72
  const legH = 0.88
  const legD = 0.58
  const legInsetX = 7.45
  const legInsetZ = 3.05

  const top = new THREE.Mesh(
    new THREE.BoxGeometry(deskW, topT, deskD),
    mats.woodTop
  )
  top.position.set(0, DESK_TOP_Y - topT / 2, 0)
  top.castShadow = true
  top.receiveShadow = true
  group.add(top)

  const edge = new THREE.Mesh(
    new THREE.BoxGeometry(deskW, 0.035, 0.1),
    mats.woodDark
  )
  edge.position.set(0, DESK_TOP_Y - 0.02, deskD / 2 - 0.04)
  edge.castShadow = true
  group.add(edge)

  for (const [sx, sz] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1]
  ]) {
    const leg = new THREE.Mesh(
      new THREE.BoxGeometry(legW, legH, legD),
      mats.woodDark
    )
    leg.position.set(
      sx * legInsetX,
      DESK_TOP_Y - legH / 2 - 0.05,
      sz * legInsetZ
    )
    leg.castShadow = true
    leg.receiveShadow = true
    group.add(leg)
  }

  const leftCabinet = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.78, 5.6),
    mats.woodDark
  )
  leftCabinet.position.set(-6.1, DESK_TOP_Y - 0.44, -0.15)
  leftCabinet.castShadow = true
  leftCabinet.receiveShadow = true
  group.add(leftCabinet)

  for (let i = 0; i < 3; i++) {
    const drawer = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 0.2, 5.35),
      mats.woodTop
    )
    drawer.position.set(-6.1, DESK_TOP_Y - 0.2 - i * 0.23, -0.15)
    drawer.castShadow = true
    group.add(drawer)

    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.025, 0.04),
      mats.metalLight
    )
    handle.position.set(-6.1, DESK_TOP_Y - 0.2 - i * 0.23, -0.15 + 2.65)
    group.add(handle)
  }

  const modesty = new THREE.Mesh(
    new THREE.BoxGeometry(10.8, 0.55, 0.12),
    mats.woodDark
  )
  modesty.position.set(0.8, DESK_TOP_Y - 0.38, -deskD / 2 + 0.08)
  modesty.castShadow = true
  group.add(modesty)

  const rightPanel = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.62, 5.4),
    mats.woodDark
  )
  rightPanel.position.set(6.2, DESK_TOP_Y - 0.36, -0.15)
  rightPanel.castShadow = true
  group.add(rightPanel)
}

function createDeskMat(group, mats) {
  const mat = new THREE.Mesh(
    new THREE.BoxGeometry(1.25, 0.008, 0.72),
    mats.deskMat
  )
  mat.position.set(-0.35, DESK_TOP_Y + 0.004, 0.95)
  mat.receiveShadow = true
  group.add(mat)
}

function createOfficeChair(group, mats) {
  const x = -0.5
  const z = 2.15
  const floorY = DESK_TOP_Y - 0.82
  const seatY = floorY + 0.5

  const seat = new THREE.Mesh(
    new THREE.BoxGeometry(1.38, 0.13, 1.32),
    mats.leather
  )
  seat.position.set(x, seatY, z)
  seat.castShadow = true
  group.add(seat)

  const cushion = new THREE.Mesh(
    new THREE.BoxGeometry(1.28, 0.06, 1.18),
    new THREE.MeshStandardMaterial({
      color: 0x9a9fa4,
      roughness: 0.88
    })
  )
  cushion.position.set(x, seatY + 0.08, z - 0.04)
  group.add(cushion)

  const back = new THREE.Mesh(
    new THREE.BoxGeometry(1.34, 1.28, 0.12),
    mats.leather
  )
  back.position.set(x, seatY + 0.72, z + 0.56)
  back.rotation.x = -0.14
  back.castShadow = true
  group.add(back)

  const lumbar = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.32, 0.1),
    mats.leather
  )
  lumbar.position.set(x, seatY + 0.42, z + 0.5)
  lumbar.rotation.x = -0.08
  group.add(lumbar)

  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.09, 0.78),
      mats.leather
    )
    arm.position.set(x + side * 0.72, seatY + 0.28, z + 0.02)
    arm.castShadow = true
    group.add(arm)
  }

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.052, 0.36, 12),
    mats.metalDark
  )
  stem.position.set(x, floorY + 0.26, z - 0.05)
  stem.castShadow = true
  group.add(stem)

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.06, 16),
    mats.metalDark
  )
  hub.position.set(x, floorY + 0.09, z - 0.05)
  group.add(hub)

  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + 0.35
    const leg = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.035, 0.065),
      mats.metalDark
    )
    leg.position.set(
      x + Math.cos(angle) * 0.24,
      floorY + 0.06,
      z - 0.05 + Math.sin(angle) * 0.24
    )
    leg.rotation.y = -angle
    leg.castShadow = true
    group.add(leg)

    const wheel = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.85 })
    )
    wheel.position.set(
      x + Math.cos(angle) * 0.44,
      floorY + 0.045,
      z - 0.05 + Math.sin(angle) * 0.44
    )
    group.add(wheel)
  }
}

function addMinimalLamp(group, envMap, x, y, z) {
  const black = new THREE.MeshStandardMaterial({
    color: 0x1a1a1c,
    roughness: 0.55,
    metalness: 0.25,
    envMap,
    envMapIntensity: 0.35
  })

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.12, 0.018, 20),
    black
  )
  base.position.set(x, y + 0.009, z)
  base.castShadow = true
  group.add(base)

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.38, 10),
    black
  )
  pole.position.set(x, y + 0.2, z)
  pole.castShadow = true
  group.add(pole)

  const head = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.16, 12),
    black
  )
  head.position.set(x + 0.08, y + 0.38, z)
  head.rotation.z = Math.PI / 2
  head.castShadow = true
  group.add(head)
}

function addOpenLaptop(group, envMap, x, y, z) {
  const metal = new THREE.MeshPhysicalMaterial({
    color: 0xb8bcc4,
    metalness: 0.92,
    roughness: 0.28,
    envMap,
    envMapIntensity: 1
  })

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(3.05, 0.022, 2.12),
    metal
  )
  base.position.set(x, y + 0.011, z)
  base.castShadow = true
  base.receiveShadow = true
  group.add(base)

  const keyboard = new THREE.Mesh(
    new THREE.BoxGeometry(2.85, 0.006, 1.25),
    new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.7 })
  )
  keyboard.position.set(x, y + 0.024, z + 0.28)
  group.add(keyboard)

  const trackpad = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.005, 0.38),
    new THREE.MeshStandardMaterial({ color: 0x888c92, roughness: 0.55 })
  )
  trackpad.position.set(x, y + 0.024, z - 0.42)
  group.add(trackpad)

  const screen = new THREE.Mesh(
    new THREE.BoxGeometry(3.02, 1.95, 0.018),
    metal
  )
  screen.position.set(x, y + 1.02, z - 0.92)
  screen.rotation.x = -1.15
  screen.castShadow = true
  group.add(screen)

  const display = new THREE.Mesh(
    new THREE.BoxGeometry(2.78, 1.68, 0.01),
    new THREE.MeshStandardMaterial({
      color: 0x111820,
      roughness: 0.25,
      metalness: 0.1,
      emissive: 0x1a2838,
      emissiveIntensity: 0.4
    })
  )
  display.position.set(x, y + 1.02, z - 0.91)
  display.rotation.x = -1.15
  group.add(display)

  const hinge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 2.9, 10),
    metal
  )
  hinge.position.set(x, y + 0.03, z - 1.02)
  hinge.rotation.z = Math.PI / 2
  group.add(hinge)
}

function addLaptop(group, envMap, x, y, z) {
  addOpenLaptop(group, envMap, x, y, z)
}

function addBookStack(group, envMap, x, y, z, ...colors) {
  const sizes = [
    [1.75, 0.26, 2.35],
    [1.8, 0.24, 2.4]
  ]
  let offsetY = 0

  colors.forEach((color, i) => {
    const [w, h, d] = sizes[i % sizes.length]
    const book = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.88,
        metalness: 0.02,
        envMap,
        envMapIntensity: 0.12
      })
    )
    book.position.set(x, y + offsetY + h / 2, z)
    book.rotation.y = -0.04
    book.castShadow = true
    book.receiveShadow = true
    group.add(book)
    offsetY += h + 0.006
  })
}

function addPenHolder(group, envMap, x, y, z) {
  const black = new THREE.MeshStandardMaterial({
    color: 0x1a1a1c,
    roughness: 0.7,
    metalness: 0.1,
    envMap,
    envMapIntensity: 0.2
  })

  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.35, 0.52, 20),
    black
  )
  cup.position.set(x, y + 0.26, z)
  cup.castShadow = true
  group.add(cup)

  const penColors = [0x2d2d2d, 0x1a3a6e, 0x4a4a4a]
  for (let i = 0; i < 3; i++) {
    const pen = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.48, 8),
      new THREE.MeshStandardMaterial({ color: penColors[i], roughness: 0.6 })
    )
    pen.position.set(
      x + (i - 1) * 0.07,
      y + 0.56,
      z + (i - 1) * 0.05
    )
    pen.rotation.z = (i - 1) * 0.1
    pen.castShadow = true
    group.add(pen)
  }
}

function addCredenzaPlant(group, envMap, x, y, z) {
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.18, 0.28, 16),
    new THREE.MeshStandardMaterial({
      color: 0x2a2a2e,
      roughness: 0.75,
      envMap,
      envMapIntensity: 0.2
    })
  )
  pot.position.set(x, y + 0.14, z)
  pot.castShadow = true
  group.add(pot)

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x4a8a50,
    roughness: 0.78
  })

  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 10, 10),
      leafMat
    )
    const angle = (i / 6) * Math.PI * 2
    leaf.position.set(
      x + Math.cos(angle) * 0.1,
      y + 0.38 + (i % 2) * 0.06,
      z + Math.sin(angle) * 0.08
    )
    leaf.scale.set(1.1, 1.5, 0.7)
    leaf.castShadow = true
    group.add(leaf)
  }
}

function addVase(group, mats, x, y, z, scale = 1) {
  const vase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1 * scale, 0.14 * scale, 0.28 * scale, 16),
    mats.ceramic
  )
  vase.position.set(x, y + 0.14 * scale, z)
  vase.castShadow = true
  group.add(vase)
}
