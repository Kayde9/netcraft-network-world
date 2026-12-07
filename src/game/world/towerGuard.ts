import type { LayerNumber } from '../../simulation/types'
import type { PlayerState } from './physics'
import { TOWER, balconyPosition, floorBase } from './structures'

/**
 * Returns a safe position when the player is standing on (or above) the deck of an OSI floor that is still locked,
 * or null when the position is fine. This is the last line of defence: the elevator already refuses locked floors,
 * but any other route (a teleport request, a jump, edited saved data) ends up here.
 */
export function lockedFloorRescue(p: PlayerState, highestUnlocked: LayerNumber): PlayerState | null {
  if (highestUnlocked >= 7 || !p.onGround) return null
  const inTower = p.x > TOWER.x0 - 2 && p.x < TOWER.x1 + 2 && p.z > TOWER.z0 - 2 && p.z < TOWER.z1 + 5
  if (!inTower || p.y < floorBase(highestUnlocked) + 0.5) return null
  const home = balconyPosition(highestUnlocked)
  return { x: home.x, y: home.y, z: home.z, vy: 0, onGround: false }
}
