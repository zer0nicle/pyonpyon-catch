import { CONFIG } from './config.js';

/** Canvas 描画（映像・絵文字・ハート・エフェクト） */

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
  }

  get width() {
    return this.canvas.width;
  }

  get height() {
    return this.canvas.height;
  }

  clear() {
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, this.width, this.height);
  }

  /** 鏡像のカメラ映像 */
  drawCamera(video) {
    if (!video || video.readyState < 2) {
      this.clear();
      return;
    }
    const ctx = this.ctx;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const scale = Math.max(this.width / vw, this.height / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    const dx = (this.width - dw) / 2;
    const dy = (this.height - dh) / 2;

    ctx.save();
    ctx.translate(this.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, dx, dy, dw, dh);
    ctx.restore();
  }

  drawHearts(hearts) {
    // HUD は DOM 側。Canvas では補助しない。
  }

  drawPlayer(player, blinking) {
    if (!player || blinking) return;
    const ctx = this.ctx;
    const { x, y, r } = player;
    const circles =
      player.hitCircles && player.hitCircles.length > 0
        ? player.hitCircles
        : [{ x, y, r }];

    ctx.save();
    for (const c of circles) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(126, 224, 176, 0.9)';
      ctx.lineWidth = circles.length > 1 ? 3 : 4;
      ctx.stroke();
      ctx.fillStyle = 'rgba(62, 207, 142, 0.1)';
      ctx.fill();
    }

    const fontSize = Math.max(28, Math.min(72, r * 0.55));
    this._drawEmoji(CONFIG.playerMarkerEmoji, x, y, fontSize, {
      badge: true,
      badgeColor: 'rgba(255, 255, 255, 0.92)',
    });
    ctx.restore();
  }

  drawItems(items) {
    for (const item of items) {
      if (item.dead) continue;
      this._drawEmoji(item.emoji, item.x, item.y, item.size, {
        badge: true,
        badgeColor:
          item.kind === 'heal'
            ? 'rgba(255, 248, 220, 0.95)'
            : 'rgba(20, 28, 36, 0.78)',
      });
    }
  }

  /**
   * カメラ映像の上でも潰れないよう、バッジ円＋影付きで絵文字を描く
   */
  _drawEmoji(emoji, x, y, size, opts = {}) {
    const ctx = this.ctx;
    const badge = opts.badge !== false;
    const badgeR = size * 0.62;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (badge) {
      ctx.beginPath();
      ctx.arc(x, y, badgeR, 0, Math.PI * 2);
      ctx.fillStyle = opts.badgeColor || 'rgba(20, 28, 36, 0.78)';
      ctx.fill();
      ctx.lineWidth = Math.max(2, size * 0.04);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.stroke();
    }

    ctx.font = `${size}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = Math.max(6, size * 0.12);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(2, size * 0.04);
    ctx.fillText(emoji, x, y);

    ctx.restore();
  }

  spawnShatter(item) {
    const count = item.shatterCount || 10;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 80 + Math.random() * 220;
      this.particles.push({
        x: item.x,
        y: item.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        life: 0.45 + Math.random() * 0.35,
        emoji: item.emoji,
        size: item.size * (0.25 + Math.random() * 0.25),
      });
    }
  }

  spawnSparkles(x, y) {
    for (let i = 0; i < 8; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 120;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.4 + Math.random() * 0.3,
        emoji: '✨',
        size: 28 + Math.random() * 16,
      });
    }
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 280 * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  drawParticles() {
    const ctx = this.ctx;
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
      this._drawEmoji(p.emoji, p.x, p.y, p.size, {
        badge: true,
        badgeColor: 'rgba(20, 28, 36, 0.7)',
      });
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  drawFlash(until) {
    if (performance.now() >= until) return;
    this.ctx.fillStyle = 'rgba(239, 83, 80, 0.22)';
    this.ctx.fillRect(0, 0, this.width, this.height);
  }

  drawPrepGuide() {
    // DOM の guide-ring を使用
  }

  resetEffects() {
    this.particles = [];
  }
}
