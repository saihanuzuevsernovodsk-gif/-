import { DriftMusicEngine } from './music';
import type { MusicTrackId } from './types';

/** Warm exhaust soft-clip curve for thick automotive growl instead of raw buzzy waves. */
function makeExhaustCurve(drive = 2.4, samples = 1024): Float32Array<ArrayBuffer> {
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

export class DriftAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;

  // Layered 3-oscillator saturated automotive engine synth
  private engineSub: OscillatorNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineOsc2Gain: GainNode | null = null;
  private engineBodyBp: BiquadFilterNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Turbo spool whistle
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  // Tire screech (dual resonant bands) + road/wet-spray noise
  private skidFilter1: BiquadFilterNode | null = null;
  private skidFilter2: BiquadFilterNode | null = null;
  private skidGain: GainNode | null = null;
  private roadFilter: BiquadFilterNode | null = null;
  private roadGain: GainNode | null = null;

  // Nitro jet roar
  private nitroFilter: BiquadFilterNode | null = null;
  private nitroGain: GainNode | null = null;

  private noiseBuf: AudioBuffer | null = null;
  private readonly music: DriftMusicEngine;
  private muted = false;
  private initialized = false;
  private lastCrashAt = 0;
  private lastFlutterAt = 0;
  private lastPopAt = 0;

  constructor(
    initialMuted = false,
    initialMusicEnabled = true,
    initialMusicTrack: MusicTrackId = 'shibuya',
  ) {
    this.muted = initialMuted;
    this.music = new DriftMusicEngine(initialMusicTrack, initialMusicEnabled);
  }

  unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.48;
      master.connect(ctx.destination);
      this.masterGain = master;

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.78;
      sfxBus.connect(master);
      this.sfxBus = sfxBus;

      // Shared 2-second white noise buffer
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuf = noiseBuf;

      // --- 1. Saturated 3-oscillator automotive engine ---
      const sub = ctx.createOscillator();
      sub.type = 'triangle';
      sub.frequency.value = 34;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.62;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 68;
      osc1.detune.value = -4;
      const o1Gain = ctx.createGain();
      o1Gain.gain.value = 0.52;

      const osc2 = ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.value = 102;
      osc2.detune.value = 5;
      const o2Gain = ctx.createGain();
      o2Gain.gain.value = 0.34;

      const engSum = ctx.createGain();
      engSum.gain.value = 0.9;

      const shaper = ctx.createWaveShaper();
      shaper.curve = makeExhaustCurve(2.2);
      shaper.oversample = '2x';

      // Chesty resonant exhaust formant + dynamic throttle lowpass
      const bodyBp = ctx.createBiquadFilter();
      bodyBp.type = 'peaking';
      bodyBp.frequency.value = 210;
      bodyBp.Q.value = 1.6;
      bodyBp.gain.value = 4.5;

      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 340;
      engFilter.Q.value = 1.9;

      const engGain = ctx.createGain();
      engGain.gain.value = 0;

      sub.connect(subGain).connect(engSum);
      osc1.connect(o1Gain).connect(engSum);
      osc2.connect(o2Gain).connect(engSum);
      engSum.connect(shaper).connect(bodyBp).connect(engFilter).connect(engGain).connect(sfxBus);
      sub.start();
      osc1.start();
      osc2.start();

      this.engineSub = sub;
      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineOsc2Gain = o2Gain;
      this.engineBodyBp = bodyBp;
      this.engineFilter = engFilter;
      this.engineGain = engGain;

      // --- 2. Turbo spool whistle ---
      const turbo = ctx.createOscillator();
      turbo.type = 'sine';
      turbo.frequency.value = 2200;
      const turboGain = ctx.createGain();
      turboGain.gain.value = 0;
      turbo.connect(turboGain).connect(sfxBus);
      turbo.start();
      this.turboOsc = turbo;
      this.turboGain = turboGain;

      // --- 3. Dual-band tire screech ---
      const skidSrc = ctx.createBufferSource();
      skidSrc.buffer = noiseBuf;
      skidSrc.loop = true;
      const skidFilter1 = ctx.createBiquadFilter();
      skidFilter1.type = 'bandpass';
      skidFilter1.frequency.value = 1080;
      skidFilter1.Q.value = 5.2;
      const skidFilter2 = ctx.createBiquadFilter();
      skidFilter2.type = 'bandpass';
      skidFilter2.frequency.value = 1840;
      skidFilter2.Q.value = 6.0;
      const skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSrc.connect(skidFilter1).connect(skidGain);
      skidSrc.connect(skidFilter2).connect(skidGain);
      skidGain.connect(sfxBus);
      skidSrc.start();
      this.skidFilter1 = skidFilter1;
      this.skidFilter2 = skidFilter2;
      this.skidGain = skidGain;

      // --- 4. Speed road roar / wet-asphalt spray hiss ---
      const roadSrc = ctx.createBufferSource();
      roadSrc.buffer = noiseBuf;
      roadSrc.loop = true;
      const roadFilter = ctx.createBiquadFilter();
      roadFilter.type = 'bandpass';
      roadFilter.frequency.value = 420;
      roadFilter.Q.value = 0.7;
      const roadGain = ctx.createGain();
      roadGain.gain.value = 0;
      roadSrc.connect(roadFilter).connect(roadGain).connect(sfxBus);
      roadSrc.start();
      this.roadFilter = roadFilter;
      this.roadGain = roadGain;

      // --- 5. Nitro jet roar ---
      const nitroSrc = ctx.createBufferSource();
      nitroSrc.buffer = noiseBuf;
      nitroSrc.loop = true;
      const nitroFilter = ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 380;
      nitroFilter.Q.value = 0.85;
      const nitroGain = ctx.createGain();
      nitroGain.gain.value = 0;
      nitroSrc.connect(nitroFilter).connect(nitroGain).connect(sfxBus);
      nitroSrc.start();
      this.nitroFilter = nitroFilter;
      this.nitroGain = nitroGain;

      // Attach studio soundtrack engine
      this.music.attach(ctx, master, noiseBuf);

      this.initialized = true;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
    } catch {
      // Ignore Web Audio failures in restricted environments
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.48, this.ctx.currentTime, 0.05);
    }
  }

  setSuspended(suspended: boolean): void {
    if (!this.initialized || !this.ctx) return;
    if (suspended && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    } else if (!suspended && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  setMusicEnabled(enabled: boolean): void {
    this.music.setEnabled(enabled);
  }

  setMusicTrack(trackId: MusicTrackId, startOnDrop = false): void {
    this.music.setTrack(trackId, startOnDrop);
  }

  setMusicIntensity(level: number): void {
    this.music.setIntensity(level);
  }

  triggerMusicDrop(): void {
    this.music.triggerDrop();
  }

  getBeatPulse(): number {
    return this.muted ? 0 : this.music.getBeatPulse();
  }

  updateContinuous(params: {
    active: boolean;
    rpmRatio: number;
    speedRatio?: number;
    throttle: boolean;
    engineTone: number;
    engineKind?: 'i6' | 'rotary' | 'i4';
    isTurbo?: boolean;
    driftIntensity: number; // 0..1
    onShoulder: boolean;
    isWet?: boolean;
    boosting: boolean;
  }): void {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.engineGain ||
      !this.skidGain ||
      !this.nitroGain ||
      !this.roadGain ||
      !this.turboGain
    ) {
      return;
    }
    const now = this.ctx.currentTime;

    if (!params.active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.09);
      this.turboGain.gain.setTargetAtTime(0, now, 0.08);
      this.skidGain.gain.setTargetAtTime(0, now, 0.06);
      this.roadGain.gain.setTargetAtTime(0, now, 0.08);
      this.nitroGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const kind = params.engineKind ?? 'i6';
    const rpm = Math.max(0.08, Math.min(1.08, params.rpmRatio));
    const spd = Math.max(0, Math.min(1.2, params.speedRatio ?? rpm * 0.8));
    const harmonic = kind === 'i6' ? 1.5 : kind === 'rotary' ? 2.0 : 1.98;
    const cutoffMult = kind === 'rotary' ? 1.15 : kind === 'i6' ? 1.0 : 0.92;
    const filterQ = kind === 'rotary' ? 2.8 : kind === 'i6' ? 1.7 : 2.1;

    const baseFreq = (48 + rpm * 138) * params.engineTone;
    this.engineSub?.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.032);
    this.engineOsc1?.frequency.setTargetAtTime(baseFreq, now, 0.03);
    this.engineOsc2?.frequency.setTargetAtTime(baseFreq * harmonic, now, 0.03);
    this.engineOsc2Gain?.gain.setTargetAtTime(kind === 'rotary' ? 0.42 : 0.3, now, 0.08);
    this.engineBodyBp?.frequency.setTargetAtTime(175 + rpm * 220, now, 0.05);

    const load = params.throttle || params.boosting ? 1.24 : 0.62;
    const cutoff = (210 + rpm * 980) * cutoffMult * load;
    this.engineFilter?.frequency.setTargetAtTime(cutoff, now, 0.045);
    this.engineFilter?.Q.setTargetAtTime(filterQ, now, 0.08);
    const engVol = 0.095 + (params.throttle ? 0.06 : 0) + rpm * 0.048 + (params.boosting ? 0.025 : 0);
    this.engineGain.gain.setTargetAtTime(engVol, now, 0.045);

    // Subtle rising turbo spool whine
    const wantTurbo = Boolean(params.isTurbo) && (params.throttle || params.boosting) && rpm > 0.36;
    const turboFreq = 1950 + rpm * 3400 + (params.boosting ? 950 : 0);
    this.turboOsc?.frequency.setTargetAtTime(turboFreq, now, 0.08);
    this.turboGain.gain.setTargetAtTime(
      wantTurbo ? (params.boosting ? 0.032 : 0.016 * (rpm - 0.35)) : 0,
      now,
      0.09,
    );

    // Dual-band tire screech (softer hiss on wet tarmac, low gravel crunch on shoulder)
    const drift = Math.min(1, Math.max(0, params.driftIntensity));
    const wet = Boolean(params.isWet);
    const skidTarget = drift * (params.onShoulder ? 0.14 : wet ? 0.075 : 0.095);
    const f1 = params.onShoulder ? 280 + drift * 160 : wet ? 1480 + drift * 520 : 980 + drift * 380;
    const f2 = params.onShoulder ? 520 + drift * 220 : wet ? 2900 + drift * 680 : 1720 + drift * 480;
    const q = params.onShoulder ? 1.1 : wet ? 2.2 : 5.4;
    this.skidFilter1?.frequency.setTargetAtTime(f1, now, 0.05);
    this.skidFilter2?.frequency.setTargetAtTime(f2, now, 0.05);
    this.skidFilter1?.Q.setTargetAtTime(q, now, 0.06);
    this.skidFilter2?.Q.setTargetAtTime(q, now, 0.06);
    this.skidGain.gain.setTargetAtTime(skidTarget, now, 0.04);

    // Ambient speed road roar / rain spray hiss
    this.roadFilter?.frequency.setTargetAtTime(wet ? 1150 + spd * 1100 : 280 + spd * 340, now, 0.08);
    this.roadFilter?.Q.setTargetAtTime(wet ? 0.55 : 0.85, now, 0.08);
    this.roadGain.gain.setTargetAtTime(spd * (wet ? 0.065 : 0.038), now, 0.08);

    // Nitro jet roar
    this.nitroFilter?.frequency.setTargetAtTime(params.boosting ? 620 + spd * 240 : 260, now, 0.08);
    this.nitroGain.gain.setTargetAtTime(params.boosting ? 0.2 : 0, now, 0.06);
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    if (!this.initialized || !this.ctx || !this.sfxBus || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playCountdown(go: boolean): void {
    if (go) {
      this.playTone(587.3, 880, 0.36, 'triangle', 0.34);
      this.playTone(1174.6, 1174.6, 0.28, 'sine', 0.14, 0.02);
    } else {
      this.playTone(392, 386, 0.16, 'triangle', 0.22);
    }
  }

  playClipping(): void {
    this.playTone(660, 660, 0.12, 'triangle', 0.2, 0);
    this.playTone(990, 1046, 0.2, 'triangle', 0.22, 0.065);
  }

  playBank(multiplier: number): void {
    const base = 440 + Math.min(4, multiplier - 1) * 65;
    this.playTone(base, base * 1.25, 0.16, 'sine', 0.18);
  }

  playTransition(): void {
    this.playTone(520, 620, 0.1, 'sine', 0.12);
  }

  playCrash(strength: number): void {
    const now = performance.now();
    if (now - this.lastCrashAt < 140) return;
    this.lastCrashAt = now;
    const vol = Math.min(0.42, 0.14 + strength * 0.28);
    this.playTone(135, 38, 0.22, 'sawtooth', vol);
    if (this.ctx && this.noiseBuf && this.sfxBus && !this.muted) {
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1200, t);
      lp.frequency.exponentialRampToValueAtTime(180, t + 0.18);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol * 0.65, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
      src.connect(lp).connect(g).connect(this.sfxBus);
      src.start(t, 0.2, 0.22);
    }
  }

  playExhaustPop(intensity = 0.75): void {
    if (!this.initialized || !this.ctx || !this.sfxBus || !this.noiseBuf || this.muted) return;
    const ms = performance.now();
    if (ms - this.lastPopAt < 260) return;
    this.lastPopAt = ms;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, t);
    bp.frequency.exponentialRampToValueAtTime(120, t + 0.08);
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22 * intensity, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    src.connect(bp).connect(g).connect(this.sfxBus);
    src.start(t, Math.random() * 0.8, 0.11);
  }

  playTurboFlutter(intensity = 0.75): void {
    if (!this.initialized || !this.ctx || !this.sfxBus || !this.noiseBuf || this.muted) return;
    const ms = performance.now();
    if (ms - this.lastFlutterAt < 460) return;
    this.lastFlutterAt = ms;

    const ctx = this.ctx;
    const start = ctx.currentTime;
    const pulses = [0, 0.06, 0.122, 0.186];
    const peak = Math.min(0.14, 0.055 + intensity * 0.065);

    for (let i = 0; i < pulses.length; i++) {
      const t = start + pulses[i];
      const decay = Math.pow(0.68, i);
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1850 - i * 200, t);
      bp.frequency.exponentialRampToValueAtTime(1080 - i * 140, t + 0.055);
      bp.Q.value = 5.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak * decay, t + 0.009);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.056);
      src.connect(bp).connect(g).connect(this.sfxBus);
      src.start(t, (i * 0.17) % 1.2, 0.07);
    }
  }

  playFinish(): void {
    this.playTone(523.25, 523.25, 0.22, 'triangle', 0.22, 0);
    this.playTone(659.25, 659.25, 0.22, 'triangle', 0.22, 0.12);
    this.playTone(783.99, 783.99, 0.4, 'triangle', 0.26, 0.24);
  }

  playUpgrade(): void {
    this.playTone(440, 587.33, 0.08, 'triangle', 0.16, 0);
    this.playTone(659.25, 880, 0.12, 'triangle', 0.18, 0.07);
  }

  dispose(): void {
    this.music.dispose();
    try {
      this.engineSub?.stop();
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.turboOsc?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.initialized = false;
  }
}
