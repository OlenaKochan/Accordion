// Головний файл застосунку: екран гри, мультитач, меню з галочкою,
// режим «Розташування» (співвідношення частин, масштаб і прокрутка), регістри, налаштування.
import { AudioEngine } from './audio-engine.js';
import { TrebleKeyboard } from './keyboard.js';
import { BassKeyboard, bassNotes, COLUMNS } from './bass.js';
import { REGISTERS, getRegister, BASS_BANKS, CHORD_BANKS, BASS_TONE } from './registers.js';
import { DEFAULTS, loadSettings, saveSettings, buildSettingsPanel } from './settings.js';
import { requestPersistence } from './storage.js';

const $ = (s) => document.querySelector(s);
const stage = $('#stage');
const kbPanel = $('#kbPanel');
const bassPanel = $('#bassPanel');
const menu = $('#menu');
const btnMenu = $('#btnMenu');

const divider = $('#divider');

// Базові розміри (масштаб 1)
const KW = 48;          // товщина білої клавіші
const BB = 48;          // діаметр басової кнопки
const SCALE_MIN = 0.6;  // межі масштабу клавіш і кнопок
const SCALE_MAX = 2.2;
const FRAC_MIN = 0.3;   // межі частки екрана під клавіатуру (решта — баси)
const FRAC_MAX = 0.75;
const DIV = 14;         // ширина регулятора між частинами

const engine = new AudioEngine();
let S = { ...DEFAULTS };
let kb, bass;
let orient = 'portrait';
let axis = 'y';
let layoutMode = false;
const view = { kb: { along: 0, cross: 0, len: 0 }, bass: { along: 0, cross: 0, len: 0, clen: 0 } };

const active = new Map();     // keyId -> {count, el}
const pointers = new Map();   // pointerId -> keyId (режим гри)

const save = () => saveSettings(S);

