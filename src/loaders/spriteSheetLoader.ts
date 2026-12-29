import type { AnimationClip, CharacterAsset, LoopDirection, SpriteFrame } from '../types';

interface AseJsonFrame {
  frame: { x: number; y: number; w: number; h: number };
  duration?: number;
}

interface AseJsonTag {
  name: string;
  from: number;
  to: number;
  direction?: string;
}

interface AseJsonData {
  frames: AseJsonFrame[] | Record<string, AseJsonFrame>;
  meta?: {
    frameTags?: AseJsonTag[];
  };
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Failed to load image: ${file.name}`));
    };
    img.src = url;
  });
}

function normalizeLoopDir(dir?: string): LoopDirection {
  const lower = (dir ?? 'forward').toLowerCase();
  if (lower === 'reverse') return 'reverse';
  if (lower === 'pingpong') return 'pingpong';
  if (lower === 'pingpong_reverse') return 'pingpong_reverse';
  return 'forward';
}

export async function loadAsepriteSpriteSheet(
  imageFile: File,
  jsonFile: File
): Promise<CharacterAsset> {
  const [img, jsonText] = await Promise.all([loadImageFromFile(imageFile), jsonFile.text()]);
  const data = JSON.parse(jsonText) as AseJsonData;

  const frameEntries: AseJsonFrame[] = Array.isArray(data.frames)
    ? data.frames
    : Object.values(data.frames || {});

  if (frameEntries.length === 0) {
    throw new Error('Sprite sheet JSON does not contain frame data.');
  }

  const frames: SpriteFrame[] = frameEntries.map((entry) => {
    const { x, y, w, h } = entry.frame;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
    }
    return {
      canvas,
      width: w,
      height: h,
      duration: Math.max(16, entry.duration ?? 100),
    };
  });

  const frameWidth = frames[0].width;
  const frameHeight = frames[0].height;
  const tags = data.meta?.frameTags ?? [];

  const clips: AnimationClip[] = [];
  if (tags.length > 0) {
    tags.forEach((tag, i) => {
      const slice = frames.slice(tag.from, tag.to + 1);
      if (slice.length > 0) {
        clips.push({
          id: `sheet-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}-${tag.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
          name: tag.name,
          frames: slice,
          loopDirection: normalizeLoopDir(tag.direction),
        });
      }
    });
  }

  if (clips.length === 0) {
    clips.push({
      id: 'sheet-all',
      name: 'All Frames',
      frames,
      loopDirection: 'forward',
    });
  }

  return {
    name: imageFile.name.replace(/\.[^.]+$/, ''),
    sourceType: 'spritesheet',
    frameWidth,
    frameHeight,
    clips,
  };
}
