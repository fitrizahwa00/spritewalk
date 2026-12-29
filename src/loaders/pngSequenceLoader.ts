import type { AnimationClip, CharacterAsset, SpriteFrame } from '../types';

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Failed to load PNG: ${file.name}`));
    };
    img.src = url;
  });
}

function naturalSort(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Extracts a group name from PNG sequence filenames like:
 * - "walk_down_01.png" -> "walk_down"
 * - "idle-1.png" -> "idle"
 * - "hero_run (2).png" -> "hero_run"
 * - "frame01.png" -> "frame"
 */
function extractGroupName(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '').trim();
  const stripped = base
    .replace(/[\s_-]*\(?\d+\)?$/g, '')
    .replace(/[\s_-]+$/g, '')
    .trim();
  return stripped || 'animation';
}

export async function loadPngSequenceFiles(
  files: File[],
  defaultDurationMs = 110,
  forcedClipName?: string
): Promise<CharacterAsset> {
  const pngFiles = files
    .filter((f) => /\.(png|webp|gif)$/i.test(f.name))
    .sort((a, b) => naturalSort(a.name, b.name));

  if (pngFiles.length === 0) {
    throw new Error('No PNG files selected.');
  }

  // Group files by detected prefix (or single clip if forcedClipName is given)
  const grouped = new Map<string, File[]>();
  for (const file of pngFiles) {
    const groupKey = forcedClipName ? forcedClipName : extractGroupName(file.name);
    const list = grouped.get(groupKey) ?? [];
    list.push(file);
    grouped.set(groupKey, list);
  }

  let maxW = 0;
  let maxH = 0;
  const loadedGroups: { name: string; images: HTMLImageElement[] }[] = [];

  for (const [groupName, groupFiles] of grouped.entries()) {
    const images = await Promise.all(groupFiles.map(loadImage));
    for (const img of images) {
      if (img.width > maxW) maxW = img.width;
      if (img.height > maxH) maxH = img.height;
    }
    loadedGroups.push({ name: groupName, images });
  }

  const clips: AnimationClip[] = loadedGroups.map((group, idx) => {
    const frames: SpriteFrame[] = group.images.map((img) => {
      const canvas = document.createElement('canvas');
      canvas.width = maxW;
      canvas.height = maxH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        // Bottom-center align if frames have slightly different sizes
        const dx = Math.floor((maxW - img.width) / 2);
        const dy = maxH - img.height;
        ctx.drawImage(img, dx, dy);
      }
      return {
        canvas,
        width: maxW,
        height: maxH,
        duration: defaultDurationMs,
      };
    });

    return {
      id: `png-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}-${group.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      name: group.name,
      frames,
      loopDirection: 'forward',
    };
  });

  const assetName =
    forcedClipName ||
    (loadedGroups.length === 1 ? loadedGroups[0].name : 'PNG Sequence Character');

  return {
    name: assetName,
    sourceType: 'png-sequence',
    frameWidth: maxW,
    frameHeight: maxH,
    clips,
  };
}

export async function createClipFromPngSequence(
  files: File[],
  clipName: string,
  targetWidth: number,
  targetHeight: number,
  durationMs = 110
): Promise<AnimationClip> {
  const pngFiles = files
    .filter((f) => /\.(png|webp|gif)$/i.test(f.name))
    .sort((a, b) => naturalSort(a.name, b.name));

  if (pngFiles.length === 0) {
    throw new Error('Please select at least 1 PNG image.');
  }

  const images = await Promise.all(pngFiles.map(loadImage));
  const w = Math.max(targetWidth, ...images.map((i) => i.width));
  const h = Math.max(targetHeight, ...images.map((i) => i.height));

  const frames: SpriteFrame[] = images.map((img) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      const dx = Math.floor((w - img.width) / 2);
      const dy = h - img.height;
      ctx.drawImage(img, dx, dy);
    }
    return {
      canvas,
      width: w,
      height: h,
      duration: durationMs,
    };
  });

  return {
    id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${clipName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    name: clipName.trim() || 'New Clip',
    frames,
    loopDirection: 'forward',
  };
}
