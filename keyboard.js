// Права (фортепіанна) клавіатура.

const LATIN = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const BLACK = new Set([1, 3, 6, 8, 10]);

export function noteName(midi, withOctave = false) {
  const pc = ((midi % 12) + 12) % 12;
  const n = LATIN[pc];
  return withOctave ? n + (Math.floor(midi / 12) - 1) : n;
}

export const isBlack = (midi) => BLACK.has(((midi % 12) + 12) % 12);

// ---------- Права клавіатура ----------
export class TrebleKeyboard {
  constructor(panel) {
    this.panel = panel;
    this.track = panel.querySelector('.track');
    this.keys = new Map();   // midi -> element
  }

  // Шість октав: C1–C7 (73 клавіші: 43 білі, 30 чорних)
  range() {
    return [24, 96];
  }

  /**
   * Побудова клавіш.
   * axis: 'y' — ноти йдуть зверху вниз (портрет), 'x' — зліва направо (альбом)
   * kw: товщина білої клавіші, cross: довжина білої клавіші
   */
  build(settings, axis, kw, cross) {
    const [lo, hi] = this.range(settings);
    const bw = Math.round(kw * 0.64);
    const bl = Math.round(cross * 0.6);
    this.track.innerHTML = '';
    this.keys.clear();
    this.track.className = 'track kb-track axis-' + axis + (settings.reverseNames ? ' reverse' : '');
    this.track.style.fontSize = Math.max(9, Math.min(20, Math.round(kw * 0.34))) + 'px';
    let wi = 0;
    const frag = document.createDocumentFragment();
    for (let m = lo; m <= hi; m++) {
      const el = document.createElement('div');
      const black = isBlack(m);
      el.className = 'key ' + (black ? 'black' : 'white');
      el.dataset.key = 't:' + m;
      let pos, size, len;
      if (black) { pos = wi * kw - bw / 2; size = bw; len = bl; } else { pos = wi * kw; size = kw; len = cross; wi++; }
      if (axis === 'y') {
        el.style.cssText = `top:${pos}px;height:${size}px;width:${len}px;${black ? 'right:0' : 'left:0'}`;
      } else {
        el.style.cssText = `left:${pos}px;width:${size}px;height:${len}px;top:0`;
      }
      if (settings.trebleNames) {
        const lab = document.createElement('span');
        lab.className = 'lbl';
        lab.textContent = noteName(m, m % 12 === 0);   // номер октави на C (C3, C4…)
        el.appendChild(lab);
      }
      frag.appendChild(el);
      this.keys.set(m, el);
    }
    this.track.appendChild(frag);
    const len = wi * kw;
    if (axis === 'y') { this.track.style.height = len + 'px'; this.track.style.width = cross + 'px'; }
    else { this.track.style.width = len + 'px'; this.track.style.height = cross + 'px'; }
    return len;
  }

  // Положення ноти по осі (для початкового центрування)
  positionOf(settings, midi, kw) {
    const [lo] = this.range(settings);
    let wi = 0;
    for (let m = lo; m < midi; m++) if (!isBlack(m)) wi++;
    return wi * kw;
  }
}
