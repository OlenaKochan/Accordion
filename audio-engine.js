// Звуковий рушій акордеона на Web Audio API.
// Звук — записані семпли справжнього акордеона (FluidR3_GM, CC BY 3.0), окремий семпл
// на кожну другу ноту. Регістри — комбінації «рядів» (L 16', M 8', H 4'), як у справжньому акордеоні.

const MAX_SOURCES = 72;          // ліміт одночасно утримуваних джерел (захист від перевантаження)

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.buffers = {};
    this.voices = new Map();     // id -> voice
    this.sourceCount = 0;
    this.ready = false;
    this.muted = false;
    this.listeners = new Set();
  }

  // Створення AudioContext і завантаження семплів. Викликати з обробника дотику (iOS).
  async init(onProgress) {
    if (this.ctx) return this.loading;
    const AC = window.AudioContext || window.webkitAudioContext;
    try {
      this.ctx = new AC({ latencyHint: 'interactive' });
    } catch (e) {
      this.ctx = new AC();
    }
    const ctx = this.ctx;
    try { ctx.resume(); } catch (e) {}
    // Режим "playback": звук грає навіть із вимкненим дзвінком (iOS 17+).
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}

    // Шина: секції -> master -> компресор -> вихід, + ревербераційна посилка
    this.master = ctx.createGain();
    this.comp = ctx.createDynamicsCompressor();
    // м'який лімітер: працює лише на піках, не «качає» звук під час акордів
    this.comp.threshold.value = -6;
    this.comp.knee.value = 6;
    this.comp.ratio.value = 12;
    this.comp.attack.value = 0.002;
    this.comp.release.value = 0.15;
    this.master.connect(this.comp);
    this.comp.connect(ctx.destination);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._makeImpulse(1.2);   // коротший хвіст — менше навантаження на iPhone
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.1;
    this.reverbSend.connect(this.reverb);
    this.reverb.connect(this.master);

    this.treble = this._makeSection();
    this.bass = this._makeSection();
    this.trebleGain = this.treble.out;
    this.bassGain = this.bass.out;

    this._unlockTick();
    this.loading = this._loadSamples(onProgress).then(() => { this.ready = true; });
    return this.loading;
  }

  // Ланцюжок секції: тембровий фільтр (для регістрів) -> гучність -> master + реверб
  _makeSection() {
    const ctx = this.ctx;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 12000;
    tone.Q.value = 0.5;
    const peak = ctx.createBiquadFilter();
    peak.type = 'peaking';
    peak.frequency.value = 1500;
    peak.gain.value = 0;
    peak.Q.value = 1;
    const out = ctx.createGain();
    tone.connect(peak);
    peak.connect(out);
    out.connect(this.master);
    out.connect(this.reverbSend);
    return { input: tone, tone, peak, out };
  }

  _makeImpulse(seconds) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        lp = lp * 0.6 + (Math.random() * 2 - 1) * 0.4;        // трохи темніший хвіст
        d[i] = lp * Math.pow(1 - t, 3) * (i < 40 ? i / 40 : 1);
      }
    }
    return buf;
  }

  async _loadSamples(onProgress) {
    const meta = await (await fetch('audio/samples.json')).json();
    const jobs = [];
    let done = 0;
    let total = 0;
    for (const [reed, list] of Object.entries(meta.reeds)) {
      this.buffers[reed] = [];
      for (const s of list) {
        total++;
        jobs.push(
          fetch('audio/' + s.file)
            .then((r) => r.arrayBuffer())
            .then((ab) => this._decode(ab))
            .then((buffer) => {
              this.buffers[reed].push({ midi: s.midi, freq: s.freq, loopStart: s.loopStart, loopEnd: s.loopEnd, buffer });
              done++;
              if (onProgress) onProgress(done / total);
            })
        );
      }
    }
    await Promise.all(jobs);
    for (const k of Object.keys(this.buffers)) this.buffers[k].sort((a, b) => a.midi - b.midi);
  }

  _decode(ab) {
    // старий Safari підтримує лише callback-версію decodeAudioData
    return new Promise((resolve, reject) => {
      const p = this.ctx.decodeAudioData(ab, resolve, reject);
      if (p && p.then) p.then(resolve, reject);
    });
  }

  // iOS: короткий беззвучний буфер «розблоковує» аудіо після першого дотику
  _unlockTick() {
    const ctx = this.ctx;
    const b = ctx.createBuffer(1, 1, 22050);
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(ctx.destination);
    s.start(0);
  }

  async resume() {
    if (!this.ctx) return;
    if (this.ctx.state !== 'running') {
      try { await this.ctx.resume(); } catch (e) {}
    }
  }

  get time() { return this.ctx ? this.ctx.currentTime : 0; }

  // ---------- Налаштування ----------
  setVolumes({ master, treble, bass, muted, reverb }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (master !== undefined || muted !== undefined) {
      if (muted !== undefined) this.muted = muted;
      if (master !== undefined) this._master = master;
      const v = this.muted ? 0 : (this._master ?? 0.8);
      this.master.gain.setTargetAtTime(v, t, 0.02);
    }
    if (treble !== undefined) this.treble.out.gain.setTargetAtTime(treble, t, 0.02);
    if (bass !== undefined) this.bass.out.gain.setTargetAtTime(bass, t, 0.02);
    if (reverb !== undefined) this.reverbSend.gain.setTargetAtTime(reverb, t, 0.05);
  }

  // Тембровий фільтр секції: права клавіатура — за регістром, баси — сталий
  setTone(section, eq) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = section === 'bass' ? this.bass : this.treble;
    s.tone.frequency.setTargetAtTime(eq.lowpass || 12000, t, 0.03);
    s.peak.frequency.setTargetAtTime(eq.peakFreq || 1500, t, 0.03);
    s.peak.gain.setTargetAtTime(eq.peakGain || 0, t, 0.03);
    s.peak.Q.setTargetAtTime(eq.peakQ || 1, t, 0.03);
  }

  setTrebleTone(eq) { this.setTone('treble', eq); }

  // ---------- Ноти ----------
  _pick(reed, midi) {
    const list = this.buffers[reed];
    let best = list[0];
    let bd = 1e9;
    for (const s of list) {
      const d = Math.abs(s.midi - midi);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  /**
   * Почати звучання.
   * @param id        унікальний ідентифікатор (клавіша / кнопка)
   * @param notes     масив MIDI-нот
   * @param section   'treble' | 'bass'
   * @param banks     ряди язичків [{reed:'M', oct:0, cents:0, gain:1}]
   * @param opts      {attack, level}
   *
   * Кожна нота — окремий «голос» зі своєю огинаючою (GainNode).
   * Спільний AudioContext створюється один раз; вузли голосу створюються
   * при натисканні й автоматично звільняються після згасання (onended).
   */
  noteOn(id, notes, section, banks, opts = {}) {
    if (!this.ready || !this.ctx) return;
    // Повторне натискання тієї ж клавіші: старий голос плавно згасає,
    // новий стартує одразу — без обриву й клацання
    const prev = this.voices.get(id);
    if (prev) { this.voices.delete(id); this._release(prev, 0.03); }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const attack = Math.max(0.003, opts.attack ?? 0.004);   // семпл має природну атаку; тут лише захист від клацання
    const sec = section === 'bass' ? this.bass : this.treble;

    // гучність: більше рядів/нот — кожен тихіший, із запасом, щоб не було перевантаження
    let bankSum = 0;
    for (const b of banks) bankSum += b.gain ?? 1;
    const level = (opts.level ?? 0.55) / Math.sqrt(Math.max(1, bankSum) * Math.max(1, notes.length * 0.8));

    const vg = ctx.createGain();
    vg.gain.value = 0;
    vg.gain.setValueAtTime(0, now);
    vg.gain.setTargetAtTime(level, now, attack);
    vg.connect(sec.input);

    const voice = { id, vg, sources: [], start: now, level, attack, released: false, alive: 0 };
    const used = new Set();
    for (const midi of notes) {
      for (const b of banks) {
        const target = midi + (b.oct || 0);
        if (target < 12 || target > 120) continue;
        const smp = this._pick(b.reed, target);
        const freq = 440 * Math.pow(2, (target - 69) / 12) * Math.pow(2, (b.cents || 0) / 1200);
        const src = ctx.createBufferSource();
        src.buffer = smp.buffer;
        src.loop = true;
        src.loopStart = smp.loopStart;      // природна атака грає один раз, далі — безшовна петля
        src.loopEnd = smp.loopEnd;
        src.playbackRate.value = freq / smp.freq;
        let out = src;
        if ((b.gain ?? 1) !== 1) {
          const g = ctx.createGain();
          g.gain.value = b.gain;
          src.connect(g);
          out = g;
        }
        out.connect(vg);
        // той самий семпл удруге (наприклад, розстроєний ряд) — стартуємо з іншого місця петлі,
        // щоб шари не збігалися фазою
        const key = smp.buffer;
        const offset = used.has(key) ? smp.loopStart + Math.random() * (smp.loopEnd - smp.loopStart) : 0;
        used.add(key);
        src.start(now, offset);
        src.onended = () => this._ended(voice);
        voice.sources.push(src);
        voice.alive++;
        this.sourceCount++;
      }
    }
    this.voices.set(id, voice);
    let activeSources = 0;
    for (const v of this.voices.values()) activeSources += v.sources.length;
    if (activeSources > MAX_SOURCES) this._steal();
  }

  noteOff(id) {
    const v = this.voices.get(id);
    if (!v) return;
    this.voices.delete(id);
    this._release(v, 0.06);
  }

  // Плавне згасання (release envelope) від поточного рівня — без стрибка й клацання
  _release(v, tau) {
    if (v.released) return;
    v.released = true;
    const t = this.ctx.currentTime;
    const el = Math.max(0, t - v.start);
    const cur = v.level * (1 - Math.exp(-el / v.attack));
    const g = v.vg.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(cur, t);
    g.setTargetAtTime(0, t, tau);
    const stopAt = t + tau * 7 + 0.01;   // −60 дБ — зупинка вже нечутна
    for (const s of v.sources) {
      try { s.stop(stopAt); } catch (e) {}
    }
  }

  // Звільнення вузлів після зупинки джерел
  _ended(v) {
    this.sourceCount--;
    if (--v.alive === 0) {
      for (const s of v.sources) { try { s.disconnect(); } catch (e) {} }
      try { v.vg.disconnect(); } catch (e) {}
    }
  }

  // Якщо джерел забагато — найстаріший голос швидко (але плавно) згасає
  _steal() {
    let oldest = null;
    for (const v of this.voices.values()) if (!oldest || v.start < oldest.start) oldest = v;
    if (oldest) { this.voices.delete(oldest.id); this._release(oldest, 0.02); }
  }

  allOff() {
    for (const v of [...this.voices.values()]) { this.voices.delete(v.id); this._release(v, 0.02); }
  }
}
