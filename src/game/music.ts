import type { MusicTrackId } from './types';

export interface MusicTrackMeta {
  id: MusicTrackId;
  title: string;
  genre: string;
  bpm: number;
}

export const MUSIC_TRACKS: MusicTrackMeta[] = [
  { id: 'shibuya', title: 'SHIBUYA DRIFT', genre: 'Phonk', bpm: 138 },
  { id: 'wangan', title: 'WANGAN NIGHTS', genre: 'Synthwave', bpm: 118 },
  { id: 'akagi', title: 'AKAGI PHONK', genre: 'Hard Phonk', bpm: 146 },
  { id: 'solaris', title: 'OVERDRIVE', genre: 'Dark Bass', bpm: 128 },
];

export function getMusicTrackMeta(id: MusicTrackId): MusicTrackMeta {
  return MUSIC_TRACKS.find((t) => t.id === id) ?? MUSIC_TRACKS[0];
}

export function midiToFreq(note: number): number {
  return 440 * Math.pow(2, (note - 69) / 12);
}

/** Smooth soft-clip saturation curve for warm tape/808 harmonics (zero aliasing clicks). */
export function makeSaturationCurve(drive: number, asymmetric = false, samples = 2048): Float32Array<ArrayBuffer> {
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    const shaped = asymmetric && x > 0 ? Math.tanh(x * drive * 1.18 + 0.06) : Math.tanh(x * drive);
    curve[i] = shaped / norm;
  }
  return curve;
}

/** Generates a lush, decorrelated stereo dark-hall impulse response buffer. */
function makeHallImpulse(ctx: AudioContext, seconds = 2.1, decay = 2.8): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const preDelay = Math.floor(rate * 0.018);
  const ir = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    let lp = 0;
    let seed = (ch + 1) * 48271;
    for (let i = preDelay; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 4294967296) * 2 - 1;
      // Progressively damp high frequencies over the tail for dark studio warmth
      const t = (i - preDelay) / (len - preDelay);
      const alpha = 0.42 * (1 - t * 0.72) + 0.05;
      lp += alpha * (white - lp);
      const env = Math.pow(1 - t, decay) * Math.min(1, (i - preDelay) / (rate * 0.025));
      data[i] = lp * env;
    }
  }
  return ir;
}

function makePanNode(ctx: AudioContext, pan: number): AudioNode {
  if (typeof ctx.createStereoPanner === 'function') {
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    return p;
  }
  return ctx.createGain();
}

// Sparse 16-step bar map: step (0..15) -> MIDI note or [note, velocity, slideTarget?]
type StepNote = [step: number, note: number, lenSteps?: number, vel?: number, slideTo?: number];

// ---------------------------------------------------------------------------
// 1. SHIBUYA DRIFT — Drift Phonk (138 BPM, F minor, Kordhell / DVRST vibe)
// ---------------------------------------------------------------------------
const SHIBUYA_CHORDS = [
  [53, 56, 60], // Fm
  [49, 53, 56], // Db
  [46, 49, 53], // Bbm
  [48, 51, 55], // Cm
];
const SHIBUYA_BASS: StepNote[][] = [
  [
    [0, 29, 3, 1.0],
    [3, 29, 3, 0.88],
    [6, 36, 2, 0.92],
    [10, 29, 3, 0.96],
    [14, 37, 2, 0.9, 36],
  ],
  [
    [0, 37, 3, 0.98],
    [3, 37, 3, 0.86],
    [6, 36, 2, 0.9],
    [10, 37, 3, 0.94],
    [14, 32, 2, 0.88],
  ],
  [
    [0, 34, 3, 1.0],
    [3, 34, 3, 0.88],
    [6, 37, 2, 0.9],
    [10, 34, 3, 0.95],
    [14, 41, 2, 0.92, 36],
  ],
  [
    [0, 36, 3, 1.0],
    [3, 36, 2, 0.86],
    [6, 39, 2, 0.9],
    [10, 32, 3, 0.94],
    [14, 31, 2, 0.92, 29],
  ],
];
const SHIBUYA_BELL_A: StepNote[][] = [
  [
    [0, 72, 2.2, 0.95],
    [3, 72, 2.0, 0.82],
    [6, 73, 1.8, 0.98],
    [8, 72, 1.8, 0.88],
    [10, 68, 2.0, 0.9],
    [12, 72, 1.8, 0.85],
    [14, 70, 2.0, 0.92],
  ],
  [
    [0, 68, 2.2, 0.95],
    [3, 68, 2.0, 0.8],
    [6, 70, 1.8, 0.94],
    [8, 68, 1.8, 0.86],
    [10, 67, 2.0, 0.9],
    [12, 65, 2.0, 0.96],
    [14, 68, 1.8, 0.88],
  ],
  [
    [0, 72, 2.2, 0.96],
    [3, 72, 2.0, 0.84],
    [6, 73, 1.8, 0.98],
    [8, 75, 2.0, 1.0],
    [10, 73, 1.8, 0.9],
    [12, 72, 1.8, 0.88],
    [14, 70, 2.0, 0.9],
  ],
  [
    [0, 72, 2.4, 0.96],
    [3, 73, 2.2, 0.94],
    [6, 72, 2.0, 0.88],
    [8, 68, 2.2, 0.92],
    [11, 67, 2.0, 0.88],
    [14, 65, 2.2, 0.98],
  ],
];
const SHIBUYA_BELL_B: StepNote[][] = [
  [
    [0, 77, 1.8, 1.0],
    [2, 77, 1.2, 0.8],
    [3, 75, 2.2, 0.95],
    [6, 73, 1.8, 0.92],
    [8, 72, 1.8, 0.96],
    [10, 73, 1.8, 0.9],
    [12, 72, 1.8, 0.88],
    [14, 68, 2.0, 0.94],
  ],
  [
    [0, 73, 2.2, 0.98],
    [3, 72, 2.0, 0.9],
    [6, 70, 1.8, 0.92],
    [8, 72, 1.8, 0.94],
    [10, 68, 2.0, 0.86],
    [12, 67, 2.0, 0.92],
    [14, 72, 1.8, 0.9],
  ],
  [
    [0, 77, 2.2, 1.0],
    [3, 77, 1.8, 0.88],
    [6, 75, 1.8, 0.95],
    [8, 77, 1.8, 1.0],
    [10, 80, 2.0, 0.98],
    [12, 79, 1.8, 0.92],
    [14, 77, 2.0, 0.95],
  ],
  [
    [0, 75, 1.6, 0.96],
    [2, 73, 1.6, 0.92],
    [4, 72, 1.8, 0.95],
    [6, 73, 1.8, 0.98],
    [8, 72, 2.0, 0.92],
    [10, 68, 2.0, 0.88],
    [12, 67, 1.8, 0.9],
    [14, 72, 2.0, 0.98],
  ],
];

