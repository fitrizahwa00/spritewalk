import type {
  AnimationClip,
  AnimationMapping,
  AnimationSet,
  MappingSlotKey,
  ViewMode,
} from '../types';

const IDLE_SLOTS: MappingSlotKey[] = ['idle', 'idleDown', 'idleUp', 'idleLeft', 'idleRight'];
const WALK_SLOTS: MappingSlotKey[] = [
  'walk',
  'walkDown',
  'walkUp',
  'walkLeft',
  'walkRight',
  'run',
  'runDown',
  'runUp',
  'runLeft',
  'runRight',
];

export const DEFAULT_IDLE_FRAMES = 2;
export const DEFAULT_WALK_FRAMES = 4;
export const MAX_WALK_FRAMES = 8;
export const DEFAULT_IDLE_DURATION_MS = 1000;
export const DEFAULT_WALK_DURATION_MS = 180;

const ACTION_TOKENS = {
  idle: new Set(['idle', 'stand', 'standing', 'breath', 'breathing', 'rest', 'diam']),
  walk: new Set(['walk', 'walking', 'walkcycle', 'move', 'moving', 'stride', 'jalan']),
  run: new Set(['run', 'running', 'sprint', 'sprinting', 'dash', 'lari']),
  jump: new Set(['jump', 'jumping', 'hop', 'leap', 'lompat']),
  fall: new Set(['fall', 'falling', 'land', 'landing', 'jatuh']),
};

const DIR_TOKENS = {
  down: new Set(['down', 'front', 'south', 'depan', 'bawah']),
  up: new Set(['up', 'back', 'north', 'belakang', 'atas']),
  left: new Set(['left', 'west', 'kiri']),
  right: new Set(['right', 'east', 'side', 'kanan', 'samping']),
};

const GROUP_SYNONYMS: Record<string, string[]> = {
  healthy: ['healthy', 'sehat', 'normal', 'fine', 'good', 'alive', 'full'],
  sehat: ['healthy', 'sehat', 'normal', 'fine', 'good'],
  normal: ['normal', 'healthy', 'sehat', 'base', 'default'],
  sick: ['sick', 'sakit', 'ill', 'unwell', 'poison', 'poisoned', 'weak', 'tired', 'hurt', 'injured'],
  sakit: ['sick', 'sakit', 'ill', 'unwell', 'weak', 'hurt', 'injured'],
  injured: ['injured', 'hurt', 'wounded', 'damaged', 'sick', 'sakit'],
};

const ALL_DIR_TOKENS = new Set([
  ...DIR_TOKENS.down,
  ...DIR_TOKENS.up,
  ...DIR_TOKENS.left,
  ...DIR_TOKENS.right,
]);

const ALL_ACTION_TOKENS = new Set([
  ...ACTION_TOKENS.idle,
  ...ACTION_TOKENS.walk,
  ...ACTION_TOKENS.run,
  ...ACTION_TOKENS.jump,
  ...ACTION_TOKENS.fall,
]);

const IGNORED_GROUP_TOKENS = new Set([
  'default',
  'set',
  'copy',
  'anim',
  'animation',
  'cycle',
  'loop',
  'sprite',
  'char',
  'character',
  'player',
  'hero',
  'npc',
  'flipped',
  'flip',
  'tag',
  'frame',
  'frames',
  'row',
  'sheet',
  'spritesheet',
  'aseprite',
]);

export function tokenizeTag(name: string): string[] {
  return name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[\s_\-./()[\]]+/)
    .map((t) => t.replace(/^\d+|\d+$/g, ''))
    .filter(Boolean);
}

export function extractSemanticGroupTokens(name: string): string[] {
  return tokenizeTag(name).filter(
    (t) =>
      t.length >= 2 &&
      !ALL_ACTION_TOKENS.has(t) &&
      !ALL_DIR_TOKENS.has(t) &&
      !IGNORED_GROUP_TOKENS.has(t)
  );
}

export function expandHintTokens(tokens: string[]): Set<string> {
  const out = new Set<string>();
  for (const tok of tokens) {
    out.add(tok);
    const syns = GROUP_SYNONYMS[tok];
    if (syns) {
      for (const s of syns) out.add(s);
    }
  }
  return out;
}