// ======================= Каркас акордеона =======================
// Дві частини завжди стоять поруч і разом займають увесь екран:
// портрет — клавіатура ліворуч, баси праворуч (як в оригіналі);
// альбом — баси ліворуч (ліва рука), клавіатура праворуч (права рука).
function frame() {
  if (!S.frames[orient]) {
    S.frames[orient] = { kbFrac: 0.5, kbS: 1, bassS: null, kbOff: null, bassOffA: null, bassOffC: null };
  }
  return S.frames[orient];
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Застосувати прокрутку (з обмеженням у межах вмісту)
function applyScroll() {
  const F = frame();
  const k = view.kb;
  F.kbOff = clamp(F.kbOff, 0, Math.max(0, k.len - k.along));
  const kt = kbPanel.firstElementChild;
  kt.style.transform = axis === 'y' ? `translate3d(0,${-F.kbOff}px,0)` : `translate3d(${-F.kbOff}px,0,0)`;

  const b = view.bass;
  F.bassOffA = clamp(F.bassOffA, 0, Math.max(0, b.len - b.along));
  // якщо кнопки ширші за свою частину — прокрутка й поперек; якщо вужчі — по центру
  const cOff = b.clen > b.cross ? clamp(F.bassOffC ?? (b.clen - b.cross) / 2, 0, b.clen - b.cross) : -(b.cross - b.clen) / 2;
  if (b.clen > b.cross) F.bassOffC = cOff;
  const bt = bassPanel.firstElementChild;
  bt.style.transform = axis === 'y' ? `translate3d(${-cOff}px,${-F.bassOffA}px,0)` : `translate3d(${-F.bassOffA}px,${-cOff}px,0)`;
}

// Перебудувати клавіатуру (за потреби — зберігаючи точку фокуса під пальцями)
function buildKb() {
  const F = frame();
  const vp = kbPanel;
  view.kb.cross = axis === 'y' ? vp.clientWidth : vp.clientHeight;
  view.kb.along = axis === 'y' ? vp.clientHeight : vp.clientWidth;
  view.kb.len = kb.build(S, axis, Math.round(KW * F.kbS), view.kb.cross);
  if (F.kbOff == null) F.kbOff = kb.positionOf(S, 64, Math.round(KW * F.kbS)) - view.kb.along / 2;
}

function buildBass() {
  const F = frame();
  const vp = bassPanel;
  view.bass.cross = axis === 'y' ? vp.clientWidth : vp.clientHeight;
  view.bass.along = axis === 'y' ? vp.clientHeight : vp.clientWidth;
  // за замовчуванням усі стовпці басів вміщаються по ширині своєї частини
  if (F.bassS == null) F.bassS = clamp((view.bass.cross - 4) / bass.crossSize(S, BB), SCALE_MIN, 1.3);
  const b = Math.round(BB * F.bassS);
  view.bass.len = bass.build(S, axis, b);
  view.bass.clen = bass.crossSize(S, b);
  if (F.bassOffA == null) F.bassOffA = bass.positionOfRow(11) + bass.pitch / 2 - view.bass.along / 2;
}

function layout() {
  releaseAll();
  orient = window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
  axis = orient === 'landscape' ? 'x' : 'y';
  const F = frame();
  document.body.classList.toggle('landscape', orient === 'landscape');
  stage.classList.toggle('kb-first', orient === 'portrait');
  for (const p of [kbPanel, bassPanel]) p.className = 'panel axis-' + axis;
  sizePanels();
  buildKb();
  buildBass();
  applyScroll();
}

// Розміри двох частин за співвідношенням kbFrac
function sizePanels() {
  const F = frame();
  F.kbFrac = clamp(F.kbFrac, FRAC_MIN, FRAC_MAX);
  const total = stage.clientWidth - DIV;
  const kw = Math.round(total * F.kbFrac);
  kbPanel.style.width = kw + 'px';
  bassPanel.style.width = total - kw + 'px';
}

let layoutTimer;
function scheduleLayout() {
  clearTimeout(layoutTimer);
  layoutTimer = setTimeout(layout, 120);   // iOS повідомляє нові розміри із запізненням
}

// Перебудова не частіше одного разу за кадр (під час жестів)
let rafPending = null;
function rafRun(fn) {
  rafPending = fn;
  requestAnimationFrame(() => { const f = rafPending; rafPending = null; if (f) f(); });
}

// ======================= Звук нот =======================
function soundFor(keyId) {
  const p = keyId.split(':');
  if (p[0] === 't') {
    const reg = getRegister(S.register);
    return { notes: [+p[1]], section: 'treble', banks: reg.banks, attack: reg.attack };
  }
  const col = COLUMNS.find((c) => c.id === p[2]);
  const isBass = col.type === 'bass';
  return {
    notes: bassNotes(+p[1], col.id),
    section: 'bass',
    banks: isBass ? BASS_BANKS : CHORD_BANKS,
    level: isBass ? 0.62 : 0.5,
  };
}

function press(keyId, el) {
  const a = active.get(keyId);
  if (a) { a.count++; return; }
  const snd = soundFor(keyId);
  engine.noteOn('k:' + keyId, snd.notes, snd.section, snd.banks, { attack: snd.attack, level: snd.level });
  active.set(keyId, { count: 1, el });
  el.classList.add('down');
}

function release(keyId) {
  const a = active.get(keyId);
  if (!a) return;
  if (--a.count > 0) return;
  active.delete(keyId);
  engine.noteOff('k:' + keyId);
  a.el.classList.remove('down');
}

function releaseAll() {
  for (const [k, a] of [...active]) { a.count = 1; release(k); }
  pointers.clear();
}

function ensureAudio() {
  if (engine.ctx && engine.ctx.state !== 'running') engine.resume();
}

// ======================= Режим «Розташування» =======================
// Каркас нерухомий. Жести діють лише всередині своєї частини:
//   1 палець — прокрутка клавіатури / басів,
//   2 пальці — масштаб клавіш / басових кнопок,
//   регулятор між частинами — співвідношення ширини (одна більшає, інша меншає).
const PANELS = { kb: kbPanel, bass: bassPanel };
const gp = new Map();      // pointerId -> {key, x, y}
const bases = new Map();   // key -> стан на початку жесту

function local(key, x, y) {
  const r = PANELS[key].getBoundingClientRect();
  return axis === 'y' ? { a: y - r.top, c: x - r.left } : { a: x - r.left, c: y - r.top };
}

function bassCrossOff() {
  const b = view.bass;
  return b.clen > b.cross ? frame().bassOffC : -(b.cross - b.clen) / 2;
}

function gestureBase(key) {
  const pts = [...gp.values()].filter((p) => p.key === key);
  const F = frame();
  if (!pts.length) { bases.delete(key); return; }
  if (key === 'div') { bases.set(key, { x: pts[0].x, frac: F.kbFrac }); return; }
  const off = key === 'kb' ? F.kbOff : F.bassOffA;
  const offC = key === 'bass' ? bassCrossOff() : 0;
  if (pts.length === 1) {
    const l = local(key, pts[0].x, pts[0].y);
    bases.set(key, { n: 1, l, off, offC });
  } else {
    const [p, q] = pts;
    const l = local(key, (p.x + q.x) / 2, (p.y + q.y) / 2);
    bases.set(key, {
      n: 2, l, off, offC,
      d: Math.max(20, Math.hypot(p.x - q.x, p.y - q.y)),
      s: key === 'kb' ? F.kbS : F.bassS,
    });
  }
}

function gestureMove(key) {
  const b = bases.get(key);
  if (!b) return;
  const pts = [...gp.values()].filter((p) => p.key === key);
  const F = frame();
  if (key === 'div') {
    const dx = pts[0].x - b.x;
    const total = stage.clientWidth - DIV;
    F.kbFrac = clamp(b.frac + (orient === 'portrait' ? dx : -dx) / total, FRAC_MIN, FRAC_MAX);
    rafRun(() => { sizePanels(); buildKb(); buildBass(); applyScroll(); });
    return;
  }
  if (b.n === 1 || pts.length < 2) {
    const l = local(key, pts[0].x, pts[0].y);
    if (key === 'kb') F.kbOff = b.off - (l.a - b.l.a);
    else { F.bassOffA = b.off - (l.a - b.l.a); F.bassOffC = b.offC - (l.c - b.l.c); }
    applyScroll();
    return;
  }
  const [p, q] = pts;
  const l = local(key, (p.x + q.x) / 2, (p.y + q.y) / 2);
  const d = Math.max(20, Math.hypot(p.x - q.x, p.y - q.y));
  const s = clamp((b.s * d) / b.d, SCALE_MIN, SCALE_MAX);
  const k = s / b.s;
  // точка вмісту під пальцями залишається під пальцями
  const off = (b.off + b.l.a) * k - l.a;
  if (key === 'kb') {
    F.kbS = s; F.kbOff = off;
    rafRun(() => { buildKb(); applyScroll(); });
  } else {
    F.bassS = s; F.bassOffA = off; F.bassOffC = (b.offC + b.l.c) * k - l.c;
    rafRun(() => { buildBass(); applyScroll(); });
  }
}

function enterLayout() {
  closeMenu();
  releaseAll();
  layoutMode = true;
  document.body.classList.add('layout-mode');
  btnMenu.classList.add('open');
  toast('Розташування: 1 палець — прокрутка, 2 — масштаб, смуга — ширина. Галочка — назад до гри');
}

function exitLayout() {
  layoutMode = false;
  gp.clear();
  bases.clear();
  document.body.classList.remove('layout-mode');
  btnMenu.classList.remove('open');
  save();
}

// ======================= Обробка дотиків =======================
function keyAt(x, y) {
  const hit = document.elementFromPoint(x, y);
  return hit ? hit.closest('[data-key]') : null;
}

stage.addEventListener('pointerdown', (e) => {
  if (!menu.classList.contains('hidden')) closeMenu();
  if (layoutMode) {
    // Розташування: дотики прокручують і масштабують, ноти не звучать
    let key = null;
    if (e.target.closest('#divider')) key = 'div';
    else if (e.target.closest('#kbPanel')) key = 'kb';
    else if (e.target.closest('#bassPanel')) key = 'bass';
    if (!key) return;
    e.preventDefault();
    if (key === 'div' && [...gp.values()].some((p) => p.key === 'div')) return;
    gp.set(e.pointerId, { key, x: e.clientX, y: e.clientY });
    gestureBase(key);
    return;
  }
  ensureAudio();
  const el = e.target.closest('[data-key]');
  if (!el) return;
  e.preventDefault();
  // знімаємо неявне захоплення, щоб ковзання пальцем переходило між клавішами
  try { if (e.target.hasPointerCapture && e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId); } catch (err) {}
  const k = el.dataset.key;
  pointers.set(e.pointerId, k);
  press(k, el);
});

window.addEventListener('pointermove', (e) => {
  const g = gp.get(e.pointerId);
  if (g) {
    g.x = e.clientX;
    g.y = e.clientY;
    gestureMove(g.key);
    return;
  }
  if (!pointers.has(e.pointerId)) return;
  const el = keyAt(e.clientX, e.clientY);
  if (!el) return;                                   // палець у проміжку — нота продовжує звучати
  const cur = pointers.get(e.pointerId);
  const nk = el.dataset.key;
  if (nk === cur) return;
  if (cur && cur[0] !== nk[0]) return;              // глісандо лише в межах однієї руки
  pointers.set(e.pointerId, nk);
  press(nk, el);
  if (cur) release(cur);
}, { passive: true });

function endPointer(e) {
  const g = gp.get(e.pointerId);
  if (g) {
    gp.delete(e.pointerId);
    gestureBase(g.key);
    save();
    return;
  }
  const k = pointers.get(e.pointerId);
  if (k === undefined) return;
  pointers.delete(e.pointerId);
  release(k);
}
window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', endPointer);
window.addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) releaseAll(); else ensureAudio();
});

