/**
 * All sound is generated with the Web Audio API, so the game ships no audio
 * files. Browsers only allow sound after a user gesture, so the context is
 * created and resumed on the first key press or touch.
 */

const MUTE_KEY = 'makkarakoira-muted';
const STEPS_PER_BAR = 16;
const BARS = 8;
const MIN_BPM = 120;
const MAX_BPM = 150;

const mtof = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

const NOTE_OFFSETS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 'E5' -> 76 */
function midi(name: string): number {
  return NOTE_OFFSETS[name[0]] + (Number(name[1]) + 1) * 12;
}

// One bar of melody per entry, 16 steps each. 'x5' starts a note, '_' holds
// it, '-' is a rest.
const MELODY_BARS = [
  'E5 _ G5 _ E5 _ C5 _ D5 _ E5 _ G5 _ _ _',
  'A4 _ C5 _ E5 _ A5 _ G5 _ E5 _ C5 _ _ -',
  'F5 _ A5 _ F5 _ C5 _ D5 _ F5 _ A5 _ _ _',
  'G5 _ B5 _ G5 _ D5 _ F5 _ E5 _ D5 _ _ -',
  'C6 _ _ _ G5 _ E5 _ G5 _ C6 _ E6 _ _ _',
  'E6 _ C6 _ A5 _ C6 _ E5 _ A5 _ C6 _ _ -',
  'A5 _ F5 _ C6 _ A5 _ F5 _ A5 _ C6 _ A5 _',
  'B5 _ D6 _ G5 _ B5 _ D5 _ F5 _ G5 _ - -',
];
// Chord per bar: bass root, and the triad played as off-beat stabs.
const CHORDS = [
  { root: 48, triad: [60, 64, 67] }, // C
  { root: 45, triad: [57, 60, 64] }, // Am
  { root: 41, triad: [53, 57, 60] }, // F
  { root: 43, triad: [55, 59, 62] }, // G
  { root: 48, triad: [60, 64, 67] },
  { root: 45, triad: [57, 60, 64] },
  { root: 41, triad: [53, 57, 60] },
  { root: 43, triad: [55, 59, 62] },
];

interface MelodyNote {
  midi: number;
  steps: number;
}

