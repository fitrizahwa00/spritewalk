import pako from 'pako';
import type { AnimationClip, CharacterAsset, LoopDirection, SpriteFrame } from '../types';

let aseClipSeq = 0;
function nextAseClipId(slug: string): string {
  aseClipSeq += 1;
  return `ase-${Date.now()}-${aseClipSeq}-${Math.random().toString(36).slice(2, 6)}-${slug}`;
}

interface AseLayer {
  index: number;
  flags: number;
  type: number; // 0 = image, 1 = group, 2 = tilemap
  childLevel: number;
  blendMode: number;
  opacity: number;
  name: string;
  visible: boolean;
  isBackground: boolean;
}

interface AseCel {
  layerIndex: number;
  x: number;
  y: number;
  opacity: number;
  celType: number;
  zIndex: number;
  width: number;
  height: number;
  rgba: Uint8ClampedArray | null;
  linkedFrameIndex?: number;
}

interface AseTag {
  name: string;
  from: number;
  to: number;
  loopDirection: LoopDirection;
}

interface AseFrameRaw {
  duration: number;
  cels: AseCel[];
}

const LOOP_DIR_MAP: Record<number, LoopDirection> = {
  0: 'forward',
  1: 'reverse',
  2: 'pingpong',
  3: 'pingpong_reverse',
};

function readAseString(view: DataView, offset: number): { value: string; nextOffset: number } {
  const len = view.getUint16(offset, true);
  const bytes = new Uint8Array(view.buffer, view.byteOffset + offset + 2, len);
  const value = new TextDecoder('utf-8').decode(bytes);
  return { value, nextOffset: offset + 2 + len };
}

function decodePixelsToRgba(
  raw: Uint8Array,
  width: number,
  height: number,
  colorDepth: number,
  palette: Uint8ClampedArray,
  transparentIndex: number,
  isBackgroundLayer: boolean
): Uint8ClampedArray {
  const count = width * height;
  const out = new Uint8ClampedArray(count * 4);

  if (colorDepth === 32) {
    out.set(raw.subarray(0, count * 4));
  } else if (colorDepth === 16) {
    for (let i = 0; i < count; i++) {
      const v = raw[i * 2];
      const a = raw[i * 2 + 1];
      out[i * 4] = v;
      out[i * 4 + 1] = v;
      out[i * 4 + 2] = v;
      out[i * 4 + 3] = a;
    }
  } else if (colorDepth === 8) {
    for (let i = 0; i < count; i++) {
      const idx = raw[i];
      if (!isBackgroundLayer && idx === transparentIndex) {
        out[i * 4] = 0;
        out[i * 4 + 1] = 0;
        out[i * 4 + 2] = 0;
        out[i * 4 + 3] = 0;
      } else {
        const p = idx * 4;
        out[i * 4] = palette[p];
        out[i * 4 + 1] = palette[p + 1];
        out[i * 4 + 2] = palette[p + 2];
        out[i * 4 + 3] = palette[p + 3];
      }
    }
  }

  return out;
}

function blendPixel(
  dst: Uint8ClampedArray,
  dstIdx: number,
  sr: number,
  sg: number,
  sb: number,
  sa: number,
  blendMode: number
) {
  if (sa <= 0) return;

  const dr = dst[dstIdx];
  const dg = dst[dstIdx + 1];
  const db = dst[dstIdx + 2];
  const da = dst[dstIdx + 3];

  const srcA = sa / 255;
  const dstA = da / 255;

  let br = sr;
  let bg = sg;
  let bb = sb;

  if (da > 0 && blendMode !== 0) {
    if (blendMode === 1) {
      // Multiply
      br = (sr * dr) / 255;
      bg = (sg * dg) / 255;
      bb = (sb * db) / 255;
    } else if (blendMode === 2) {
      // Screen
      br = 255 - ((255 - sr) * (255 - dr)) / 255;
      bg = 255 - ((255 - sg) * (255 - dg)) / 255;
      bb = 255 - ((255 - sb) * (255 - db)) / 255;
    } else if (blendMode === 14) {
      // Addition
      br = Math.min(255, sr + dr);
      bg = Math.min(255, sg + dg);
      bb = Math.min(255, sb + db);
    }
  }

  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;

  const invSrc = 1 - srcA;
  // Blend mode result applies over backdrop where dst exists
  const effR = da > 0 ? br * dstA + sr * (1 - dstA) : sr;
  const effG = da > 0 ? bg * dstA + sg * (1 - dstA) : sg;
  const effB = da > 0 ? bb * dstA + sb * (1 - dstA) : sb;

  dst[dstIdx] = Math.round((effR * srcA + dr * dstA * invSrc) / outA);
  dst[dstIdx + 1] = Math.round((effG * srcA + dg * dstA * invSrc) / outA);
  dst[dstIdx + 2] = Math.round((effB * srcA + db * dstA * invSrc) / outA);
  dst[dstIdx + 3] = Math.round(outA * 255);
}

