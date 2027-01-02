/**
 * SquadScreen.ts — The squad: where it is going, who it is, who leads it, and
 * the two things a leader does about that, which are to send it to a flag and to
 * hand the lead over.
 * Owns: `#squad` and the `#hud.squadding` flag that takes the screens under it off
 * the glass. Styling is `squadscreen.css`.
 * Invariants:
 *  - **It decides nothing.** `Game` hands it a `SquadView` off the wire every frame
 *    it is up, and a pick leaves through `onOrder` and `onLead` as an ask; what is
 *    drawn changes when the authority's answer does.
 *  - **The cursor holds its place by IDENTITY** (`focus`): people join, leave and
 *    fall while this is up, and the lead can change under it.
 *  - **A confirm that is no longer true does nothing** (`offer`, asked at the
 *    press): the row says what it would do, or nothing.
 *  - A name is a STRANGER'S STRING: `textContent` only.
 * Never: reads the wire, a system or an input. `Game.updateSquadScreen` does.
 */
import "./squadscreen.css";
import { glyph, guessDevice, markDevice, type InputDevice } from "./prompts";
import type { MateCondition } from "./SquadHud";

/** One of the squad's people, the player included. */
export interface SquadMember {
  slot: number;
  name: string;
  you: boolean;
  bot: boolean;
  condition: MateCondition;
}

/** One flag an order may be for. */
export interface SquadFlag {
  /** Its place in the conquest's points, which is what an order names. */
  index: number;
  id: string;
  name: string;
  owner: "mine" | "theirs" | "neutral";
  contested: boolean;
  /** Bodies in its ring, ours and theirs. */
  friends: number;
  foes: number;
}

/** Everything the screen is drawn from. */
export interface SquadView {
  members: readonly SquadMember[];
  flags: readonly SquadFlag[];
  /** The leader's slot, or -1. */
  leader: number;
  /** The flag being worked, by `SquadFlag.index`, or -1. */
  flag: number;
  ordered: boolean;
}

/** What a confirm on the cursor's row would ask for. */
type Offer =
  | { kind: "order"; flag: number; label: string }
  | { kind: "lead"; slot: number; label: string };

const ICON_BACK = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"><path d="M15 5l-7 7 7 7"/></svg>`;

const CONDITION: Record<MateCondition, string> = {
  up: "On foot",
  fire: "Under fire",
  hull: "In a vehicle",
  down: "Down",
};
const OWNER: Record<SquadFlag["owner"], string> = { mine: "Ours", theirs: "Enemy", neutral: "Neutral" };

export class SquadScreen {
  /** Wired by Game: send the squad to this flag, or -1 to let it choose. */
  onOrder: (flag: number) => void = () => {};
  /** Wired by Game: give the lead to the body in this slot. */
  onLead: (slot: number) => void = () => {};
  /** Wired by Game: the way out. */
  onClose: () => void = () => {};

  private readonly root: HTMLElement;
  private readonly modeEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly indexEl: HTMLElement;
  private readonly factsEl: HTMLElement;
  private readonly flagsEl: HTMLElement;
  private readonly listEl: HTMLElement;
  private readonly sayEl: HTMLElement;
  private readonly intelHead: HTMLElement;
  private readonly intelCap: HTMLElement;
  private readonly intelText: HTMLElement;
  private device: InputDevice = guessDevice();

  private view: SquadView | null = null;
  /** The cursor's row: `f<index>` a flag, `m<slot>` a member. */
  private focus = "";
  /** The flag the cursor was last on, which is where going up comes back to. */
  private lastFlag = "";
  /** The rows standing, in the cursor's order, and what each last said. */
  private keys: string[] = [];
  private rows = new Map<string, HTMLElement>();
  private readonly said = new Map<HTMLElement, string>();

  constructor() {
    this.root = document.createElement("div");
    this.root.id = "squad";
    this.root.className = `hidden dev-${this.device}`;
    this.root.innerHTML = `
      <div class="sm-top">
        <div class="sm-brand"><span class="sm-kicker">Conquest</span><span class="sm-word">Squad</span></div>
        <button class="sm-back">${ICON_BACK}<b>Back</b>${glyph("Esc", "B")}</button>
      </div>
      <div class="sm-hero">
        <span class="sm-index" aria-hidden="true"></span>
        <span class="sm-mode"></span>
        <h2 class="sm-title"></h2>
        <div class="sm-facts"></div>
      </div>
      <div class="sm-flags"></div>
      <div class="sm-list"></div>
      <p class="sm-say"></p>
      <aside class="sm-intel"><span class="sm-cap"></span><h3></h3><p></p></aside>
      <div class="sm-foot">
        <span data-dev="kbm"><kbd>&uarr;</kbd><kbd>&darr;</kbd><kbd>&larr;</kbd><kbd>&rarr;</kbd> Choose</span>
        <span data-dev="kbm"><kbd>Enter</kbd> Select</span>
        <span data-dev="pad"><kbd class="pd">D-pad</kbd> Choose</span>
        <span data-dev="pad"><kbd class="pd face-a">A</kbd> Select</span>
      </div>
    `;
    document.getElementById("hud")!.appendChild(this.root);
    const q = (sel: string) => this.root.querySelector<HTMLElement>(sel)!;
    this.modeEl = q(".sm-mode");
    this.titleEl = q(".sm-title");
    this.indexEl = q(".sm-index");
    this.factsEl = q(".sm-facts");
    this.flagsEl = q(".sm-flags");
    this.listEl = q(".sm-list");
    this.sayEl = q(".sm-say");
    this.intelCap = q(".sm-cap");
    this.intelHead = q(".sm-intel h3");
    this.intelText = q(".sm-intel p");
    q(".sm-back").onclick = () => this.onClose();
  }

