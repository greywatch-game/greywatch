/**
 * OrderWheel.ts — The flags round a wheel, while a squad's leader holds the order
 * button: whose each is, how far and which way, and what letting go would do.
 * Owns: `#order-wheel`, and the `#hud.ordering` flag that takes the squad's marks off
 * from under it. Styling is `orderwheel.css`.
 * Invariants:
 *  - **It is on the glass for as long as the button is held and no longer.** That is
 *    what lets it stand in the middle of the screen, which is otherwise kept empty:
 *    nothing can be aimed or fired while it is up (`Game.updateOrder`).
 *  - A flag's place is its place in the conquest's points, the first at the top and
 *    the rest clockwise, as `WheelPick` counts them.
 *  - **Written only on a change**, as every gauge is (`HUD`'s header).
 * Never: reads an input, or decides which slice is picked or what an order does.
 */
import "./orderwheel.css";

/** One flag on the wheel. */
export interface WheelFlag {
  id: string;
  name: string;
  owner: "mine" | "theirs" | "neutral";
  metres: number;
  /** Which way it is from the way the player faces, radians, clockwise. */
  bearing: number;
}

const SIZE = 200;
const OUTER = 99;
const INNER = 42;
/** Half the gap between two slices, in the drawing's units. */
const GAP = 1;

interface Slice {
  path: SVGPathElement;
  el: HTMLElement;
  arrow: HTMLElement;
  far: HTMLElement;
  cls: string;
  farText: string;
  turn: number;
}

export class OrderWheel {
  private readonly root: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly labels: HTMLElement;
  private readonly verb: HTMLElement;
  private readonly what: HTMLElement;
  private slices: Slice[] = [];
  /** The flags the slices were built for. */
  private builtFor = "";
  private said = "";
  private up = false;

  constructor() {
    this.root = document.createElement("div");
    this.root.id = "order-wheel";
    this.root.className = "hidden";
    this.root.innerHTML = `
      <svg viewBox="0 0 ${SIZE} ${SIZE}" aria-hidden="true"></svg>
      <div class="ow-flags"></div>
      <div class="ow-mid"><b></b><span></span></div>`;
    this.svg = this.root.querySelector("svg")!;
    this.labels = this.root.querySelector(".ow-flags")!;
    this.verb = this.root.querySelector(".ow-mid b")!;
    this.what = this.root.querySelector(".ow-mid span")!;
    document.getElementById("hud")!.appendChild(this.root);
  }

  /**
   * The wheel, every frame the button is down. `pick` is the slice being pushed
   * toward or -1, `task` the flag the squad is working, and `verb` and `what` are
   * what letting go does, in the middle.
   */
  draw(flags: readonly WheelFlag[], pick: number, task: number, verb: string, what: string): void {
    const key = flags.map((f) => `${f.id}:${f.name}`).join();
    if (key !== this.builtFor) this.build(flags, key);
    flags.forEach((flag, i) => {
      const s = this.slices[i];
      const cls = `${flag.owner}${i === pick ? " pick" : ""}${i === task ? " task" : ""}`;
      if (cls !== s.cls) {
        s.cls = cls;
        s.el.className = `ow-flag ${cls}`;
        s.path.setAttribute("class", cls);
      }
      const far = `${Math.round(flag.metres)} m`;
      if (far !== s.farText) s.far.textContent = s.farText = far;
      // Whole steps of three degrees: an arrow this small shows no finer.
      const turn = Math.round((flag.bearing * 180) / Math.PI / 3) * 3;
      if (turn !== s.turn) {
        s.turn = turn;
        s.arrow.style.transform = `rotate(${turn}deg)`;
      }
    });
    const said = `${verb}|${what}`;
    if (said !== this.said) {
      this.said = said;
      this.verb.textContent = verb;
      this.what.textContent = what;
    }
    this.show(true);
  }

  hide(): void {
    this.show(false);
  }

  private show(up: boolean): void {
    if (up === this.up) return;
    this.up = up;
    this.root.classList.toggle("hidden", !up);
    document.getElementById("hud")!.classList.toggle("ordering", up);
  }

  private build(flags: readonly WheelFlag[], key: string): void {
    this.builtFor = key;
    this.svg.replaceChildren();
    this.labels.replaceChildren();
    const step = (Math.PI * 2) / flags.length;
    this.slices = flags.map((flag, i) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", sector((i - 0.5) * step, (i + 0.5) * step));
      this.svg.appendChild(path);
      const el = document.createElement("div");
      el.innerHTML = `<b></b><span></span><em><i></i><u></u></em>`;
      el.querySelector("b")!.textContent = flag.id;
      el.querySelector("span")!.textContent = flag.name;
      const r = ((OUTER + INNER) / 2 / SIZE) * 100;
      el.style.left = `${50 + Math.sin(i * step) * r}%`;
      el.style.top = `${50 - Math.cos(i * step) * r}%`;
      this.labels.appendChild(el);
      return {
        path,
        el,
        arrow: el.querySelector("i")!,
        far: el.querySelector("u")!,
        cls: "",
        farText: "",
        turn: NaN,
      };
    });
  }
}

/** One slice from angle `a` to `b`, clockwise from the top, its sides held `GAP` off the line between two. */
function sector(a: number, b: number): string {
  const at = (r: number, angle: number, side: number): string => {
    const t = angle + side * Math.asin(GAP / r);
    return `${(SIZE / 2 + Math.sin(t) * r).toFixed(2)} ${(SIZE / 2 - Math.cos(t) * r).toFixed(2)}`;
  };
  return (
    `M${at(OUTER, a, 1)}A${OUTER} ${OUTER} 0 0 1 ${at(OUTER, b, -1)}` +
    `L${at(INNER, b, -1)}A${INNER} ${INNER} 0 0 0 ${at(INNER, a, 1)}Z`
  );
}