// Колесо миші / тачпад у режимі «Розташування» (для перевірки на ПК):
// прокрутка колесом, масштаб — щипком на тачпаді або Ctrl + колесо
stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (!layoutMode) return;
  const key = e.target.closest('#kbPanel') ? 'kb' : e.target.closest('#bassPanel') ? 'bass' : null;
  if (!key) return;
  const F = frame();
  if (e.ctrlKey) {
    const l = local(key, e.clientX, e.clientY);
    const s0 = key === 'kb' ? F.kbS : F.bassS;
    const s = clamp(s0 * Math.exp(-e.deltaY * 0.01), SCALE_MIN, SCALE_MAX);
    const k = s / s0;
    if (key === 'kb') { F.kbS = s; F.kbOff = (F.kbOff + l.a) * k - l.a; buildKb(); }
    else { F.bassS = s; F.bassOffA = (F.bassOffA + l.a) * k - l.a; buildBass(); }
  } else {
    const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (key === 'kb') F.kbOff += d; else F.bassOffA += d;
  }
  applyScroll();
  save();
}, { passive: false });

// Не даємо iOS прокручувати, масштабувати сторінку, виділяти текст та показувати лупу
const stop = (e) => { if (e.cancelable) e.preventDefault(); };
stage.addEventListener('touchstart', stop, { passive: false });
stage.addEventListener('touchmove', stop, { passive: false });
stage.addEventListener('touchend', stop, { passive: false });
document.addEventListener('gesturestart', stop, { passive: false });
document.addEventListener('gesturechange', stop, { passive: false });
document.addEventListener('dblclick', stop, { passive: false });
document.addEventListener('contextmenu', stop);