interface ParsedTag {
  clip: AnimationClip;
  tokens: string[];
  tokenSet: Set<string>;
}

function hasAny(set: Set<string>, dict: Set<string>): boolean {
  for (const t of set) {
    if (dict.has(t)) return true;
  }
  return false;
}

function findBestMatch(
  parsed: ParsedTag[],
  actionKey: keyof typeof ACTION_TOKENS | null,
  dirKey: keyof typeof DIR_TOKENS | null
): string | null {
  let best: { id: string; score: number } | null = null;

  for (const item of parsed) {
    const hasAction = actionKey ? hasAny(item.tokenSet, ACTION_TOKENS[actionKey]) : false;
    const hasDir = dirKey ? hasAny(item.tokenSet, DIR_TOKENS[dirKey]) : false;

    if (actionKey && dirKey) {
      if (!hasAction || !hasDir) continue;
    } else if (actionKey && !dirKey) {
      if (!hasAction) continue;
    } else if (!actionKey && dirKey) {
      // Direction-only fallback (e.g. tag literally named "down", "up", "left", "right", "side")
      if (!hasDir || hasAny(item.tokenSet, ALL_ACTION_TOKENS)) continue;
    } else {
      continue;
    }

    // Score: prefer cleaner, shorter tags (e.g., "idle_down" beats "extra_idle_down")
    let score = 100 - item.tokens.length * 8;
    if (!dirKey && !hasAny(item.tokenSet, ALL_DIR_TOKENS)) {
      // For generic idle/walk/run slots, strongly prefer tags without a direction suffix
      score += 40;
    }
    if (dirKey === 'right' && item.tokenSet.has('right')) {
      // Prefer explicit "right" slightly over generic "side" if both exist
      score += 6;
    }
    if (best === null || score > best.score) {
      best = { id: item.clip.id, score };
    }
  }

  return best?.id ?? null;
}

export function getDefaultSlotFrameLimit(
  slotKey: MappingSlotKey,
  clipTotalFrames: number
): number | undefined {
  if (IDLE_SLOTS.includes(slotKey)) {
    return clipTotalFrames > DEFAULT_IDLE_FRAMES ? DEFAULT_IDLE_FRAMES : undefined;
  }
  if (WALK_SLOTS.includes(slotKey)) {
    return clipTotalFrames > DEFAULT_WALK_FRAMES ? DEFAULT_WALK_FRAMES : undefined;
  }
  return undefined;
}

export function isWalkOrRunSlot(slotKey: MappingSlotKey): boolean {
  return WALK_SLOTS.includes(slotKey);
}

export function classifyClipKind(clipName: string): 'idle' | 'walk' | 'other' {
  const tokenSet = new Set(tokenizeTag(clipName));
  if (hasAny(tokenSet, ACTION_TOKENS.idle)) return 'idle';
  if (hasAny(tokenSet, ACTION_TOKENS.walk) || hasAny(tokenSet, ACTION_TOKENS.run)) return 'walk';
  return 'other';
}

export function applyDefaultClipActiveFrames(clips: AnimationClip[]): AnimationClip[] {
  return clips.map((clip) => {
    if (clip.activeFrames !== undefined) return clip;
    const kind = classifyClipKind(clip.name);
    if (kind === 'idle' && clip.frames.length > DEFAULT_IDLE_FRAMES) {
      return { ...clip, activeFrames: DEFAULT_IDLE_FRAMES };
    }
    if (kind === 'walk' && clip.frames.length > DEFAULT_WALK_FRAMES) {
      return { ...clip, activeFrames: DEFAULT_WALK_FRAMES };
    }
    return clip;
  });
}

function titleCase(token: string): string {
  return token.charAt(0).toUpperCase() + token.slice(1);
}

function findDirectionlessMatch(
  parsed: ParsedTag[],
  actionKey: keyof typeof ACTION_TOKENS
): string | null {
  let best: { id: string; score: number } | null = null;
  for (const item of parsed) {
    if (!hasAny(item.tokenSet, ACTION_TOKENS[actionKey])) continue;
    if (hasAny(item.tokenSet, ALL_DIR_TOKENS)) continue;
    const score = 100 - item.tokens.length * 8;
    if (best === null || score > best.score) {
      best = { id: item.clip.id, score };
    }
  }
  return best?.id ?? null;
}