// ---------------------------------------------------------------------------
// 2. WANGAN NIGHTS — Midnight Synthwave (118 BPM, D minor, Kavinsky vibe)
// ---------------------------------------------------------------------------
const WANGAN_CHORDS = [
  [50, 53, 57, 62], // Dm
  [46, 50, 53, 58], // Bb
  [45, 50, 53, 57], // Dm/A -> feels rich & driving
  [48, 52, 55, 60], // C
];
const WANGAN_ROOTS = [38, 34, 41, 36]; // D2, Bb1, F2, C2
const WANGAN_ARP = [
  [62, 65, 69, 74],
  [58, 62, 65, 70],
  [65, 69, 72, 77],
  [60, 64, 67, 72],
];
const WANGAN_LEAD: StepNote[][] = [
  [
    [0, 74, 5, 0.95],
    [6, 76, 2, 0.85],
    [8, 77, 4, 0.98],
    [12, 76, 2, 0.85],
    [14, 74, 2, 0.9],
  ],
  [
    [0, 70, 6, 0.94],
    [8, 74, 4, 0.92],
    [12, 72, 4, 0.9],
  ],
  [
    [0, 77, 5, 0.98],
    [6, 79, 2, 0.9],
    [8, 81, 4, 1.0],
    [12, 79, 2, 0.9],
    [14, 77, 2, 0.92],
  ],
  [
    [0, 76, 6, 0.95],
    [8, 72, 3, 0.88],
    [11, 74, 2, 0.88],
    [14, 76, 2, 0.92],
  ],
];

// ---------------------------------------------------------------------------
// 3. AKAGI PHONK — Hard Touge Phonk (146 BPM, E Phrygian / minor)
// ---------------------------------------------------------------------------
const AKAGI_CHORDS = [
  [52, 55, 59], // Em
  [48, 52, 55], // C
  [50, 53, 57], // Dm (dark)
  [47, 52, 53], // Bsus/Phrygian tension
];
const AKAGI_BASS: StepNote[][] = [
  [
    [0, 40, 2, 1.0],
    [3, 40, 2, 0.9],
    [6, 40, 2, 0.94],
    [8, 28, 3, 1.0],
    [12, 40, 2, 0.94],
    [14, 43, 2, 0.96, 40],
  ],
  [
    [0, 36, 3, 1.0],
    [3, 36, 2, 0.88],
    [6, 36, 2, 0.92],
    [10, 36, 3, 0.95],
    [14, 48, 2, 0.95, 36],
  ],
  [
    [0, 38, 3, 1.0],
    [3, 38, 2, 0.88],
    [6, 38, 2, 0.92],
    [10, 38, 3, 0.95],
    [14, 41, 2, 0.92, 38],
  ],
  [
    [0, 35, 3, 1.0],
    [4, 35, 2, 0.9],
    [7, 41, 2, 0.94],
    [10, 35, 2, 0.92],
    [13, 36, 3, 0.98, 40],
  ],
];
const AKAGI_BELL: StepNote[][] = [
  [
    [0, 76, 1.5, 1.0],
    [2, 76, 1.2, 0.82],
    [4, 79, 1.8, 0.98],
    [6, 76, 1.5, 0.88],
    [8, 77, 1.8, 1.0],
    [10, 76, 1.5, 0.88],
    [12, 71, 1.8, 0.92],
    [14, 72, 1.8, 0.95],
  ],
  [
    [0, 72, 1.8, 0.96],
    [3, 76, 1.8, 0.94],
    [6, 79, 1.8, 1.0],
    [8, 76, 1.8, 0.9],
    [10, 72, 1.8, 0.88],
    [12, 71, 1.8, 0.92],
    [14, 76, 1.8, 0.96],
  ],
  [
    [0, 74, 1.8, 0.96],
    [2, 74, 1.2, 0.82],
    [4, 77, 1.8, 0.98],
    [6, 76, 1.5, 0.9],
    [8, 74, 1.8, 0.95],
    [10, 72, 1.8, 0.88],
    [12, 74, 1.8, 0.92],
    [14, 77, 1.8, 0.98],
  ],
  [
    [0, 76, 1.8, 1.0],
    [3, 77, 1.8, 0.98],
    [6, 79, 1.6, 1.0],
    [8, 80, 1.8, 1.0],
    [10, 79, 1.5, 0.94],
    [12, 76, 1.8, 0.96],
    [14, 71, 2.0, 0.98],
  ],
];

