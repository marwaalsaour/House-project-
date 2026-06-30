import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { Environment } from './Environment.js'

const BALL_VISUALS = {
  metal: {
    color: 0xd8d8d8,
    metalness: 1,
    roughness: 0.08,
    clearcoat: 0.4,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.4
  },
  rubber: {
    color: 0x1f1f1f,
    metalness: 0.02,
    roughness: 0.94,
    clearcoat: 0,
    clearcoatRoughness: 0.5,
    envMapIntensity: 0.25
  },
  plastic: {
    color: 0x3d8fd9,
    metalness: 0.08,
    roughness: 0.42,
    clearcoat: 0.25,
    clearcoatRoughness: 0.2,
    envMapIntensity: 0.7
  }
}

export class Main {
  constructor(container = document.getElementById('app') || document.body) {
    this.container = container
    this.ballMeshes = []
    this.stringMeshes = []
    this.frameGroup = null
    this.floorMesh = null
    this.environment = null
    this.pivotY = 0
    this.ballMaterialType = 'metal'

    this.createScene()
    this.createCamera()
    this.createRenderer()
    this.setupEnvironment()
    this.createLights()
    this.createFloor()
    this.deskPlacement = null
    this._environmentReady = this.loadEnvironment()

    this.onResize = this.onResize.bind(this)
    window.addEventListener('resize', this.onResize)
    this.onResize()
  }

