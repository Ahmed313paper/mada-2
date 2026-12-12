/**
 * Offscreen HTML5 <video> frame-capture fallback (1.0s -> <canvas> JPEG)
 * for web/PWA videos without a pre-extracted native thumbnailUri.
 */

const thumbnailCache = new Map<string, string | null>();
const inflightCaptures = new Map<string, Promise<string | null>>();

const MAX_CONCURRENT_CAPTURES = 2;
let activeCaptures = 0;
const pendingQueue: Array<() => void> = [];

function acquireCaptureSlot(): Promise<void> {
  if (activeCaptures < MAX_CONCURRENT_CAPTURES) {
    activeCaptures++;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    pendingQueue.push(() => {
      activeCaptures++;
      resolve();
    });
  });
}

function releaseCaptureSlot(): void {
  activeCaptures = Math.max(0, activeCaptures - 1);
  const next = pendingQueue.shift();
  if (next) next();
}

export function getCachedVideoThumbnail(videoUri: string): string | null | undefined {
  return thumbnailCache.get(videoUri);
}

function runFrameCapture(videoUri: string): Promise<string | null> {
  if (typeof document === 'undefined' || !videoUri) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    if (/^https?:\/\//i.test(videoUri)) {
      video.crossOrigin = 'anonymous';
    }

    let settled = false;

    const finish = (result: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      video.onloadedmetadata = null;
      video.onloadeddata = null;
      video.onseeked = null;
      video.onerror = null;
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // ignore cleanup errors
      }
      resolve(result);
    };

    const drawCurrentFrame = () => {
      try {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (!vw || !vh) {
          finish(null);
          return;
        }
        const maxWidth = 320;
        const scale = vw > maxWidth ? maxWidth / vw : 1;
        const targetW = Math.max(1, Math.round(vw * scale));
        const targetH = Math.max(1, Math.round(vh * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(video, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        finish(dataUrl && dataUrl.startsWith('data:image/jpeg') ? dataUrl : null);
      } catch {
        // Cross-origin tainted canvas or unsupported codec
        finish(null);
      }
    };

    const timeoutId = window.setTimeout(() => {
      finish(null);
    }, 4500);

    let seekInitiated = false;

    const triggerSeek = () => {
      if (seekInitiated || settled) return;
      seekInitiated = true;
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      const targetSec = dur > 1.2 ? 1.0 : dur > 0.2 ? Math.min(1.0, dur * 0.5) : 0;

      if (targetSec <= 0.05) {
        if (video.readyState >= 2) {
          drawCurrentFrame();
        } else {
          video.onloadeddata = () => drawCurrentFrame();
        }
        return;
      }

      try {
        video.currentTime = targetSec;
      } catch {
        drawCurrentFrame();
      }
    };

    video.onloadedmetadata = triggerSeek;
    video.onseeked = drawCurrentFrame;
    video.onerror = () => finish(null);

    try {
      video.src = videoUri;
      video.load();
    } catch {
      finish(null);
    }
  });
}

export function captureVideoThumbnail(videoUri: string): Promise<string | null> {
  if (!videoUri) return Promise.resolve(null);
  if (thumbnailCache.has(videoUri)) {
    return Promise.resolve(thumbnailCache.get(videoUri) ?? null);
  }
  const existing = inflightCaptures.get(videoUri);
  if (existing) return existing;

  const task = acquireCaptureSlot()
    .then(() => runFrameCapture(videoUri))
    .then((result) => {
      thumbnailCache.set(videoUri, result);
      return result;
    })
    .catch(() => {
      thumbnailCache.set(videoUri, null);
      return null;
    })
    .finally(() => {
      inflightCaptures.delete(videoUri);
      releaseCaptureSlot();
    });

  inflightCaptures.set(videoUri, task);
  return task;
}