export function isMappingPopulated(mapping: AnimationMapping): boolean {
  return Boolean(
    mapping.idle ||
      mapping.idleDown ||
      mapping.idleUp ||
      mapping.idleLeft ||
      mapping.idleRight ||
      mapping.walk ||
      mapping.walkDown ||
      mapping.walkUp ||
      mapping.walkLeft ||
      mapping.walkRight ||
      mapping.run ||
      mapping.runDown ||
      mapping.runUp ||
      mapping.runLeft ||
      mapping.runRight
  );
}

/**
 * Detects whether clips belong to distinct animation groups:
 * - Symmetric: e.g. "healthy_*" + "sick_*" -> ['healthy', 'sick']
 * - Asymmetric: e.g. unprefixed "idle_down" + "sick_idle_down" -> ['sick'] (with unprefixed base)
 */
export function analyzeClipGroups(clips: AnimationClip[]): {
  groupTokens: string[];
  hasUnprefixedBase: boolean;
} {
  const counts = new Map<string, number>();
  const order: string[] = [];

  const movementClips = clips.filter((c) => {
    const ts = new Set(tokenizeTag(c.name));
    return (
      hasAny(ts, ACTION_TOKENS.idle) ||
      hasAny(ts, ACTION_TOKENS.walk) ||
      hasAny(ts, ACTION_TOKENS.run)
    );
  });

  for (const clip of movementClips) {
    const groupCandidates = extractSemanticGroupTokens(clip.name);
    const seenInClip = new Set<string>();
    for (const tok of groupCandidates) {
      if (seenInClip.has(tok)) continue;
      seenInClip.add(tok);
      if (!counts.has(tok)) order.push(tok);
      counts.set(tok, (counts.get(tok) ?? 0) + 1);
    }
  }

  const movementClipCount = movementClips.length;
  // Tokens that appear in >= 2 movement clips and NOT in every single movement clip
  const groupTokens = order.filter((tok) => {
    const count = counts.get(tok) ?? 0;
    return count >= 2 && count < movementClipCount;
  });

  if (groupTokens.length === 0) {
    return { groupTokens: [], hasUnprefixedBase: false };
  }

  const groupSet = new Set(groupTokens);
  const unprefixedCount = movementClips.filter((clip) => {
    const toks = extractSemanticGroupTokens(clip.name);
    return !toks.some((t) => groupSet.has(t));
  }).length;

  return {
    groupTokens,
    hasUnprefixedBase: unprefixedCount >= 2,
  };
}

export function detectClipGroupTokens(clips: AnimationClip[]): string[] {
  const { groupTokens } = analyzeClipGroups(clips);
  return groupTokens.length >= 2 ? groupTokens : [];
}

