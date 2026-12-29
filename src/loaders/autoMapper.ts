import type { AnimationClip, AnimationMapping, CustomActionBinding, ViewMode } from '../types';

function matchClip(clips: AnimationClip[], patterns: RegExp[]): string | null {
  for (const regex of patterns) {
    const found = clips.find((c) => regex.test(c.name.toLowerCase()));
    if (found) return found.id;
  }
  return null;
}

const ACTION_KEYS = ['J', 'K', 'L', 'E', 'Q', '1', '2', '3'];

export function inferAnimationMapping(clips: AnimationClip[]): {
  mapping: AnimationMapping;
  suggestedMode: ViewMode;
} {
  const idleDown = matchClip(clips, [
    /\bidle[\s_-]*(down|front|south|s)\b/,
    /\b(down|front|south)[\s_-]*idle\b/,
  ]);
  const idleUp = matchClip(clips, [
    /\bidle[\s_-]*(up|back|north|n)\b/,
    /\b(up|back|north)[\s_-]*idle\b/,
  ]);
  const idleLeft = matchClip(clips, [
    /\bidle[\s_-]*(left|west|w)\b/,
    /\b(left|west)[\s_-]*idle\b/,
  ]);
  const idleRight = matchClip(clips, [
    /\bidle[\s_-]*(right|east|e|side)\b/,
    /\b(right|east|side)[\s_-]*idle\b/,
  ]);
  const idleGeneric =
    matchClip(clips, [/^idle$/, /\bidle\b/, /\bstand\b/, /\bbreath\b/]) ??
    idleDown ??
    idleRight ??
    idleLeft ??
    clips[0]?.id ??
    null;

  const walkDown = matchClip(clips, [
    /\b(walk|move)[\s_-]*(down|front|south|s)\b/,
    /\b(down|front|south)[\s_-]*(walk|move)\b/,
  ]);
  const walkUp = matchClip(clips, [
    /\b(walk|move)[\s_-]*(up|back|north|n)\b/,
    /\b(up|back|north)[\s_-]*(walk|move)\b/,
  ]);
  const walkLeft = matchClip(clips, [
    /\b(walk|move)[\s_-]*(left|west|w)\b/,
    /\b(left|west)[\s_-]*(walk|move)\b/,
  ]);
  const walkRight = matchClip(clips, [
    /\b(walk|move)[\s_-]*(right|east|e|side)\b/,
    /\b(right|east|side)[\s_-]*(walk|move)\b/,
  ]);
  const walkGeneric =
    matchClip(clips, [/^walk$/, /\bwalk\b/, /\bmove\b/, /\bstride\b/]) ??
    walkRight ??
    walkDown ??
    walkLeft ??
    (clips.length > 1 ? clips[1].id : clips[0]?.id ?? null);

  const runDown = matchClip(clips, [/\b(run|sprint|dash)[\s_-]*(down|front|south)\b/]);
  const runUp = matchClip(clips, [/\b(run|sprint|dash)[\s_-]*(up|back|north)\b/]);
  const runLeft = matchClip(clips, [/\b(run|sprint|dash)[\s_-]*(left|west)\b/]);
  const runRight = matchClip(clips, [/\b(run|sprint|dash)[\s_-]*(right|east|side)\b/]);
  const runGeneric = matchClip(clips, [/^run$/, /\brun\b/, /\bsprint\b/]);

  const jump = matchClip(clips, [/\bjump\b/, /\bhop\b/, /\bleap\b/]);
  const fall = matchClip(clips, [/\bfall\b/, /\bland\b/]);

  const assignedIds = new Set(
    [
      idleGeneric,
      idleDown,
      idleUp,
      idleLeft,
      idleRight,
      walkGeneric,
      walkDown,
      walkUp,
      walkLeft,
      walkRight,
      runGeneric,
      runDown,
      runUp,
      runLeft,
      runRight,
      jump,
      fall,
    ].filter((x): x is string => Boolean(x))
  );

  // Any remaining clips (attack, hurt, emote, cast, etc.) become triggerable Action Bindings!
  const actions: CustomActionBinding[] = [];
  let keyIdx = 0;
  for (const clip of clips) {
    if (!assignedIds.has(clip.id) && keyIdx < ACTION_KEYS.length) {
      const lower = clip.name.toLowerCase();
      const isHold = /\b(crouch|duck|guard|block|shield|sit|sleep)\b/.test(lower);
      actions.push({
        id: `action-${clip.id}`,
        label: clip.name,
        clipId: clip.id,
        key: ACTION_KEYS[keyIdx++],
        mode: isHold ? 'hold' : 'oneshot',
      });
    }
  }

  const hasVerticalDirs = Boolean(walkDown || walkUp || idleDown || idleUp);
  const suggestedMode: ViewMode = hasVerticalDirs ? 'topdown' : 'sidescroller';

  // Detect default facing if only left exists
  const defaultFacing: 'right' | 'left' =
    walkLeft && !walkRight && !walkGeneric ? 'left' : 'right';

  return {
    suggestedMode,
    mapping: {
      idle: idleGeneric,
      idleDown,
      idleUp,
      idleLeft,
      idleRight,
      walk: walkGeneric,
      walkDown,
      walkUp,
      walkLeft,
      walkRight,
      run: runGeneric,
      runDown,
      runUp,
      runLeft,
      runRight,
      jump,
      fall,
      autoFlipHorizontal: true,
      defaultFacing,
      actions,
    },
  };
}