  get visible(): boolean {
    return !this.root.classList.contains("hidden");
  }

  setInputDevice(device: InputDevice): void {
    if (device === this.device) return;
    this.device = device;
    markDevice(this.root, device);
  }

  /** Raised on the flag the squad is working, which is where an order starts from. */
  show(view: SquadView): void {
    this.focus = `f${Math.max(0, view.flag)}`;
    this.lastFlag = this.focus;
    this.keys = [];
    this.root.classList.remove("hidden", "enter");
    void this.root.offsetWidth;
    this.root.classList.add("enter");
    document.getElementById("hud")!.classList.add("squadding");
    this.update(view);
  }

  hide(): void {
    this.root.classList.add("hidden");
    this.root.classList.remove("enter");
    document.getElementById("hud")!.classList.remove("squadding");
  }

  /** Every frame it is up. Writes what changed. */
  update(view: SquadView): void {
    this.view = view;
    const keys = [...view.flags.map((f) => `f${f.index}`), ...view.members.map((m) => `m${m.slot}`)];
    if (keys.join() !== this.keys.join()) this.build(view, keys);
    if (!this.keys.includes(this.focus)) this.focus = this.keys[0] ?? "";
    this.patch(view);
  }

  /** Up and down: the row of flags is one step, and each member is one. */
  moveRow(delta: number): void {
    const members = this.keys.filter((k) => k.startsWith("m"));
    const at = members.indexOf(this.focus);
    const to = Math.max(-1, Math.min(members.length - 1, at + delta));
    this.put(to < 0 ? this.lastFlag : members[to]);
  }

  /** Left and right: along the flags, and along the members, which a phone lays two across. */
  stepRow(delta: number): void {
    const group = this.keys.filter((k) => k[0] === this.focus[0]);
    const to = group.indexOf(this.focus) + delta;
    if (to >= 0 && to < group.length) this.put(group[to]);
  }

  /** The confirm: what the cursor's row offers, asked again now. */
  activate(): void {
    const offer = this.offer(this.focus);
    if (!offer) return;
    if (offer.kind === "order") this.onOrder(offer.flag);
    else this.onLead(offer.slot);
  }

  private put(key: string): void {
    if (!this.keys.includes(key)) return;
    this.focus = key;
    if (key.startsWith("f")) this.lastFlag = key;
    if (this.view) this.patch(this.view);
  }

  /** What confirming on `key` would ask for, or null where it is not the player's to ask. */
  private offer(key: string): Offer | null {
    const v = this.view;
    if (!v) return null;
    const me = v.members.find((m) => m.you);
    const leads = v.members.find((m) => m.slot === v.leader);
    if (!me) return null;
    const mine = v.leader === me.slot;
    if (key.startsWith("f")) {
      const flag = v.flags.find((f) => `f${f.index}` === key);
      if (!mine || !flag) return null;
      if (v.ordered && flag.index === v.flag) return { kind: "order", flag: -1, label: "Cancel" };
      return { kind: "order", flag: flag.index, label: flag.owner === "mine" ? "Defend" : "Attack" };
    }
    const member = v.members.find((m) => `m${m.slot}` === key);
    if (!member) return null;
    if (mine && !member.you) return { kind: "lead", slot: member.slot, label: "Make leader" };
    if (member.you && leads?.bot) return { kind: "lead", slot: member.slot, label: "Take the lead" };
    return null;
  }

  private build(view: SquadView, keys: string[]): void {
    this.keys = keys;
    this.rows.clear();
    this.said.clear();
    this.flagsEl.innerHTML = view.flags
      .map(
        (f) => `<div class="sm-wrap" data-key="f${f.index}"><button class="sm-flag">
          <span class="sm-mark"><b>${f.id}</b></span><span class="sm-fname">${f.name}</span><em></em>
        </button></div>`,
      )
      .join("");
    this.listEl.innerHTML = view.members
      .map(
        (m) => `<div class="sm-wrap" data-key="m${m.slot}"><button class="sm-row">
          <i></i><span class="sm-name"><b></b><u></u></span><span class="sm-state"></span><em></em>
        </button></div>`,
      )
      .join("");
    this.root.querySelectorAll<HTMLElement>(".sm-wrap").forEach((wrap) => {
      const key = wrap.dataset.key!;
      this.rows.set(key, wrap);
      // Nothing under these rows fires off the cursor, so it may follow a hover.
      wrap.onmouseenter = () => this.put(key);
      wrap.onclick = () => {
        this.put(key);
        this.activate();
      };
    });
  }

