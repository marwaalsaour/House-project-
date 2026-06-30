const MAX_POINTS = 320

export class EnergyDisplay {
  constructor() {
    this.kineticEl = document.getElementById('energy-kinetic')
    this.potentialEl = document.getElementById('energy-potential')
    this.totalEl = document.getElementById('energy-total')
    this.canvas = document.getElementById('energy-chart')
    this.panel = document.getElementById('energy-panel')
    this.ctx = this.canvas?.getContext('2d') ?? null
    this.history = []
    this.maxTotal = 0.1
    this.visible = false
  }

  reset() {
    this.history = []
    this.maxTotal = 0.1
    this.setValues(0, 0, 0)
    this.drawChart()
    this.setVisible(false)
  }

  setVisible(show) {
    this.visible = show
    if (this.panel) {
      this.panel.classList.toggle('energy-panel--active', show)
    }
  }

  hide() {
    this.setVisible(false)
  }

  show() {
    this.setVisible(true)
  }

  setValues(kinetic, potential, total) {
    if (this.kineticEl) {
      this.kineticEl.textContent = `${kinetic.toFixed(2)} J`
    }

    if (this.potentialEl) {
      this.potentialEl.textContent = `${potential.toFixed(2)} J`
    }

    if (this.totalEl) {
      this.totalEl.textContent = `${total.toFixed(2)} J`
    }
  }

  update(energyState, elapsedSeconds) {
    const { kinetic, potential, total } = energyState

    this.setValues(kinetic, potential, total)

    this.maxTotal = Math.max(this.maxTotal, total, 0.1)
    this.history.push({
      t: elapsedSeconds,
      kinetic,
      potential,
      total
    })

    if (this.history.length > MAX_POINTS) {
      this.history.shift()
    }

    this.drawChart()
  }

  drawChart() {
    if (!this.ctx || !this.canvas) return

    const width = this.canvas.width
    const height = this.canvas.height
    const padding = { top: 14, right: 10, bottom: 22, left: 36 }
    const plotW = width - padding.left - padding.right
    const plotH = height - padding.top - padding.bottom

    this.ctx.clearRect(0, 0, width, height)

    this.ctx.fillStyle = 'rgba(255, 255, 255, 0.04)'
    this.ctx.fillRect(padding.left, padding.top, plotW, plotH)

    if (this.history.length < 2) return

    const maxT = Math.max(this.history[this.history.length - 1].t, 0.5)
    const maxE = this.maxTotal

    const toX = (t) => padding.left + (t / maxT) * plotW
    const toY = (e) => padding.top + plotH - (e / maxE) * plotH

    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'
    this.ctx.lineWidth = 1

    for (let i = 0; i <= 4; i++) {
      const y = padding.top + (plotH * i) / 4
      this.ctx.beginPath()
      this.ctx.moveTo(padding.left, y)
      this.ctx.lineTo(padding.left + plotW, y)
      this.ctx.stroke()

      const value = maxE * (1 - i / 4)
      this.ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
      this.ctx.font = '10px Segoe UI, system-ui, sans-serif'
      this.ctx.textAlign = 'right'
      this.ctx.fillText(value.toFixed(1), padding.left - 4, y + 3)
    }

    const drawLine = (key, color) => {
      this.ctx.strokeStyle = color
      this.ctx.lineWidth = 2
      this.ctx.beginPath()

      this.history.forEach((point, index) => {
        const x = toX(point.t)
        const y = toY(point[key])

        if (index === 0) {
          this.ctx.moveTo(x, y)
        } else {
          this.ctx.lineTo(x, y)
        }
      })

      this.ctx.stroke()
    }

    drawLine('potential', '#5ec9a0')
    drawLine('kinetic', '#5a9fd4')
    drawLine('total', '#d4a85a')

    this.ctx.fillStyle = 'rgba(255, 255, 255, 0.4)'
    this.ctx.font = '10px Segoe UI, system-ui, sans-serif'
    this.ctx.textAlign = 'center'
    this.ctx.fillText('الزمن (ث)', padding.left + plotW / 2, height - 6)
  }
}