/** Melody notes keyed by their start step in the whole loop. */
const MELODY = new Map<number, MelodyNote>();
MELODY_BARS.forEach((bar, b) => {
  const tokens = bar.split(' ');
  let current: { start: number; midi: number } | null = null;
  const close = (end: number): void => {
    if (current) MELODY.set(current.start, { midi: current.midi, steps: end - current.start });
    current = null;
  };
  tokens.forEach((token, i) => {
    const step = b * STEPS_PER_BAR + i;
    if (token === '_') return;
    close(step);
    if (token !== '-') current = { start: step, midi: midi(token) };
  });
  close((b + 1) * STEPS_PER_BAR);
});

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private noise!: AudioBuffer;

  private muted = false;
  private wantMusic = false;
  private wantRotor = false;
  /** True while the game is paused: the context stays suspended. */
  private gamePaused = false;
  private bpm = MIN_BPM;

  private musicTimer: number | undefined;
  private nextStepTime = 0;
  private step = 0;

  private rotorOsc?: OscillatorNode;
  private rotorLfo?: OscillatorNode;
  private rotorGain?: GainNode;

  private lastCollectAt = -10;
  private combo = 0;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
    for (const type of ['pointerdown', 'touchend', 'keydown']) {
      window.addEventListener(type, this.unlock, true);
    }
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else if (!this.gamePaused) void this.ctx.resume();
    });
  }

  get isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // Not being able to remember the choice is fine.
    }
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.03);
    return this.muted;
  }

  /** Silences everything while the game is paused, and continues afterwards. */
  setPaused(paused: boolean): void {
    this.gamePaused = paused;
    if (!this.ctx) return;
    if (paused) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  // ---- Setup --------------------------------------------------------------

  private unlock = (): void => {
    if (!this.ctx) this.createContext();
    const ctx = this.ctx;
    if (!ctx || this.gamePaused) return;
    if (ctx.state === 'running') {
      this.onRunning();
    } else {
      void ctx.resume().then(() => this.onRunning());
    }
  };

  private createContext(): void {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;

    const compressor = ctx.createDynamicsCompressor();
    compressor.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(compressor);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.5;
    this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.master);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  private onRunning(): void {
    if (this.wantMusic) this.beginMusic();
    if (this.wantRotor) this.beginRotor();
  }

  private get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  // ---- Music --------------------------------------------------------------

  playMusic(): void {
    this.wantMusic = true;
    if (this.ready) this.beginMusic();
  }

  stopMusic(): void {
    this.wantMusic = false;
    if (this.musicTimer !== undefined) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = undefined;
    }
  }

  /** 0..1: the music speeds up a little as the game gets harder. */
  setIntensity(value: number): void {
    this.bpm = MIN_BPM + (MAX_BPM - MIN_BPM) * Math.min(1, Math.max(0, value));
  }

  private beginMusic(): void {
    const ctx = this.ctx;
    if (!ctx || this.musicTimer !== undefined) return;
    this.step = 0;
    this.nextStepTime = ctx.currentTime + 0.1;
    this.musicTimer = window.setInterval(() => this.schedule(), 30);
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    // After a long pause (throttled tab) skip ahead instead of catching up.
    if (this.nextStepTime < ctx.currentTime - 0.3) this.nextStepTime = ctx.currentTime + 0.05;
    while (this.nextStepTime < ctx.currentTime + 0.15) {
      const stepLength = 60 / this.bpm / 4;
      this.playStep(this.step, this.nextStepTime, stepLength);
      this.nextStepTime += stepLength;
      this.step = (this.step + 1) % (STEPS_PER_BAR * BARS);
    }
  }

  private playStep(step: number, t: number, len: number): void {
    const bar = Math.floor(step / STEPS_PER_BAR);
    const s = step % STEPS_PER_BAR;
    const chord = CHORDS[bar];
    const bus = this.musicBus;

    const note = MELODY.get(step);
    if (note) this.tone(mtof(note.midi), t, note.steps * len * 0.9, 'square', 0.07, bus);

    // Bass: root and fifth, oom-pah style.
    if (s % 4 === 0) {
      const bass = s % 8 === 0 ? chord.root : chord.root + 7;
      this.tone(mtof(bass), t, len * 3, 'triangle', 0.22, bus);
    }
    // Off-beat chord stabs.
    if (s === 4 || s === 12) {
      for (const n of chord.triad) this.tone(mtof(n), t, len * 1.5, 'square', 0.025, bus);
    }

    // Drums.
    if (s === 0 || s === 8 || (s === 10 && bar % 2 === 1)) {
      this.tone(150, t, 0.14, 'sine', 0.45, bus, 45);
    }
    if (s === 4 || s === 12) this.noiseBurst(t, 0.12, 0.13, bus, 'highpass', 1500);
    if (s % 2 === 0) this.noiseBurst(t, 0.04, s % 4 === 0 ? 0.05 : 0.03, bus, 'highpass', 7000);
  }

  // ---- Rotor hum ------------------------------------------------------------

  startRotor(): void {
    this.wantRotor = true;
    if (this.ready) this.beginRotor();
  }

  stopRotor(): void {
    this.wantRotor = false;
    if (this.ctx && this.rotorGain) this.rotorGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
  }

  /** 0..1 amount of movement: a busier dog sounds a little higher and faster. */
  setRotor(motion: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.rotorOsc || !this.rotorLfo) return;
    this.rotorOsc.frequency.setTargetAtTime(58 + 26 * motion, ctx.currentTime, 0.1);
    this.rotorLfo.frequency.setTargetAtTime(15 + 8 * motion, ctx.currentTime, 0.1);
  }

  private beginRotor(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.rotorOsc) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 60;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 240;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 15;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0.03;
      lfo.connect(lfoDepth).connect(gain.gain);
      osc.connect(filter).connect(gain).connect(this.sfxBus);
      osc.start();
      lfo.start();
      this.rotorOsc = osc;
      this.rotorLfo = lfo;
      this.rotorGain = gain;
    }
    this.rotorGain!.gain.setTargetAtTime(0.05, ctx.currentTime, 0.2);
  }

  // ---- Sound effects ---------------------------------------------------------

  /** Sausage: a short rising blip, higher when collected in quick succession. */
  collect(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return;
    const t = ctx.currentTime;
    this.combo = t - this.lastCollectAt < 1.2 ? Math.min(this.combo + 1, 7) : 0;
    this.lastCollectAt = t;
    const base = 76 + this.combo;
    this.tone(mtof(base), t, 0.09, 'square', 0.12, this.sfxBus);
    this.tone(mtof(base + 7), t + 0.07, 0.14, 'square', 0.12, this.sfxBus);
  }

  bone(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return;
    const t = ctx.currentTime;
    [88, 91, 95, 100].forEach((n, i) => this.tone(mtof(n), t + i * 0.05, 0.12, 'triangle', 0.14, this.sfxBus));
  }

  hurt(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return;
    const t = ctx.currentTime;
    this.noiseBurst(t, 0.25, 0.4, this.sfxBus, 'lowpass', 900);
    this.tone(240, t, 0.4, 'sawtooth', 0.28, this.sfxBus, 55);
  }

  woof(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return;
    const t = ctx.currentTime;
    this.tone(190, t, 0.24, 'sawtooth', 0.32, this.sfxBus, 80);
    this.noiseBurst(t, 0.1, 0.2, this.sfxBus, 'bandpass', 500);
  }

  meow(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return;
    const t = ctx.currentTime;
    this.tone(520, t, 0.2, 'triangle', 0.18, this.sfxBus, 920);
    this.tone(920, t + 0.18, 0.28, 'triangle', 0.18, this.sfxBus, 460);
    this.tone(520, t, 0.2, 'sawtooth', 0.03, this.sfxBus, 920);
  }

  chirp(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return;
    const t = ctx.currentTime;
    this.tone(2200, t, 0.07, 'sine', 0.1, this.sfxBus, 3200);
    this.tone(2800, t + 0.1, 0.07, 'sine', 0.1, this.sfxBus, 2000);
  }

  /** Extra life: a bright rising arpeggio. */
  life(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return;
    const t = ctx.currentTime;
    [72, 76, 79, 84, 88].forEach((n, i) => this.tone(mtof(n), t + i * 0.07, 0.2, 'square', 0.1, this.sfxBus));
  }

  /** Golden sausage: a short shimmer. */
  golden(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return;
    const t = ctx.currentTime;
    [84, 88, 91, 96, 91, 96].forEach((n, i) => this.tone(mtof(n), t + i * 0.045, 0.14, 'triangle', 0.13, this.sfxBus));
  }

  /** Seagull warning screech. */
  gull(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return;
    const t = ctx.currentTime;
    this.tone(1900, t, 0.3, 'sawtooth', 0.08, this.sfxBus, 1100);
    this.tone(2300, t + 0.12, 0.28, 'sawtooth', 0.06, this.sfxBus, 1300);
    this.noiseBurst(t, 0.25, 0.06, this.sfxBus, 'bandpass', 2500);
  }

  /** A big dog landing. */
  thud(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return;
    const t = ctx.currentTime;
    this.tone(110, t, 0.25, 'sine', 0.5, this.sfxBus, 35);
    this.noiseBurst(t, 0.12, 0.18, this.sfxBus, 'lowpass', 400);
  }

  gameOver(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return;
    const t = ctx.currentTime;
    [67, 64, 60, 55].forEach((n, i) => this.tone(mtof(n), t + i * 0.22, 0.35, 'triangle', 0.25, this.sfxBus));
  }

  // ---- Building blocks -------------------------------------------------------

  private tone(
    freq: number,
    t: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    bus: GainNode,
    slideTo?: number,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, 0.03));
    osc.connect(gain).connect(bus);
    osc.start(t);
    osc.stop(t + Math.max(dur, 0.03) + 0.02);
  }

  private noiseBurst(
    t: number,
    dur: number,
    vol: number,
    bus: GainNode,
    filterType: BiquadFilterType,
    freq: number,
  ): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(bus);
    src.start(t);
    src.stop(t + dur + 0.02);
  }
}

export const audio = new AudioEngine();
