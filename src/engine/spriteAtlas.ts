import pako from 'pako';
import type {
  AnimationClip,
  AnimationMapping,
  AnimationSet,
  CharacterAsset,
  SerializedShowcaseBundle,
  SpriteFrame,
  ViewerSettings,
} from '../types';

export function serializeShowcaseBundle(
  asset: CharacterAsset,
  sets: AnimationSet[],
  activeSetId: string,
  settings: ViewerSettings
): SerializedShowcaseBundle {
  const activeSet = sets.find((s) => s.id === activeSetId) ?? sets[0];
  const uniqueCanvases: HTMLCanvasElement[] = [];
  const canvasToIdx = new Map<HTMLCanvasElement, number>();

  const serializedClips = asset.clips.map((clip) => {
    const cap = clip.activeFrames
      ? Math.min(clip.frames.length, Math.max(1, clip.activeFrames))
      : clip.frames.length;
    return {
      id: clip.id,
      name: clip.name,
      loopDirection: clip.loopDirection,
      frames: clip.frames.slice(0, cap).map((frame) => {
        let idx = canvasToIdx.get(frame.canvas);
        if (idx === undefined) {
          idx = uniqueCanvases.length;
          uniqueCanvases.push(frame.canvas);
          canvasToIdx.set(frame.canvas, idx);
        }
        return { index: idx, duration: frame.duration };
      }),
    };
  });

  const count = Math.max(1, uniqueCanvases.length);
  const columns = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / columns);

  const atlas = document.createElement('canvas');
  atlas.width = columns * asset.frameWidth;
  atlas.height = rows * asset.frameHeight;
  const ctx = atlas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  uniqueCanvases.forEach((frameCanvas, idx) => {
    const col = idx % columns;
    const row = Math.floor(idx / columns);
    ctx.drawImage(frameCanvas, col * asset.frameWidth, row * asset.frameHeight);
  });

  return {
    version: 1,
    name: asset.name,
    frameWidth: asset.frameWidth,
    frameHeight: asset.frameHeight,
    atlasDataUrl: atlas.toDataURL('image/png'),
    columns,
    clips: serializedClips,
    mapping: activeSet.mapping,
    sets,
    activeSetId: activeSet.id,
    settings: {
      mode: settings.mode,
      zoom: settings.zoom,
      moveSpeed: settings.moveSpeed,
      runMultiplier: settings.runMultiplier,
      animSpeed: settings.animSpeed,
      stage: settings.stage,
      showShadow: settings.showShadow,
      allowDiagonal: settings.allowDiagonal,
      enableJump: settings.enableJump,
    },
  };
}

export async function deserializeShowcaseBundle(bundle: SerializedShowcaseBundle): Promise<{
  asset: CharacterAsset;
  sets: AnimationSet[];
  activeSetId: string;
  settings: Partial<ViewerSettings>;
}> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode sprite atlas from showcase bundle.'));
    el.src = bundle.atlasDataUrl;
  });

  const frameCache = new Map<number, HTMLCanvasElement>();

  function getFrameCanvas(index: number): HTMLCanvasElement {
    const existing = frameCache.get(index);
    if (existing) return existing;

    const col = index % bundle.columns;
    const row = Math.floor(index / bundle.columns);
    const c = document.createElement('canvas');
    c.width = bundle.frameWidth;
    c.height = bundle.frameHeight;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      img,
      col * bundle.frameWidth,
      row * bundle.frameHeight,
      bundle.frameWidth,
      bundle.frameHeight,
      0,
      0,
      bundle.frameWidth,
      bundle.frameHeight
    );
    frameCache.set(index, c);
    return c;
  }

  const clips: AnimationClip[] = bundle.clips.map((clip) => {
    const frames: SpriteFrame[] = clip.frames.map((f) => ({
      canvas: getFrameCanvas(f.index),
      width: bundle.frameWidth,
      height: bundle.frameHeight,
      duration: f.duration,
    }));
    return {
      id: clip.id,
      name: clip.name,
      loopDirection: clip.loopDirection,
      frames,
    };
  });

  const fallbackSets: AnimationSet[] = [
    { id: 'set-default', name: 'Default', mapping: bundle.mapping as AnimationMapping },
  ];
  const sets = bundle.sets && bundle.sets.length > 0 ? bundle.sets : fallbackSets;
  const activeSetId =
    bundle.activeSetId && sets.some((s) => s.id === bundle.activeSetId)
      ? bundle.activeSetId
      : sets[0].id;

  return {
    asset: {
      name: bundle.name,
      sourceType: 'showcase',
      frameWidth: bundle.frameWidth,
      frameHeight: bundle.frameHeight,
      clips,
    },
    sets,
    activeSetId,
    settings: bundle.settings ?? {},
  };
}

function uint8ToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeBundleToHash(bundle: SerializedShowcaseBundle): string {
  const json = JSON.stringify(bundle);
  const compressed = pako.deflate(new TextEncoder().encode(json));
  return uint8ToBase64Url(compressed);
}

export function decodeBundleFromHash(hashPayload: string): SerializedShowcaseBundle {
  const compressed = base64UrlToUint8(hashPayload);
  const jsonBytes = pako.inflate(compressed);
  const jsonStr = new TextDecoder().decode(jsonBytes);
  return JSON.parse(jsonStr) as SerializedShowcaseBundle;
}
