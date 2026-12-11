/** 調整しやすい数値（設計書 7.1）を1か所に集約 */

export const CONFIG = {
  hearts: {
    initial: 10,
    max: 10,
  },
  invincibleMs: 2000,

  /** 「やさしい」基準 */
  easy: {
    spawnIntervalSec: 1.8,
    fallSpeedHeightPerSec: 0.18,
    healSpawnRate: 0.15,
  },

  /** 「ふつう」はやさしいに対する倍率 */
  normal: {
    fallSpeedMul: 1.3,
    spawnIntervalMul: 0.8,
  },

  /**
   * 「むずかしい」
   * 落下速度・出現間隔はやさしいと同じ。
   * 回復なし、障害物の大きさ 1.25 倍、無敵 1 秒、💩 のダメージ 5。
   */
  hard: {
    obstacleSizeMul: 1.25,
    invincibleMs: 1000,
    poopDamage: 5,
    allowHeal: false,
  },

  /** 30秒ごとに段階アップ */
  stageIntervalSec: 30,
  maxStage: 8,
  stageSpawnIntervalMul: 0.92,
  stageFallSpeedMul: 1.08,

  /** ヒット判定は見た目より小さめ */
  hitRadiusScale: 0.72,

  /**
   * プレイヤー当たり判定モード（すぐ切り替え可）
   * - 'single' … 胴体中心の大きな円1つ（従来）
   * - 'multi'  … 頭・胴体・腕（＋脚）の複数円
   */
  hitboxMode: 'multi',

  /** 得点 */
  score: {
    survivePerSec: 1,
    heal: 5,
    healFullBonus: 10,
  },

  /** 検出 */
  tracker: {
    smoothAlpha: 0.35,
    lostFramesBeforePause: 45,
    prepHoldMs: 800,
    motionFallbackThreshold: 28,
  },

  /** 休憩促し（累計プレイ時間） */
  breakAfterMs: 30 * 60 * 1000,

  storageKeyHighScore: 'pyonpyon-highscore',
  storageKeyPlayTime: 'pyonpyon-playtime-ms',

  /** 落下物定義 */
  items: {
    obstacleSmall: {
      kind: 'obstacle',
      emojis: ['🪨', '🌵', '🍄'],
      damage: 1,
      weight: 45,
      sizeFrac: 0.08,
      speedMul: 1,
    },
    obstacleFast: {
      kind: 'obstacle',
      emojis: ['☄️', '🚀'],
      damage: 1,
      weight: 18,
      sizeFrac: 0.07,
      speedMul: 1.7,
    },
    obstacleLarge: {
      kind: 'obstacle',
      emojis: ['🌑', '🐘'],
      damage: 1,
      weight: 10,
      sizeFrac: 0.14,
      speedMul: 0.85,
    },
    obstacleHuge: {
      kind: 'obstacle',
      emojis: ['💩'],
      damage: 3,
      weight: 3,
      sizeFrac: 0.22,
      speedMul: 0.45,
      shatterCount: 18,
    },
    heal: {
      kind: 'heal',
      emojis: ['🍎', '🍓'],
      heal: 1,
      weight: 18,
      sizeFrac: 0.08,
      speedMul: 1,
    },
    healBig: {
      kind: 'heal',
      emojis: ['💖', '⭐'],
      heal: 2,
      weight: 6,
      sizeFrac: 0.1,
      speedMul: 0.9,
    },
  },

  aspect: 16 / 9,
  playerMarkerEmoji: '😀',
};

export function getDifficultyParams(difficulty) {
  const base = CONFIG.easy;
  const shared = {
    obstacleSizeMul: 1,
    invincibleMs: CONFIG.invincibleMs,
    poopDamage: CONFIG.items.obstacleHuge.damage,
    allowHeal: true,
  };

  if (difficulty === 'normal') {
    return {
      ...shared,
      spawnIntervalSec: base.spawnIntervalSec * CONFIG.normal.spawnIntervalMul,
      fallSpeedHeightPerSec: base.fallSpeedHeightPerSec * CONFIG.normal.fallSpeedMul,
      healSpawnRate: base.healSpawnRate,
    };
  }

  if (difficulty === 'hard') {
    return {
      ...shared,
      spawnIntervalSec: base.spawnIntervalSec,
      fallSpeedHeightPerSec: base.fallSpeedHeightPerSec,
      healSpawnRate: 0,
      obstacleSizeMul: CONFIG.hard.obstacleSizeMul,
      invincibleMs: CONFIG.hard.invincibleMs,
      poopDamage: CONFIG.hard.poopDamage,
      allowHeal: CONFIG.hard.allowHeal,
    };
  }

  return { ...shared, ...base };
}

export function getStageMul(stage) {
  const s = Math.min(Math.max(stage, 0), CONFIG.maxStage);
  return {
    spawnInterval: Math.pow(CONFIG.stageSpawnIntervalMul, s),
    fallSpeed: Math.pow(CONFIG.stageFallSpeedMul, s),
  };
}
