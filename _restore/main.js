import { NewtonCradle } from './core/NewtonCradle.js'
import { EnergyDisplay } from './ui/EnergyDisplay.js'

const cradle = new NewtonCradle({
  ballCount: 5,
  stringLengthCm: 15,
  minReleaseAngle: 0.15,
  ballMaterial: 'metal',
  c: 0.04,
  b: 0.03,
  restitution: 0.98
})

cradle.setEnergyDisplay(new EnergyDisplay())
cradle.start()
setupVariablesPanel(cradle)
setupVariablesPanelToggle()

function setupVariablesPanelToggle() {
  const panel = document.getElementById('vars-panel')
  const toggle = document.getElementById('vars-panel-toggle')

  if (!panel || !toggle) return

  toggle.addEventListener('click', () => {
    const collapsed = panel.classList.toggle('vars-panel--collapsed')
    toggle.setAttribute('aria-expanded', String(!collapsed))
  })
}

function setupVariablesPanel(cradle) {
  const ballCountInput = document.getElementById('var-ball-count')
  const ballCountValue = document.getElementById('var-ball-count-value')
  const ballMaterialInput = document.getElementById('var-ball-material')
  const stringLengthInput = document.getElementById('var-string-length')
  const stringLengthValue = document.getElementById('var-string-length-value')
  const airResistanceInput = document.getElementById('var-air-resistance')
  const airResistanceValue = document.getElementById('var-air-resistance-value')
  const restitutionInput = document.getElementById('var-restitution')
  const restitutionValue = document.getElementById('var-restitution-value')
  const pivotFrictionInput = document.getElementById('var-pivot-friction')
  const pivotFrictionValue = document.getElementById('var-pivot-friction-value')
  const applyButton = document.getElementById('var-apply')

  if (!ballCountInput || !ballCountValue) return

  ballCountInput.value = cradle.ballCount
  ballCountValue.textContent = cradle.ballCount

  if (ballMaterialInput) {
    ballMaterialInput.value = cradle.ballMaterial
  }

  const syncStringLengthControl = () => {
    if (!stringLengthInput) return

    const limits = cradle.getStringLengthLimits()
    const cm = cradle.getStringLengthCm()

    stringLengthInput.min = limits.minCm
    stringLengthInput.max = limits.maxCm
    stringLengthInput.value = cm

    if (stringLengthValue) {
      stringLengthValue.textContent = `${cm} سم`
    }
  }

  syncStringLengthControl()

  if (airResistanceInput && airResistanceValue) {
    const c = cradle.getAirResistance()
    airResistanceInput.value = c
    airResistanceValue.textContent = c.toFixed(2)
  }

  if (restitutionInput && restitutionValue) {
    const e = cradle.getRestitution()
    restitutionInput.value = e
    restitutionValue.textContent = e.toFixed(2)
  }

  if (pivotFrictionInput && pivotFrictionValue) {
    const b = cradle.getPivotFriction()
    pivotFrictionInput.value = b
    pivotFrictionValue.textContent = b.toFixed(2)
  }

  const applyAirResistance = () => {
    if (!airResistanceInput) return
    const c = cradle.setAirResistance(Number(airResistanceInput.value))
    airResistanceInput.value = c
    if (airResistanceValue) {
      airResistanceValue.textContent = c.toFixed(2)
    }
  }

  const applyRestitution = () => {
    if (!restitutionInput) return
    const e = cradle.setRestitution(Number(restitutionInput.value))
    restitutionInput.value = e
    if (restitutionValue) {
      restitutionValue.textContent = e.toFixed(2)
    }
  }

  const applyPivotFriction = () => {
    if (!pivotFrictionInput) return
    const b = cradle.setPivotFriction(Number(pivotFrictionInput.value))
    pivotFrictionInput.value = b
    if (pivotFrictionValue) {
      pivotFrictionValue.textContent = b.toFixed(2)
    }
  }

  const applyStringLength = () => {
    if (!stringLengthInput) return
    const cm = cradle.setStringLengthCm(Number(stringLengthInput.value))
    syncStringLengthControl()
    return cm
  }

  const applySettings = () => {
    const count = cradle.setBallCount(Number(ballCountInput.value))
    ballCountInput.value = count
    ballCountValue.textContent = count

    if (ballMaterialInput) {
      cradle.setBallMaterial(ballMaterialInput.value)
    }

    applyStringLength()
    applyAirResistance()
    applyRestitution()
    applyPivotFriction()
  }

  stringLengthInput?.addEventListener('input', () => {
    if (stringLengthValue) {
      stringLengthValue.textContent = `${stringLengthInput.value} سم`
    }
  })

  stringLengthInput?.addEventListener('change', applyStringLength)

  ballCountInput.addEventListener('input', () => {
    ballCountValue.textContent = ballCountInput.value
  })

  airResistanceInput?.addEventListener('input', () => {
    if (airResistanceValue) {
      airResistanceValue.textContent = Number(airResistanceInput.value).toFixed(2)
    }
    applyAirResistance()
  })

  restitutionInput?.addEventListener('input', () => {
    if (restitutionValue) {
      restitutionValue.textContent = Number(restitutionInput.value).toFixed(2)
    }
    applyRestitution()
  })

  pivotFrictionInput?.addEventListener('input', () => {
    if (pivotFrictionValue) {
      pivotFrictionValue.textContent = Number(pivotFrictionInput.value).toFixed(2)
    }
    applyPivotFriction()
  })

  ballCountInput.addEventListener('change', applySettings)
  ballMaterialInput?.addEventListener('change', applySettings)
  airResistanceInput?.addEventListener('change', applyAirResistance)
  restitutionInput?.addEventListener('change', applyRestitution)
  pivotFrictionInput?.addEventListener('change', applyPivotFriction)
  applyButton?.addEventListener('click', applySettings)
}
