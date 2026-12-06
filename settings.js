// Налаштування: значення за замовчуванням, збереження та панель «Налаштування».
import { kvGet, kvSet } from './storage.js';

export const DEFAULTS = {
  master: 0.85,         // загальна гучність (фіксована; гучність — кнопками телефона)
  treble: 0.9,          // гучність правої клавіатури
  bass: 0.62,           // гучність басів (трохи тихіше за мелодію, як на акордеоні)
  reverb: 0.1,
  trebleNames: true,    // назви нот на клавішах (з номером октави на C)
  bassNames: true,      // назви басів та акордів
  reverseNames: false,  // перевернути підписи на 180°
  register: 'musette',
  frames: {},           // каркас для кожної орієнтації: {kbFrac, kbS, bassS, kbOff, bassOffA, bassOffC}
};

let saveTimer = null;

export async function loadSettings() {
  let saved;
  try { saved = await kvGet('settings'); } catch (e) {}
  const s = Object.assign({}, DEFAULTS, saved || {});
  if (!s.frames || typeof s.frames !== 'object') s.frames = {};
  // прибираємо застарілі ключі попередніх версій
  for (const k of ['layouts', 'range', 'counterBass', 'naming', 'octave', 'transpose']) delete s[k];
  Object.assign(s, { master: DEFAULTS.master, treble: DEFAULTS.treble, bass: DEFAULTS.bass });
  return s;
}

export function saveSettings(s) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { kvSet('settings', s).catch(() => {}); }, 250);
}

// Ті самі пункти, що й у меню Settings оригіналу
const ITEMS = [
  { key: 'trebleNames', type: 'toggle', label: 'Treble names' },
  { key: 'bassNames', type: 'toggle', label: 'Bass names' },
  { key: 'reverseNames', type: 'toggle', label: 'Reverse names' },
  { key: 'reverb', type: 'range', label: 'Reverb', min: 0, max: 0.6, step: 0.01, fix: 2 },
];

const sign = (v) => (v > 0 ? '+' + v : '' + v);

/**
 * Будує DOM панелі налаштувань (у стилі оригіналу: підпис + перемикач).
 * onChange(key, value); actions: {resetLayout}
 */
export function buildSettingsPanel(settings, onChange, actions) {
  const root = document.createElement('div');
  root.className = 'settings';
  for (const item of ITEMS) {
    const row = document.createElement(item.type === 'stepper' ? 'div' : 'label');
    row.className = 'set-row ' + item.type;
    const name = document.createElement('span');
    name.className = 'set-label';
    name.textContent = item.label;
    row.appendChild(name);
    if (item.type === 'toggle') {
      const inp = document.createElement('input');
      inp.type = 'checkbox';
      inp.className = 'switch';
      inp.checked = !!settings[item.key];
      inp.addEventListener('change', () => onChange(item.key, inp.checked));
      row.appendChild(inp);
    } else if (item.type === 'range') {
      name.textContent = item.label + ': ';
      const val = document.createElement('span');
      val.textContent = Number(settings[item.key]).toFixed(item.fix);
      name.appendChild(val);
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.min = item.min; inp.max = item.max; inp.step = item.step;
      inp.value = settings[item.key];
      inp.addEventListener('input', () => {
        const v = parseFloat(inp.value);
        val.textContent = v.toFixed(item.fix);
        onChange(item.key, v);
      });
      row.appendChild(inp);
    } else if (item.type === 'select') {
      const sel = document.createElement('select');
      for (const [v, t] of item.options) {
        const o = document.createElement('option');
        o.value = v; o.textContent = t;
        if (settings[item.key] === v) o.selected = true;
        sel.appendChild(o);
      }
      sel.addEventListener('change', () => onChange(item.key, sel.value));
      row.appendChild(sel);
    } else if (item.type === 'stepper') {
      const ctl = document.createElement('span');
      ctl.className = 'stepper-ctl';
      const minus = document.createElement('button');
      const val = document.createElement('span');
      const plus = document.createElement('button');
      minus.className = plus.className = 'step-btn';
      minus.type = plus.type = 'button';
      minus.textContent = '−';
      plus.textContent = '+';
      val.className = 'step-val';
      val.textContent = sign(settings[item.key]);
      const set = (d) => {
        const v = Math.max(item.min, Math.min(item.max, settings[item.key] + d));
        val.textContent = sign(v);
        onChange(item.key, v);
      };
      minus.addEventListener('click', () => set(-1));
      plus.addEventListener('click', () => set(1));
      ctl.append(minus, val, plus);
      row.appendChild(ctl);
    }
    root.appendChild(row);
  }
  for (const [t, fn] of [['Reset layout', actions.resetLayout]]) {
    const b = document.createElement('button');
    b.className = 'wide-btn';
    b.textContent = t;
    b.addEventListener('click', fn);
    root.appendChild(b);
  }
  return root;
}