// Гра з клавіатури комп'ютера (для перевірки на ПК): Z S X D C V G B H N J M …
const PC_KEYS = 'zsxdcvgbhnjm,l.;/';
document.addEventListener('keydown', (e) => {
  if (e.repeat || layoutMode || e.target.closest('input,select,textarea')) return;
  const i = PC_KEYS.indexOf(e.key.toLowerCase());
  if (i < 0) return;
  const id = 't:' + (60 + i);
  const el = document.querySelector(`[data-key="${id}"]`);
  if (el) { ensureAudio(); press(id, el); }
});
document.addEventListener('keyup', (e) => {
  const i = PC_KEYS.indexOf(e.key.toLowerCase());
  if (i >= 0) release('t:' + (60 + i));
});

// ======================= Меню з галочкою =======================
function openMenu() {
  releaseAll();
  menu.classList.remove('hidden');
  btnMenu.classList.add('open');
}
function closeMenu() {
  menu.classList.add('hidden');
  btnMenu.classList.toggle('open', layoutMode);
}
btnMenu.addEventListener('click', () => {
  if (layoutMode) { exitLayout(); return; }   // повторне натискання — назад до гри
  if (menu.classList.contains('hidden')) openMenu(); else closeMenu();
});
menu.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  closeMenu();
  if (b.dataset.act === 'settings') openSettings();
  else if (b.dataset.act === 'layout') enterLayout();
  else if (b.dataset.act === 'registers') openRegisters();
});

