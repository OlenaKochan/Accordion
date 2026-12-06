// Регістри правої клавіатури.
// Звук — записані семпли справжнього акордеона (audio/), два тембри:
//   T — «сухий» язичковий ряд без мюзету (tango accordion / бандонеон)
//   A — акордеон із «мокрим» мюзетом (кілька розстроєних язичків, биття)
// Як у справжньому акордеоні, регістр вмикає комбінацію «рядів»:
//   oct -12 — ряд L (16', на октаву нижче), oct 0 — ряд M (8'), oct +12 — ряд H (4').
// Для кожного ряду береться окремий записаний семпл потрібної висоти,
// тому нижчий/вищий ряд звучить природно, а не як розтягнутий звук.

export const REGISTERS = [
  {
    id: 'clarinet', name: 'Clarinet',          // M — один середній ряд
    banks: [{ reed: 'T', oct: 0, gain: 1 }],
    eq: { lowpass: 9000, peakFreq: 1200, peakGain: 1.5, peakQ: 0.9 },
  },
  {
    id: 'musette', name: 'Musette',            // M- M M+ — мюзет
    banks: [{ reed: 'A', oct: 0, gain: 1 }],
    eq: { lowpass: 12000, peakFreq: 2500, peakGain: 1, peakQ: 0.8 },
  },
  {
    id: 'master', name: 'Master',              // L M- M M+ H — усі ряди
    banks: [
      { reed: 'T', oct: -12, gain: 0.75 },
      { reed: 'A', oct: 0, gain: 1 },
      { reed: 'T', oct: 12, gain: 0.5 },
    ],
    eq: { lowpass: 12000, peakFreq: 900, peakGain: 1, peakQ: 0.7 },
  },
  {
    id: 'bassoon', name: 'Bassoon',            // L — нижній ряд
    banks: [{ reed: 'T', oct: -12, gain: 1 }],
    eq: { lowpass: 6000, peakFreq: 500, peakGain: 2, peakQ: 1 },
  },
  {
    id: 'piccolo', name: 'Piccolo',            // H — верхній ряд
    banks: [{ reed: 'T', oct: 12, gain: 1 }],
    eq: { lowpass: 12000, peakFreq: 3000, peakGain: 1, peakQ: 1 },
  },
  {
    id: 'accordion', name: 'Accordion',        // M M+ H
    banks: [
      { reed: 'A', oct: 0, gain: 1 },
      { reed: 'T', oct: 12, gain: 0.55 },
    ],
    eq: { lowpass: 12000, peakFreq: 2000, peakGain: 1.5, peakQ: 0.8 },
  },
  {
    id: 'bandoneon', name: 'Bandoneon',        // L M — тембр бандонеона
    banks: [
      { reed: 'T', oct: 0, gain: 1 },
      { reed: 'T', oct: -12, gain: 0.8 },
    ],
    eq: { lowpass: 5000, peakFreq: 800, peakGain: 3, peakQ: 1.1 },
  },
  {
    id: 'celeste', name: 'Celeste',            // M M+ — легке биття (віолін)
    banks: [
      { reed: 'T', oct: 0, cents: 0, gain: 1 },
      { reed: 'T', oct: 0, cents: 7, gain: 0.9 },
    ],
    eq: { lowpass: 7000, peakFreq: 1600, peakGain: 0.5, peakQ: 0.7 },
    attack: 0.02,
  },
  {
    id: 'harmonium', name: 'Harmonium',        // L M H — м'яко, як фісгармонія
    banks: [
      { reed: 'T', oct: -12, gain: 0.85 },
      { reed: 'T', oct: 0, gain: 1 },
      { reed: 'T', oct: 12, gain: 0.5 },
    ],
    eq: { lowpass: 5000, peakFreq: 700, peakGain: 1.5, peakQ: 0.7 },
    attack: 0.03,
  },
  {
    id: 'oboe', name: 'Oboe',                  // M H — носовий тембр
    banks: [
      { reed: 'T', oct: 0, gain: 1 },
      { reed: 'T', oct: 12, gain: 0.7 },
    ],
    eq: { lowpass: 9000, peakFreq: 1800, peakGain: 5, peakQ: 1.6 },
  },
  {
    id: 'organ', name: 'Organ',                // L H
    banks: [
      { reed: 'T', oct: -12, gain: 1 },
      { reed: 'T', oct: 12, gain: 0.7 },
    ],
    eq: { lowpass: 7000, peakFreq: 600, peakGain: 1.5, peakQ: 0.8 },
    attack: 0.02,
  },
];

export function getRegister(id) {
  return REGISTERS.find((r) => r.id === id) || REGISTERS[1];
}

// Ліва рука. Основний бас — два ряди (нота + октава нижче), як басові язички акордеона.
export const BASS_BANKS = [
  { reed: 'T', oct: 0, gain: 1 },
  { reed: 'T', oct: -12, gain: 0.7 },
];
// Акорди — середній ряд у вузькому діапазоні E3–D♯4, тихіше за мелодію
export const CHORD_BANKS = [
  { reed: 'T', oct: 0, gain: 1 },
];
// Тембр басової секції: прибираємо «бубніння» нижньої середини, щоб баси не глушили мелодію
export const BASS_TONE = { lowpass: 6000, peakFreq: 300, peakGain: -2, peakQ: 0.8 };