export function parseAsepriteBuffer(buffer: ArrayBuffer, fileName: string): CharacterAsset {
  const view = new DataView(buffer);
  if (buffer.byteLength < 128) {
    throw new Error('File is too small to be a valid .aseprite file.');
  }

  const magic = view.getUint16(4, true);
  if (magic !== 0xa5e0) {
    throw new Error('Invalid Aseprite header magic. Please choose a valid .ase or .aseprite file.');
  }

  const frameCount = view.getUint16(6, true);
  const width = view.getUint16(8, true);
  const height = view.getUint16(10, true);
  const colorDepth = view.getUint16(12, true);
  const headerFlags = view.getUint32(14, true);
  const defaultSpeed = view.getUint16(18, true) || 100;
  const transparentIndex = view.getUint8(28);
  const layerOpacityValid = (headerFlags & 1) !== 0;

  if (![8, 16, 32].includes(colorDepth)) {
    throw new Error(`Unsupported color depth: ${colorDepth}-bit.`);
  }

  // Default grayscale fallback palette
  const palette = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) {
    palette[i * 4] = i;
    palette[i * 4 + 1] = i;
    palette[i * 4 + 2] = i;
    palette[i * 4 + 3] = 255;
  }

  const layers: AseLayer[] = [];
  const tags: AseTag[] = [];
  const rawFrames: AseFrameRaw[] = [];
  let hasNewPalette = false;

  // Track group visibility stack by childLevel
  const visibilityStack: boolean[] = [];

  let offset = 128;

  for (let f = 0; f < frameCount; f++) {
    if (offset + 16 > buffer.byteLength) break;

    const frameBytes = view.getUint32(offset, true);
    const frameMagic = view.getUint16(offset + 4, true);
    if (frameMagic !== 0xf1fa) {
      throw new Error(`Frame #${f + 1} is corrupted (magic 0x${frameMagic.toString(16)}).`);
    }

    const oldChunkCount = view.getUint16(offset + 6, true);
    const frameDuration = view.getUint16(offset + 8, true) || defaultSpeed;
    const newChunkCount = view.getUint32(offset + 12, true);
    const chunkCount = newChunkCount !== 0 ? newChunkCount : oldChunkCount;

    const frameEnd = offset + frameBytes;
    let chunkOffset = offset + 16;
    const frameCels: AseCel[] = [];

    for (let c = 0; c < chunkCount; c++) {
      if (chunkOffset + 6 > frameEnd) break;
      const chunkSize = view.getUint32(chunkOffset, true);
      const chunkType = view.getUint16(chunkOffset + 4, true);
      const dataStart = chunkOffset + 6;
      const chunkEnd = chunkOffset + chunkSize;
      if (chunkSize < 6 || chunkEnd > frameEnd) break;

      if ((chunkType === 0x0004 || chunkType === 0x0011) && !hasNewPalette) {
        // Old palette chunk (0x0004 = 0..63 RGB, 0x0011 = 0..255 RGB)
        const is6Bit = chunkType === 0x0004;
        const packetCount = view.getUint16(dataStart, true);
        let pOff = dataStart + 2;
        let colorIdx = 0;
        for (let p = 0; p < packetCount; p++) {
          const skip = view.getUint8(pOff++);
          let count = view.getUint8(pOff++);
          if (count === 0) count = 256;
          colorIdx += skip;
          for (let k = 0; k < count && colorIdx < 256; k++, colorIdx++) {
            const r = view.getUint8(pOff++);
            const g = view.getUint8(pOff++);
            const b = view.getUint8(pOff++);
            palette[colorIdx * 4] = is6Bit && r <= 63 ? Math.round((r * 255) / 63) : r;
            palette[colorIdx * 4 + 1] = is6Bit && g <= 63 ? Math.round((g * 255) / 63) : g;
            palette[colorIdx * 4 + 2] = is6Bit && b <= 63 ? Math.round((b * 255) / 63) : b;
            palette[colorIdx * 4 + 3] = 255;
          }
        }
      } else if (chunkType === 0x2019) {
        // Palette chunk (RGBA)
        hasNewPalette = true;
        const firstIdx = view.getUint32(dataStart + 4, true);
        const lastIdx = view.getUint32(dataStart + 8, true);
        let pOff = dataStart + 20;
        for (let idx = firstIdx; idx <= lastIdx && idx < 256; idx++) {
          if (pOff + 6 > chunkEnd) break;
          const entryFlags = view.getUint16(pOff, true);
          pOff += 2;
          palette[idx * 4] = view.getUint8(pOff++);
          palette[idx * 4 + 1] = view.getUint8(pOff++);
          palette[idx * 4 + 2] = view.getUint8(pOff++);
          palette[idx * 4 + 3] = view.getUint8(pOff++);
          if (entryFlags & 1) {
            const nameRes = readAseString(view, pOff);
            pOff = nameRes.nextOffset;
          }
        }
      } else if (chunkType === 0x2004) {
        // Layer chunk
        const flags = view.getUint16(dataStart, true);
        const type = view.getUint16(dataStart + 2, true);
        const childLevel = view.getUint16(dataStart + 4, true);
        const blendMode = view.getUint16(dataStart + 10, true);
        const opacity = layerOpacityValid ? view.getUint8(dataStart + 12) : 255;
        const { value: name } = readAseString(view, dataStart + 16);

        const selfVisible = (flags & 1) !== 0;
        const parentVisible = childLevel === 0 ? true : (visibilityStack[childLevel - 1] ?? true);
        const effectiveVisible = selfVisible && parentVisible;
        visibilityStack[childLevel] = effectiveVisible;

        layers.push({
          index: layers.length,
          flags,
          type,
          childLevel,
          blendMode,
          opacity,
          name,
          visible: effectiveVisible,
          isBackground: (flags & 8) !== 0,
        });
      } else if (chunkType === 0x2005) {
        // Cel chunk
        const layerIndex = view.getUint16(dataStart, true);
        const x = view.getInt16(dataStart + 2, true);
        const y = view.getInt16(dataStart + 4, true);
        const opacity = view.getUint8(dataStart + 6);
        const celType = view.getUint16(dataStart + 7, true);
        const zIndex = view.getInt16(dataStart + 9, true);
        const payloadStart = dataStart + 16;

        const layer = layers[layerIndex];
        const isBg = layer?.isBackground ?? false;

        if (celType === 0) {
          const w = view.getUint16(payloadStart, true);
          const h = view.getUint16(payloadStart + 2, true);
          const raw = new Uint8Array(buffer, payloadStart + 4, chunkEnd - (payloadStart + 4));
          const rgba = decodePixelsToRgba(raw, w, h, colorDepth, palette, transparentIndex, isBg);
          frameCels.push({ layerIndex, x, y, opacity, celType, zIndex, width: w, height: h, rgba });
        } else if (celType === 1) {
          const linkedFrameIndex = view.getUint16(payloadStart, true);
          frameCels.push({
            layerIndex,
            x,
            y,
            opacity,
            celType,
            zIndex,
            width: 0,
            height: 0,
            rgba: null,
            linkedFrameIndex,
          });
        } else if (celType === 2) {
          const w = view.getUint16(payloadStart, true);
          const h = view.getUint16(payloadStart + 2, true);
          const compressed = new Uint8Array(buffer, payloadStart + 4, chunkEnd - (payloadStart + 4));
          const inflated = pako.inflate(compressed);
          const rgba = decodePixelsToRgba(inflated, w, h, colorDepth, palette, transparentIndex, isBg);
          frameCels.push({ layerIndex, x, y, opacity, celType, zIndex, width: w, height: h, rgba });
        }
      } else if (chunkType === 0x2018) {
        // Tags chunk
        const numTags = view.getUint16(dataStart, true);
        let tOff = dataStart + 10;
        for (let t = 0; t < numTags; t++) {
          if (tOff + 17 > chunkEnd) break;
          const rawFrom = view.getUint16(tOff, true);
          const rawTo = view.getUint16(tOff + 2, true);
          const from = Math.min(rawFrom, rawTo);
          const to = Math.max(rawFrom, rawTo);
          const loopByte = view.getUint8(tOff + 4);
          const nameRes = readAseString(view, tOff + 17);
          tOff = nameRes.nextOffset;
          tags.push({
            name: nameRes.value.trim() || `Tag ${t + 1}`,
            from: Math.max(0, from),
            to: Math.min(frameCount - 1, to),
            loopDirection: LOOP_DIR_MAP[loopByte] ?? 'forward',
          });
        }
      }

      chunkOffset = chunkEnd;
    }

    rawFrames.push({ duration: frameDuration, cels: frameCels });
    offset = frameEnd;
  }

  // Helper to resolve chained linked cels safely
  const resolveCelSource = (cel: AseCel, depth = 0): AseCel | null => {
    if (cel.celType !== 1) return cel;
    if (cel.linkedFrameIndex === undefined || depth > 64) return null;
    const targetFrame = rawFrames[cel.linkedFrameIndex];
    const sourceCel = targetFrame?.cels.find((c) => c.layerIndex === cel.layerIndex);
    if (!sourceCel) return null;
    return resolveCelSource(sourceCel, depth + 1);
  };

  // Composite all frames onto offscreen canvases
  const renderedFrames: SpriteFrame[] = rawFrames.map((rawFrame) => {
    const bufferPixels = new Uint8ClampedArray(width * height * 4);

    // Resolve linked cels
    const resolvedCels = rawFrame.cels
      .map((cel) => {
        if (cel.celType === 1) {
          const sourceCel = resolveCelSource(cel);
          if (sourceCel && sourceCel.rgba) {
            return {
              ...sourceCel,
              opacity: cel.opacity,
              zIndex: cel.zIndex,
            };
          }
          return null;
        }
        return cel;
      })
      .filter((c): c is AseCel => c !== null && c.rgba !== null);

    // Sort by Aseprite z-order rules
    resolvedCels.sort((a, b) => {
      const orderA = a.layerIndex + a.zIndex;
      const orderB = b.layerIndex + b.zIndex;
      if (orderA !== orderB) return orderA - orderB;
      if (a.zIndex !== b.zIndex) return a.zIndex - b.zIndex;
      return a.layerIndex - b.layerIndex;
    });

    for (const cel of resolvedCels) {
      const layer = layers[cel.layerIndex];
      if (!layer || !layer.visible || layer.type !== 0 || !cel.rgba) continue;

      const combinedOpacity = (layer.opacity / 255) * (cel.opacity / 255);
      if (combinedOpacity <= 0) continue;

      for (let cy = 0; cy < cel.height; cy++) {
        const dy = cel.y + cy;
        if (dy < 0 || dy >= height) continue;
        for (let cx = 0; cx < cel.width; cx++) {
          const dx = cel.x + cx;
          if (dx < 0 || dx >= width) continue;
          const srcIdx = (cy * cel.width + cx) * 4;
          const sa = Math.round(cel.rgba[srcIdx + 3] * combinedOpacity);
          if (sa === 0) continue;

          const dstIdx = (dy * width + dx) * 4;
          blendPixel(
            bufferPixels,
            dstIdx,
            cel.rgba[srcIdx],
            cel.rgba[srcIdx + 1],
            cel.rgba[srcIdx + 2],
            sa,
            layer.blendMode
          );
        }
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const imgData = new ImageData(bufferPixels, width, height);
      ctx.putImageData(imgData, 0, 0);
    }

    return {
      canvas,
      width,
      height,
      duration: Math.max(16, rawFrame.duration),
    };
  });

  if (renderedFrames.length === 0) {
    throw new Error('No frames found in this Aseprite file.');
  }

  const cleanName = fileName.replace(/\.(aseprite|ase)$/i, '');

  // Build animation clips from tags (or one clip named after the file)
  const clips: AnimationClip[] = [];
  if (tags.length > 0) {
    tags.forEach((tag) => {
      const framesSlice = renderedFrames.slice(tag.from, tag.to + 1);
      if (framesSlice.length > 0) {
        clips.push({
          id: nextAseClipId(tag.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')),
          name: tag.name,
          frames: framesSlice,
          loopDirection: tag.loopDirection,
        });
      }
    });
  }

  if (clips.length === 0) {
    clips.push({
      id: nextAseClipId(cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'all'),
      name: cleanName || 'All Frames',
      frames: renderedFrames,
      loopDirection: 'forward',
    });
  }

  return {
    name: cleanName,
    sourceType: 'aseprite',
    frameWidth: width,
    frameHeight: height,
    clips,
    layers: layers
      .filter((l) => l.type === 0)
      .map((l) => ({ name: l.name, visible: l.visible })),
  };
}