// ---------------------------------------------------------------------------
// 4. OVERDRIVE — Dark Electro / Bass (128 BPM, G minor, NFS / Cyberpunk vibe)
// ---------------------------------------------------------------------------
const SOLARIS_CHORDS = [
  [55, 58, 62], // Gm
  [51, 55, 58], // Eb
  [48, 51, 55], // Cm
  [50, 54, 57], // D
];
const SOLARIS_ROOTS = [31, 39, 36, 38]; // G1, Eb2, C2, D2
const SOLARIS_STABS: StepNote[][] = [
  [
    [0, 55, 1.5, 1.0],
    [3, 55, 1.5, 0.88],
    [6, 58, 1.5, 0.94],
    [10, 55, 1.5, 0.92],
    [13, 62, 2.0, 0.98],
  ],
  [
    [0, 51, 1.5, 0.98],
    [3, 51, 1.5, 0.86],
    [6, 55, 1.5, 0.92],
    [10, 58, 2.0, 0.96],
    [14, 55, 1.5, 0.9],
  ],
  [
    [0, 48, 1.5, 0.98],
    [3, 51, 1.5, 0.9],
    [6, 55, 1.5, 0.95],
    [10, 60, 2.0, 0.98],
    [14, 58, 1.5, 0.92],
  ],
  [
    [0, 50, 1.5, 1.0],
    [3, 54, 1.5, 0.94],
    [6, 57, 1.5, 0.96],
    [9, 58, 1.5, 0.94],
    [12, 62, 2.0, 1.0],
    [14, 57, 1.5, 0.92],
  ],
];

export class DriftMusicEngine {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private satCurve808: Float32Array<ArrayBuffer> | null = null;
  private satCurveWarm: Float32Array<ArrayBuffer> | null = null;

  // Mastering & FX buses
  private musicOut: GainNode | null = null;
  private stateFilter: BiquadFilterNode | null = null;
  private sidechainBus: GainNode | null = null;
  private drumBus: GainNode | null = null;
  private bassBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private delaySend: GainNode | null = null;
  private delayL: DelayNode | null = null;
  private delayR: DelayNode | null = null;

  private trackId: MusicTrackId;
  private enabled: boolean;
  private playing = false;
  private timerId: number | null = null;
  private nextStepTime = 0;
  private currentStep = 0; // 0..255 (16-bar cycle)
  private firstCycle = true;
  private lastKickMs = -9999;
  private intensity = 0.25; // 0..1 (menu/pause vs full race/nitro)
  private lastAppliedIntensity = -1;

  constructor(initialTrack: MusicTrackId, initialEnabled: boolean) {
    this.trackId = initialTrack;
    this.enabled = initialEnabled;
  }

  attach(ctx: AudioContext, destination: AudioNode, noiseBuf: AudioBuffer): void {
    if (this.ctx === ctx) return;
    this.ctx = ctx;
    this.noiseBuf = noiseBuf;
    this.satCurve808 = makeSaturationCurve(2.9, true);
    this.satCurveWarm = makeSaturationCurve(1.65, false);

    // Master music output -> state lowpass (muffled in menu, wide open in race) -> 3-band EQ -> compressor -> destination
    const musicOut = ctx.createGain();
    musicOut.gain.value = this.enabled ? 0.56 : 0;

    const stateFilter = ctx.createBiquadFilter();
    stateFilter.type = 'lowpass';
    stateFilter.frequency.value = 1800;
    stateFilter.Q.value = 0.85;

    const subEq = ctx.createBiquadFilter();
    subEq.type = 'lowshelf';
    subEq.frequency.value = 72;
    subEq.gain.value = 3.2;

    const mudEq = ctx.createBiquadFilter();
    mudEq.type = 'peaking';
    mudEq.frequency.value = 290;
    mudEq.Q.value = 1.1;
    mudEq.gain.value = -2.2;

    const airEq = ctx.createBiquadFilter();
    airEq.type = 'highshelf';
    airEq.frequency.value = 8800;
    airEq.gain.value = 1.8;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -13;
    comp.knee.value = 10;
    comp.ratio.value = 6.5;
    comp.attack.value = 0.004;
    comp.release.value = 0.13;

    // Pre-master glue bus
    const mixSum = ctx.createGain();
    mixSum.gain.value = 0.92;
    mixSum.connect(subEq);
    subEq.connect(mudEq);
    mudEq.connect(airEq);
    airEq.connect(comp);
    comp.connect(stateFilter);
    stateFilter.connect(musicOut);
    musicOut.connect(destination);

    // Sidechain ducking bus (ducked on every kick)
    const sidechainBus = ctx.createGain();
    sidechainBus.gain.value = 1.0;
    sidechainBus.connect(mixSum);

    // Punchy saturated drum bus (bypasses sidechain so kicks & snares slam!)
    const drumBus = ctx.createGain();
    drumBus.gain.value = 0.95;
    const drumSat = ctx.createWaveShaper();
    drumSat.curve = this.satCurveWarm;
    drumSat.oversample = '2x';
    drumBus.connect(drumSat);
    drumSat.connect(mixSum);

    // Dedicated warm saturated 808/bass bus (sidechained!)
    const bassHp = ctx.createBiquadFilter();
    bassHp.type = 'highpass';
    bassHp.frequency.value = 26;
    const bassSat = ctx.createWaveShaper();
    bassSat.curve = this.satCurve808;
    bassSat.oversample = '2x';
    const bassLp = ctx.createBiquadFilter();
    bassLp.type = 'lowpass';
    bassLp.frequency.value = 740;
    bassLp.Q.value = 0.8;
    const bassBus = ctx.createGain();
    bassBus.gain.value = 0.72;
    bassBus.connect(bassHp);
    bassHp.connect(bassSat);
    bassSat.connect(bassLp);
    bassLp.connect(sidechainBus);

    // Stereo dark-hall reverb send
    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.34;
    const revHp = ctx.createBiquadFilter();
    revHp.type = 'highpass';
    revHp.frequency.value = 260;
    const convolver = ctx.createConvolver();
    convolver.buffer = makeHallImpulse(ctx, 2.05, 2.75);
    reverbSend.connect(revHp);
    revHp.connect(convolver);
    convolver.connect(sidechainBus);

    // Tempo-synced stereo ping-pong delay send
    const delaySend = ctx.createGain();
    delaySend.gain.value = 0.24;
    const delayBp = ctx.createBiquadFilter();
    delayBp.type = 'bandpass';
    delayBp.frequency.value = 1850;
    delayBp.Q.value = 0.65;
    const delayL = ctx.createDelay(1.0);
    const delayR = ctx.createDelay(1.0);
    const fbL = ctx.createGain();
    const fbR = ctx.createGain();
    fbL.gain.value = 0.3;
    fbR.gain.value = 0.28;
    const panL = makePanNode(ctx, -0.68);
    const panR = makePanNode(ctx, 0.68);
    delaySend.connect(delayBp);
    delayBp.connect(delayL);
    delayL.connect(fbL);
    fbL.connect(delayR);
    delayR.connect(fbR);
    fbR.connect(delayL);
    delayL.connect(panL);
    delayR.connect(panR);
    panL.connect(sidechainBus);
    panR.connect(sidechainBus);

    this.musicOut = musicOut;
    this.stateFilter = stateFilter;
    this.sidechainBus = sidechainBus;
    this.drumBus = drumBus;
    this.bassBus = bassBus;
    this.reverbSend = reverbSend;
    this.delaySend = delaySend;
    this.delayL = delayL;
    this.delayR = delayR;

    this.syncDelayTimes();
    if (this.enabled) {
      this.start();
    }
  }

