import type { GameSettings } from '../types/game';

type MusicMode = 'none' | 'ambient' | 'combat';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private masterVol = 0.75;
  private musicVol = 0.55;
  private sfxVol = 0.8;
  private muted = false;
  private unlocked = false;

  private musicMode: MusicMode = 'none';
  private musicTimer: number | null = null;
  private stepIndex = 0;
  private combatIntensity = 0;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyGains();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;

    if (this.musicMode !== 'none' && this.musicTimer === null) {
      this.startLoop();
    }
  }

  public applySettings(settings: GameSettings['audio']): void {
    this.masterVol = settings.masterVolume;
    this.musicVol = settings.musicVolume;
    this.sfxVol = settings.sfxVolume;
    this.muted = settings.muted;
    this.applyGains();
  }

  private applyGains(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const effectiveMaster = this.muted ? 0 : this.masterVol;
    this.masterGain.gain.setTargetAtTime(effectiveMaster, now, 0.03);
    this.musicGain.gain.setTargetAtTime(this.musicVol * 0.45, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(this.sfxVol * 0.65, now, 0.02);
  }

  public setMusic(mode: MusicMode, difficultyLevel = 0): void {
    const modeChanged = this.musicMode !== mode;
    this.musicMode = mode;
    this.combatIntensity = difficultyLevel;

    if (mode === 'none') {
      this.stopLoop();
      return;
    }

    if (modeChanged) {
      this.stepIndex = 0;
      this.stopLoop();
      if (this.unlocked) {
        this.startLoop();
      }
    }
  }

  private stopLoop(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private startLoop(): void {
    this.stopLoop();
    if (!this.ctx || this.musicMode === 'none') return;

    if (this.musicMode === 'ambient') {
      // Mysterious RPG ambient arpeggio in D minor / Dorian (~92 BPM, 8th notes = 326ms)
      const scale = [146.83, 174.61, 220.0, 261.63, 293.66, 261.63, 220.0, 164.81];
      const bass = [73.42, 73.42, 65.41, 65.41, 58.27, 58.27, 65.41, 69.3];

      this.musicTimer = window.setInterval(() => {
        if (!this.ctx || !this.musicGain || this.muted) return;
        const idx = this.stepIndex % 16;
        const note = scale[idx % scale.length];

        // Soft triangle pad pulse
        this.playMusicTone(note, 'triangle', 0.26, 0.14);
        if (idx % 4 === 0) {
          this.playMusicTone(bass[Math.floor(idx / 2) % bass.length], 'sine', 0.55, 0.22);
        }
        if (idx % 8 === 6) {
          this.playMusicTone(note * 1.5, 'sine', 0.22, 0.07);
        }
        this.stepIndex++;
      }, 326);
      return;
    }

    // Combat theme: driving original chiptune-RPG pulse (~138 BPM, 16th/8th hybrid = 155ms)
    const leadPattern = [
      293.66, 0, 349.23, 329.63, 293.66, 440.0, 0, 392.0,
      349.23, 0, 329.63, 293.66, 261.63, 329.63, 293.66, 220.0,
    ];
    const bassPattern = [
      73.42, 73.42, 146.83, 73.42, 65.41, 65.41, 130.81, 65.41,
      58.27, 58.27, 116.54, 58.27, 65.41, 69.3, 82.41, 110.0,
    ];

    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.muted) return;
      const idx = this.stepIndex % 16;
      const lead = leadPattern[idx];
      const bass = bassPattern[idx];

      // Crisp square bass
      this.playMusicTone(bass, 'triangle', 0.13, 0.24);

      if (lead > 0) {
        const wave: OscillatorType = this.combatIntensity >= 4 ? 'sawtooth' : 'square';
        this.playMusicTone(lead, wave, 0.11, 0.085);
      }

      // Subtle rhythmic tick on higher difficulties
      if (this.combatIntensity >= 2 && idx % 2 === 1) {
        this.playMusicNoise(0.035, 0.045, 4200);
      }
      this.stepIndex++;
    }, 160);
  }

  private playMusicTone(freq: number, type: OscillatorType, duration: number, volume: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playMusicNoise(duration: number, volume: number, highpassHz: number): void {
    if (!this.ctx || !this.musicGain) return;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = highpassHz;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    src.start();
  }

  private playSfxTone(
    startFreq: number,
    endFreq: number,
    type: OscillatorType,
    duration: number,
    volume: number,
    delay = 0
  ): void {
    if (!this.ctx || !this.sfxGain || this.muted || !this.unlocked) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playSfxNoise(duration: number, volume: number, filterType: BiquadFilterType, freq: number): void {
    if (!this.ctx || !this.sfxGain || this.muted || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.4);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
  }

  public playTypeTick(): void {
    this.playSfxTone(520 + Math.random() * 60, 480, 'square', 0.032, 0.07);
  }

  public playKeyPress(): void {
    this.playSfxTone(420, 290, 'triangle', 0.055, 0.22);
  }

  public playOperatorPress(): void {
    this.playSfxTone(540, 660, 'square', 0.07, 0.16);
  }

  public playErrorBeep(): void {
    this.playSfxTone(190, 120, 'sawtooth', 0.16, 0.25);
  }

  public playEqualsResult(): void {
    this.playSfxTone(440, 440, 'triangle', 0.09, 0.26, 0);
    this.playSfxTone(587.33, 587.33, 'triangle', 0.12, 0.28, 0.07);
  }

  public playFractureSplit(): void {
    this.playSfxNoise(0.38, 0.45, 'bandpass', 950);
    this.playSfxTone(220, 58, 'sawtooth', 0.44, 0.36, 0.04);
    this.playSfxTone(880, 220, 'square', 0.22, 0.2, 0.08);
  }

  public playHeartSpawn(): void {
    this.playSfxTone(293.66, 587.33, 'triangle', 0.18, 0.28);
    this.playSfxTone(440, 880, 'sine', 0.22, 0.18, 0.08);
  }

  public playAttackTelegraph(): void {
    this.playSfxTone(760, 920, 'square', 0.09, 0.12);
  }

  public playAttackCast(): void {
    this.playSfxTone(320, 160, 'triangle', 0.11, 0.15);
  }

  public playPlayerHit(): void {
    this.playSfxNoise(0.18, 0.4, 'lowpass', 700);
    this.playSfxTone(185, 65, 'sawtooth', 0.22, 0.35);
  }

  public playVictory(): void {
    const notes = [293.66, 369.99, 440.0, 587.33];
    notes.forEach((n, idx) => {
      this.playSfxTone(n, n, 'triangle', 0.22, 0.28, idx * 0.11);
    });
  }

  public playDefeat(): void {
    const notes = [261.63, 220.0, 174.61, 130.81];
    notes.forEach((n, idx) => {
      this.playSfxTone(n, n * 0.92, 'sawtooth', 0.25, 0.22, idx * 0.14);
    });
  }

  public playReform(): void {
    this.playSfxTone(140, 420, 'triangle', 0.28, 0.25);
  }
}

export const soundEngine = new SoundEngine();
