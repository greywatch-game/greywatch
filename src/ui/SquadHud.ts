/**
 * SquadHud.ts — The player's squadmates while a life is being lived: a MARK over
 * each body in the world, and a STRIP of their names under the minimap.
 * Owns: `#squad-marks` and `#squad-strip`. Styling is `squad.css`.
 * Invariants:
 *  - **A mark may never cover what is being aimed at, or read as an aim.** It
 *    fades to nothing as it nears the middle of the screen, and nears the gun
 *    marker in a hull, and it is gone with a sight up (`Game.pushSquad` hands
 *    the fade over). Anything added to a mark stays inside that fade.
 *  - **Written only on a change**, as every gauge is (`HUD`'s header): three
 *    marks and three rows built once, each remembering what it last said.
 *  - A name is a STRANGER'S STRING: `textContent` only.
 * Never: decides who is a squadmate or how they are. `Game` reads that off the
 * wire, for this, the minimap and the board alike.
 */
import "./squad.css";
import type { Vector3Like } from "../math";

/** How a squadmate is, as far as a living player is told. */
export type MateCondition = "up" | "fire" | "hull" | "down";

/** One squadmate, refilled in place by `Game.refreshMates`. */
export interface SquadMate {
  slot: number;
  name: string;
  condition: MateCondition;
  /** Feet and eye as they are DRAWN, interpolated. Live references. */
  position: Vector3Like;
  eye: Vector3Like;
}

/** What the strip says beside a name. A mate who is fine says nothing. */
const WORD: Record<MateCondition, string> = {
  up: "",
  fire: "Under fire",
  hull: "Vehicle",
  down: "Down",
};

interface Mark {
  el: HTMLElement;
  name: HTMLElement;
  far: HTMLElement;
  /** Last written: the place, the opacity, the two texts, the class. */
  at: string;
  alpha: number;
  nameText: string;
  farText: string;
  condition: string;
}

interface Row {
  el: HTMLElement;
  name: HTMLElement;
  word: HTMLElement;
  nameText: string;
  condition: string;
}

export class SquadHud {
  private readonly marksEl: HTMLElement;
  private readonly stripEl: HTMLElement;
  private readonly marks: Mark[] = [];
  private readonly rows: Row[] = [];

  /** `size` is the most squadmates there can be. */
  constructor(size: number) {
    const hud = document.getElementById("hud")!;
    this.marksEl = document.createElement("div");
    this.marksEl.id = "squad-marks";
    this.stripEl = document.createElement("div");
    this.stripEl.id = "squad-strip";
    for (let i = 0; i < size; i++) {
      const mark = document.createElement("div");
      mark.className = "sq-mark hidden";
      mark.innerHTML = `<b></b><em></em><i></i>`;
      this.marksEl.append(mark);
      this.marks.push({
        el: mark,
        name: mark.querySelector("b")!,
        far: mark.querySelector("em")!,
        at: "",
        alpha: 0,
        nameText: "",
        farText: "",
        condition: "",
      });
      const row = document.createElement("div");
      row.className = "sq-row hidden";
      row.innerHTML = `<i></i><b></b><em></em>`;
      this.stripEl.append(row);
      this.rows.push({
        el: row,
        name: row.querySelector("b")!,
        word: row.querySelector("em")!,
        nameText: "",
        condition: "",
      });
    }
    hud.append(this.marksEl, this.stripEl);
  }

  /** The strip. An empty list takes it off the glass. */
  setStrip(mates: readonly SquadMate[]): void {
    for (let i = 0; i < this.rows.length; i++) {
      const row = this.rows[i];
      const mate = mates[i];
      const condition = mate ? mate.condition : "";
      if (condition !== row.condition) {
        row.condition = condition;
        row.el.className = `sq-row ${condition || "hidden"}`;
        row.word.textContent = mate ? WORD[mate.condition] : "";
      }
      if (mate && mate.name !== row.nameText) {
        row.nameText = mate.name;
        row.name.textContent = mate.name;
      }
    }
  }

  /**
   * Mark `i`, at a share of the screen's width and height, `metres` away.
   * `alpha` of 0, or no mate, takes it down.
   */
  setMark(i: number, mate: SquadMate | null, x = 0, y = 0, alpha = 0, metres = 0): void {
    const mark = this.marks[i];
    // Twentieths: finer than that is a repaint nobody can see.
    const a = mate ? Math.round(alpha * 20) / 20 : 0;
    if (a !== mark.alpha) {
      if (mark.alpha === 0 || a === 0) mark.el.classList.toggle("hidden", a === 0);
      mark.alpha = a;
      mark.el.style.opacity = String(a);
    }
    if (!mate || a === 0) return;
    const at = `${(x * 100).toFixed(2)}%,${(y * 100).toFixed(2)}%`;
    if (at !== mark.at) {
      mark.at = at;
      mark.el.style.left = `${(x * 100).toFixed(2)}%`;
      mark.el.style.top = `${(y * 100).toFixed(2)}%`;
    }
    if (mate.name !== mark.nameText) {
      mark.nameText = mate.name;
      mark.name.textContent = mate.name;
    }
    const far = `${Math.round(metres)} m`;
    if (far !== mark.farText) {
      mark.farText = far;
      mark.far.textContent = far;
    }
    if (mate.condition !== mark.condition) {
      mark.el.classList.toggle("fire", mate.condition === "fire");
      mark.condition = mate.condition;
    }
  }
}
