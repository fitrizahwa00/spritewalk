import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import type { AnimationClip, SpriteFrame } from '../types';

export interface GifExportOptions {
  /** Scale percentage from 100 (= 1x) up to 5000 (= 50x), within 4096px safety cap */
  scalePercent: number;
  /** Hex background color (e.g. '#09090b') or null for transparent GIF */
  backgroundColor: string | null;
  /** Flip frames horizontally */
  flipHorizontal: boolean;
  /** Speed multiplier (1 = original frame durations) */
  speedMultiplier: number;
  /** Number of frames to include (defaults to clip.activeFrames ?? clip.frames.length) */
  frameLimit?: number;
}

export interface GifExportResult {
  blob: Blob;
  width: number;
  height: number;
  frameCount: number;
  byteLength: number;
}

export function buildClipPlaybackFrames(clip: AnimationClip, frameLimit?: number): SpriteFrame[] {
  const usableCount = Math.min(
    clip.frames.length,
    Math.max(1, frameLimit ?? clip.activeFrames ?? clip.frames.length)
  );
  const base = clip.frames.slice(0, usableCount);
  if (base.length <= 1) return base;

  switch (clip.loopDirection) {
    case 'reverse':
      return [...base].reverse();
    case 'pingpong':
      if (base.length <= 2) return base;
      return [...base, ...base.slice(1, -1).reverse()];
    case 'pingpong_reverse': {
      const rev = [...base].reverse();
      if (rev.length <= 2) return rev;
      return [...rev, ...rev.slice(1, -1).reverse()];
    }
    default:
      return base;
  }
}

/**
 * Try building a 100% lossless exact palette for pixel art (<= 255 opaque colors when transparent,
 * or <= 256 colors when opaque). Returns null if the image exceeds GIF's 256-color table.
 */
function tryBuildExactPalette(
  framesRgba: Uint8ClampedArray[],
  transparent: boolean
): { palette: number[][]; indicesList: Uint8Array[]; transparentIndex: number } | null {
  const maxColors = transparent ? 255 : 256;
  const colorToIndex = new Map<number, number>();
  const palette: number[][] = [];

  if (transparent) {
    // Reserve index 0 for transparency
    palette.push([0, 0, 0]);
  }

  for (const data of framesRgba) {
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (transparent && a < 128) continue;
      const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      if (!colorToIndex.has(key)) {
        if (palette.length >= (transparent ? maxColors + 1 : maxColors)) {
          return null;
        }
        colorToIndex.set(key, palette.length);
        palette.push([data[i], data[i + 1], data[i + 2]]);
      }
    }
  }

  // Ensure at least 2 colors in palette for valid GIF color table
  while (palette.length < 2) {
    palette.push([0, 0, 0]);
  }

  const indicesList = framesRgba.map((data) => {
    const pixelCount = data.length / 4;
    const idx = new Uint8Array(pixelCount);
    for (let p = 0; p < pixelCount; p++) {
      const i = p * 4;
      if (transparent && data[i + 3] < 128) {
        idx[p] = 0;
      } else {
        const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
        idx[p] = colorToIndex.get(key) ?? 0;
      }
    }
    return idx;
  });

  return {
    palette,
    indicesList,
    transparentIndex: transparent ? 0 : -1,
  };
}

export function exportClipToGif(clip: AnimationClip, options: GifExportOptions): GifExportResult {
  const playbackFrames = buildClipPlaybackFrames(clip, options.frameLimit);
  if (playbackFrames.length === 0) {
    throw new Error('Clip has no frames to export.');
  }

  const srcW = playbackFrames[0].width;
  const srcH = playbackFrames[0].height;
  const clampedScale = Math.max(100, Math.min(5000, Math.round(options.scalePercent)));
  const scaleFactor = clampedScale / 100;
  const outW = Math.max(1, Math.round(srcW * scaleFactor));
  const outH = Math.max(1, Math.round(srcH * scaleFactor));

  if (outW > 4096 || outH > 4096) {
    throw new Error(
      `Output size (${outW}×${outH}px) exceeds the 4096×4096px browser GIF safety limit. Lower the scale percentage.`
    );
  }

  const transparent = options.backgroundColor === null;
  const speed = Math.max(0.1, Math.min(10, options.speedMultiplier || 1));

  // Render every frame at crisp nearest-neighbor target resolution
  const workCanvas = document.createElement('canvas');
  workCanvas.width = outW;
  workCanvas.height = outH;
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas for GIF export.');
  }

  const framesRgba: Uint8ClampedArray[] = [];
  const frameDelays: number[] = [];

  for (const frame of playbackFrames) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, outW, outH);

    if (options.backgroundColor) {
      ctx.fillStyle = options.backgroundColor;
      ctx.fillRect(0, 0, outW, outH);
    }

    if (options.flipHorizontal) {
      ctx.translate(outW, 0);
      ctx.scale(-1, 1);
    }

    ctx.drawImage(frame.canvas, 0, 0, srcW, srcH, 0, 0, outW, outH);
    const imgData = ctx.getImageData(0, 0, outW, outH);
    framesRgba.push(imgData.data);

    // GIF players ignore 0–10ms delays; enforce 20ms minimum per GIF89a spec
    const rawDelay = frame.duration / speed;
    frameDelays.push(Math.max(20, Math.round(rawDelay)));
  }

  const gif = GIFEncoder();
  const exact = tryBuildExactPalette(framesRgba, transparent);

  if (exact) {
    // Pixel-perfect lossless global palette
    for (let i = 0; i < exact.indicesList.length; i++) {
      gif.writeFrame(exact.indicesList[i], outW, outH, {
        palette: i === 0 ? exact.palette : undefined,
        delay: frameDelays[i],
        repeat: 0,
        transparent,
        transparentIndex: exact.transparentIndex,
        dispose: transparent ? 2 : 1,
      });
    }
  } else {
    // Quantize per frame when source has > 255 colors
    for (let i = 0; i < framesRgba.length; i++) {
      const rgba = framesRgba[i];
      const palette = quantize(rgba, 256, {
        format: transparent ? 'rgba4444' : 'rgb565',
        oneBitAlpha: transparent,
      });
      const index = applyPalette(rgba, palette, transparent ? 'rgba4444' : 'rgb565');
      let transparentIndex = -1;
      if (transparent) {
        transparentIndex = palette.findIndex((c) => c.length >= 4 && c[3] === 0);
      }
      gif.writeFrame(index, outW, outH, {
        palette,
        delay: frameDelays[i],
        repeat: 0,
        transparent: transparent && transparentIndex >= 0,
        transparentIndex: transparentIndex >= 0 ? transparentIndex : 0,
        dispose: transparent ? 2 : 1,
      });
    }
  }

  gif.finish();
  const bytes = gif.bytes();
  const copiedBuffer = bytes.slice().buffer;
  const blob = new Blob([copiedBuffer], { type: 'image/gif' });

  return {
    blob,
    width: outW,
    height: outH,
    frameCount: playbackFrames.length,
    byteLength: bytes.byteLength,
  };
}
