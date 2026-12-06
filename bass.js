// Ліва клавіатура: басова система Страделла — як на скриншоті оригіналу.
//
// 20 рядів за квінтовим колом (зверху дієзи, знизу бемолі) × 5 стовпців:
//   бас · мажор (M) · мінор (m) · септакорд (7) · зменшений (°)
// Стовпці йдуть ДІАГОНАЛЛЮ: кожен наступний стовпець зсунутий на пів ряду вгору.
// Тому, як на скриншоті, CM стоїть між C і G, а Cm — на рівні баса G.
// Позначені (сріблясті) кнопки: баси E, C та A♭.

// 20 рядів зверху вниз
export const ROWS = ['E♯', 'A♯', 'D♯', 'G♯', 'C♯', 'F♯', 'B', 'E', 'A', 'D', 'G', 'C', 'F', 'B♭', 'E♭', 'A♭', 'D♭', 'G♭', 'C♭', 'F♭'];
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function rowPc(name) {
  let pc = PC[name[0]];
  if (name.includes('♯')) pc += 1;
  if (name.includes('♭')) pc -= 1;
  return (pc + 12) % 12;
}

export const COLUMNS = [
  { id: 'b', label: '', type: 'bass' },
  { id: 'M', label: 'M', type: 'chord', iv: [0, 4, 7] },
  { id: 'm', label: 'm', type: 'chord', iv: [0, 3, 7] },
  { id: '7', label: '7', type: 'chord', iv: [0, 4, 10] },   // септакорд без квінти (як у Страделла)
  { id: 'd', label: '°', type: 'chord', iv: [0, 3, 9] },    // зменшений: прима, мала терція, зменшена септима
];

const MARKED = new Set(['E', 'C', 'A♭']);

// Ноти, які реально звучать для кнопки
export function bassNotes(row, colId) {
  const col = COLUMNS.find((c) => c.id === colId);
  const pc = rowPc(ROWS[row]);
  // основний бас — у діапазоні E2–D♯3 (+ октава нижче в регістрі басів)
  if (col.type === 'bass') return [40 + ((pc - 4 + 12) % 12)];
  // акорди — у вузькому діапазоні E3–D♯4, як на справжньому акордеоні
  return col.iv.map((i) => 52 + ((pc + i - 4 + 120) % 12)).sort((a, b) => a - b);
}

export class BassKeyboard {
  constructor(panel) {
    this.panel = panel;
    this.track = panel.querySelector('.track');
    this.pitch = 50;
    this.rowShift = 0;
  }

  // Поперечний розмір сітки для кнопки діаметром b
  crossSize(settings, b) {
    return (COLUMNS.length - 1) * Math.round(b * 0.86) + b + 8;
  }

  build(settings, axis, b) {
    const n = COLUMNS.length;
    const along = Math.round(b * 1.06);     // крок уздовж стовпця
    const across = Math.round(b * 0.86);    // крок між стовпцями (щільне пакування, як в оригіналі)
    this.pitch = along;
    this.rowShift = ((n - 1) * along) / 2;  // місце для діагонального зсуву
    this.track.innerHTML = '';
    this.track.className = 'track bass-track axis-' + axis + (settings.reverseNames ? ' reverse' : '');
    const frag = document.createDocumentFragment();
    const fontSize = Math.max(8, Math.round(b * 0.27));
    for (let r = 0; r < ROWS.length; r++) {
      COLUMNS.forEach((col, ci) => {
        const el = document.createElement('div');
        const marked = col.id === 'b' && MARKED.has(ROWS[r]);
        el.className = 'bbtn' + (col.type === 'chord' ? ' chord' : ' bassnote') + (marked ? ' marked' : '');
        el.dataset.key = `b:${r}:${col.id}`;
        // кожен наступний стовпець — на пів ряду вище (діагональ)
        const a = 4 + r * along + this.rowShift - (ci * along) / 2;
        const c = 4 + ci * across;
        if (axis === 'y') el.style.cssText = `top:${a}px;left:${c}px;width:${b}px;height:${b}px;font-size:${fontSize}px`;
        else el.style.cssText = `left:${a}px;top:${c}px;width:${b}px;height:${b}px;font-size:${fontSize}px`;
        if (settings.bassNames) {
          const s = document.createElement('span');
          s.className = 'lbl';
          s.textContent = ROWS[r] + col.label;
          el.appendChild(s);
        }
        frag.appendChild(el);
      });
    }
    this.track.appendChild(frag);
    const len = 8 + ROWS.length * along + this.rowShift;
    const cross = this.crossSize(settings, b);
    if (axis === 'y') { this.track.style.height = len + 'px'; this.track.style.width = cross + 'px'; }
    else { this.track.style.width = len + 'px'; this.track.style.height = cross + 'px'; }
    return len;
  }

  // Положення басової кнопки ряду row (для початкового центрування)
  positionOfRow(row) {
    return 4 + row * this.pitch + this.rowShift;
  }
}
