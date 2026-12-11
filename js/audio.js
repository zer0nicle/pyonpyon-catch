/** Web Audio で BGM / 効果音をプログラム生成。音楽ファイルは使わない。 */

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.bgmTimer = null;
    this.bgmPlaying = false;
    this.tempo = 1;
    /** 設計どおり控えめだが、テレビでも聞こえる程度 */
    this.volume = 0.45;
    this.noteIndex = 0;
    this._unlockBound = false;
  }

  async ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(this.ctx.destination);
    }
    await this.resume();
    this._prime();
  }

  async resume() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (_) {
        /* ignore */
      }
    }
  }

  /** 無音バッファで出力経路を起こす（一部ブラウザ対策） */
  _prime() {
    if (!this.ctx || this._unlockBound) return;
    try {
      const buf = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.master);
      src.start(0);
      this._unlockBound = true;
    } catch (_) {
      /* ignore */
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) {
      this.master.gain.value = muted ? 0 : this.volume;
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setTempoFromStage(stage) {
    this.tempo = 1 + Math.min(stage, 8) * 0.04;
  }

  _tone(freq, start, dur, type = 'sine', gain = 0.15) {
    if (!this.ctx || this.muted) return;
    if (this.ctx.state !== 'running') return;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    const peak = Math.max(0.0001, gain);
    g.gain.setValueAtTime(peak, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(0.05, dur));
    osc.connect(g);
    g.connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  async playStart() {
    await this.resume();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.02;
    this._tone(523.25, t, 0.14, 'triangle', 0.18);
    this._tone(659.25, t + 0.12, 0.14, 'triangle', 0.18);
    this._tone(783.99, t + 0.24, 0.22, 'triangle', 0.2);
  }

  async playHit() {
    await this.resume();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    this._tone(180, t, 0.15, 'square', 0.12);
    this._tone(120, t + 0.05, 0.2, 'sawtooth', 0.09);
  }

  async playHeal() {
    await this.resume();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    this._tone(659.25, t, 0.1, 'sine', 0.16);
    this._tone(880, t + 0.08, 0.15, 'sine', 0.16);
  }

  async playHealBig() {
    await this.resume();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    this._tone(523.25, t, 0.1, 'sine', 0.15);
    this._tone(659.25, t + 0.08, 0.1, 'sine', 0.15);
    this._tone(783.99, t + 0.16, 0.1, 'sine', 0.15);
    this._tone(1046.5, t + 0.24, 0.22, 'triangle', 0.18);
  }

  async playGameOver() {
    await this.resume();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    this._tone(392, t, 0.25, 'triangle', 0.16);
    this._tone(349.23, t + 0.22, 0.25, 'triangle', 0.16);
    this._tone(293.66, t + 0.44, 0.4, 'triangle', 0.18);
  }

  async playBreakHint() {
    await this.resume();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    this._tone(440, t, 0.2, 'sine', 0.14);
    this._tone(554.37, t + 0.2, 0.25, 'sine', 0.14);
  }

  async startBgm() {
    await this.resume();
    if (this.bgmPlaying) return;
    this.bgmPlaying = true;
    this.noteIndex = 0;
    this._scheduleBgm();
  }

  stopBgm() {
    this.bgmPlaying = false;
    if (this.bgmTimer) {
      clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  _scheduleBgm() {
    if (!this.bgmPlaying || !this.ctx) return;

    // カメラ許可ダイアログなどで suspended になった場合に復帰
    if (this.ctx.state !== 'running') {
      this.resume().then(() => {
        if (this.bgmPlaying) {
          this.bgmTimer = setTimeout(() => this._scheduleBgm(), 120);
        }
      });
      return;
    }

    const melody = [
      523.25, 587.33, 659.25, 698.46, 783.99, 698.46, 659.25, 587.33,
      523.25, 392.0, 440.0, 493.88, 523.25, 523.25, 493.88, 440.0,
    ];
    const beat = 0.42 / this.tempo;
    const freq = melody[this.noteIndex % melody.length];
    const t = this.ctx.currentTime + 0.01;
    this._tone(freq, t, beat * 0.85, 'triangle', 0.11);
    this._tone(freq / 2, t, beat * 0.85, 'sine', 0.05);
    this.noteIndex += 1;
    this.bgmTimer = setTimeout(() => this._scheduleBgm(), beat * 1000);
  }
}
