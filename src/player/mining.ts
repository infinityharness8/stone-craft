import { HARDNESS } from '../world/blocks';
import { RaycastHit } from './raycast';

/**
 * Striking, and the damage a block has taken.
 *
 * Replaces the earlier hold-to-drain model. A strike is a discrete act with a
 * cooldown, which is what makes the same input work against a creature later:
 * you swing, it connects or it does not. Holding the button simply repeats at
 * the cooldown, so sustained digging still feels continuous without the
 * mechanic being two different things.
 *
 * Damage is bound to a specific cell. Look away mid-fight and the block starts
 * fresh — that is what makes a hard block feel hard, and it is why damage is
 * tracked here rather than on the block itself.
 */

export const BREAK_STAGES = 8;

export class Mining {
  /** Accumulated damage on the current target. */
  damage = 0;
  x = 0;
  y = 0;
  z = 0;
  block = 0;
  active = false;
  /** Seconds until the next strike is allowed. */
  private cooldown = 0;
  /** Counts down while a swing is playing, for the viewmodel. */
  swing = 0;

  /** 0..1 toward breaking. */
  get progress(): number {
    if (!this.active) return 0;
    const hardness = HARDNESS[this.block];
    if (!Number.isFinite(hardness) || hardness <= 0) return 0;
    return Math.min(1, this.damage / hardness);
  }

  /** Discrete crack stage 0..BREAK_STAGES-1, or -1 when undamaged. */
  get stage(): number {
    const p = this.progress;
    if (!this.active || p <= 0) return -1;
    return Math.min(BREAK_STAGES - 1, Math.floor(p * BREAK_STAGES));
  }

  get ready(): boolean {
    return this.cooldown <= 0;
  }

  reset(): void {
    this.active = false;
    this.damage = 0;
    this.block = 0;
  }

  /** Advance timers. Call every frame. */
  update(dt: number): void {
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.swing > 0) this.swing = Math.max(0, this.swing - dt);
  }

  /**
   * Land one strike on `hit`.
   * @returns true on the strike that breaks the block
   */
  strike(hit: RaycastHit | null, damage: number, cooldown: number): boolean {
    this.cooldown = cooldown;
    this.swing = Math.min(cooldown, 0.22);

    // A swing at nothing is still a swing — it plays, it just connects with
    // no block. That is what makes this usable against a creature later.
    if (!hit) {
      this.reset();
      return false;
    }

    // Retarget, and start fresh, whenever the cursor moves to a different cell.
    if (!this.active || hit.x !== this.x || hit.y !== this.y || hit.z !== this.z) {
      this.active = true;
      this.damage = 0;
      this.x = hit.x;
      this.y = hit.y;
      this.z = hit.z;
      this.block = hit.block;
    }

    const hardness = HARDNESS[this.block];
    // Unbreakable: the strike lands and does nothing, forever.
    if (!Number.isFinite(hardness)) return false;

    this.damage += damage;
    if (this.damage >= hardness) {
      this.reset();
      return true;
    }
    return false;
  }
}
