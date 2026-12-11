/** カメラ起動・映像取得・エラー処理 */

export class Camera {
  constructor(videoEl) {
    this.video = videoEl;
    this.stream = null;
    this.error = null;
  }

  get ready() {
    return Boolean(
      this.stream &&
        this.video.videoWidth > 0 &&
        this.video.readyState >= 2
    );
  }

  async start() {
    this.error = null;
    this.stop();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      this.video.srcObject = this.stream;
      await this.video.play();
      await this._waitForDimensions();
      return true;
    } catch (err) {
      this.error = err;
      this.stream = null;
      return false;
    }
  }

  stop() {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.video.srcObject = null;
  }

  _waitForDimensions(timeoutMs = 3000) {
    return new Promise((resolve, reject) => {
      const start = performance.now();
      const tick = () => {
        if (this.video.videoWidth > 0) {
          resolve();
          return;
        }
        if (performance.now() - start > timeoutMs) {
          reject(new Error('camera timeout'));
          return;
        }
        requestAnimationFrame(tick);
      };
      tick();
    }).catch(() => {});
  }
}
