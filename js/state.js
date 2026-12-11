import { CONFIG, getDifficultyParams } from './config.js';

/** 体力・得点・無敵・休憩30分 */

export class GameState {
  constructor() {
    this.reset('easy');
  }

  reset(difficulty) {
    this.difficulty = difficulty;
    this.hearts = CONFIG.hearts.initial;
    this.score = 0;
    this.surviveAcc = 0;
    this.elapsedSec = 0;
    this.stage = 0;
    this.invincibleUntil = 0;
    this.alive = true;
    this.pausedForLost = false;
    this.flashRedUntil = 0;
    this.sparkles = [];
  }

  get invincible() {
    return performance.now() < this.invincibleUntil;
  }

  get blinking() {
    if (!this.invincible) return false;
    return Math.floor(performance.now() / 100) % 2 === 0;
  }

  tick(dtSec) {
    if (!this.alive || this.pausedForLost) return;
    this.elapsedSec += dtSec;
    this.surviveAcc += dtSec;
    while (this.surviveAcc >= 1) {
      this.surviveAcc -= 1;
      this.score += CONFIG.score.survivePerSec;
    }
    const newStage = Math.min(
      CONFIG.maxStage,
      Math.floor(this.elapsedSec / CONFIG.stageIntervalSec)
    );
    if (newStage !== this.stage) {
      this.stage = newStage;
      return { stageChanged: true, stage: this.stage };
    }
    return null;
  }

  hit(damage) {
    if (!this.alive || this.invincible || this.pausedForLost) return false;
    this.hearts = Math.max(0, this.hearts - damage);
    const invincibleMs = getDifficultyParams(this.difficulty).invincibleMs;
    this.invincibleUntil = performance.now() + invincibleMs;
    this.flashRedUntil = performance.now() + 180;
    if (this.hearts <= 0) {
      this.alive = false;
      return { gameOver: true };
    }
    return { damaged: true, damage };
  }

  heal(amount) {
    if (!this.alive || this.pausedForLost) return null;
    const wasFull = this.hearts >= CONFIG.hearts.max;
    if (wasFull) {
      this.score += CONFIG.score.healFullBonus;
      this._addSparkle();
      return { healed: 0, bonus: true, points: CONFIG.score.healFullBonus };
    }
    this.hearts = Math.min(CONFIG.hearts.max, this.hearts + amount);
    this.score += CONFIG.score.heal;
    this._addSparkle();
    return { healed: amount, bonus: false, points: CONFIG.score.heal };
  }

  _addSparkle() {
    this.sparkles.push({ until: performance.now() + 500 });
  }

  getHighScore() {
    const v = Number(localStorage.getItem(CONFIG.storageKeyHighScore) || 0);
    return Number.isFinite(v) ? v : 0;
  }

  saveHighScore() {
    const high = Math.max(this.getHighScore(), this.score);
    localStorage.setItem(CONFIG.storageKeyHighScore, String(high));
    return high;
  }

  addPlayTime(ms) {
    const prev = Number(localStorage.getItem(CONFIG.storageKeyPlayTime) || 0);
    const next = (Number.isFinite(prev) ? prev : 0) + ms;
    localStorage.setItem(CONFIG.storageKeyPlayTime, String(next));
    return next;
  }

  getPlayTimeMs() {
    const v = Number(localStorage.getItem(CONFIG.storageKeyPlayTime) || 0);
    return Number.isFinite(v) ? v : 0;
  }

  shouldSuggestBreak() {
    return this.getPlayTimeMs() >= CONFIG.breakAfterMs;
  }
}
