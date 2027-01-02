/**
 * SquadHud.ts — The player's squad while a life is being lived: a MARK over each
 * mate in the world and one over the flag the squad is working, and a STRIP under
 * the minimap of where it is going, who leads it and how each of them is.
 * Owns: `#squad-marks` and `#squad-strip`. Styling is `squad.css`.
 * Invariants:
 *  - **A mark may never cover what is being aimed at, or read as an aim.** It
 *    fades to nothing as it nears the middle of the screen, and nears the gun
 *    marker in a hull, and it is gone with a sight up (`Game.pushSquad` hands
 *    the fade over). Anything added to a mark stays inside that fade.
 *  - **Written only on a change**, as every gauge is (`HUD`'s header): three
 *    marks and three rows built once, each remembering what it last said.
 *  - A name is a STRANGER'S STRING: `textContent` only.
 * Never: decides who is a squadmate, how they are, who leads or where to.
 * `Game` reads that off the wire, for this, the minimap and the board alike.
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

/** Where the squad is going, in the words the strip prints. Made again only when one changes. */
export interface SquadTask {
  /** The flag, by its place in the conquest's points. */
  flag: number;
  /** "Attack C", "Defend C". */
  text: string;
  /** What the leader alone is told beside it, or "". */
  note: string;
  /** The leader's roster slot, or -1. */
  leader: number;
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
  private readonly flagMark: Mark;
  private readonly taskEl: HTMLElement;
  private task: SquadTask | null = null;

  /** `size` is the most squadmates there can be. */
  constructor(size: number) {
    const hud = document.getElementById("hud")!;
    this.marksEl = document.createElement("div");
    this.marksEl.id = "squad-marks";
    this.stripEl = document.createElement("div");
    this.stripEl.id = "squad-strip";
    this.flagMark = this.makeMark("sq-mark task hidden");
    this.taskEl = document.createElement("div");
    this.taskEl.className = "sq-task hidden";
    this.taskEl.innerHTML = `<i></i><b></b><em></em>`;
    this.stripEl.append(this.taskEl);
    for (let i = 0; i < size; i++) {
      this.marks.push(this.makeMark("sq-mark hidden"));
      const row = document.createElement("div");
      row.className = "sq-row hidden";
      row.innerHTML = `<i></i><b></b><u></u><em></em>`;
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

  private makeMark(className: string): Mark {
    const el = document.createElement("div");
    el.className = className;
    el.innerHTML = `<b></b><em></em><i></i>`;
    this.marksEl.append(el);
    return {
      el,
      name: el.querySelector("b")!,
      far: el.querySelector("em")!,
      at: "",
      alpha: 0,
      nameText: "",
      farText: "",
      condition: "",
    };
  }

  /** The strip. An empty list and no task take it off the glass. */
  setStrip(mates: readonly SquadMate[], task: SquadTask | null): void {
    if (task !== this.task) {
      this.task = task;
      this.taskEl.classList.toggle("hidden", !task);
      this.taskEl.querySelector("b")!.textContent = task?.text ?? "";
      this.taskEl.querySelector("em")!.textContent = task?.note ?? "";
    }
    for (let i = 0; i < this.rows.length; i++) {
      const row = this.rows[i];
      const mate = mates[i];
      const leads = mate && mate.slot === task?.leader;
      const condition = mate ? (leads ? `${mate.condition} leads` : mate.condition) : "";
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

  /** The mark over the squad's flag, on `setMark`'s terms. */
  setFlagMark(text: string | null, x = 0, y = 0, alpha = 0, metres = 0): void {
    this.place(this.flagMark, text, x, y, alpha, metres);
  }

  /**
   * Mark `i`, at a share of the screen's width and height, `metres` away.
   * `alpha` of 0, or no mate, takes it down.
   */
  setMark(i: number, mate: SquadMate | null, x = 0, y = 0, alpha = 0, metres = 0): void {
    const mark = this.marks[i];
    if (!this.place(mark, mate ? mate.name : null, x, y, alpha, metres)) return;
    if (mate && mate.condition !== mark.condition) {
      mark.el.classList.toggle("fire", mate.condition === "fire");
      mark.condition = mate.condition;
    }
  }

  /** Writes what changed of a mark; false when it is not on the glass. */
  private place(mark: Mark, name: string | null, x: number, y: number, alpha: number, metres: number): boolean {
    // Twentieths: finer than that is a repaint nobody can see.
    const a = name !== null ? Math.round(alpha * 20) / 20 : 0;
    if (a !== mark.alpha) {
      if (mark.alpha === 0 || a === 0) mark.el.classList.toggle("hidden", a === 0);
      mark.alpha = a;
      mark.el.style.opacity = String(a);
    }
    if (name === null || a === 0) return false;
    const at = `${(x * 100).toFixed(2)}%,${(y * 100).toFixed(2)}%`;
    if (at !== mark.at) {
      mark.at = at;
      mark.el.style.left = `${(x * 100).toFixed(2)}%`;
      mark.el.style.top = `${(y * 100).toFixed(2)}%`;
    }
    if (name !== mark.nameText) {
      mark.nameText = name;
      mark.name.textContent = name;
    }
    const far = `${Math.round(metres)} m`;
    if (far !== mark.farText) {
      mark.farText = far;
      mark.far.textContent = far;
    }
    return true;
  }
}