  private syncDelayTimes(): void {
    if (!this.ctx || !this.delayL || !this.delayR) return;
    const meta = getMusicTrackMeta(this.trackId);
    const step = 60 / meta.bpm / 4;
    const dottedEighth = step * 3;
    const now = this.ctx.currentTime;
    this.delayL.delayTime.setTargetAtTime(dottedEighth, now, 0.04);
    this.delayR.delayTime.setTargetAtTime(dottedEighth * 0.75, now, 0.04);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.lastAppliedIntensity = -1;
    if (this.musicOut && this.ctx) {
      this.musicOut.gain.setTargetAtTime(enabled ? 0.56 : 0, this.ctx.currentTime, 0.08);
    }
    if (enabled && this.ctx && !this.playing) {
      this.start();
    } else if (!enabled && this.playing) {
      this.stop();
    }
  }

  setTrack(trackId: MusicTrackId, startOnDrop = false): void {
    if (this.trackId === trackId) return;
    this.trackId = trackId;
    this.currentStep = startOnDrop ? 64 : 0;
    this.firstCycle = !startOnDrop;
    this.syncDelayTimes();
    if (this.ctx && this.enabled) {
      this.nextStepTime = this.ctx.currentTime + 0.04;
      if (!this.playing) this.start();
    }
  }

  /** Jump straight into the main drop on race launch for instant adrenaline! */
  triggerDrop(): void {
    if (!this.ctx || !this.enabled) return;
    this.currentStep = 64;
    this.firstCycle = false;
    this.nextStepTime = this.ctx.currentTime + 0.02;
  }

  /**
   * 0 = paused, 0.35 = warm garage vibe, 1.0 = full race, >1 = nitro hype
   */
  setIntensity(level: number): void {
    const clamped = Math.max(0, Math.min(1.2, level));
    this.intensity = clamped;
    if (!this.ctx || !this.stateFilter || !this.musicOut) return;
    if (Math.abs(clamped - this.lastAppliedIntensity) < 0.008) return;
    this.lastAppliedIntensity = clamped;
    const now = this.ctx.currentTime;
    const cutoff =
      clamped < 0.08
        ? 580
        : clamped < 0.55
          ? 2400 + (clamped - 0.1) * 3200
          : 15500 + Math.min(1, clamped - 0.55) * 4000;
    const vol = !this.enabled ? 0 : clamped < 0.08 ? 0.2 : clamped < 0.55 ? 0.44 : 0.6;
    this.stateFilter.frequency.setTargetAtTime(cutoff, now, 0.14);
    this.musicOut.gain.setTargetAtTime(vol, now, 0.12);
  }

  /** Smooth 0..1 decaying pulse triggered on each kick hit (for subtle bloom/vignette sync). */
  getBeatPulse(): number {
    if (!this.enabled || !this.playing) return 0;
    const age = (performance.now() - this.lastKickMs) / 1000;
    if (age < 0 || age > 0.32) return 0;
    return Math.pow(1 - age / 0.32, 2.2) * Math.min(1, this.intensity * 0.9 + 0.2);
  }

  start(): void {
    if (!this.ctx || this.playing) return;
    this.playing = true;
    this.nextStepTime = this.ctx.currentTime + 0.06;
    if (this.timerId !== null) window.clearInterval(this.timerId);
    this.timerId = window.setInterval(() => this.scheduler(), 25);
  }

