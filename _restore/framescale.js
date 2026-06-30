import { DESK_TOP_Y } from './DeskEnvironment.js'

export const REF_BALL_RADIUS = 0.5
export const FRAME_LEG_HEIGHT_RATIO = 10

export function getFrameScale(ballRadius) {
  return ballRadius / REF_BALL_RADIUS
}

export function getFrameLegHeight(ballRadius) {
  return ballRadius * FRAME_LEG_HEIGHT_RATIO
}

export function computePivotY(ballRadius) {
  const s = getFrameScale(ballRadius)
  const legHeight = getFrameLegHeight(ballRadius)
  const baseGap = 0.11 * s
  const baseThickness = 0.22 * s
  const plateDrop = 0.12 * s
  const baseBottom = legHeight + baseGap + baseThickness + plateDrop

  return DESK_TOP_Y + 0.02 + baseBottom
}
