/**
 * 100% Procedural Web Audio API Tactical Sniper Sound Synthesizer.
 * Zero external audio file dependencies.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterVolume = 0.75;
  private muted = false;

  public setSettings(volume: number, muted: boolean): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
  }

  public unlock(): void {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private getGainScale(): number {
    if (this.muted || this.masterVolume <= 0.001) return 0;
    return this.masterVolume;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /**
   * High-caliber sniper shot crack + sub-bass punch + distant echo + mechanical bolt cycle.
   */
  public playSniperShot(distanceScale = 1): void {
    const vol = this.getGainScale() * Math.max(0.12, Math.min(1, distanceScale));
    if (vol <= 0.001) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;

    // 1. Sub-bass muzzle blast punch
    const punchOsc = this.ctx.createOscillator();
    const punchGain = this.ctx.createGain();
    punchOsc.type = 'triangle';
    punchOsc.frequency.setValueAtTime(145, now);
    punchOsc.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    punchGain.gain.setValueAtTime(0.65 * vol, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    punchOsc.connect(punchGain);
    punchGain.connect(this.ctx.destination);
    punchOsc.start(now);
    punchOsc.stop(now + 0.24);

    // 2. Sharp supersonic crack noise burst
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650, now);
    bp.Q.setValueAtTime(0.85, now);
    const crackGain = this.ctx.createGain();
    crackGain.gain.setValueAtTime(0.85 * vol, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    crack.connect(bp);
    bp.connect(crackGain);
    crackGain.connect(this.ctx.destination);
    crack.start(now);
    crack.stop(now + 0.28);

    // 3. Distant outdoor valley echo tail
    const tail = this.ctx.createBufferSource();
    tail.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(620, now + 0.08);
    lp.frequency.exponentialRampToValueAtTime(180, now + 0.85);
    const tailGain = this.ctx.createGain();
    tailGain.gain.setValueAtTime(0.001, now);
    tailGain.gain.linearRampToValueAtTime(0.24 * vol, now + 0.09);
    tailGain.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
    tail.connect(lp);
    lp.connect(tailGain);
    tailGain.connect(this.ctx.destination);
    tail.start(now);
    tail.stop(now + 0.9);

    // 4. Local bolt-action cycle click-clack (only for shooter's own rifle)
    if (distanceScale >= 0.95) {
      this.scheduleClick(now + 0.36, 2400, 0.14 * vol, 0.045);
      this.scheduleClick(now + 0.52, 1850, 0.16 * vol, 0.055);
      this.scheduleClick(now + 0.68, 2800, 0.12 * vol, 0.04);
    }
  }

  public playReload(): void {
    const vol = this.getGainScale();
    if (vol <= 0.001) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    // Mag release -> mag pull -> mag seat -> bolt rack
    this.scheduleClick(now + 0.12, 1900, 0.18 * vol, 0.05);
    this.scheduleClick(now + 0.42, 950, 0.14 * vol, 0.08);
    this.scheduleClick(now + 1.15, 1300, 0.22 * vol, 0.07);
    this.scheduleClick(now + 1.68, 2500, 0.18 * vol, 0.05);
    this.scheduleClick(now + 1.88, 2950, 0.2 * vol, 0.06);
  }

  public playEmptyClick(): void {
    const vol = this.getGainScale();
    if (vol <= 0.001) return;
    this.unlock();
    if (!this.ctx) return;
    this.scheduleClick(this.ctx.currentTime, 3100, 0.18 * vol, 0.03);
  }

  public playScopeToggle(zoomLevel: number): void {
    const vol = this.getGainScale();
    if (vol <= 0.001) return;
    this.unlock();
    if (!this.ctx) return;
    this.scheduleClick(this.ctx.currentTime, 1500 + zoomLevel * 420, 0.11 * vol, 0.032);
  }

  public playHitMarker(headshot: boolean, eliminated: boolean): void {
    const vol = this.getGainScale();
    if (vol <= 0.001) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Crisp tactical tick
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = headshot ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(headshot ? 2150 : 1280, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 3200 : 720, now + 0.065);
    gain.gain.setValueAtTime((headshot ? 0.38 : 0.28) * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);

    // Metallic helmet "dink" harmonic on headshot
    if (headshot) {
      const bell = this.ctx.createOscillator();
      const bellGain = this.ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(3650, now + 0.015);
      bell.frequency.exponentialRampToValueAtTime(2950, now + 0.18);
      bellGain.gain.setValueAtTime(0.22 * vol, now + 0.015);
      bellGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      bell.connect(bellGain);
      bellGain.connect(this.ctx.destination);
      bell.start(now + 0.015);
      bell.stop(now + 0.2);
    }

    // Resonant elimination confirmation chord
    if (eliminated) {
      const killOsc = this.ctx.createOscillator();
      const killGain = this.ctx.createGain();
      killOsc.type = 'sine';
      killOsc.frequency.setValueAtTime(520, now + 0.06);
      killOsc.frequency.exponentialRampToValueAtTime(780, now + 0.22);
      killGain.gain.setValueAtTime(0.24 * vol, now + 0.06);
      killGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      killOsc.connect(killGain);
      killGain.connect(this.ctx.destination);
      killOsc.start(now + 0.06);
      killOsc.stop(now + 0.28);
    }
  }

  public playDamageTaken(): void {
    const vol = this.getGainScale();
    if (vol <= 0.001) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.16);
    gain.gain.setValueAtTime(0.32 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playFootstep(sprinting: boolean): void {
    const vol = this.getGainScale();
    if (vol <= 0.001) return;
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(sprinting ? 420 : 280, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime((sprinting ? 0.12 : 0.07) * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    src.connect(lp);
    lp.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.08);
  }

  public playKnifeSwing(distanceScale = 1): void {
    const vol = this.getGainScale() * Math.max(0.15, Math.min(1, distanceScale));
    if (vol <= 0.001) return;
    this.unlock();
    if (!this.ctx || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(1.8, now);
    bp.frequency.setValueAtTime(950, now);
    bp.frequency.exponentialRampToValueAtTime(2800, now + 0.07);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.19);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.45 * vol, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.22);
  }

  public playKnifeHit(): void {
    const vol = this.getGainScale();
    if (vol <= 0.001) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.11);
    gain.gain.setValueAtTime(0.48 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
    this.scheduleClick(now, 3100, 0.16 * vol, 0.045);
  }

  public playWeaponSwitch(weapon: 'sniper' | 'knife'): void {
    const vol = this.getGainScale();
    if (vol <= 0.001) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    if (weapon === 'knife') {
      // Crisp metallic blade unsheathe ring
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2600, now);
      osc.frequency.exponentialRampToValueAtTime(4200, now + 0.11);
      gain.gain.setValueAtTime(0.14 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
      this.scheduleClick(now + 0.015, 2900, 0.1 * vol, 0.04);
    } else {
      // Solid rifle shoulder & bolt check
      this.scheduleClick(now, 1100, 0.14 * vol, 0.055);
      this.scheduleClick(now + 0.07, 1950, 0.12 * vol, 0.045);
    }
  }

  public playUiClick(): void {
    const vol = this.getGainScale();
    if (vol <= 0.001) return;
    this.unlock();
    if (!this.ctx) return;
    this.scheduleClick(this.ctx.currentTime, 2200, 0.08 * vol, 0.025);
  }

  private scheduleClick(time: number, freq: number, volume: number, duration: number): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, time + duration);
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(time);
    osc.stop(time + duration + 0.01);
  }
}
