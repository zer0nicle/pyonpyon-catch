import { CONFIG, getDifficultyParams, getStageMul } from './config.js';

/** 落下物の生成（種類・位置・速度・間隔） */

function pickEmoji(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function weightedPick(entries) {
  const total = entries.reduce((s, e) => s + e.weight, 0);
  let r = Math.random() * total;
  for (const e of entries) {
    r -= e.weight;
    if (r <= 0) return e;
  }
  return entries[entries.length - 1];
}

export class Spawner {
  constructor() {
    this.items = [];
    this.cooldown = 0.6;
    this.difficulty = 'easy';
  }

  reset(difficulty) {
    this.items = [];
    this.cooldown = 0.8;
    this.difficulty = difficulty;
  }

  _healBoost(hearts) {
    const missing = CONFIG.hearts.max - hearts;
    return Math.min(0.35, missing * 0.04);
  }

  _chooseType(hearts) {
    const params = getDifficultyParams(this.difficulty);

    if (params.allowHeal) {
      const healBoost = this._healBoost(hearts);
      const healRate = Math.min(0.55, params.healSpawnRate + healBoost);

      if (Math.random() < healRate) {
        const healEntries = [
          { key: 'heal', weight: CONFIG.items.heal.weight },
          { key: 'healBig', weight: CONFIG.items.healBig.weight },
        ];
        return weightedPick(healEntries).key;
      }
    }

    const obs = [
      { key: 'obstacleSmall', weight: CONFIG.items.obstacleSmall.weight },
      { key: 'obstacleFast', weight: CONFIG.items.obstacleFast.weight },
      { key: 'obstacleLarge', weight: CONFIG.items.obstacleLarge.weight },
      { key: 'obstacleHuge', weight: CONFIG.items.obstacleHuge.weight },
    ];
    return weightedPick(obs).key;
  }

  spawnOne(width, height, hearts, stage) {
    const key = this._chooseType(hearts);
    const def = CONFIG.items[key];
    const params = getDifficultyParams(this.difficulty);
    const sizeMul = def.kind === 'obstacle' ? params.obstacleSizeMul : 1;
    const size = height * def.sizeFrac * sizeMul;
    const margin = size * 0.6;
    const x = margin + Math.random() * (width - margin * 2);
    const stageMul = getStageMul(stage);
    const speed =
      height * params.fallSpeedHeightPerSec * def.speedMul * stageMul.fallSpeed;

    this.items.push({
      id: Math.random().toString(36).slice(2),
      key,
      kind: def.kind,
      emoji: pickEmoji(def.emojis),
      x,
      y: -size,
      size,
      r: (size / 2) * CONFIG.hitRadiusScale,
      vy: speed,
      damage: key === 'obstacleHuge' ? params.poopDamage : def.damage || 0,
      heal: def.heal || 0,
      shatterCount: def.shatterCount || 10,
      dead: false,
    });
  }

  update(dt, width, height, hearts, stage, paused) {
    if (paused) return;

    const params = getDifficultyParams(this.difficulty);
    const stageMul = getStageMul(stage);
    const interval = params.spawnIntervalSec * stageMul.spawnInterval;

    this.cooldown -= dt;
    while (this.cooldown <= 0) {
      this.spawnOne(width, height, hearts, stage);
      this.cooldown += interval;
    }

    for (const item of this.items) {
      if (item.dead) continue;
      item.y += item.vy * dt;
      if (item.y - item.size > height + 40) {
        item.dead = true;
      }
    }

    this.items = this.items.filter((i) => !i.dead);
  }
}
