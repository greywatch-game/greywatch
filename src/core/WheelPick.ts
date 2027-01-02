/**
 * WheelPick.ts — Which slice of a wheel a held button is being pushed toward.
 * Owns: the push since the button went down, as a vector no longer than 1 (x right,
 * y down), off whichever of the mouse, a finger and the right stick moved.
 * Invariants:
 *  - **Slice 0 is at the top and they go round clockwise, equal shares.** The place
 *    of a slice never depends on where anything is, so a hand can learn it.
 *  - **A mouse and a finger are pushed FROM where they were; a stick IS the push**,
 *    so a stick let go springs home and would take the pick with it a moment before
 *    the button came up: what it last said stands for `stickGrace`.
 *  - **A tap picks nothing** (`tap`): a button brushed in the middle of a turn has a
 *    whole turn's movement behind it.
 * Never: knows what a slice is for, reads the page, or takes the look off the camera.
 * `Game.updateOrder` does both.
 */
import { CONFIG } from "../config";

/** The look this frame, as `InputManager` reports it. */
export interface WheelPush {
  readonly mouseLookX: number;
  readonly mouseLookY: number;
  readonly stickLookX: number;
  readonly stickLookY: number;
  readonly touchLookX: number;
  readonly touchLookY: number;
}

export class WheelPick {
  private x = 0;
  private y = 0;
  private held = 0;
  /** Seconds the stick's last word still stands, or 0 where it has none. */
  private stick = 0;

  /** The button went down. */
  begin(): void {
    this.x = this.y = this.held = this.stick = 0;
  }

  /** A frame of it held. `mouseScale` is the player's own sensitivity. */
  push(look: WheelPush, mouseScale: number, dt: number): void {
    const c = CONFIG.orderWheel;
    this.held += dt;
    const out = Math.hypot(look.stickLookX, look.stickLookY);
    if (out > c.dead) {
      this.x = look.stickLookX;
      this.y = look.stickLookY;
      this.stick = c.stickGrace;
    } else if (this.stick > 0) {
      this.stick -= dt;
      if (this.stick <= 0) this.x = this.y = 0;
    }
    this.x += (look.mouseLookX * mouseScale) / c.mouseReach + look.touchLookX / c.touchReach;
    this.y += (look.mouseLookY * mouseScale) / c.mouseReach + look.touchLookY / c.touchReach;
    const length = Math.hypot(this.x, this.y);
    if (length > 1) {
      this.x /= length;
      this.y /= length;
    }
  }

  /** The slice of `count` being pushed toward, or -1 in the middle. */
  slice(count: number): number {
    if (count <= 0 || Math.hypot(this.x, this.y) < CONFIG.orderWheel.dead) return -1;
    const turn = Math.atan2(this.x, -this.y) / (Math.PI * 2);
    return ((Math.round(turn * count) % count) + count) % count;
  }

  /** What letting go now picks: the slice, or -1 for a tap. */
  release(count: number): number {
    return this.held < CONFIG.orderWheel.tap ? -1 : this.slice(count);
  }
}
