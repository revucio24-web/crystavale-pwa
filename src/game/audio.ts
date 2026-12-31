import type { SoundMaterial } from './blocks';

export interface AmbienceParams {
  active: boolean;
  dt: number;
  timeOfDay: number;
  weatherIntensity: number;
  isSnow: boolean;
  isUnderwater: boolean;
  sheltered: boolean;
  altitude: number;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private sfxVolume = SoundEngine.loadVolume('crystavale_vol_sfx', 1.0);
  private ambienceVolume = SoundEngine.loadVolume('crystavale_vol_ambience', 1.0);
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private birdTimer = 1.4;
  private cricketTimer = 1.1;
  private owlTimer = 10.0;
  private pendingTimeouts = new Set<number>();

  private static loadVolume(key: string, fallback: number): number {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          return Math.max(0, Math.min(1, parsed));
        }
      }
    } catch {
      // ignore storage errors
    }
    return fallback;
  }

  private static saveVolume(key: string, value: number) {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      // ignore storage errors
    }
  }

  private schedule(fn: () => void, delayMs: number) {
    const id = window.setTimeout(() => {
      this.pendingTimeouts.delete(id);
      fn();
    }, delayMs);
    this.pendingTimeouts.add(id);
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const sampleRate = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sampleRate * 1.5, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted && this.ctx) {
      const now = this.ctx.currentTime;
      if (this.rainGain) this.rainGain.gain.setTargetAtTime(0, now, 0.05);
      if (this.windGain) this.windGain.gain.setTargetAtTime(0, now, 0.05);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  getSfxVolume(): number {
    return this.sfxVolume;
  }

  setSfxVolume(value: number) {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 1));
    this.sfxVolume = clamped;
    SoundEngine.saveVolume('crystavale_vol_sfx', clamped);
  }

  getAmbienceVolume(): number {
    return this.ambienceVolume;
  }

  setAmbienceVolume(value: number) {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 1));
    this.ambienceVolume = clamped;
    SoundEngine.saveVolume('crystavale_vol_ambience', clamped);
    if (clamped <= 0.005 && this.ctx) {
      const now = this.ctx.currentTime;
      if (this.rainGain) this.rainGain.gain.setTargetAtTime(0, now, 0.05);
      if (this.windGain) this.windGain.gain.setTargetAtTime(0, now, 0.05);
    }
  }

  suspendForBackground() {
    this.pendingTimeouts.forEach((id) => window.clearTimeout(id));
    this.pendingTimeouts.clear();
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.rainGain) this.rainGain.gain.setTargetAtTime(0, now, 0.04);
      if (this.windGain) this.windGain.gain.setTargetAtTime(0, now, 0.04);
      if (this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    }
  }

  stopAmbience() {
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.rainGain) this.rainGain.gain.setTargetAtTime(0, now, 0.12);
      if (this.windGain) this.windGain.gain.setTargetAtTime(0, now, 0.12);
    }
  }

  setRainAmbience(intensity: number) {
    if (this.muted || this.ambienceVolume <= 0.005 || intensity <= 0.02) {
      if (this.rainGain && this.ctx) {
        this.rainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
      }
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    if (!this.rainSource || !this.rainGain) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1150;
      filter.Q.value = 0.65;

      const gain = ctx.createGain();
      gain.gain.value = 0;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();

      this.rainSource = src;
      this.rainGain = gain;
    }

    const target = Math.min(0.045, intensity * 0.045) * this.ambienceVolume;
    this.rainGain.gain.setTargetAtTime(target, ctx.currentTime, 0.25);
  }

  updateAmbience(p: AmbienceParams) {
    if (!p.active || this.muted || this.ambienceVolume <= 0.005) {
      if (this.windGain && this.ctx) {
        this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      }
      if (this.ambienceVolume <= 0.005 && this.rainGain && this.ctx) {
        this.rainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || ctx.state !== 'running') return;

    // Continuous subtle breeze / underwater bed
    if (!this.windSource || !this.windGain || !this.windFilter) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 480;
      filter.Q.value = 0.7;

      const gain = ctx.createGain();
      gain.gain.value = 0;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();

      this.windSource = src;
      this.windFilter = filter;
      this.windGain = gain;
    }

    const now = ctx.currentTime;
    const angle = (p.timeOfDay - 0.25) * Math.PI * 2;
    const sunY = Math.sin(angle);
    const dayWeight = Math.max(0, Math.min(1, (sunY + 0.08) / 0.35));
    const nightWeight = Math.max(0, Math.min(1, (-sunY + 0.04) / 0.32));

    if (p.isUnderwater) {
      this.windFilter.frequency.setTargetAtTime(240, now, 0.12);
      this.windGain.gain.setTargetAtTime(0.032 * this.ambienceVolume, now, 0.12);
      return;
    }

    const altitudeFactor = Math.max(0, Math.min(1, (p.altitude - 18) / 22));
    const shelterScale = p.sheltered ? 0.45 : 1.0;
    const baseWindFreq = 360 + dayWeight * 160 + altitudeFactor * 180 + p.weatherIntensity * (p.isSnow ? 240 : 120);
    const baseWindGain =
      (0.006 + dayWeight * 0.004 + altitudeFactor * 0.008 + p.weatherIntensity * 0.012) *
      shelterScale *
      this.ambienceVolume;

    this.windFilter.frequency.setTargetAtTime(baseWindFreq, now, 0.3);
    this.windGain.gain.setTargetAtTime(baseWindGain, now, 0.3);

    // Weather dampens wildlife calls
    const wildlifeWeatherScale = Math.max(0, 1 - p.weatherIntensity * 0.95);

    // Daytime & dawn chorus birds
    const birdActivity = dayWeight * wildlifeWeatherScale;
    if (birdActivity > 0.14) {
      const dawnBoost = Math.max(0, 1 - Math.abs(p.timeOfDay - 0.27) * 14) * 0.55;
      this.birdTimer -= p.dt * (0.75 + dawnBoost + birdActivity * 0.45);
      if (this.birdTimer <= 0) {
        this.birdTimer = 1.9 + Math.random() * 3.4;
        this.playBirdChirp(ctx, 0.016 * birdActivity * (p.sheltered ? 0.55 : 1) * this.ambienceVolume);
      }
    }

    // Nighttime crickets & rare distant owl
    const cricketActivity = nightWeight * wildlifeWeatherScale;
    if (cricketActivity > 0.14) {
      this.cricketTimer -= p.dt;
      if (this.cricketTimer <= 0) {
        this.cricketTimer = 0.85 + Math.random() * 1.9;
        this.playCricketChirp(ctx, 0.013 * cricketActivity * (p.sheltered ? 0.55 : 1) * this.ambienceVolume);
      }

      if (nightWeight > 0.65 && p.weatherIntensity < 0.35) {
        this.owlTimer -= p.dt;
        if (this.owlTimer <= 0) {
          this.owlTimer = 14 + Math.random() * 14;
          this.playOwlHoot(ctx, 0.014 * nightWeight * (p.sheltered ? 0.55 : 1) * this.ambienceVolume);
        }
      }
    }
  }

  private playBirdChirp(ctx: AudioContext, peakGain: number) {
    if (peakGain <= 0.0005) return;
    const baseTime = ctx.currentTime + 0.02;
    const notes = 2 + Math.floor(Math.random() * 3);
    const baseFreq = 2250 + Math.random() * 1550;
    const useTriangle = Math.random() > 0.45;
    let offset = 0;

    for (let i = 0; i < notes; i++) {
      const dur = 0.055 + Math.random() * 0.045;
      const startFreq = baseFreq * (0.9 + Math.random() * 0.28);
      const endFreq = startFreq * (Math.random() > 0.35 ? 1.24 : 0.82);

      const osc = ctx.createOscillator();
      osc.type = useTriangle ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(startFreq, baseTime + offset);
      osc.frequency.exponentialRampToValueAtTime(endFreq, baseTime + offset + dur);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, baseTime + offset);
      gain.gain.linearRampToValueAtTime(peakGain * (0.75 + Math.random() * 0.3), baseTime + offset + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, baseTime + offset + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(baseTime + offset);
      osc.stop(baseTime + offset + dur + 0.01);

      offset += dur + 0.035 + Math.random() * 0.055;
    }
  }

  private playCricketChirp(ctx: AudioContext, peakGain: number) {
    if (peakGain <= 0.0005) return;
    const baseTime = ctx.currentTime + 0.02;
    const pulses = 3 + (Math.random() > 0.5 ? 1 : 0);
    const freq = 3850 + Math.random() * 520;

    for (let i = 0; i < pulses; i++) {
      const t0 = baseTime + i * 0.044;
      const dur = 0.026;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peakGain, t0 + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.005);
    }
  }

  private playOwlHoot(ctx: AudioContext, peakGain: number) {
    if (peakGain <= 0.0005) return;
    const baseTime = ctx.currentTime + 0.03;
    const calls = [
      { offset: 0, dur: 0.22, f0: 410, f1: 380 },
      { offset: 0.42, dur: 0.44, f0: 385, f1: 325 },
    ];
    for (const c of calls) {
      const t0 = baseTime + c.offset;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(c.f0, t0);
      osc.frequency.exponentialRampToValueAtTime(c.f1, t0 + c.dur);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peakGain, t0 + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + c.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + c.dur + 0.02);
    }
  }

  dispose() {
    this.pendingTimeouts.forEach((id) => window.clearTimeout(id));
    this.pendingTimeouts.clear();
    try {
      this.rainSource?.stop();
      this.rainSource?.disconnect();
      this.rainGain?.disconnect();
      this.windSource?.stop();
      this.windSource?.disconnect();
      this.windFilter?.disconnect();
      this.windGain?.disconnect();
      if (this.ctx && this.ctx.state !== 'closed') {
        this.ctx.close().catch(() => {});
      }
    } catch {
      // ignore cleanup errors
    }
    this.rainSource = null;
    this.rainGain = null;
    this.windSource = null;
    this.windFilter = null;
    this.windGain = null;
    this.ctx = null;
  }

  private playFilteredNoise(freq: number, q: number, duration: number, gainVal: number, filterType: BiquadFilterType = 'bandpass') {
    const scaled = gainVal * this.sfxVolume;
    if (scaled <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(scaled, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(now, Math.random() * 0.2, duration);
    src.stop(now + duration);
  }

  private playTone(freqStart: number, freqEnd: number, duration: number, type: OscillatorType, gainVal: number) {
    const scaled = gainVal * this.sfxVolume;
    if (scaled <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(scaled, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration);
  }

  playStep(mat: SoundMaterial) {
    const pitchMod = 0.9 + Math.random() * 0.2;
    switch (mat) {
      case 'stone':
        this.playFilteredNoise(650 * pitchMod, 2.2, 0.06, 0.09);
        this.playTone(130 * pitchMod, 65, 0.05, 'triangle', 0.07);
        break;
      case 'wood':
        this.playTone(180 * pitchMod, 90, 0.06, 'triangle', 0.1);
        this.playFilteredNoise(500 * pitchMod, 2.5, 0.05, 0.06);
        break;
      case 'sand':
        this.playFilteredNoise(1400 * pitchMod, 1.2, 0.08, 0.08, 'highpass');
        break;
      case 'water':
        this.playFilteredNoise(900 * pitchMod, 1.5, 0.14, 0.12);
        break;
      case 'glass':
        this.playTone(920 * pitchMod, 620, 0.05, 'sine', 0.06);
        break;
      default:
        this.playFilteredNoise(780 * pitchMod, 1.1, 0.06, 0.07);
        this.playTone(105 * pitchMod, 55, 0.045, 'sine', 0.06);
        break;
    }
  }

  playMineHit(mat: SoundMaterial) {
    const p = 0.88 + Math.random() * 0.24;
    if (mat === 'stone') {
      this.playTone(480 * p, 220, 0.06, 'square', 0.05);
      this.playFilteredNoise(1300 * p, 2.0, 0.05, 0.08);
    } else if (mat === 'wood') {
      this.playTone(260 * p, 120, 0.06, 'triangle', 0.11);
    } else if (mat === 'glass') {
      this.playTone(1350 * p, 980, 0.06, 'sine', 0.08);
    } else {
      this.playFilteredNoise(550 * p, 1.2, 0.06, 0.09);
      this.playTone(150 * p, 70, 0.05, 'triangle', 0.08);
    }
  }

  playBreak(mat: SoundMaterial) {
    const p = 0.9 + Math.random() * 0.2;
    if (mat === 'glass') {
      this.playTone(1600 * p, 700, 0.12, 'sine', 0.12);
      this.playTone(2100 * p, 950, 0.14, 'triangle', 0.09);
      this.playFilteredNoise(2400, 1.0, 0.15, 0.14, 'highpass');
    } else if (mat === 'stone') {
      this.playTone(180 * p, 55, 0.14, 'sawtooth', 0.09);
      this.playFilteredNoise(850 * p, 1.4, 0.14, 0.18);
    } else if (mat === 'wood') {
      this.playTone(240 * p, 85, 0.12, 'triangle', 0.14);
      this.playFilteredNoise(650 * p, 1.6, 0.1, 0.12);
    } else {
      this.playFilteredNoise(600 * p, 0.9, 0.13, 0.16);
      this.playTone(135 * p, 50, 0.1, 'sine', 0.12);
    }
  }

  playPlace(mat: SoundMaterial) {
    const p = 0.92 + Math.random() * 0.16;
    if (mat === 'stone') {
      this.playTone(220 * p, 110, 0.07, 'triangle', 0.12);
      this.playFilteredNoise(900 * p, 2.5, 0.04, 0.08);
    } else if (mat === 'wood') {
      this.playTone(290 * p, 140, 0.07, 'triangle', 0.14);
    } else {
      this.playTone(175 * p, 95, 0.07, 'sine', 0.12);
      this.playFilteredNoise(650 * p, 1.3, 0.06, 0.09);
    }
  }

  playPickup() {
    this.playTone(620, 940, 0.08, 'sine', 0.08);
    this.schedule(() => this.playTone(940, 1280, 0.08, 'sine', 0.07), 45);
  }

  playJump() {
    this.playTone(140, 260, 0.09, 'sine', 0.07);
  }

  playSplash() {
    this.playFilteredNoise(650, 0.8, 0.28, 0.18);
  }

  playDamage() {
    this.playTone(190, 65, 0.16, 'sawtooth', 0.14);
    this.playFilteredNoise(420, 1.2, 0.12, 0.16);
  }

  playSwing() {
    this.playFilteredNoise(1100, 1.6, 0.06, 0.06);
  }

  playEat() {
    this.playFilteredNoise(1250, 1.8, 0.07, 0.1);
    this.schedule(() => this.playFilteredNoise(980, 1.6, 0.07, 0.09), 90);
    this.schedule(() => this.playTone(360, 480, 0.07, 'sine', 0.06), 170);
  }

  playDoor() {
    this.playTone(210, 130, 0.1, 'triangle', 0.12);
    this.playFilteredNoise(540, 2.0, 0.07, 0.07);
  }

  playChest() {
    this.playTone(260, 340, 0.08, 'triangle', 0.1);
    this.schedule(() => this.playTone(340, 280, 0.08, 'triangle', 0.08), 55);
  }

  playTame() {
    this.playTone(520, 780, 0.1, 'sine', 0.09);
    this.schedule(() => this.playTone(780, 1040, 0.12, 'sine', 0.09), 80);
  }

  playSmelt() {
    this.playFilteredNoise(880, 1.2, 0.16, 0.12);
    this.playTone(440, 660, 0.12, 'sine', 0.08);
  }

  playBowShoot() {
    this.playTone(340, 140, 0.11, 'triangle', 0.12);
    this.playFilteredNoise(1800, 1.8, 0.08, 0.09, 'highpass');
  }

  playArrowHit() {
    this.playTone(520, 210, 0.07, 'triangle', 0.11);
    this.playFilteredNoise(1400, 2.2, 0.05, 0.08);
  }

  playCritHit() {
    this.playTone(260, 560, 0.11, 'sawtooth', 0.09);
    this.playTone(720, 1120, 0.09, 'sine', 0.08);
  }

  playBossWave() {
    this.playTone(120, 42, 0.34, 'sawtooth', 0.16);
    this.playFilteredNoise(320, 0.9, 0.28, 0.14);
  }

  playExplosion() {
    this.playTone(110, 28, 0.55, 'sawtooth', 0.24);
    this.playFilteredNoise(380, 0.7, 0.62, 0.28);
    this.schedule(() => this.playFilteredNoise(210, 0.9, 0.45, 0.16), 90);
  }

  playLever() {
    this.playTone(420, 620, 0.05, 'square', 0.06);
    this.schedule(() => this.playTone(320, 240, 0.04, 'triangle', 0.06), 30);
  }

  playEnchant() {
    this.playTone(540, 810, 0.14, 'sine', 0.09);
    this.schedule(() => this.playTone(810, 1220, 0.16, 'sine', 0.08), 80);
    this.schedule(() => this.playTone(1080, 1620, 0.18, 'triangle', 0.06), 160);
  }

  playBrew() {
    this.playTone(320, 480, 0.11, 'sine', 0.08);
    this.schedule(() => this.playTone(440, 660, 0.12, 'sine', 0.08), 85);
    this.schedule(() => this.playFilteredNoise(1100, 1.8, 0.1, 0.08), 140);
  }

  playPortal() {
    this.playTone(180, 520, 0.36, 'sine', 0.12);
    this.playTone(270, 760, 0.42, 'triangle', 0.09);
    this.playFilteredNoise(680, 1.1, 0.35, 0.09);
  }

  playShear() {
    this.playFilteredNoise(1900, 2.2, 0.06, 0.09, 'highpass');
    this.schedule(() => this.playFilteredNoise(2200, 2.4, 0.05, 0.08, 'highpass'), 55);
  }
}

export const soundEngine = new SoundEngine();
