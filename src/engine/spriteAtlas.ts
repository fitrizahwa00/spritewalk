import pako from 'pako';
import type {
  AnimationClip,
  AnimationMapping,
  AnimationSet,
  CharacterAsset,
  CharacterSlot,
  SerializedCharacterSlot,
  SerializedShowcaseBundle,
  SpriteFrame,
  ViewerSettings,
} from '../types';

function serializeSingleCharacter(
  charId: string,
  charName: string,
  asset: CharacterAsset,
  sets: AnimationSet[],
  activeSetId: string,
  preserveAll: boolean
): SerializedCharacterSlot {
  const activeSet = sets.find((s) => s.id === activeSetId) ?? sets[0];
  const uniqueCanvases: HTMLCanvasElement[] = [];
  const canvasToIdx = new Map<HTMLCanvasElement, number>();

  const maxSlotLimitByClipId = new Map<string, number>();
  for (const s of sets) {
    const m = s.mapping;
    const limits = m.slotFrameLimit ?? {};
    for (const [slotKey, lim] of Object.entries(limits)) {
      if (typeof lim !== 'number' || lim < 1) continue;
      const cid = m[slotKey as keyof AnimationMapping];
      if (typeof cid === 'string') {
        maxSlotLimitByClipId.set(cid, Math.max(maxSlotLimitByClipId.get(cid) ?? 0, lim));
      }
    }
  }

  const serializedClips = asset.clips.map((clip) => {
    const baseCap = clip.activeFrames
      ? Math.min(clip.frames.length, Math.max(1, clip.activeFrames))
      : clip.frames.length;
    const slotNeed = maxSlotLimitByClipId.get(clip.id) ?? 0;
    const cap = preserveAll
      ? clip.frames.length
      : Math.min(clip.frames.length, Math.max(baseCap, slotNeed));
    return {
      id: clip.id,
      name: clip.name,
      ...(preserveAll && clip.activeFrames ? { activeFrames: clip.activeFrames } : {}),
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
    id: charId,
    name: charName,
    frameWidth: asset.frameWidth,
    frameHeight: asset.frameHeight,
    atlasDataUrl: atlas.toDataURL('image/png'),
    columns,
    clips: serializedClips,
    mapping: activeSet.mapping,
    sets,
    activeSetId: activeSet.id,
  };
}

export function serializeShowcaseBundle(
  asset: CharacterAsset,
  sets: AnimationSet[],
  activeSetId: string,
  settings: ViewerSettings,
  options?: {
    preserveAllFrames?: boolean;
    projectName?: string;
    characters?: CharacterSlot[];
    activeCharacterId?: string;
  }
): SerializedShowcaseBundle {
  const preserveAll = Boolean(options?.preserveAllFrames);
  const inputCharacters = options?.characters;

  if (inputCharacters && inputCharacters.length > 0) {
    const activeChar =
      inputCharacters.find((c) => c.id === options?.activeCharacterId) ?? inputCharacters[0];
    const serializedChars = inputCharacters.map((ch) =>
      serializeSingleCharacter(ch.id, ch.name, ch.asset, ch.sets, ch.activeSetId, preserveAll)
    );
    const activeSerialized =
      serializedChars.find((c) => c.id === activeChar.id) ?? serializedChars[0];
    const topAtlas = activeSerialized.atlasDataUrl;

    // Deduplicate active character's atlasDataUrl so single & multi-char bundles stay lean
    const compactChars = serializedChars.map((ch) =>
      ch.id === activeSerialized.id ? { ...ch, atlasDataUrl: '' } : ch
    );

    return {
      version: 1,
      name: (options?.projectName ?? activeChar.name).trim() || activeChar.name,
      frameWidth: activeSerialized.frameWidth,
      frameHeight: activeSerialized.frameHeight,
      atlasDataUrl: topAtlas,
      columns: activeSerialized.columns,
      clips: activeSerialized.clips,
      mapping: activeSerialized.mapping,
      sets: activeSerialized.sets,
      activeSetId: activeSerialized.activeSetId,
      ...(compactChars.length > 1
        ? { characters: compactChars, activeCharacterId: activeSerialized.id }
        : {}),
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

  const single = serializeSingleCharacter(
    'char-default',
    asset.name,
    asset,
    sets,
    activeSetId,
    preserveAll
  );

  return {
    version: 1,
    name: (options?.projectName ?? asset.name).trim() || asset.name,
    frameWidth: single.frameWidth,
    frameHeight: single.frameHeight,
    atlasDataUrl: single.atlasDataUrl,
    columns: single.columns,
    clips: single.clips,
    mapping: single.mapping,
    sets: single.sets,
    activeSetId: single.activeSetId,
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

async function deserializeSingleCharacter(
  raw: {
    id: string;
    name: string;
    frameWidth: number;
    frameHeight: number;
    atlasDataUrl: string;
    columns: number;
    clips: SerializedShowcaseBundle['clips'];
    mapping: AnimationMapping;
    sets?: AnimationSet[];
    activeSetId?: string;
  },
  fallbackAtlasDataUrl: string
): Promise<CharacterSlot> {
  const atlasUrl = raw.atlasDataUrl || fallbackAtlasDataUrl;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode sprite atlas from showcase bundle.'));
    el.src = atlasUrl;
  });

  const frameCache = new Map<number, HTMLCanvasElement>();

  function getFrameCanvas(index: number): HTMLCanvasElement {
    const existing = frameCache.get(index);
    if (existing) return existing;

    const col = index % raw.columns;
    const row = Math.floor(index / raw.columns);
    const c = document.createElement('canvas');
    c.width = raw.frameWidth;
    c.height = raw.frameHeight;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      img,
      col * raw.frameWidth,
      row * raw.frameHeight,
      raw.frameWidth,
      raw.frameHeight,
      0,
      0,
      raw.frameWidth,
      raw.frameHeight
    );
    frameCache.set(index, c);
    return c;
  }

  const seenClipIds = new Set<string>();
  const clips: AnimationClip[] = raw.clips.map((clip, idx) => {
    const frames: SpriteFrame[] = clip.frames.map((f) => ({
      canvas: getFrameCanvas(f.index),
      width: raw.frameWidth,
      height: raw.frameHeight,
      duration: f.duration,
    }));
    let uniqueId = clip.id;
    if (!uniqueId || seenClipIds.has(uniqueId)) {
      uniqueId = `${clip.id || 'clip'}-u${idx}-${Math.random().toString(36).slice(2, 5)}`;
    }
    seenClipIds.add(uniqueId);
    return {
      id: uniqueId,
      name: clip.name,
      ...(clip.activeFrames
        ? { activeFrames: Math.min(frames.length, Math.max(1, clip.activeFrames)) }
        : {}),
      loopDirection: clip.loopDirection,
      frames,
    };
  });

  const fallbackSets: AnimationSet[] = [
    { id: 'set-default', name: 'Default', mapping: raw.mapping as AnimationMapping },
  ];
  const rawSets = raw.sets && raw.sets.length > 0 ? raw.sets : fallbackSets;
  const seenSetIds = new Set<string>();
  const sets = rawSets.map((s, idx) => {
    let sid = s.id;
    if (!sid || seenSetIds.has(sid)) {
      sid = `${s.id || 'set'}-u${idx}`;
    }
    seenSetIds.add(sid);
    return sid === s.id ? s : { ...s, id: sid };
  });
  const activeSetId =
    raw.activeSetId && sets.some((s) => s.id === raw.activeSetId) ? raw.activeSetId : sets[0].id;

  return {
    id: raw.id,
    name: raw.name,
    asset: {
      name: raw.name,
      sourceType: 'showcase',
      frameWidth: raw.frameWidth,
      frameHeight: raw.frameHeight,
      clips,
    },
    sets,
    activeSetId,
  };
}

export async function deserializeShowcaseBundle(bundle: SerializedShowcaseBundle): Promise<{
  projectName: string;
  characters: CharacterSlot[];
  activeCharacterId: string;
  asset: CharacterAsset;
  sets: AnimationSet[];
  activeSetId: string;
  settings: Partial<ViewerSettings>;
}> {
  let characters: CharacterSlot[];

  if (bundle.characters && bundle.characters.length > 0) {
    const seenCharIds = new Set<string>();
    const normalizedRaw = bundle.characters.map((ch, idx) => {
      let cid = ch.id;
      if (!cid || seenCharIds.has(cid)) {
        cid = `char-u${idx}-${Math.random().toString(36).slice(2, 5)}`;
      }
      seenCharIds.add(cid);
      return cid === ch.id ? ch : { ...ch, id: cid };
    });
    characters = await Promise.all(
      normalizedRaw.map((ch) => deserializeSingleCharacter(ch, bundle.atlasDataUrl))
    );
  } else {
    const single = await deserializeSingleCharacter(
      {
        id: 'char-default',
        name: bundle.name,
        frameWidth: bundle.frameWidth,
        frameHeight: bundle.frameHeight,
        atlasDataUrl: bundle.atlasDataUrl,
        columns: bundle.columns,
        clips: bundle.clips,
        mapping: bundle.mapping,
        sets: bundle.sets,
        activeSetId: bundle.activeSetId,
      },
      bundle.atlasDataUrl
    );
    characters = [single];
  }

  const activeChar =
    (bundle.activeCharacterId && characters.find((c) => c.id === bundle.activeCharacterId)) ||
    characters[0];

  return {
    projectName: bundle.name || activeChar.name,
    characters,
    activeCharacterId: activeChar.id,
    asset: activeChar.asset,
    sets: activeChar.sets,
    activeSetId: activeChar.activeSetId,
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
