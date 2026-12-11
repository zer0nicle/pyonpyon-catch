import { Camera } from './camera.js';
import { Tracker } from './tracker.js';
import { Spawner } from './spawner.js';
import { Renderer } from './render.js';
import { GameState } from './state.js';
import { AudioSys } from './audio.js';
import { playerHitsItem } from './collision.js';
import { CONFIG } from './config.js';

const SCREENS = {
  title: 'screen-title',
  cameraError: 'screen-camera-error',
  prep: 'screen-prep',
  gameover: 'screen-gameover',
};

class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.video = document.getElementById('camera-video');
    this.camera = new Camera(this.video);
    this.tracker = new Tracker();
    this.spawner = new Spawner();
    this.renderer = new Renderer(this.canvas);
    this.state = new GameState();
    this.audio = new AudioSys();

    this.phase = 'title'; // title | prep | countdown | playing | gameover
    this.difficulty = 'easy';
    this.lastTime = 0;
    this.playStartedAt = 0;
    this.countdownValue = 3;
    this.countdownAcc = 0;
    this.prepDetectedAt = 0;
    this.trackerReady = false;

    this.els = {
      hearts: document.getElementById('hearts'),
      score: document.getElementById('score-display'),
      hud: document.getElementById('hud'),
      mute: document.getElementById('mute-btn'),
      lost: document.getElementById('lost-overlay'),
      countdown: document.getElementById('countdown'),
      countdownNum: document.getElementById('countdown-num'),
      guide: document.getElementById('guide-ring'),
      prepMsg: document.getElementById('prep-msg'),
      prepStatus: document.getElementById('prep-status'),
      scoreBig: document.getElementById('score-big'),
      highScore: document.getElementById('high-score'),
      breakMsg: document.getElementById('break-msg'),
      diffEasy: document.getElementById('diff-easy'),
      diffNormal: document.getElementById('diff-normal'),
      diffHard: document.getElementById('diff-hard'),
      btnStart: document.getElementById('btn-start'),
      btnRetryCam: document.getElementById('btn-retry-camera'),
      btnBackTitle: document.getElementById('btn-back-title'),
      btnRetry: document.getElementById('btn-retry'),
    };

    this._bindUi();
    this._showScreen('title');
    requestAnimationFrame((t) => this._loop(t));
  }

  _bindUi() {
    this.els.diffEasy.addEventListener('click', () => this._setDifficulty('easy'));
    this.els.diffNormal.addEventListener('click', () => this._setDifficulty('normal'));
    this.els.diffHard.addEventListener('click', () => this._setDifficulty('hard'));
    this.els.btnStart.addEventListener('click', () => this.startFromTitle());
    this.els.btnRetryCam.addEventListener('click', () => this.startFromTitle());
    this.els.btnBackTitle.addEventListener('click', () => this.toTitle());
    this.els.btnRetry.addEventListener('click', () => this.retry());
    this.els.mute.addEventListener('click', async () => {
      await this.audio.resume();
      const muted = this.audio.toggleMute();
      this.els.mute.textContent = muted ? '🔇' : '🔊';
    });

    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      if (this.phase === 'title' || this.phase === 'cameraError') {
        this.startFromTitle();
      } else if (this.phase === 'gameover') {
        this.retry();
      }
    });

    // カメラ許可やタブ復帰で AudioContext が止まることがある
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.audio.resume();
      }
    });
  }

  _setDifficulty(diff) {
    this.difficulty = diff;
    this.els.diffEasy.classList.toggle('selected', diff === 'easy');
    this.els.diffNormal.classList.toggle('selected', diff === 'normal');
    this.els.diffHard.classList.toggle('selected', diff === 'hard');
  }

  _showScreen(name) {
    for (const id of Object.values(SCREENS)) {
      document.getElementById(id).classList.remove('active');
    }
    if (name && SCREENS[name]) {
      document.getElementById(SCREENS[name]).classList.add('active');
    }
  }

  toTitle() {
    this.phase = 'title';
    this.audio.stopBgm();
    this.camera.stop();
    this._showScreen('title');
    this.els.hud.classList.remove('visible');
    this.els.mute.classList.remove('visible');
    this.els.lost.classList.remove('visible');
    this.els.countdown.classList.remove('visible');
    this.els.guide.classList.remove('visible');
  }

  async startFromTitle() {
    await this.audio.ensure();
    await this.audio.playStart();
    this._requestFullscreen();

    this.els.prepStatus.textContent = '📷 …';
    this._showScreen('prep');
    this.phase = 'prep';
    this.els.guide.classList.add('visible');
    this.els.mute.classList.add('visible');
    this.els.mute.textContent = this.audio.muted ? '🔇' : '🔊';

    const ok = await this.camera.start();
    // カメラ許可ダイアログのあとに AudioContext が止まることが多い
    await this.audio.ensure();

    if (!ok) {
      this.phase = 'cameraError';
      this.els.guide.classList.remove('visible');
      this._showScreen('cameraError');
      return;
    }

    if (!this.trackerReady) {
      this.els.prepStatus.textContent = '⏳ よみこみちゅう…';
      await this.tracker.init();
      this.trackerReady = true;
      await this.audio.ensure();
    }
    this.tracker.reset();
    this.prepDetectedAt = 0;
    this.els.prepStatus.textContent =
      this.tracker.mode === 'pose'
        ? 'まるの なかに はいってね'
        : 'うごくと みえるよ（かんたんモード）';
  }

  _requestFullscreen() {
    const shell = document.getElementById('game-shell');
    if (!document.fullscreenElement && shell.requestFullscreen) {
      shell.requestFullscreen().catch(() => {});
    }
  }

  _beginCountdown() {
    this.phase = 'countdown';
    this.countdownValue = 3;
    this.countdownAcc = 0;
    this.els.countdownNum.textContent = '3️⃣';
    this.els.countdown.classList.add('visible');
    this.els.prepStatus.textContent = '✅ いいね！';
    this._showScreen(null);
  }

  _beginPlaying() {
    this.phase = 'playing';
    this.state.reset(this.difficulty);
    this.spawner.reset(this.difficulty);
    this.renderer.resetEffects();
    // 準備・カウント中の検出状態は維持（reset すると直後にロスト扱いになる）
    this.tracker.lostFrames = 0;
    this.tracker.hasPose = Boolean(this.tracker.smoothed);
    this.playStartedAt = performance.now();
    this.els.countdown.classList.remove('visible');
    this.els.guide.classList.remove('visible');
    this.els.hud.classList.add('visible');
    this.els.lost.classList.remove('visible');
    this._updateHud();
    this.audio.setTempoFromStage(0);
    // プレイ開始時に必ず AudioContext を起こしてから BGM
    this.audio.ensure().then(() => this.audio.startBgm());
  }

  retry() {
    this.startFromTitle();
  }

  _endGame() {
    this.phase = 'gameover';
    this.audio.stopBgm();
    this.audio.playGameOver();
    const played = performance.now() - this.playStartedAt;
    this.state.addPlayTime(played);
    const high = this.state.saveHighScore();
    this.els.scoreBig.textContent = `得点 ${this.state.score}`;
    this.els.highScore.textContent = `さいこう ${high}`;
    const showBreak = this.state.shouldSuggestBreak();
    this.els.breakMsg.classList.toggle('hidden', !showBreak);
    if (showBreak) this.audio.playBreakHint();
    this.els.hud.classList.remove('visible');
    this.els.lost.classList.remove('visible');
    this._showScreen('gameover');
  }

  _updateHud() {
    const max = CONFIG.hearts.max;
    let s = '';
    for (let i = 0; i < max; i++) {
      s += i < this.state.hearts ? '❤️' : '🤍';
    }
    this.els.hearts.textContent = s;
    this.els.score.textContent = String(this.state.score);
  }

  _loop(now) {
    const dt = this.lastTime ? Math.min(0.05, (now - this.lastTime) / 1000) : 0;
    this.lastTime = now;

    this._update(dt, now);
    this._draw();

    requestAnimationFrame((t) => this._loop(t));
  }

  _update(dt, now) {
    const w = this.renderer.width;
    const h = this.renderer.height;

    if (this.phase === 'prep' || this.phase === 'countdown' || this.phase === 'playing') {
      const track = this.tracker.update(this.video, w, h, now);

      if (this.phase === 'prep') {
        if (track.tracking && track.player) {
          if (!this.prepDetectedAt) this.prepDetectedAt = now;
          if (now - this.prepDetectedAt >= CONFIG.tracker.prepHoldMs) {
            this._beginCountdown();
          } else {
            this.els.prepStatus.textContent = '✅ …';
          }
        } else {
          this.prepDetectedAt = 0;
        }
        return;
      }

      if (this.phase === 'countdown') {
        this.countdownAcc += dt;
        if (this.countdownAcc >= 1) {
          this.countdownAcc = 0;
          this.countdownValue -= 1;
          if (this.countdownValue <= 0) {
            this._beginPlaying();
          } else {
            const map = { 3: '3️⃣', 2: '2️⃣', 1: '1️⃣' };
            this.els.countdownNum.textContent = map[this.countdownValue] || String(this.countdownValue);
          }
        }
        return;
      }

      // playing
      this.state.pausedForLost = track.lost;
      this.els.lost.classList.toggle('visible', track.lost);

      if (track.lost) return;

      const stageEvt = this.state.tick(dt);
      if (stageEvt?.stageChanged) {
        this.audio.setTempoFromStage(stageEvt.stage);
      }

      this.spawner.update(dt, w, h, this.state.hearts, this.state.stage, false);
      this.renderer.updateParticles(dt);

      const player = track.player;
      if (player) {
        for (const item of this.spawner.items) {
          if (item.dead) continue;
          if (playerHitsItem(player, item)) {
            item.dead = true;
            this.renderer.spawnShatter(item);
            if (item.kind === 'obstacle') {
              const res = this.state.hit(item.damage);
              if (res) {
                this.audio.playHit();
                this._updateHud();
                if (res.gameOver) {
                  this._endGame();
                  return;
                }
              }
            } else if (item.kind === 'heal') {
              const res = this.state.heal(item.heal);
              if (res) {
                this.renderer.spawnSparkles(item.x, item.y);
                if (item.heal >= 2) this.audio.playHealBig();
                else this.audio.playHeal();
                this._updateHud();
              }
            }
          }
        }
        this.spawner.items = this.spawner.items.filter((i) => !i.dead);
      }
      this._updateHud();
    }
  }

  _draw() {
    const needCam =
      this.phase === 'prep' ||
      this.phase === 'countdown' ||
      this.phase === 'playing' ||
      this.phase === 'gameover';

    if (needCam && this.camera.ready) {
      this.renderer.drawCamera(this.video);
    } else if (this.phase === 'title' || this.phase === 'cameraError') {
      this.renderer.clear();
    }

    if (this.phase === 'prep' || this.phase === 'countdown' || this.phase === 'playing') {
      const track = {
        player: this.tracker.smoothed,
      };
      if (this.phase === 'playing') {
        this.renderer.drawItems(this.spawner.items);
        this.renderer.drawParticles();
        this.renderer.drawFlash(this.state.flashRedUntil);
        this.renderer.drawPlayer(track.player, this.state.blinking);
      } else {
        this.renderer.drawPlayer(track.player, false);
      }
    }
  }
}

new Game();