export function inferAnimationMapping(
  clips: AnimationClip[],
  setNameHint?: string,
  options?: { excludeGroupTokens?: string[] }
): {
  mapping: AnimationMapping;
  suggestedMode: ViewMode;
} {
  const allParsed: ParsedTag[] = clips.map((clip) => {
    const tokens = tokenizeTag(clip.name);
    return { clip, tokens, tokenSet: new Set(tokens) };
  });

  // Strict set filtering: if setNameHint has semantic tokens (e.g., "Healthy" or "Sick")
  // and at least 1 clip matches them (including synonyms like sehat/sakit), ONLY map from
  // those matching clips so clips from another set can NEVER leak in!
  const rawHintTokens = setNameHint ? extractSemanticGroupTokens(setNameHint) : [];
  const expandedHintSet = expandHintTokens(rawHintTokens);

  let parsed = allParsed;
  let matchedByHint = false;

  if (expandedHintSet.size > 0) {
    const strictMatches = allParsed.filter((item) => hasAny(item.tokenSet, expandedHintSet));
    if (strictMatches.length > 0) {
      parsed = strictMatches;
      matchedByHint = true;
    }
  }

  // If no direct hint match, exclude any explicitly excluded group tokens (or detected other groups
  // when mapping a Default/Base/Healthy set against asymmetric groups like "sick_*").
  if (!matchedByHint) {
    const excludeSet = new Set<string>(
      (options?.excludeGroupTokens ?? []).flatMap((t) => Array.from(expandHintTokens([t])))
    );

    if (excludeSet.size === 0) {
      const { groupTokens, hasUnprefixedBase } = analyzeClipGroups(clips);
      if (groupTokens.length >= 1 && hasUnprefixedBase) {
        for (const g of groupTokens) {
          if (!expandedHintSet.has(g)) excludeSet.add(g);
        }
      }
    }

    if (excludeSet.size > 0) {
      const filtered = allParsed.filter((item) => !hasAny(item.tokenSet, excludeSet));
      if (filtered.length > 0) {
        parsed = filtered;
      }
    }
  }

  const clipsById = new Map(clips.map((c) => [c.id, c]));

  const idleDown = findBestMatch(parsed, 'idle', 'down');
  const idleUp = findBestMatch(parsed, 'idle', 'up');
  const idleLeft = findBestMatch(parsed, 'idle', 'left');
  const idleRight = findBestMatch(parsed, 'idle', 'right');
  const idleDirectionless = findDirectionlessMatch(parsed, 'idle');

  const walkDown =
    findBestMatch(parsed, 'walk', 'down') ?? findBestMatch(parsed, null, 'down');
  const walkUp =
    findBestMatch(parsed, 'walk', 'up') ?? findBestMatch(parsed, null, 'up');
  const walkLeft =
    findBestMatch(parsed, 'walk', 'left') ?? findBestMatch(parsed, null, 'left');
  const walkRight =
    findBestMatch(parsed, 'walk', 'right') ?? findBestMatch(parsed, null, 'right');
  const walkDirectionless = findDirectionlessMatch(parsed, 'walk');

  const runDown = findBestMatch(parsed, 'run', 'down');
  const runUp = findBestMatch(parsed, 'run', 'up');
  const runLeft = findBestMatch(parsed, 'run', 'left');
  const runRight = findBestMatch(parsed, 'run', 'right');
  const runDirectionless = findDirectionlessMatch(parsed, 'run');

  const jump = findBestMatch(parsed, 'jump', null);
  const fall = findBestMatch(parsed, 'fall', null);

  const hasVerticalDirs = Boolean(walkDown || walkUp || idleDown || idleUp);
  const suggestedMode: ViewMode = hasVerticalDirs ? 'topdown' : 'sidescroller';

  // In Top-Down mode, only populate Fallback (idle / walk / run) if a genuine directionless clip
  // exists (or if NO directional clips exist at all). This prevents hidden duplicate references in
  // Fallback from going stale when the user edits Down/Up/Right/Left!
  const hasDirIdle = Boolean(idleDown || idleUp || idleLeft || idleRight);
  const hasDirWalk = Boolean(walkDown || walkUp || walkLeft || walkRight);
  const hasDirRun = Boolean(runDown || runUp || runLeft || runRight);

  const idleGeneric =
    suggestedMode === 'topdown' && hasDirIdle
      ? idleDirectionless
      : (idleDirectionless ??
        findBestMatch(parsed, 'idle', null) ??
        idleDown ??
        idleRight ??
        idleLeft ??
        parsed[0]?.clip.id ??
        null);

  const walkGeneric =
    suggestedMode === 'topdown' && hasDirWalk
      ? walkDirectionless
      : (walkDirectionless ??
        findBestMatch(parsed, 'walk', null) ??
        walkRight ??
        walkDown ??
        walkLeft ??
        (parsed.length > 1 ? parsed[1].clip.id : parsed[0]?.clip.id ?? null));

  const runGeneric =
    suggestedMode === 'topdown' && hasDirRun
      ? runDirectionless
      : (runDirectionless ?? findBestMatch(parsed, 'run', null));

  // In Side-Scroller mode, avoid shadowing the primary Idle/Walk slots with single-sided
  // directional overrides unless BOTH left and right distinct clips exist.
  const keepSideDirIdle = suggestedMode === 'topdown' || Boolean(idleLeft && idleRight);
  const keepSideDirWalk = suggestedMode === 'topdown' || Boolean(walkLeft && walkRight);
  const keepSideDirRun = suggestedMode === 'topdown' || Boolean(runLeft && runRight);

  const baseMapping: AnimationMapping = {
    idle: idleGeneric,
    idleDown,
    idleUp,
    idleLeft: keepSideDirIdle ? idleLeft : null,
    idleRight: keepSideDirIdle ? idleRight : null,
    walk: walkGeneric,
    walkDown,
    walkUp,
    walkLeft: keepSideDirWalk ? walkLeft : null,
    walkRight: keepSideDirWalk ? walkRight : null,
    run: runGeneric,
    runDown,
    runUp,
    runLeft: keepSideDirRun ? runLeft : null,
    runRight: keepSideDirRun ? runRight : null,
    jump,
    fall,
    flipSlots: {},
    slotFrameLimit: {},
    groupDurationMs: {
      idle: DEFAULT_IDLE_DURATION_MS,
      walk: DEFAULT_WALK_DURATION_MS,
    },
    autoFlipHorizontal: true,
    defaultFacing: walkLeft && !walkRight && !walkGeneric ? 'left' : 'right',
    actions: [], // Extra actions empty by default
  };

  // Apply default frame limits when clip itself isn't already trimmed to that default:
  // Idle = 2 frames, Walk/Run = 4 frames (editable up to 8)
  const slotFrameLimit: Partial<Record<MappingSlotKey, number>> = {};
  const allSlots: MappingSlotKey[] = [...IDLE_SLOTS, ...WALK_SLOTS];
  for (const slot of allSlots) {
    const cid = baseMapping[slot];
    if (!cid) continue;
    const clip = clipsById.get(cid);
    if (!clip) continue;
    const clipEffective = clip.activeFrames ?? clip.frames.length;
    const defLimit = getDefaultSlotFrameLimit(slot, clip.frames.length);
    if (defLimit !== undefined && defLimit !== clipEffective) {
      slotFrameLimit[slot] = defLimit;
    }
  }
  baseMapping.slotFrameLimit = slotFrameLimit;

  return {
    suggestedMode,
    mapping: baseMapping,
  };
}

