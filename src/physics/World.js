export class World {
  constructor(options = {}) {
    this.g = options.g ?? 9.81
    this.userC = options.c ?? 0.04
    this.userB = options.b ?? 0.03
    this.materialScale = 1
    this.applyDamping()
  }

  setAirResistanceCoefficient(c) {
    this.userC = Math.max(0, c)
    this.applyDamping()
    return this.userC
  }

  getAirResistanceCoefficient() {
    return this.userC
  }

  setPivotFrictionCoefficient(b) {
    this.userB = Math.max(0, b)
    this.applyDamping()
    return this.userB
  }

  getPivotFrictionCoefficient() {
    return this.userB
  }

  setMaterialDamping(scale = 1) {
    this.materialScale = scale
    this.applyDamping()
  }

  applyDamping() {
    this.c = this.userC * this.materialScale
    this.b = this.userB * this.materialScale
  }

  calc_gravity(m, g = this.g) {
    return m * g
  }

  calc_air_resistance(v, c = this.c) {
    return -c * v
  }

  calc_pivot_friction(v, b = this.b) {
    return -b * v
  }

  getExternalForces(m, v) {
    return {
      gravity: this.calc_gravity(m),
      airResistance: this.calc_air_resistance(v),
      pivotFriction: this.calc_pivot_friction(v)
    }
  }
}