  /** Text, only where it changed. */
  private say(el: HTMLElement, text: string): void {
    if (this.said.get(el) === text) return;
    this.said.set(el, text);
    el.textContent = text;
  }

  private patch(v: SquadView): void {
    const me = v.members.find((m) => m.you);
    const leads = v.members.find((m) => m.slot === v.leader);
    const flag = v.flags.find((f) => f.index === v.flag);
    const verb = flag?.owner === "mine" ? "Defend" : "Attack";
    const whose = !v.ordered ? "The squad's choice" : leads?.you ? "Your order" : `${leads?.name ?? ""}'s order`;
    this.say(this.modeEl, flag ? `${whose} · ${verb}` : whose);
    this.say(this.titleEl, flag?.name ?? "No flag yet");
    this.say(this.indexEl, flag?.id ?? "");
    const lead = leads?.you ? "You lead" : leads ? `${leads.name} leads` : "Nobody leads";
    const held = v.flags.filter((f) => f.owner === "mine").length;
    this.say(this.factsEl, `${lead} · ${held} of ${v.flags.length} flags ours`);

    for (const f of v.flags) {
      const wrap = this.rows.get(`f${f.index}`)!;
      const offer = this.offer(`f${f.index}`);
      this.say(wrap.querySelector("em")!, offer?.label ?? OWNER[f.owner]);
      const cls = ["sm-wrap", f.owner];
      if (f.contested) cls.push("contested");
      if (f.index === v.flag) cls.push(v.ordered ? "task ordered" : "task");
      this.dress(wrap, cls, offer !== null);
    }
    for (const m of v.members) {
      const wrap = this.rows.get(`m${m.slot}`)!;
      const offer = this.offer(`m${m.slot}`);
      const isLeader = m.slot === v.leader;
      this.say(wrap.querySelector("b")!, m.you ? "You" : m.name);
      this.say(wrap.querySelector(".sm-state")!, m.bot ? `${CONDITION[m.condition]} · Bot` : CONDITION[m.condition]);
      this.say(wrap.querySelector("em")!, isLeader ? "Leader" : (offer?.label ?? ""));
      const cls = ["sm-wrap", m.condition];
      if (isLeader) cls.push("leads");
      this.dress(wrap, cls, offer !== null);
    }
    this.patchIntel(v, me, leads);
  }

  private dress(wrap: HTMLElement, cls: string[], live: boolean): void {
    if (live) cls.push("live");
    if (wrap.dataset.key === this.focus) cls.push("sel");
    const name = cls.join(" ");
    if (wrap.className !== name) wrap.className = name;
  }

  /** What the cursor's row is, and what confirming on it would mean. */
  private patchIntel(v: SquadView, me: SquadMember | undefined, leads: SquadMember | undefined): void {
    const mine = me !== undefined && v.leader === me.slot;
    const who = leads ? leads.name : "Nobody";
    let cap = "";
    let head = "";
    let text = "";
    const f = v.flags.find((x) => `f${x.index}` === this.focus);
    const m = v.members.find((x) => `m${x.slot}` === this.focus);
    if (f) {
      cap = `${OWNER[f.owner]}${f.contested ? " · Contested" : ""}`;
      head = f.name;
      const there = f.friends + f.foes === 0 ? "Nobody is on it. " : `On it now: ${f.friends} of ours, ${f.foes} of theirs. `;
      if (!mine) text = `${there}Only the leader sends the squad, and ${who} leads it.`;
      else if (v.ordered && f.index === v.flag) text = `${there}This is your order. Select it again and the squad chooses for itself.`;
      else if (f.owner === "mine") text = `${there}Your squad holds it until you change the order, and goes back for it if it falls.`;
      else text = `${there}Your squad goes to take it, and chooses for itself again once it has been ours and quiet for a while.`;
    } else if (m) {
      cap = m.slot === v.leader ? "Leader" : m.bot ? "Bot" : m.you ? "You" : "Player";
      head = m.you ? "You" : m.name;
      if (m.you && mine) text = "You lead. Pick a flag to send the squad to, or a squadmate to hand the lead to.";
      else if (m.you) text = leads?.bot ? "A bot leads, so the squad chooses its own flags. Take the lead to give the orders." : `${who} leads, and is the only one who can hand it over.`;
      else if (mine && m.bot) text = "Hand the lead to a bot and the squad chooses its own flags. You can take it back at any time.";
      else if (mine) text = `${m.name} will give the orders, and only ${m.name} can hand the lead back.`;
      else text = m.slot === v.leader && m.bot ? "A bot leads, so the squad chooses its own flags." : `${who} leads the squad.`;
    }
    this.say(this.intelCap, cap);
    this.say(this.intelHead, head);
    this.say(this.intelText, text);
    this.say(this.sayEl, text);
  }
}