let setSeqCounter = 0;
export function nextAnimationSetId(slug = 'set'): string {
  setSeqCounter += 1;
  return `set-${Date.now()}-${setSeqCounter}-${Math.random().toString(36).slice(2, 5)}-${slug}`;
}

/**
 * Automatically builds 1 set ("Default") or multiple isolated sets (e.g. "Healthy", "Sick")
 * whenever clips have distinct prefix/group names (symmetric OR asymmetric).
 */
export function inferAnimationSets(clips: AnimationClip[]): {
  sets: AnimationSet[];
  suggestedMode: ViewMode;
} {
  const { groupTokens, hasUnprefixedBase } = analyzeClipGroups(clips);

  if (groupTokens.length >= 2 || (groupTokens.length === 1 && hasUnprefixedBase)) {
    let anyTopDown = false;
    const sets: AnimationSet[] = [];

    if (hasUnprefixedBase) {
      const baseInferred = inferAnimationMapping(clips, undefined, {
        excludeGroupTokens: groupTokens,
      });
      if (baseInferred.suggestedMode === 'topdown') anyTopDown = true;
      sets.push({
        id: nextAnimationSetId('default'),
        name: 'Default',
        mapping: baseInferred.mapping,
      });
    }

    for (const groupToken of groupTokens) {
      const inferred = inferAnimationMapping(clips, groupToken);
      if (inferred.suggestedMode === 'topdown') anyTopDown = true;
      sets.push({
        id: nextAnimationSetId(groupToken),
        name: titleCase(groupToken),
        mapping: inferred.mapping,
      });
    }

    return {
      sets,
      suggestedMode: anyTopDown ? 'topdown' : 'sidescroller',
    };
  }

  const inferred = inferAnimationMapping(clips);
  return {
    sets: [
      {
        id: nextAnimationSetId('default'),
        name: 'Default',
        mapping: inferred.mapping,
      },
    ],
    suggestedMode: inferred.suggestedMode,
  };
}