  stop(): void {
    this.playing = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private scheduler(): void {
    if (!this.ctx || !this.playing || !this.enabled) return;
    if (this.ctx.state !== 'running') {
      this.nextStepTime = this.ctx.currentTime + 0.06;
      return;
    }
    const lookahead = 0.125;
    // Clamp behind-schedule clock after tab sleep so we don't burst-fire 200 notes
    if (this.nextStepTime < this.ctx.currentTime - 0.25) {
      this.nextStepTime = this.ctx.currentTime + 0.03;
    }
    const bpm = getMusicTrackMeta(this.trackId).bpm;
    const stepDur = 60 / bpm / 4;
    while (this.nextStepTime < this.ctx.currentTime + lookahead) {
      this.scheduleStep(this.currentStep, this.nextStepTime, stepDur);
      this.nextStepTime += stepDur;
      this.currentStep = (this.currentStep + 1) % 256;
      if (this.currentStep === 0) this.firstCycle = false;
    }
  }

  private duckSidechain(t: number, depth = 0.22, release = 0.15): void {
    if (!this.sidechainBus) return;
    const g = this.sidechainBus.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(1.0, t);
    g.linearRampToValueAtTime(depth, t + 0.005);
    g.exponentialRampToValueAtTime(1.0, t + release);
  }

  private playKick(t: number, punch = 1.0, synthwave = false): void {
    const ctx = this.ctx;
    if (!ctx || !this.drumBus) return;

    // Schedule approximate visual beat timestamp
    const delayMs = Math.max(0, (t - ctx.currentTime) * 1000);
    if (delayMs < 140) this.lastKickMs = performance.now() + delayMs;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    const startF = synthwave ? 148 : 172;
    const midF = synthwave ? 54 : 50;
    const endF = synthwave ? 40 : 35;
    osc.frequency.setValueAtTime(startF, t);
    osc.frequency.exponentialRampToValueAtTime(midF, t + 0.042);
    osc.frequency.exponentialRampToValueAtTime(endF, t + (synthwave ? 0.16 : 0.21));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.95 * punch, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (synthwave ? 0.22 : 0.26));
    osc.connect(g);
    g.connect(this.drumBus);
    osc.start(t);
    osc.stop(t + 0.29);

    // Crisp transient click so the kick hits clearly on phone speakers
    if (this.noiseBuf) {
      const click = ctx.createBufferSource();
      click.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = synthwave ? 1650 : 2100;
      bp.Q.value = 1.4;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.28 * punch, t);
      cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.014);
      click.connect(bp);
      bp.connect(cg);
      cg.connect(this.drumBus);
      click.start(t, 0.1, 0.02);
    }

    this.duckSidechain(t, synthwave ? 0.26 : 0.16, synthwave ? 0.17 : 0.14);
  }

  private playSnareClap(t: number, gated80s = false, vel = 1.0): void {
    const ctx = this.ctx;
    if (!ctx || !this.drumBus || !this.noiseBuf) return;

    // Snappy drum body
    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(gated80s ? 195 : 210, t);
    body.frequency.exponentialRampToValueAtTime(gated80s ? 102 : 118, t + 0.085);
    bg.gain.setValueAtTime(0.46 * vel, t);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    body.connect(bg);
    bg.connect(this.drumBus);
    body.start(t);
    body.stop(t + 0.13);

    // Noise burst / staggered clap taps
    const taps = gated80s ? [0] : [0, 0.011, 0.022];
    const dur = gated80s ? 0.28 : 0.16;
    for (let i = 0; i < taps.length; i++) {
      const st = t + taps[i];
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = gated80s ? 1450 : 1950 + i * 320;
      bp.Q.value = gated80s ? 0.7 : 1.05;
      const g = ctx.createGain();
      const peak = (gated80s ? 0.56 : i === 2 ? 0.48 : 0.3) * vel;
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(peak, st + 0.003);
      if (gated80s) {
        g.gain.setValueAtTime(peak * 0.72, st + 0.15);
        g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
      } else {
        g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
      }
      src.connect(bp);
      bp.connect(g);
      g.connect(this.drumBus);
      if (this.reverbSend && i === taps.length - 1) {
        const rs = ctx.createGain();
        rs.gain.value = gated80s ? 0.95 : 0.58;
        g.connect(rs);
        rs.connect(this.reverbSend);
      }
      src.start(st, (i * 0.23) % 1.0, dur + 0.03);
    }
  }

  private playHat(t: number, open: boolean, vel = 0.65, pan = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.drumBus || !this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = open ? 6800 : 8600;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = open ? 9400 : 10800;
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    const dur = open ? 0.22 : 0.042;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime((open ? 0.18 : 0.14) * vel, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = makePanNode(ctx, pan);
    src.connect(hp);
    hp.connect(bp);
    bp.connect(g);
    g.connect(p);
    p.connect(this.drumBus);
    src.start(t, Math.random() * 1.1, dur + 0.02);
  }

  private playCrash(t: number, vel = 0.5): void {
    const ctx = this.ctx;
    if (!ctx || !this.sidechainBus || !this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.24 * vel, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.45);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.sidechainBus);
    if (this.reverbSend) g.connect(this.reverbSend);
    src.start(t, 0.3, 1.55);
  }

  private playRiser(t: number, dur: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sidechainBus || !this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.6;
    bp.frequency.setValueAtTime(220, t);
    bp.frequency.exponentialRampToValueAtTime(4600, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + dur - 0.03);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sidechainBus);
    src.start(t);
    src.stop(t + dur + 0.03);
  }

  /** Booming distorted TR-808 gliding sub-bass (routes through dedicated saturated bassBus). */
  private play808(t: number, note: number, dur: number, vel = 1.0, slideTo?: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.bassBus) return;
    const f0 = midiToFreq(note);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0 * 1.18, t);
    osc.frequency.exponentialRampToValueAtTime(f0, t + 0.022);
    if (slideTo !== undefined) {
      const f1 = midiToFreq(slideTo);
      osc.frequency.setValueAtTime(f0, t + dur * 0.45);
      osc.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.96);
    }

    // Gentle 2nd-harmonic triangle layer for punchy presence on phone speakers
    const sub2 = ctx.createOscillator();
    sub2.type = 'triangle';
    sub2.frequency.setValueAtTime(f0 * 2, t);
    if (slideTo !== undefined) {
      sub2.frequency.setValueAtTime(f0 * 2, t + dur * 0.45);
      sub2.frequency.exponentialRampToValueAtTime(midiToFreq(slideTo) * 2, t + dur * 0.96);
    }
    const s2g = ctx.createGain();
    s2g.gain.value = 0.22;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.95 * vel, t + 0.008);
    g.gain.setValueAtTime(0.84 * vel, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);

    osc.connect(g);
    sub2.connect(s2g);
    s2g.connect(g);
    g.connect(this.bassBus);
    osc.start(t);
    sub2.start(t);
    osc.stop(t + dur + 0.06);
    sub2.stop(t + dur + 0.06);
  }

  /** Authentic TR-808 Drift Phonk cowbell (exact 1 : 1.4815 dual square ratio + bandpass + saturation). */
  private playCowbell(t: number, note: number, dur: number, vel = 0.9, pan = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.sidechainBus) return;
    const f = midiToFreq(note);
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'square';
    o2.type = 'square';
    o1.frequency.setValueAtTime(f, t);
    o2.frequency.setValueAtTime(f * 1.4815, t);
    // Subtle Memphis tape pitch wobble/detune
    o1.detune.value = -5;
    o2.detune.value = 6;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(f * 1.38, t);
    bp.Q.value = 3.1;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(5200, f * 3.8), t);

    const g = ctx.createGain();
    const decay = Math.min(0.42, Math.max(0.14, dur * 1.15));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.24 * vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.065 * vel, t + 0.055);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);

    const p = makePanNode(ctx, pan);
    o1.connect(bp);
    o2.connect(bp);
    bp.connect(lp);
    lp.connect(g);
    g.connect(p);
    p.connect(this.sidechainBus);
    if (this.reverbSend) {
      const rs = ctx.createGain();
      rs.gain.value = 0.42;
      g.connect(rs);
      rs.connect(this.reverbSend);
    }
    if (this.delaySend) {
      const ds = ctx.createGain();
      ds.gain.value = 0.36;
      g.connect(ds);
      ds.connect(this.delaySend);
    }
    o1.start(t);
    o2.start(t);
    o1.stop(t + decay + 0.03);
    o2.stop(t + decay + 0.03);
  }

  /** Rolling punchy Synthwave Juno saw bass. */
  private playJunoBass(t: number, note: number, dur: number, vel = 0.9): void {
    const ctx = this.ctx;
    if (!ctx || !this.sidechainBus) return;
    const f = midiToFreq(note);
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const sub = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'sawtooth';
    sub.type = 'sine';
    o1.frequency.setValueAtTime(f, t);
    o2.frequency.setValueAtTime(f, t);
    o1.detune.value = -8;
    o2.detune.value = 8;
    sub.frequency.setValueAtTime(f * 0.5, t);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2.6;
    lp.frequency.setValueAtTime(1900, t);
    lp.frequency.exponentialRampToValueAtTime(240, t + dur * 0.9);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.28 * vel, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.02);

    const sg = ctx.createGain();
    sg.gain.value = 0.36 * vel;
    const sEnv = ctx.createGain();
    sEnv.gain.setValueAtTime(1, t);
    sEnv.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.03);

    o1.connect(lp);
    o2.connect(lp);
    lp.connect(g);
    g.connect(this.sidechainBus);
    sub.connect(sg);
    sg.connect(sEnv);
    sEnv.connect(this.sidechainBus);

    o1.start(t);
    o2.start(t);
    sub.start(t);
    o1.stop(t + dur + 0.05);
    o2.stop(t + dur + 0.05);
    sub.stop(t + dur + 0.05);
  }

  /** Growling dark stereo Reese bass / electro stab. */
  private playReese(t: number, note: number, dur: number, vel = 0.9, stab = false): void {
    const ctx = this.ctx;
    if (!ctx || !this.bassBus) return;
    const f = midiToFreq(note);
    const detunes = stab ? [-14, 0, 14] : [-18, 18];
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = stab ? 3.8 : 2.2;
    lp.frequency.setValueAtTime(stab ? 2800 : 1150, t);
    lp.frequency.exponentialRampToValueAtTime(stab ? 320 : 210, t + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime((stab ? 0.32 : 0.42) * vel, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.03);

    const dest = stab && this.sidechainBus ? this.sidechainBus : this.bassBus;
    lp.connect(g);
    g.connect(dest);
    if (stab && this.reverbSend) {
      const rs = ctx.createGain();
      rs.gain.value = 0.35;
      g.connect(rs);
      rs.connect(this.reverbSend);
    }
    if (stab && this.delaySend) {
      const ds = ctx.createGain();
      ds.gain.value = 0.25;
      g.connect(ds);
      ds.connect(this.delaySend);
    }

    for (const d of detunes) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.detune.value = d;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  /** Lush wide stereo analog pad chord for cinematic depth. */
  private playPad(t: number, notes: number[], dur: number, vel = 0.14, bright = 1050): void {
    const ctx = this.ctx;
    if (!ctx || !this.sidechainBus) return;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(bright * 0.72, t);
    lp.frequency.linearRampToValueAtTime(bright * 1.15, t + dur * 0.55);
    lp.frequency.linearRampToValueAtTime(bright * 0.75, t + dur);
    lp.Q.value = 0.9;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + Math.min(0.45, dur * 0.28));
    g.gain.setValueAtTime(vel * 0.88, t + dur * 0.72);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.25);

    lp.connect(g);
    g.connect(this.sidechainBus);
    if (this.reverbSend) {
      const rs = ctx.createGain();
      rs.gain.value = 0.75;
      g.connect(rs);
      rs.connect(this.reverbSend);
    }

    for (let i = 0; i < notes.length; i++) {
      const f = midiToFreq(notes[i]);
      const pan = makePanNode(ctx, ((i / Math.max(1, notes.length - 1)) * 2 - 1) * 0.65);
      pan.connect(lp);
      for (const det of [-9, 9]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f, t);
        o.detune.value = det;
        o.connect(pan);
        o.start(t);
        o.stop(t + dur + 0.3);
      }
    }
  }

  /** Warm chorus-widened synthwave lead / arp pluck. */
  private playSynthLead(t: number, note: number, dur: number, vel = 0.2, arp = false): void {
    const ctx = this.ctx;
    if (!ctx || !this.sidechainBus) return;
    const f = midiToFreq(note);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = arp ? 2.2 : 1.5;
    lp.frequency.setValueAtTime(arp ? 3600 : 2600, t);
    lp.frequency.exponentialRampToValueAtTime(arp ? 520 : 1200, t + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + (arp ? 0.005 : 0.025));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + (arp ? 0.03 : 0.14));

    const p = makePanNode(ctx, arp ? Math.sin(t * 7) * 0.55 : 0.12);
    lp.connect(g);
    g.connect(p);
    p.connect(this.sidechainBus);
    if (this.delaySend) {
      const ds = ctx.createGain();
      ds.gain.value = arp ? 0.45 : 0.55;
      g.connect(ds);
      ds.connect(this.delaySend);
    }
    if (this.reverbSend) {
      const rs = ctx.createGain();
      rs.gain.value = 0.48;
      g.connect(rs);
      rs.connect(this.reverbSend);
    }

    const dets = arp ? [0] : [-10, 10];
    for (const d of dets) {
      const o = ctx.createOscillator();
      o.type = arp ? 'triangle' : 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.detune.value = d;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.18);
    }
  }

  private scheduleStep(stepIndex: number, rawTime: number, stepDur: number): void {
    const bar = Math.floor(stepIndex / 16); // 0..15
    const s = stepIndex % 16; // 0..15
    const bar4 = bar % 4;
    // Slight groove swing on off-16ths
    const swing = s % 2 === 1 ? stepDur * 0.06 : 0;
    const t = rawTime + swing;

    // 16-bar structure:
    // After the very first cycle, skip the quiet intro so racing stays high-energy!
    const section =
      bar < 4 ? (this.firstCycle ? 'intro' : 'dropA') : bar < 8 ? 'dropA' : bar < 12 ? 'dropB' : 'break';
    const isDrop = section === 'dropA' || section === 'dropB';
    const isDropStart = s === 0 && (bar === 4 || (!this.firstCycle && bar === 0) || bar === 8);

    if (isDropStart) {
      this.playCrash(t, 0.52);
    }
    if (s === 0 && ((bar === 3 && this.firstCycle) || bar === 15)) {
      this.playRiser(t, stepDur * 16);
    }

    if (this.trackId === 'shibuya') {
      if (s === 0) {
        this.playPad(t, SHIBUYA_CHORDS[bar4], stepDur * 16, isDrop ? 0.055 : 0.075, isDrop ? 880 : 1250);
      }
      // Cowbell melody
      const bellBar = section === 'dropB' ? SHIBUYA_BELL_B[bar4] : SHIBUYA_BELL_A[bar4];
      for (const [st, note, len = 2, vel = 0.9] of bellBar) {
        if (st === s) {
          this.playCowbell(t, note, len * stepDur, section === 'break' ? vel * 0.62 : vel, (st % 4 - 1.5) * 0.16);
        }
      }
      // Distorted gliding 808 bass
      if (isDrop || (section === 'break' && bar >= 14)) {
        for (const [st, note, len = 2, vel = 0.9, slide] of SHIBUYA_BASS[bar4]) {
          if (st === s) this.play808(t, note, len * stepDur, vel, slide);
        }
      }
      // Punchy trap kick
      if (isDrop && (s === 0 || s === 3 || s === 10 || (bar4 === 3 && s === 14))) {
        this.playKick(t, 1.0, false);
      } else if (section === 'intro' && s === 0 && bar >= 2) {
        this.playKick(t, 0.75, false);
      }
      // Crisp half-time phonk clap/snare
      if (isDrop && s === 8) this.playSnareClap(t, false, 1.0);
      if (section === 'break' && s === 8 && bar < 15) this.playSnareClap(t, false, 0.65);
      // Rolling trap hi-hats + 32nd ratchet rolls
      if (isDrop || section === 'break') {
        const open = s === 6 || s === 14;
        if (s % 2 === 0 || (section === 'dropB' && s >= 12)) {
          this.playHat(t, open && isDrop, s % 4 === 0 ? 0.78 : 0.48, ((s % 4) - 1.5) * 0.22);
        }
        // Signature 32nd-note trap roll at bar turnarounds
        if (isDrop && ((bar4 === 1 && s === 14) || (bar4 === 3 && (s === 12 || s === 13 || s === 14)))) {
          this.playHat(t + stepDur * 0.5, false, 0.55, 0.35);
          if (s === 14) this.playHat(t + stepDur * 0.25, false, 0.42, -0.3);
        }
      }
      return;
    }

    if (this.trackId === 'wangan') {
      if (s === 0) {
        this.playPad(t, WANGAN_CHORDS[bar4], stepDur * 16, 0.068, isDrop ? 1650 : 1200);
      }
      // Driving 16th-note Juno bass (with octave lift)
      const root = WANGAN_ROOTS[bar4];
      if (isDrop || bar >= 2) {
        const octaveUp = s % 4 === 2 ? 12 : 0;
        this.playJunoBass(t, root + octaveUp, stepDur * 0.88, isDrop ? (s % 4 === 0 ? 0.98 : 0.72) : 0.55);
      }
      // Shimmering 16th arp
      if (section === 'dropB' || section === 'intro' || section === 'break') {
        const arpNotes = WANGAN_ARP[bar4];
        const an = arpNotes[s % arpNotes.length];
        this.playSynthLead(t, an, stepDur * 0.9, section === 'dropB' ? 0.095 : 0.11, true);
      }
      // Heroic chorus lead hook on drops
      if (isDrop) {
        for (const [st, note, len = 3, vel = 0.9] of WANGAN_LEAD[bar4]) {
          if (st === s) this.playSynthLead(t, note, len * stepDur, 0.16 * vel, false);
        }
      }
      // 4-on-the-floor kick & huge gated-reverb 80s snare
      if (isDrop && s % 4 === 0) this.playKick(t, 0.95, true);
      if (isDrop && (s === 4 || s === 12)) this.playSnareClap(t, true, 1.0);
      if (isDrop && s % 2 === 0) this.playHat(t, s % 4 === 2, s % 4 === 2 ? 0.72 : 0.42, (s % 2 - 0.5) * 0.3);
      return;
    }

    if (this.trackId === 'akagi') {
      if (s === 0) {
        this.playPad(t, AKAGI_CHORDS[bar4], stepDur * 16, 0.055, isDrop ? 920 : 1400);
      }
      // Relentless fast Phrygian cowbell riff
      const octShift = section === 'dropB' ? 0 : -12;
      for (const [st, note, len = 1.6, vel = 0.95] of AKAGI_BELL[bar4]) {
        if (st === s) {
          this.playCowbell(t, note + octShift, len * stepDur, section === 'break' ? vel * 0.55 : vel, (st % 2 === 0 ? -0.25 : 0.25));
        }
      }
      if (isDrop) {
        for (const [st, note, len = 2, vel = 0.95, slide] of AKAGI_BASS[bar4]) {
          if (st === s) this.play808(t, note, len * stepDur, vel, slide);
        }
        if (s === 0 || s === 3 || s === 6 || s === 12) this.playKick(t, 1.04, false);
        if (s === 8 || (bar4 === 3 && s === 14)) this.playSnareClap(t, false, 1.05);
        this.playHat(t, s === 6 || s === 14, s % 2 === 0 ? 0.72 : 0.36, ((s % 4) - 1.5) * 0.28);
        if (bar4 % 2 === 1 && s >= 12) {
          this.playHat(t + stepDur * 0.5, false, 0.5, -0.35);
        }
      } else if (section === 'intro' || section === 'break') {
        if (s % 4 === 0 && bar % 2 === 1) this.playKick(t, 0.72, false);
        if (s % 2 === 0) this.playHat(t, false, 0.42, 0.15);
      }
      return;
    }

    // 4. OVERDRIVE — Dark Electro / Bass (128 BPM)
    const gRoot = SOLARIS_ROOTS[bar4];
    if (s === 0) {
      this.playPad(t, SOLARIS_CHORDS[bar4], stepDur * 16, 0.06, isDrop ? 1200 : 950);
    }
    if (isDrop) {
      // Sustained growling Reese bed re-triggered on bar & beat 3
      if (s === 0 || s === 8) this.playReese(t, gRoot, stepDur * 7.8, 0.92, false);
      // Aggressive syncopated dark synth stabs
      for (const [st, note, len = 1.5, vel = 0.95] of SOLARIS_STABS[bar4]) {
        if (st === s) {
          this.playReese(t, note + (section === 'dropB' ? 12 : 0), len * stepDur, vel, true);
        }
      }
      // Heavy driving 4-on-the-floor kick & crunchy clap
      if (s % 4 === 0) this.playKick(t, 1.02, false);
      if (s === 4 || s === 12) this.playSnareClap(t, false, 0.96);
      if (s % 2 === 0) this.playHat(t, s % 4 === 2, s % 4 === 2 ? 0.76 : 0.44, ((s % 4) - 1.5) * 0.25);
    } else {
      if (s === 0) this.playReese(t, gRoot + 12, stepDur * 15, 0.48, false);
      if (s % 4 === 0 && bar >= 2) this.playKick(t, 0.78, false);
      if (s % 4 === 2) this.playHat(t, true, 0.46, 0.2);
    }
  }

  dispose(): void {
    this.stop();
    this.ctx = null;
  }
}
