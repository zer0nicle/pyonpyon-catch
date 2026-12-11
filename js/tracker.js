import { CONFIG } from './config.js';

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';

/**
 * プレイヤー位置の検出と平滑化。
 * 主経路: MediaPipe Pose。失敗時はフレーム差分。
 * hitboxMode: 'single' | 'multi'（config.js）
 */
export class Tracker {
  constructor() {
    this.mode = 'none'; // pose | motion | none
    this.landmarker = null;
    this.lastTs = -1;
    this.smoothed = null;
    this.lostFrames = 0;
    this.hasPose = false;
    this._prevGray = null;
    this._motionCanvas = null;
    this._motionCtx = null;
    this.initError = null;
  }

  async init() {
    try {
      const { FilesetResolver, PoseLandmarker } = await import(
        '@mediapipe/tasks-vision'
      );
      const vision = await FilesetResolver.forVisionTasks(WASM_URL);
      this.landmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: MODEL_URL,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.4,
        minPosePresenceConfidence: 0.4,
        minTrackingConfidence: 0.4,
      });
      this.mode = 'pose';
      this.initError = null;
      return true;
    } catch (err) {
      console.warn('Pose Landmarker failed, using motion fallback', err);
      this.initError = err;
      this.landmarker = null;
      this.mode = 'motion';
      return false;
    }
  }

  reset() {
    this.smoothed = null;
    this.lostFrames = 0;
    this.hasPose = false;
    this.lastTs = -1;
    this._prevGray = null;
  }

  update(video, gameW, gameH, nowMs) {
    if (!video || video.readyState < 2) {
      this.lostFrames += 1;
      return this._result();
    }

    let box = null;
    if (this.mode === 'pose' && this.landmarker) {
      box = this._detectPose(video, gameW, gameH, nowMs);
    } else {
      box = this._detectMotion(video, gameW, gameH);
    }

    if (box) {
      this.hasPose = true;
      this.lostFrames = 0;
      this.smoothed = this._smooth(box);
    } else {
      this.lostFrames += 1;
      if (this.lostFrames > CONFIG.tracker.lostFramesBeforePause) {
        this.hasPose = false;
      }
    }

    return this._result();
  }

  _result() {
    return {
      player: this.smoothed,
      tracking: this.hasPose && this.lostFrames < CONFIG.tracker.lostFramesBeforePause,
      lost:
        this.hasPose === false ||
        this.lostFrames >= CONFIG.tracker.lostFramesBeforePause,
      mode: this.mode,
    };
  }

  _smooth(box) {
    const a = CONFIG.tracker.smoothAlpha;
    if (!this.smoothed) {
      return {
        x: box.x,
        y: box.y,
        r: box.r,
        hitCircles: (box.hitCircles || []).map((c) => ({ ...c })),
      };
    }

    const prevMap = new Map(
      (this.smoothed.hitCircles || []).map((c) => [c.id, c])
    );
    const hitCircles = (box.hitCircles || []).map((c) => {
      const prev = prevMap.get(c.id);
      if (!prev) return { ...c };
      return {
        id: c.id,
        x: prev.x + (c.x - prev.x) * a,
        y: prev.y + (c.y - prev.y) * a,
        r: prev.r + (c.r - prev.r) * a,
      };
    });

    return {
      x: this.smoothed.x + (box.x - this.smoothed.x) * a,
      y: this.smoothed.y + (box.y - this.smoothed.y) * a,
      r: this.smoothed.r + (box.r - this.smoothed.r) * a,
      hitCircles,
    };
  }

  _videoToGame(nx, ny, video, gameW, gameH) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const scale = Math.max(gameW / vw, gameH / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    const dx = (gameW - dw) / 2;
    const dy = (gameH - dh) / 2;

    const sx = nx * vw * scale + dx;
    const sy = ny * vh * scale + dy;
    return {
      x: gameW - sx,
      y: sy,
    };
  }

  _lm(landmarks, i, video, gameW, gameH) {
    const p = landmarks[i];
    if (!p) return null;
    if (typeof p.visibility === 'number' && p.visibility < 0.35) return null;
    if (p.x < -0.05 || p.x > 1.05 || p.y < -0.05 || p.y > 1.15) return null;
    return this._videoToGame(p.x, p.y, video, gameW, gameH);
  }

  _circleFromPoints(id, points, minR, pad = 1.05) {
    const pts = points.filter(Boolean);
    if (pts.length === 0) return null;
    let cx = 0;
    let cy = 0;
    for (const p of pts) {
      cx += p.x;
      cy += p.y;
    }
    cx /= pts.length;
    cy /= pts.length;
    let maxDist = 0;
    for (const p of pts) {
      maxDist = Math.max(maxDist, Math.hypot(p.x - cx, p.y - cy));
    }
    const r = Math.max(minR, maxDist * pad);
    return { id, x: cx, y: cy, r };
  }

  _segmentCircles(prefix, a, b, gameH, count = 2) {
    if (!a || !b) return [];
    const out = [];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const r = Math.max(gameH * 0.045, len * 0.28);
    for (let i = 0; i < count; i++) {
      const t = (i + 1) / (count + 1);
      out.push({
        id: `${prefix}${i}`,
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        r,
      });
    }
    // 先端（手首など）にも円
    out.push({
      id: `${prefix}tip`,
      x: b.x,
      y: b.y,
      r: Math.max(gameH * 0.04, r * 0.9),
    });
    return out;
  }

  _buildSingleHitbox(landmarks, video, gameW, gameH) {
    const idxs = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
    const pts = [];
    for (const i of idxs) {
      const p = this._lm(landmarks, i, video, gameW, gameH);
      if (p) pts.push(p);
    }
    if (pts.length < 4) return null;

    const torsoPts = [11, 12, 23, 24]
      .map((i) => this._lm(landmarks, i, video, gameW, gameH))
      .filter(Boolean);

    let cx;
    let cy;
    if (torsoPts.length >= 2) {
      cx = torsoPts.reduce((s, p) => s + p.x, 0) / torsoPts.length;
      cy = torsoPts.reduce((s, p) => s + p.y, 0) / torsoPts.length;
    } else {
      cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    }

    let maxDist = 0;
    for (const p of pts) {
      maxDist = Math.max(maxDist, Math.hypot(p.x - cx, p.y - cy));
    }
    const maxR = gameH * 0.42;
    const r = Math.min(maxR, Math.max(gameH * 0.12, maxDist * 1.08));
    const circle = { id: 'body', x: cx, y: cy, r };
    return { x: cx, y: cy, r, hitCircles: [circle] };
  }

  _buildMultiHitbox(landmarks, video, gameW, gameH) {
    const nose = this._lm(landmarks, 0, video, gameW, gameH);
    const lEar = this._lm(landmarks, 7, video, gameW, gameH);
    const rEar = this._lm(landmarks, 8, video, gameW, gameH);
    const lShoulder = this._lm(landmarks, 11, video, gameW, gameH);
    const rShoulder = this._lm(landmarks, 12, video, gameW, gameH);
    const lElbow = this._lm(landmarks, 13, video, gameW, gameH);
    const rElbow = this._lm(landmarks, 14, video, gameW, gameH);
    const lWrist = this._lm(landmarks, 15, video, gameW, gameH);
    const rWrist = this._lm(landmarks, 16, video, gameW, gameH);
    const lHip = this._lm(landmarks, 23, video, gameW, gameH);
    const rHip = this._lm(landmarks, 24, video, gameW, gameH);
    const lKnee = this._lm(landmarks, 25, video, gameW, gameH);
    const rKnee = this._lm(landmarks, 26, video, gameW, gameH);
    const lAnkle = this._lm(landmarks, 27, video, gameW, gameH);
    const rAnkle = this._lm(landmarks, 28, video, gameW, gameH);

    if (!lShoulder && !rShoulder && !nose) return null;

    const hitCircles = [];
    const minHead = gameH * 0.06;
    const minTorso = gameH * 0.08;

    const head = this._circleFromPoints(
      'head',
      [nose, lEar, rEar, lShoulder, rShoulder].filter(Boolean).slice(0, 3),
      minHead,
      1.15
    );
    if (head) {
      // 頭は肩幅ベースでも下限を確保
      if (lShoulder && rShoulder) {
        const shoulderW = Math.hypot(
          lShoulder.x - rShoulder.x,
          lShoulder.y - rShoulder.y
        );
        head.r = Math.max(head.r, shoulderW * 0.35);
      }
      hitCircles.push(head);
    }

    const torso = this._circleFromPoints(
      'torso',
      [lShoulder, rShoulder, lHip, rHip],
      minTorso,
      1.12
    );
    if (torso) hitCircles.push(torso);

    hitCircles.push(
      ...this._segmentCircles('lArmU', lShoulder, lElbow, gameH, 1),
      ...this._segmentCircles('lArmL', lElbow, lWrist, gameH, 1),
      ...this._segmentCircles('rArmU', rShoulder, rElbow, gameH, 1),
      ...this._segmentCircles('rArmL', rElbow, rWrist, gameH, 1),
      ...this._segmentCircles('lLegU', lHip, lKnee, gameH, 1),
      ...this._segmentCircles('lLegL', lKnee, lAnkle, gameH, 1),
      ...this._segmentCircles('rLegU', rHip, rKnee, gameH, 1),
      ...this._segmentCircles('rLegL', rKnee, rAnkle, gameH, 1)
    );

    const valid = hitCircles.filter(Boolean);
    if (valid.length < 1) return null;

    const anchor = torso || head || valid[0];
    // 代表半径（描画用マーカーサイズ）は胴体優先
    return {
      x: anchor.x,
      y: anchor.y,
      r: torso ? torso.r : anchor.r,
      hitCircles: valid,
    };
  }

  _detectPose(video, gameW, gameH, nowMs) {
    const ts = Math.max(nowMs, this.lastTs + 1);
    this.lastTs = ts;
    let result;
    try {
      result = this.landmarker.detectForVideo(video, ts);
    } catch (e) {
      return null;
    }
    const landmarks = result?.landmarks?.[0];
    if (!landmarks || landmarks.length < 25) return null;

    if (CONFIG.hitboxMode === 'multi') {
      return this._buildMultiHitbox(landmarks, video, gameW, gameH);
    }
    return this._buildSingleHitbox(landmarks, video, gameW, gameH);
  }

  _ensureMotionCanvas(w, h) {
    if (!this._motionCanvas) {
      this._motionCanvas = document.createElement('canvas');
      this._motionCtx = this._motionCanvas.getContext('2d', {
        willReadFrequently: true,
      });
    }
    if (this._motionCanvas.width !== w || this._motionCanvas.height !== h) {
      this._motionCanvas.width = w;
      this._motionCanvas.height = h;
      this._prevGray = null;
    }
  }

  _detectMotion(video, gameW, gameH) {
    const w = 160;
    const h = 90;
    this._ensureMotionCanvas(w, h);
    const ctx = this._motionCtx;
    ctx.save();
    ctx.scale(-1, 1);
    ctx.drawImage(video, -w, 0, w, h);
    ctx.restore();

    const frame = ctx.getImageData(0, 0, w, h);
    const data = frame.data;
    const gray = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < data.length; i += 4, j++) {
      gray[j] = (data[i] + data[i + 1] + data[i + 2]) / 3;
    }

    if (!this._prevGray) {
      this._prevGray = gray;
      return this.smoothed;
    }

    const thr = CONFIG.tracker.motionFallbackThreshold;
    let sumX = 0;
    let sumY = 0;
    let count = 0;
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (Math.abs(gray[idx] - this._prevGray[idx]) > thr) {
          sumX += x;
          sumY += y;
          count += 1;
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
    }
    this._prevGray = gray;

    if (count < 40) return null;

    const cx = (sumX / count / w) * gameW;
    const cy = (sumY / count / h) * gameH;
    const bw = ((maxX - minX) / w) * gameW;
    const bh = ((maxY - minY) / h) * gameH;
    const r = Math.max(50, Math.hypot(bw, bh) * 0.45);
    return {
      x: cx,
      y: cy,
      r,
      hitCircles: [{ id: 'motion', x: cx, y: cy, r }],
    };
  }
}