// ======================= Діалоги =======================
const modal = $('#modal');
function openDialog(title, body) {
  releaseAll();
  modal.querySelector('.dlg-title').textContent = title;
  const b = modal.querySelector('.dlg-body');
  b.innerHTML = '';
  b.appendChild(body);
  b.scrollTop = 0;
  modal.classList.remove('hidden');
}
function closeDialog() { modal.classList.add('hidden'); }
modal.querySelector('.dlg-close').addEventListener('click', closeDialog);
modal.addEventListener('click', (e) => { if (e.target === modal) closeDialog(); });

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 3500);
}

// ----- Регістри -----
function openRegisters() {
  const list = document.createElement('ul');
  list.className = 'reg-list';
  for (const r of REGISTERS) {
    const li = document.createElement('li');
    li.textContent = r.name;
    li.dataset.reg = r.id;
    if (r.id === S.register) li.className = 'active';
    li.addEventListener('click', () => {
      setRegister(r.id);
      list.querySelectorAll('li').forEach((x) => x.classList.toggle('active', x === li));
      setTimeout(closeDialog, 150);
    });
    list.appendChild(li);
  }
  openDialog('Registers', list);
}

function setRegister(id) {
  S.register = getRegister(id).id;
  engine.setTrebleTone(getRegister(S.register).eq);
  save();
}

// ----- Налаштування -----
const SOUND_KEYS = new Set(['reverb']);
const REBUILD_KEYS = new Set(['trebleNames', 'bassNames', 'reverseNames']);

function applySound() {
  engine.setVolumes({ master: S.master, treble: S.treble, bass: S.bass, muted: false, reverb: S.reverb });
  engine.setTrebleTone(getRegister(S.register).eq);
  engine.setTone('bass', BASS_TONE);
}

function openSettings() {
  const panel = buildSettingsPanel(S, (key, v) => {
    S[key] = v;
    save();
    if (SOUND_KEYS.has(key)) applySound();
    else if (REBUILD_KEYS.has(key)) layout();
    else releaseAll();
  }, {
    resetLayout: () => {
      S.frames = {};
      layout();
      save();
      toast('Розташування скинуто');
    },
  });
  openDialog('Settings', panel);
}

// ======================= Запуск =======================
// Для старих iOS (< 17): беззвучний <audio> переводить сесію в режим «відтворення»,
// щоб Web Audio звучав навіть з увімкненим беззвучним режимом.
function silentAudioFallback() {
  if (navigator.audioSession) return;
  try {
    const sr = 8000;
    const n = sr / 2;
    const buf = new ArrayBuffer(44 + n * 2);
    const v = new DataView(buf);
    const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, 'data'); v.setUint32(40, n * 2, true);
    const a = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })));
    a.loop = true;
    a.setAttribute('playsinline', '');
    a.play().catch(() => {});
  } catch (e) {}
}

async function startAudio() {
  const btn = $('#startBtn');
  btn.disabled = true;
  btn.textContent = 'Завантаження звуків…';
  silentAudioFallback();
  try {
    await engine.init((p) => { $('#progressBar').style.width = Math.round(p * 100) + '%'; });
    applySound();
    $('#start').classList.add('hidden');
  } catch (e) {
    console.error(e);
    btn.disabled = false;
    btn.textContent = 'Спробувати ще раз';
    $('#startHint').textContent = 'Не вдалося завантажити звуки. Перевірте з\'єднання під час першого запуску.';
  }
}

async function main() {
  S = await loadSettings();
  requestPersistence();
  kb = new TrebleKeyboard(kbPanel);
  bass = new BassKeyboard(bassPanel);
  layout();
  window.addEventListener('resize', scheduleLayout);
  window.addEventListener('orientationchange', scheduleLayout);
  $('#startBtn').addEventListener('click', startAudio);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./service-worker.js').catch((e) => console.warn('SW', e));
  }
}

// Для автоматичних тестів
window.__acc = { engine, get settings() { return S; }, layout, get layoutMode() { return layoutMode; } };

main();