  createScene() {
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x0c0c14)
    this.scene.fog = new THREE.Fog(0x0c0c14, 18, 42)
    this.cradleContent = new THREE.Group()
    this.scene.add(this.cradleContent)
  }

  createCamera() {
    this.camera = new THREE.PerspectiveCamera(
      38,
      window.innerWidth / window.innerHeight,
      0.1,
      100
    )
    this.cameraTarget = new THREE.Vector3(0, 0.2, 0)
    this.cameraAzimuth = 0
    this.cameraElevation = Math.atan2(1.2, 10)
    this.cameraDirection = new THREE.Vector3()
    this.cameraDistance = 10
    this.minCameraDistance = 5
    this.maxCameraDistance = 22
    this.minCameraElevation = 0.08
    this.maxCameraElevation = Math.PI / 2 - 0.12
    this.updateCameraPosition()
  }

  updateCameraPosition() {
    const cosElevation = Math.cos(this.cameraElevation)
    const sinElevation = Math.sin(this.cameraElevation)
    const sinAzimuth = Math.sin(this.cameraAzimuth)
    const cosAzimuth = Math.cos(this.cameraAzimuth)

    this.cameraDirection.set(
      cosElevation * sinAzimuth,
      sinElevation,
      cosElevation * cosAzimuth
    )

    this.camera.position
      .copy(this.cameraTarget)
      .addScaledVector(this.cameraDirection, this.cameraDistance)
    this.camera.lookAt(this.cameraTarget)
  }

  orbitCamera(deltaAzimuth, deltaElevation) {
    this.cameraAzimuth += deltaAzimuth
    this.cameraElevation = THREE.MathUtils.clamp(
      this.cameraElevation + deltaElevation,
      this.minCameraElevation,
      this.maxCameraElevation
    )
    this.updateCameraPosition()
  }

  zoomCamera(delta) {
    this.cameraDistance = THREE.MathUtils.clamp(
      this.cameraDistance + delta,
      this.minCameraDistance,
      this.maxCameraDistance
    )
    this.updateCameraPosition()
  }

  createRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.15
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.container.appendChild(this.renderer.domElement)
  }

  setupEnvironment() {
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    const envScene = new RoomEnvironment()
    this.envMap = pmrem.fromScene(envScene).texture
    this.scene.environment = this.envMap
    pmrem.dispose()
    envScene.dispose?.()
  }

  createLights() {
    const ambient = new THREE.AmbientLight(0xffffff, 0.25)
    this.scene.add(ambient)

    const keyLight = new THREE.DirectionalLight(0xfff4e8, 2.2)
    keyLight.position.set(6, 12, 9)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.set(2048, 2048)
    keyLight.shadow.camera.near = 1
    keyLight.shadow.camera.far = 30
    keyLight.shadow.camera.left = -10
    keyLight.shadow.camera.right = 10
    keyLight.shadow.camera.top = 10
    keyLight.shadow.camera.bottom = -10
    keyLight.shadow.bias = -0.0002
    keyLight.shadow.normalBias = 0.02
    this.scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight(0x6688ff, 0.7)
    rimLight.position.set(-8, 5, -6)
    this.scene.add(rimLight)

    const fillLight = new THREE.PointLight(0xffeedd, 0.35, 30)
    fillLight.position.set(0, -2, 6)
    this.scene.add(fillLight)
  }

  createFloor() {
    const geometry = new THREE.PlaneGeometry(50, 50)
    const material = new THREE.MeshPhysicalMaterial({
      color: 0x1a1a24,
      metalness: 0.75,
      roughness: 0.18,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      envMap: this.envMap,
      envMapIntensity: 0.8
    })

    this.floorMesh = new THREE.Mesh(geometry, material)
    this.floorMesh.rotation.x = -Math.PI / 2
    this.floorMesh.position.y = -1.1
    this.floorMesh.receiveShadow = true
    this.scene.add(this.floorMesh)
  }

  whenEnvironmentReady() {
    return this._environmentReady
  }

  async loadEnvironment() {
    this.environment = new Environment(this.scene, this.envMap, {
      floorY: this.floorMesh?.position.y ?? -1.1,
      modelPath: '/models/office_desk.glb'
    })

    const model = await this.environment.load()

    if (model && this.floorMesh) {
      this.floorMesh.visible = false
    }

    return model ? this.environment.getDeskPlacement(5) : null
  }

  applyDeskPlacement(placement) {
    if (!placement) return

    this.deskPlacement = placement
    this.cradleContent.scale.setScalar(placement.visualScale ?? 1)
    this.cradleContent.position.set(
      placement.position.x,
      0,
      placement.position.z
    )
  }

  alignCradleBaseToDesk() {
    const surfaceY = this.deskPlacement?.surfaceY
    if (surfaceY == null || !this.frameGroup) return

    this.cradleContent.updateMatrixWorld(true)
    const bounds = new THREE.Box3().setFromObject(this.frameGroup)
    this.cradleContent.position.y += surfaceY - bounds.min.y
  }

  focusCameraOnCradle(placement) {
    const scale = placement.visualScale ?? 1
    const targetY = placement.surfaceY + scale * 1.6

    this.cameraTarget.set(
      this.cradleContent.position.x,
      targetY,
      this.cradleContent.position.z
    )
    this.cameraDistance = 3.2
    this.minCameraDistance = 1.8
    this.maxCameraDistance = 8
    this.updateCameraPosition()
  }

  getDeskSurfaceY() {
    return this.deskPlacement?.surfaceY ?? this.floorMesh?.position.y ?? 0
  }

  getCradlePickMeshes() {
    const meshes = []

    for (const mesh of this.ballMeshes) {
      meshes.push(mesh)
    }

    if (this.frameGroup) {
      this.frameGroup.traverse((child) => {
        if (child.isMesh) meshes.push(child)
      })
    }

    return meshes
  }

  moveCradleOnDesk(x, z, halfWidth = 0.4, halfDepth = 0.25) {
    const bounds = this.deskPlacement?.deskBounds

    if (bounds) {
      x = THREE.MathUtils.clamp(
        x,
        bounds.minX + halfWidth,
        bounds.maxX - halfWidth
      )
      z = THREE.MathUtils.clamp(
        z,
        bounds.minZ + halfDepth,
        bounds.maxZ - halfDepth
      )
    }

    this.cradleContent.position.x = x
    this.cradleContent.position.z = z

    const targetY =
      (this.deskPlacement?.surfaceY ?? 0) +
      (this.deskPlacement?.visualScale ?? 0.2) * 1.6

    this.cameraTarget.x = x
    this.cameraTarget.z = z
    this.cameraTarget.y = targetY
    this.updateCameraPosition()

    return this.cradleContent.position
  }

  clearCradle() {
    const disposeObject = (object) => {
      object.geometry?.dispose()

      if (Array.isArray(object.material)) {
        object.material.forEach((material) => material.dispose())
      } else {
        object.material?.dispose()
      }
    }

    const removeMesh = (mesh) => {
      disposeObject(mesh)
      this.cradleContent.remove(mesh)
    }

    for (const mesh of this.ballMeshes) removeMesh(mesh)
    for (const mesh of this.stringMeshes) removeMesh(mesh)

    if (this.frameGroup) {
      this.frameGroup.traverse((child) => {
        if (child.isMesh) disposeObject(child)
      })
      this.cradleContent.remove(this.frameGroup)
      this.frameGroup = null
    }

    this.ballMeshes = []
    this.stringMeshes = []
  }

  addFrame(group) {
    this.frameGroup = group
    this.cradleContent.add(group)
  }

  createBallMaterial(type = this.ballMaterialType) {
    const visual = BALL_VISUALS[type] ?? BALL_VISUALS.metal

    return new THREE.MeshPhysicalMaterial({
      color: visual.color,
      metalness: visual.metalness,
      roughness: visual.roughness,
      clearcoat: visual.clearcoat,
      clearcoatRoughness: visual.clearcoatRoughness,
      envMap: this.envMap,
      envMapIntensity: visual.envMapIntensity
    })
  }

  setBallMaterial(type) {
    this.ballMaterialType = BALL_VISUALS[type] ? type : 'metal'
    const visual = BALL_VISUALS[this.ballMaterialType]

    for (const mesh of this.ballMeshes) {
      mesh.material.color.setHex(visual.color)
      mesh.material.metalness = visual.metalness
      mesh.material.roughness = visual.roughness
      mesh.material.clearcoat = visual.clearcoat
      mesh.material.clearcoatRoughness = visual.clearcoatRoughness
      mesh.material.envMapIntensity = visual.envMapIntensity
      mesh.material.needsUpdate = true
    }

    return this.ballMaterialType
  }

  createBalls(radius, count, materialType = this.ballMaterialType) {
    this.ballMaterialType = BALL_VISUALS[materialType]
      ? materialType
      : 'metal'
    this.ballMeshes = []

    for (let i = 0; i < count; i++) {
      const geometry = new THREE.SphereGeometry(radius, 64, 64)
      const material = this.createBallMaterial(this.ballMaterialType)

      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.userData.ballIndex = i
      this.cradleContent.add(mesh)
      this.ballMeshes.push(mesh)
    }

    return this.ballMeshes
  }

  createStrings(count, ballRadius = 0.5) {
    this.stringMeshes = []
    const unit = ballRadius / 0.5
    const stringRadius = 0.008 * unit

    for (let i = 0; i < count; i++) {
      const geometry = new THREE.CylinderGeometry(
        stringRadius,
        stringRadius,
        1,
        12
      )
      const material = new THREE.MeshStandardMaterial({
        color: 0x1a1a1a,
        metalness: 0.9,
        roughness: 0.35,
        envMap: this.envMap,
        envMapIntensity: 0.5
      })

      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = true
      this.cradleContent.add(mesh)
      this.stringMeshes.push(mesh)
    }

    return this.stringMeshes
  }

  createFrame(width, ballRadius = 0.5) {
    const group = new THREE.Group()
    const unit = ballRadius / 0.5
    const legHeight = 3 * unit
    const baseThickness = 0.22 * unit
    const baseGap = 0.11 * unit
    const legWidth = 0.1 * unit
    const legHalf = legWidth / 2
    const legDepth = 0.12 * unit
    const pairHalf = 0.62 * unit
    const gateOffset = ballRadius + 0.22 * unit
    const outwardPassage = ballRadius * 2.4 + 0.1 * unit

    const metalMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x2a2a30,
      metalness: 0.95,
      roughness: 0.18,
      envMap: this.envMap,
      envMapIntensity: 1
    })

    const brassMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xb8955a,
      metalness: 1,
      roughness: 0.22,
      envMap: this.envMap,
      envMapIntensity: 1.2
    })

    const woodMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x3d2817,
      metalness: 0.05,
      roughness: 0.65,
      clearcoat: 0.3,
      clearcoatRoughness: 0.4
    })

    const ballRowHalf = width / 2
    const leftGateX = -(ballRowHalf + gateOffset)
    const rightGateX = ballRowHalf + gateOffset
    const frameSpan =
      (rightGateX - leftGateX) + legWidth + outwardPassage * 2 + 0.8 * unit
    const barWidth = Math.max(width + 1.2 * unit, frameSpan)

    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(barWidth, 0.18 * unit, pairHalf * 2 + 0.42 * unit),
      brassMaterial
    )
    bar.castShadow = true
    group.add(bar)

    const capGeometry = new THREE.SphereGeometry(0.09 * unit, 24, 24)
    for (const [gateX, z] of [
      [leftGateX, -pairHalf],
      [leftGateX, pairHalf],
      [rightGateX, -pairHalf],
      [rightGateX, pairHalf]
    ]) {
      const cap = new THREE.Mesh(capGeometry, brassMaterial)
      cap.position.set(gateX, 0, z)
      cap.castShadow = true
      group.add(cap)
    }

    const legGeometry = new THREE.BoxGeometry(legWidth, legHeight, legDepth)
    const gatePairs = [
      { x: leftGateX, z: -pairHalf },
      { x: leftGateX, z: pairHalf },
      { x: rightGateX, z: -pairHalf },
      { x: rightGateX, z: pairHalf }
    ]

    for (const { x, z } of gatePairs) {
      const leg = new THREE.Mesh(legGeometry, metalMaterial)
      leg.position.set(x, -legHeight / 2, z)
      leg.castShadow = true
      group.add(leg)
    }

    for (const gateX of [leftGateX, rightGateX]) {
      const connector = new THREE.Mesh(
        new THREE.BoxGeometry(legWidth, 0.12 * unit, pairHalf * 2 + legDepth),
        brassMaterial
      )
      connector.position.set(gateX, 0.04 * unit, 0)
      connector.castShadow = true
      group.add(connector)
    }

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(
        barWidth + 0.6 * unit,
        baseThickness,
        pairHalf * 2 + 0.5 * unit
      ),
      woodMaterial
    )
    base.position.y = -legHeight - baseGap
    base.castShadow = true
    base.receiveShadow = true
    group.add(base)

    const basePlate = new THREE.Mesh(
      new THREE.BoxGeometry(
        barWidth + 0.9 * unit,
        0.06 * unit,
        pairHalf * 2 + 0.65 * unit
      ),
      metalMaterial
    )
    basePlate.position.y =
      -legHeight - baseGap - baseThickness * 0.5 - 0.09 * unit
    basePlate.receiveShadow = true
    group.add(basePlate)

    return {
      group,
      layout: {
        legHeight,
        baseThickness,
        baseGap,
        barWidth,
        baseTopLocal: -legHeight,
        frameInnerLeft: leftGateX + legHalf,
        frameInnerRight: rightGateX - legHalf,
        frameOuterLeft: leftGateX - legHalf - outwardPassage,
        frameOuterRight: rightGateX + legHalf + outwardPassage,
        frameInnerFront: -pairHalf + 0.18 * unit,
        frameInnerBack: pairHalf - 0.18 * unit,
        frameOuterFront: -pairHalf - 0.45 * unit,
        frameOuterBack: pairHalf + 0.45 * unit
      }
    }
  }

  updateBalls(state, pivotY) {
    this.pivotY = pivotY
    const up = new THREE.Vector3(0, 1, 0)
    const direction = new THREE.Vector3()
    const quaternion = new THREE.Quaternion()

    for (const ball of state) {
      const ballMesh = this.ballMeshes[ball.index]
      const stringMesh = this.stringMeshes[ball.index]

      if (!ballMesh || !stringMesh) continue

      ballMesh.position.set(ball.x, ball.y, ball.z)

      const dx = ball.x - ball.pivotX
      const dy = pivotY - ball.y
      const dz = ball.z - (ball.pivotZ ?? 0)
      const stringLength = Math.hypot(dx, dy, dz)

      stringMesh.position.set(
        ball.pivotX + dx * 0.5,
        pivotY - dy * 0.5,
        (ball.pivotZ ?? 0) + dz * 0.5
      )
      stringMesh.scale.set(1, Math.max(stringLength, 0.001), 1)

      if (stringLength > 0.001) {
        direction.set(dx, -dy, dz).normalize()
        quaternion.setFromUnitVectors(up, direction)
        stringMesh.quaternion.copy(quaternion)
      } else {
        stringMesh.quaternion.identity()
      }
    }
  }

  setBallHighlight(index, active) {
    const mesh = this.ballMeshes[index]
    if (!mesh) return

    mesh.material.emissive.setHex(active ? 0x223344 : 0x000000)
    mesh.material.emissiveIntensity = active ? 0.15 : 0
  }

  render() {
    this.renderer.render(this.scene, this.camera)
  }

  onResize() {
    const width = window.innerWidth
    const height = window.innerHeight

    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height)
  }
}
