import React, { useEffect, useRef, useState } from 'react';
import type {
  AnimationClip,
  AnimationMapping,
  AnimationSet,
  CharacterAsset,
  CharacterSlot,
  CustomActionBinding,
  Direction4,
  LoopDirection,
  MappingSlotKey,
  StagePreset,
  ViewerSettings,
} from '../types';

export interface StageCanvasProps {
  asset: CharacterAsset;
  mapping: AnimationMapping;
  sets: AnimationSet[];
  activeSetId: string;
  onSelectSet: (setId: string) => void;
  characters?: CharacterSlot[];
  activeCharacterId?: string;
  onSelectCharacter?: (charId: string) => void;
  settings: ViewerSettings;
  previewClipId: string | null;
  onClearPreviewClip: () => void;
  onHudUpdate?: (info: HudTelemetry) => void;
}

const MiniCharThumb: React.FC<{ asset: CharacterAsset }> = ({ asset }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const firstFrame = asset.clips[0]?.frames[0];
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !firstFrame) return;
    canvas.width = firstFrame.width;
    canvas.height = firstFrame.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(firstFrame.canvas, 0, 0);
    }
  }, [firstFrame]);
  if (!firstFrame) return null;
  return <canvas ref={ref} className="stage-char-thumb" />;
};

export interface HudTelemetry {
  activeClipName: string;
  frameIndex: number;
  frameCount: number;
  facing: Direction4;
  stateLabel: string;
  flipped: boolean;
}

function buildFrameSequence(frameCount: number, dir: LoopDirection): number[] {
  if (frameCount <= 1) return [0];
  const forward = Array.from({ length: frameCount }, (_, i) => i);
  if (dir === 'reverse') return [...forward].reverse();
  if (dir === 'pingpong') {
    const back = forward.slice(1, -1).reverse();
    return [...forward, ...back];
  }
  if (dir === 'pingpong_reverse') {
    const rev = [...forward].reverse();
    const fwd = rev.slice(1, -1).reverse();
    return [...rev, ...fwd];
  }
  return forward;
}

function resolveMovementClip(
  clipsById: Map<string, AnimationClip>,
  mapping: AnimationMapping,
  mode: ViewerSettings['mode'],
  facing: Direction4,
  moving: boolean,
  running: boolean,
  inAir: boolean,
  vy: number
): {
  clip: AnimationClip | null;
  flipX: boolean;
  stateLabel: string;
  maxFrames?: number;
  overrideDurationMs?: number;
} {
  const get = (id: string | null | undefined) => (id ? clipsById.get(id) ?? null : null);
  const slotFlip = (slot: MappingSlotKey) => Boolean(mapping.flipSlots?.[slot]);
  const slotLimit = (slot: MappingSlotKey) => mapping.slotFrameLimit?.[slot];
  const idleDur = mapping.groupDurationMs?.idle;
  const walkDur = mapping.groupDurationMs?.walk;
  const runDur = mapping.groupDurationMs?.run;
  const flipForLeft = mapping.defaultFacing === 'right';
  const defaultFlip = (dir: Direction4) =>
    mapping.autoFlipHorizontal
      ? dir === 'left'
        ? flipForLeft
        : dir === 'right'
          ? !flipForLeft
          : false
      : false;

  if (mode === 'sidescroller') {
    const horizFacing: Direction4 = facing === 'left' ? 'left' : 'right';
    const flipX = defaultFlip(horizFacing);

    if (inAir) {
      if (vy > 20 && mapping.fall) {
        const c = get(mapping.fall);
        if (c) return { clip: c, flipX: flipX !== slotFlip('fall'), stateLabel: 'Fall', maxFrames: slotLimit('fall') };
      }
      if (mapping.jump) {
        const c = get(mapping.jump);
        if (c) return { clip: c, flipX: flipX !== slotFlip('jump'), stateLabel: 'Jump', maxFrames: slotLimit('jump') };
      }
    }

    if (moving) {
      if (running) {
        const runSlot: MappingSlotKey = horizFacing === 'left' ? 'runLeft' : 'runRight';
        const dirRun = get(mapping[runSlot]);
        if (dirRun) return { clip: dirRun, flipX: slotFlip(runSlot), stateLabel: 'Run', maxFrames: slotLimit(runSlot), overrideDurationMs: runDur };
        const oppRunSlot: MappingSlotKey = horizFacing === 'left' ? 'runRight' : 'runLeft';
        const oppRun = get(mapping[oppRunSlot]);
        if (oppRun && mapping.autoFlipHorizontal) {
          return { clip: oppRun, flipX: !slotFlip(oppRunSlot), stateLabel: 'Run', maxFrames: slotLimit(oppRunSlot), overrideDurationMs: runDur };
        }
        const genRun = get(mapping.run);
        if (genRun) return { clip: genRun, flipX: flipX !== slotFlip('run'), stateLabel: 'Run', maxFrames: slotLimit('run'), overrideDurationMs: runDur };
      }
      const walkSlot: MappingSlotKey = horizFacing === 'left' ? 'walkLeft' : 'walkRight';
      const dirWalk = get(mapping[walkSlot]);
      if (dirWalk) return { clip: dirWalk, flipX: slotFlip(walkSlot), stateLabel: running ? 'Run' : 'Walk', maxFrames: slotLimit(walkSlot), overrideDurationMs: walkDur };
      const oppWalkSlot: MappingSlotKey = horizFacing === 'left' ? 'walkRight' : 'walkLeft';
      const oppWalk = get(mapping[oppWalkSlot]);
      if (oppWalk && mapping.autoFlipHorizontal) {
        return { clip: oppWalk, flipX: !slotFlip(oppWalkSlot), stateLabel: running ? 'Run' : 'Walk', maxFrames: slotLimit(oppWalkSlot), overrideDurationMs: walkDur };
      }
      const genWalk = get(mapping.walk);
      if (genWalk) return { clip: genWalk, flipX: flipX !== slotFlip('walk'), stateLabel: running ? 'Run' : 'Walk', maxFrames: slotLimit('walk'), overrideDurationMs: walkDur };
    }

    const idleSlot: MappingSlotKey = horizFacing === 'left' ? 'idleLeft' : 'idleRight';
    const dirIdle = get(mapping[idleSlot]);
    if (dirIdle) return { clip: dirIdle, flipX: slotFlip(idleSlot), stateLabel: 'Idle', maxFrames: slotLimit(idleSlot), overrideDurationMs: idleDur };
    const oppIdleSlot: MappingSlotKey = horizFacing === 'left' ? 'idleRight' : 'idleLeft';
    const oppIdle = get(mapping[oppIdleSlot]);
    if (oppIdle && mapping.autoFlipHorizontal) {
      return { clip: oppIdle, flipX: !slotFlip(oppIdleSlot), stateLabel: 'Idle', maxFrames: slotLimit(oppIdleSlot), overrideDurationMs: idleDur };
    }
    const genIdle = get(mapping.idle);
    if (genIdle) {
      return { clip: genIdle, flipX: flipX !== slotFlip('idle'), stateLabel: 'Idle', maxFrames: slotLimit('idle'), overrideDurationMs: idleDur };
    }
    // Set-scoped fallback for Side-Scroller: stay strictly inside THIS set
    const sideFallback: MappingSlotKey[] = ['idleDown', 'walk', 'walkRight', 'walkLeft', 'walkDown', 'run'];
    for (const s of sideFallback) {
      const c = get(mapping[s]);
      if (c) {
        return {
          clip: c,
          flipX: flipX !== slotFlip(s),
          stateLabel: moving ? (running ? 'Run' : 'Walk') : 'Idle',
          maxFrames: slotLimit(s),
          overrideDurationMs: s.startsWith('idle') ? idleDur : s.startsWith('run') ? runDur : walkDur,
        };
      }
    }
    return { clip: null, flipX: false, stateLabel: 'Idle' };
  }

  // Top-Down mode
  if (moving) {
    if (running) {
      const runSlot: MappingSlotKey =
        facing === 'down'
          ? 'runDown'
          : facing === 'up'
            ? 'runUp'
            : facing === 'left'
              ? 'runLeft'
              : 'runRight';
      const exactRun = get(mapping[runSlot]);
      if (exactRun) return { clip: exactRun, flipX: slotFlip(runSlot), stateLabel: 'Run', maxFrames: slotLimit(runSlot), overrideDurationMs: runDur };

      if (facing === 'left' && mapping.autoFlipHorizontal && get(mapping.runRight)) {
        return { clip: get(mapping.runRight), flipX: !slotFlip('runRight'), stateLabel: 'Run', maxFrames: slotLimit('runRight'), overrideDurationMs: runDur };
      }
      if (facing === 'right' && mapping.autoFlipHorizontal && get(mapping.runLeft)) {
        return { clip: get(mapping.runLeft), flipX: !slotFlip('runLeft'), stateLabel: 'Run', maxFrames: slotLimit('runLeft'), overrideDurationMs: runDur };
      }
      if (get(mapping.run)) {
        return {
          clip: get(mapping.run),
          flipX: defaultFlip(facing) !== slotFlip('run'),
          stateLabel: 'Run',
          maxFrames: slotLimit('run'),
          overrideDurationMs: runDur,
        };
      }
    }

    const walkSlot: MappingSlotKey =
      facing === 'down'
        ? 'walkDown'
        : facing === 'up'
          ? 'walkUp'
          : facing === 'left'
            ? 'walkLeft'
            : 'walkRight';
    const exactWalk = get(mapping[walkSlot]);
    if (exactWalk) return { clip: exactWalk, flipX: slotFlip(walkSlot), stateLabel: running ? 'Run' : 'Walk', maxFrames: slotLimit(walkSlot), overrideDurationMs: walkDur };

    if (facing === 'left' && mapping.autoFlipHorizontal && get(mapping.walkRight)) {
      return { clip: get(mapping.walkRight), flipX: !slotFlip('walkRight'), stateLabel: running ? 'Run' : 'Walk', maxFrames: slotLimit('walkRight'), overrideDurationMs: walkDur };
    }
    if (facing === 'right' && mapping.autoFlipHorizontal && get(mapping.walkLeft)) {
      return { clip: get(mapping.walkLeft), flipX: !slotFlip('walkLeft'), stateLabel: running ? 'Run' : 'Walk', maxFrames: slotLimit('walkLeft'), overrideDurationMs: walkDur };
    }

    const genWalkSlot: MappingSlotKey | null = get(mapping.walk)
      ? 'walk'
      : get(mapping.walkDown)
        ? 'walkDown'
        : get(mapping.walkRight)
          ? 'walkRight'
          : get(mapping.walkLeft)
            ? 'walkLeft'
            : get(mapping.walkUp)
              ? 'walkUp'
              : null;
    if (genWalkSlot) {
      const genWalk = get(mapping[genWalkSlot]);
      if (genWalk) {
        return {
          clip: genWalk,
          flipX: defaultFlip(facing) !== slotFlip(genWalkSlot),
          stateLabel: running ? 'Run' : 'Walk',
          maxFrames: slotLimit(genWalkSlot),
          overrideDurationMs: walkDur,
        };
      }
    }
  }

  // Idle (Top-Down)
  const idleSlot: MappingSlotKey =
    facing === 'down'
      ? 'idleDown'
      : facing === 'up'
        ? 'idleUp'
        : facing === 'left'
          ? 'idleLeft'
          : 'idleRight';
  const exactIdle = get(mapping[idleSlot]);
  if (exactIdle) return { clip: exactIdle, flipX: slotFlip(idleSlot), stateLabel: 'Idle', maxFrames: slotLimit(idleSlot), overrideDurationMs: idleDur };

  if (facing === 'left' && mapping.autoFlipHorizontal && get(mapping.idleRight)) {
    return { clip: get(mapping.idleRight), flipX: !slotFlip('idleRight'), stateLabel: 'Idle', maxFrames: slotLimit('idleRight'), overrideDurationMs: idleDur };
  }
  if (facing === 'right' && mapping.autoFlipHorizontal && get(mapping.idleLeft)) {
    return { clip: get(mapping.idleLeft), flipX: !slotFlip('idleLeft'), stateLabel: 'Idle', maxFrames: slotLimit('idleLeft'), overrideDurationMs: idleDur };
  }

  // Set-scoped fallback: ONLY fall back to clips mapped inside THIS set — NEVER another set!
  const idleFallbackOrder: MappingSlotKey[] = [
    'idle',
    'idleDown',
    'idleRight',
    'idleLeft',
    'idleUp',
  ];
  for (const s of idleFallbackOrder) {
    const c = get(mapping[s]);
    if (c) {
      return {
        clip: c,
        flipX: defaultFlip(facing) !== slotFlip(s),
        stateLabel: 'Idle',
        maxFrames: slotLimit(s),
        overrideDurationMs: idleDur,
      };
    }
  }

  // If this set has Walk/Run mapped but no Idle yet, stay inside this set rather than leaking another set
  const crossFallbackOrder: MappingSlotKey[] = [
    'walkDown',
    'walkRight',
    'walkLeft',
    'walkUp',
    'walk',
    'runDown',
    'runRight',
    'runLeft',
    'runUp',
    'run',
  ];
  for (const s of crossFallbackOrder) {
    const c = get(mapping[s]);
    if (c) {
      return {
        clip: c,
        flipX: defaultFlip(facing) !== slotFlip(s),
        stateLabel: moving ? (running ? 'Run' : 'Walk') : 'Idle',
        maxFrames: slotLimit(s),
        overrideDurationMs: s.startsWith('run') ? runDur : walkDur,
      };
    }
  }

  return { clip: null, flipX: false, stateLabel: 'Idle' };
}

function drawStageBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  worldX: number,
  worldY: number,
  zoom: number,
  mode: ViewerSettings['mode'],
  stage: StagePreset,
  groundScreenY: number
) {
  const tile = Math.max(16, 16 * zoom);

  if (stage === 'solid-dark') {
    ctx.fillStyle = '#0a0a0b';
    ctx.fillRect(0, 0, width, height);
    if (mode === 'sidescroller') {
      ctx.fillStyle = '#121215';
      ctx.fillRect(0, groundScreenY, width, height - groundScreenY);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(0, groundScreenY, width, 1);
    }
    return;
  }

  if (stage === 'solid-light') {
    ctx.fillStyle = '#f8f8f9';
    ctx.fillRect(0, 0, width, height);
    if (mode === 'sidescroller') {
      ctx.fillStyle = '#efeff1';
      ctx.fillRect(0, groundScreenY, width, height - groundScreenY);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
      ctx.fillRect(0, groundScreenY, width, 1);
    }
    return;
  }

  if (stage === 'chroma-green') {
    ctx.fillStyle = '#00e65b';
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (stage === 'grid-dark' || stage === 'grid-light') {
    const isDark = stage === 'grid-dark';
    ctx.fillStyle = isDark ? '#0b0b0d' : '#fafafa';
    ctx.fillRect(0, 0, width, height);

    const minor = Math.max(24, 16 * zoom);
    const ox = (((-worldX * zoom) % minor) + minor) % minor;
    const oy = mode === 'topdown' ? (((-worldY * zoom) % minor) + minor) % minor : 0;

    // Subtle hairline grid
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.045)' : 'rgba(0, 0, 0, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = ox; x < width; x += minor) {
      const rx = Math.round(x) + 0.5;
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx, height);
    }
    for (let y = oy; y < height; y += minor) {
      const ry = Math.round(y) + 0.5;
      ctx.moveTo(0, ry);
      ctx.lineTo(width, ry);
    }
    ctx.stroke();

    // Subtle dot intersections for crisp studio feel
    ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.14)';
    for (let x = ox; x < width; x += minor) {
      for (let y = oy; y < height; y += minor) {
        ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
      }
    }

    if (mode === 'sidescroller') {
      ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.03)';
      ctx.fillRect(0, groundScreenY, width, height - groundScreenY);
      ctx.fillStyle = isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(0, 0, 0, 0.2)';
      ctx.fillRect(0, groundScreenY, width, 1);
    }
    return;
  }

  // Pixel Meadow or Pixel Dungeon
  const isMeadow = stage === 'meadow';

  if (mode === 'sidescroller') {
    // Sky backdrop
    const grad = ctx.createLinearGradient(0, 0, 0, groundScreenY);
    if (isMeadow) {
      grad.addColorStop(0, '#1e293b');
      grad.addColorStop(0.55, '#334155');
      grad.addColorStop(1, '#475569');
    } else {
      grad.addColorStop(0, '#0f1018');
      grad.addColorStop(1, '#1f1d2e');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, groundScreenY);

    // Distant subtle parallax pixel hills / pillars
    const paraSpan = 160;
    const px = (((-worldX * zoom * 0.25) % paraSpan) + paraSpan) % paraSpan;
    ctx.fillStyle = isMeadow ? 'rgba(30, 58, 72, 0.55)' : 'rgba(12, 11, 20, 0.65)';
    for (let x = px - paraSpan; x < width + paraSpan; x += paraSpan) {
      if (isMeadow) {
        ctx.fillRect(Math.round(x + 20), groundScreenY - 46, 90, 46);
        ctx.fillRect(Math.round(x + 42), groundScreenY - 64, 48, 18);
      } else {
        ctx.fillRect(Math.round(x + 30), groundScreenY - 110, 28, 110);
        ctx.fillRect(Math.round(x + 24), groundScreenY - 118, 40, 10);
      }
    }

    // Ground dirt / stone base
    ctx.fillStyle = isMeadow ? '#3b281c' : '#1e202c';
    ctx.fillRect(0, groundScreenY, width, height - groundScreenY);

    // Scrolling pixel tiles along ground
    const ox = (((-worldX * zoom) % tile) + tile) % tile;
    const capH = Math.max(4, zoom * 3);

    // Top turf / stone cap
    ctx.fillStyle = isMeadow ? '#3d8b40' : '#474c66';
    ctx.fillRect(0, groundScreenY, width, capH);
    ctx.fillStyle = isMeadow ? '#58b354' : '#646b8c';
    ctx.fillRect(0, groundScreenY, width, Math.max(2, zoom));

    // Pixel tile joints & pebbles
    for (let x = ox - tile; x < width + tile; x += tile) {
      const rx = Math.round(x);
      // Grass blades / bevel ticks
      ctx.fillStyle = isMeadow ? '#2b6b2f' : '#35394f';
      ctx.fillRect(rx + Math.round(tile * 0.25), groundScreenY + capH, Math.max(2, zoom * 2), Math.max(2, zoom));
      ctx.fillRect(rx + Math.round(tile * 0.7), groundScreenY + capH, Math.max(2, zoom), Math.max(2, zoom * 2));

      // Subsoil brick / pebble details
      ctx.fillStyle = isMeadow ? '#2d1e15' : '#151721';
      ctx.fillRect(rx + Math.round(tile * 0.15), groundScreenY + capH + Math.round(tile * 0.35), Math.max(3, zoom * 3), Math.max(2, zoom * 2));
      ctx.fillRect(rx + Math.round(tile * 0.6), groundScreenY + capH + Math.round(tile * 0.7), Math.max(3, zoom * 2), Math.max(2, zoom * 2));
    }
    return;
  }

  // Top-Down Meadow or Dungeon
  ctx.fillStyle = isMeadow ? '#376c44' : '#242736';
  ctx.fillRect(0, 0, width, height);

  const startCol = Math.floor((worldX * zoom - width / 2) / tile) - 1;
  const endCol = Math.ceil((worldX * zoom + width / 2) / tile) + 1;
  const startRow = Math.floor((worldY * zoom - height / 2) / tile) - 1;
  const endRow = Math.ceil((worldY * zoom + height / 2) / tile) + 1;

  for (let row = startRow; row <= endRow; row++) {
    for (let col = startCol; col <= endCol; col++) {
      const sx = Math.round(col * tile - worldX * zoom + width / 2);
      const sy = Math.round(row * tile - worldY * zoom + height / 2);
      // Deterministic tile hash
      const hash = Math.abs((col * 73856093) ^ (row * 19349663)) % 23;

      if (isMeadow) {
        if ((col + row) % 2 === 0) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
          ctx.fillRect(sx, sy, tile, tile);
        }
        if (hash === 2 || hash === 9) {
          // Small grass tuft
          ctx.fillStyle = '#4c8e57';
          ctx.fillRect(sx + Math.round(tile * 0.3), sy + Math.round(tile * 0.5), zoom, zoom * 2);
          ctx.fillRect(sx + Math.round(tile * 0.3) + zoom * 2, sy + Math.round(tile * 0.5) + zoom, zoom, zoom);
        } else if (hash === 5) {
          // Tiny wildflower
          ctx.fillStyle = '#fde047';
          ctx.fillRect(sx + Math.round(tile * 0.6), sy + Math.round(tile * 0.4), zoom, zoom);
        } else if (hash === 14) {
          ctx.fillStyle = '#2c5837';
          ctx.fillRect(sx + Math.round(tile * 0.2), sy + Math.round(tile * 0.25), zoom * 2, zoom);
        }
      } else {
        // Dungeon flagstones
        ctx.fillStyle = (col + row) % 2 === 0 ? '#272a3b' : '#222534';
        ctx.fillRect(sx + 1, sy + 1, tile - 2, tile - 2);
        ctx.fillStyle = '#191b26';
        ctx.fillRect(sx, sy, tile, 1);
        ctx.fillRect(sx, sy, 1, tile);
        if (hash === 3) {
          ctx.fillStyle = '#31354a';
          ctx.fillRect(sx + zoom * 2, sy + zoom * 2, zoom * 2, zoom);
        }
      }
    }
  }
}

export const StageCanvas: React.FC<StageCanvasProps> = ({
  asset,
  mapping,
  sets,
  activeSetId,
  onSelectSet,
  characters = [],
  activeCharacterId = '',
  onSelectCharacter,
  settings,
  previewClipId,
  onClearPreviewClip,
  onHudUpdate,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const keysRef = useRef<Set<string>>(new Set());
  const virtualKeysRef = useRef<Set<string>>(new Set());
  const [pressedDisplay, setPressedDisplay] = useState<string[]>([]);

  const stateRef = useRef({
    worldX: 0,
    worldY: 0,
    jumpY: 0,
    vy: 0,
    facing: (settings.mode === 'topdown' ? 'down' : 'right') as Direction4,
    lastAxis: 'y' as 'x' | 'y',
    activeClipId: null as string | null,
    seqIndex: 0,
    frameTimer: 0,
    oneshotAction: null as CustomActionBinding | null,
    holdAction: null as CustomActionBinding | null,
    lastHudTime: 0,
  });

  // Reset facing and animation cleanly when mode, asset, or active set changes
  useEffect(() => {
    stateRef.current.jumpY = 0;
    stateRef.current.vy = 0;
    stateRef.current.oneshotAction = null;
    stateRef.current.holdAction = null;
    stateRef.current.facing = settings.mode === 'topdown' ? 'down' : 'right';
  }, [settings.mode, asset]);

  useEffect(() => {
    stateRef.current.oneshotAction = null;
    stateRef.current.holdAction = null;
    stateRef.current.activeClipId = null;
    stateRef.current.seqIndex = 0;
    stateRef.current.frameTimer = 0;
  }, [activeSetId, activeCharacterId]);

  // Keyboard listeners
  useEffect(() => {
    const syncPressed = () => {
      const combined = new Set([...keysRef.current, ...virtualKeysRef.current]);
      setPressedDisplay(Array.from(combined));
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (
        ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)
      ) {
        e.preventDefault();
        if (previewClipId) {
          onClearPreviewClip();
        }
        if (key === 'a' || key === 'd' || key === 'arrowleft' || key === 'arrowright') {
          stateRef.current.lastAxis = 'x';
        } else if (key === 'w' || key === 's' || key === 'arrowup' || key === 'arrowdown') {
          stateRef.current.lastAxis = 'y';
        }
      }

      // Check custom action bindings
      const matchedAction = mapping.actions.find((act) => act.key.toLowerCase() === key);
      if (matchedAction && !e.repeat) {
        if (previewClipId) onClearPreviewClip();
        if (matchedAction.mode === 'oneshot') {
          stateRef.current.oneshotAction = matchedAction;
          stateRef.current.seqIndex = 0;
          stateRef.current.frameTimer = 0;
        } else {
          stateRef.current.holdAction = matchedAction;
        }
      }

      keysRef.current.add(key);
      syncPressed();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      keysRef.current.delete(key);
      if (
        stateRef.current.holdAction &&
        stateRef.current.holdAction.key.toLowerCase() === key
      ) {
        stateRef.current.holdAction = null;
      }
      syncPressed();
    };

    const onBlur = () => {
      keysRef.current.clear();
      virtualKeysRef.current.clear();
      stateRef.current.holdAction = null;
      syncPressed();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [mapping.actions, previewClipId, onClearPreviewClip]);

  // Main render & physics loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const clipsById = new Map<string, AnimationClip>();
    for (const c of asset.clips) clipsById.set(c.id, c);

    let rafId = 0;
    let lastTime = performance.now();

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const isKeyDown = (...keys: string[]) =>
      keys.some((k) => keysRef.current.has(k) || virtualKeysRef.current.has(k));

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const rect = container.getBoundingClientRect();
      const viewW = rect.width;
      const viewH = rect.height;

      const st = stateRef.current;

      const up = isKeyDown('w', 'arrowup');
      const down = isKeyDown('s', 'arrowdown');
      const left = isKeyDown('a', 'arrowleft');
      const right = isKeyDown('d', 'arrowright');
      const shift = isKeyDown('shift');
      const jumpKey = isKeyDown(' ', 'w', 'arrowup');

      let dx = 0;
      let dy = 0;
      if (left) dx -= 1;
      if (right) dx += 1;
      if (settings.mode === 'topdown') {
        if (up) dy -= 1;
        if (down) dy += 1;
        if (!settings.allowDiagonal && dx !== 0 && dy !== 0) {
          // Strict 4-direction cardinal movement using most recently pressed axis
          if (st.lastAxis === 'y') dx = 0;
          else dy = 0;
        }
      }

      // Freeze movement while doing an action if desired? No, keep responsive unless hold-action
      const isHoldLock = Boolean(st.holdAction);
      const isMoving = !previewClipId && !isHoldLock && (dx !== 0 || dy !== 0);

      if (isMoving) {
        // Cancel oneshot if player moves away? Let oneshot finish smoothly while moving or stay crisp
        const len = Math.hypot(dx, dy) || 1;
        const speed = settings.moveSpeed * (shift ? settings.runMultiplier : 1);
        st.worldX += (dx / len) * speed * dt;
        if (settings.mode === 'topdown') {
          st.worldY += (dy / len) * speed * dt;
        }

        if (settings.mode === 'sidescroller') {
          if (dx < 0) st.facing = 'left';
          else if (dx > 0) st.facing = 'right';
        } else {
          if (Math.abs(dx) > Math.abs(dy)) {
            st.facing = dx < 0 ? 'left' : 'right';
          } else if (dy !== 0) {
            st.facing = dy < 0 ? 'up' : 'down';
          } else if (dx !== 0) {
            st.facing = dx < 0 ? 'left' : 'right';
          }
        }
      }

      // Side-scroller jump physics
      if (settings.mode === 'sidescroller' && settings.enableJump) {
        if (jumpKey && st.jumpY === 0 && !previewClipId) {
          st.vy = -215;
        }
        if (st.jumpY < 0 || st.vy < 0) {
          st.vy += 640 * dt;
          st.jumpY += st.vy * dt;
          if (st.jumpY >= 0) {
            st.jumpY = 0;
            st.vy = 0;
          }
        }
      } else {
        st.jumpY = 0;
        st.vy = 0;
      }

      // Determine active clip + flipX + optional frame limit + group duration override
      let activeClip: AnimationClip | null = null;
      let flipX = false;
      let stateLabel = 'Idle';
      let isOneshot = false;
      let maxFrames: number | undefined;
      let overrideDurationMs: number | undefined;

      if (previewClipId && clipsById.has(previewClipId)) {
        activeClip = clipsById.get(previewClipId)!;
        stateLabel = 'Preview';
      } else if (st.oneshotAction && clipsById.has(st.oneshotAction.clipId)) {
        activeClip = clipsById.get(st.oneshotAction.clipId)!;
        const flipForLeft = mapping.defaultFacing === 'right';
        flipX = mapping.autoFlipHorizontal && (st.facing === 'left' ? flipForLeft : st.facing === 'right' ? !flipForLeft : false);
        stateLabel = st.oneshotAction.label;
        maxFrames = st.oneshotAction.maxFrames;
        isOneshot = true;
      } else if (st.holdAction && clipsById.has(st.holdAction.clipId)) {
        activeClip = clipsById.get(st.holdAction.clipId)!;
        const flipForLeft = mapping.defaultFacing === 'right';
        flipX = mapping.autoFlipHorizontal && (st.facing === 'left' ? flipForLeft : st.facing === 'right' ? !flipForLeft : false);
        stateLabel = st.holdAction.label;
        maxFrames = st.holdAction.maxFrames;
      } else {
        const res = resolveMovementClip(
          clipsById,
          mapping,
          settings.mode,
          st.facing,
          isMoving,
          shift,
          st.jumpY < 0,
          st.vy
        );
        // Never leak asset.clips[0] from another animation set when the active set is unmapped
        activeClip = res.clip;
        flipX = res.flipX;
        stateLabel = res.stateLabel;
        maxFrames = res.maxFrames;
        overrideDurationMs = res.overrideDurationMs;
      }

      // Advance frame timer
      let currentFrameIdx = 0;
      let frameCount = 1;
      if (activeClip && activeClip.frames.length > 0) {
        const clipCap = activeClip.activeFrames
          ? Math.min(activeClip.frames.length, Math.max(1, activeClip.activeFrames))
          : activeClip.frames.length;
        const usableCount =
          maxFrames !== undefined
            ? Math.min(activeClip.frames.length, Math.max(1, maxFrames))
            : clipCap;
        const seq = buildFrameSequence(usableCount, activeClip.loopDirection);
        if (st.activeClipId !== activeClip.id) {
          st.activeClipId = activeClip.id;
          st.seqIndex = 0;
          st.frameTimer = 0;
        }
        if (st.seqIndex >= seq.length) {
          st.seqIndex = 0;
        }

        const frameObj = activeClip.frames[seq[st.seqIndex]];
        const hasDedicatedRun = Boolean(
          mapping.run || mapping.runDown || mapping.runUp || mapping.runLeft || mapping.runRight
        );
        const speedMult =
          settings.animSpeed *
          (shift && isMoving && !hasDedicatedRun && !isOneshot ? settings.runMultiplier * 0.85 : 1);

        const rawDuration =
          overrideDurationMs !== undefined ? overrideDurationMs : frameObj.duration;
        const effectiveDuration = Math.max(16, rawDuration);
        st.frameTimer += dt * 1000 * Math.max(0.1, speedMult);
        if (st.frameTimer >= effectiveDuration) {
          st.frameTimer = st.frameTimer % effectiveDuration;
          st.seqIndex += 1;
          if (st.seqIndex >= seq.length) {
            if (isOneshot) {
              st.oneshotAction = null;
              st.seqIndex = 0;
            } else {
              st.seqIndex = 0;
            }
          }
        }

        currentFrameIdx = seq[Math.min(st.seqIndex, seq.length - 1)];
        frameCount = usableCount;
      }

      // Render stage
      const groundScreenY = Math.round(viewH * 0.68);
      drawStageBackground(
        ctx,
        viewW,
        viewH,
        st.worldX,
        st.worldY,
        settings.zoom,
        settings.mode,
        settings.stage,
        groundScreenY
      );

      // Render character
      if (activeClip && activeClip.frames[currentFrameIdx]) {
        const frame = activeClip.frames[currentFrameIdx];
        const drawW = Math.round(frame.width * settings.zoom);
        const drawH = Math.round(frame.height * settings.zoom);

        const anchorX = Math.round(viewW / 2);
        const anchorBottomY =
          settings.mode === 'sidescroller'
            ? groundScreenY + Math.round(st.jumpY * settings.zoom)
            : Math.round(viewH / 2 + drawH / 2);

        const drawX = Math.round(anchorX - drawW / 2);
        const drawY = Math.round(anchorBottomY - drawH);

        // Ground shadow
        if (settings.showShadow && settings.stage !== 'chroma-green') {
          const shadowY = settings.mode === 'sidescroller' ? groundScreenY : anchorBottomY - Math.round(settings.zoom * 1.5);
          const airScale = Math.max(0.45, 1 + st.jumpY / 110);
          const rx = Math.round(drawW * 0.28 * airScale);
          const ry = Math.max(3, Math.round(settings.zoom * 1.8 * airScale));
          ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
          ctx.beginPath();
          ctx.ellipse(anchorX, shadowY, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.save();
        ctx.imageSmoothingEnabled = false;
        if (flipX) {
          ctx.translate(drawX + drawW, drawY);
          ctx.scale(-1, 1);
          ctx.drawImage(frame.canvas, 0, 0, drawW, drawH);
        } else {
          ctx.drawImage(frame.canvas, drawX, drawY, drawW, drawH);
        }
        ctx.restore();

        // Optional hitbox / frame bounds debug overlay
        if (settings.showHitbox) {
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
          ctx.lineWidth = 1;
          ctx.strokeRect(drawX + 0.5, drawY + 0.5, drawW - 1, drawH - 1);

          // Pivot point at bottom center
          ctx.fillStyle = '#f43f5e';
          ctx.fillRect(anchorX - 3, anchorBottomY - 3, 6, 6);
        }
      }

      // Subtle creator watermark stamped onto canvas (avoids touch D-pad on narrow phone screens)
      if (settings.stage !== 'chroma-green') {
        const isLightBg = settings.stage === 'grid-light' || settings.stage === 'solid-light';
        const watermarkY = viewW <= 520 && settings.showHud ? viewH - 118 : viewH - 18;
        ctx.save();
        ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = isLightBg ? 'rgba(9, 9, 11, 0.38)' : 'rgba(255, 255, 255, 0.38)';
        ctx.fillText('made by pipiyopi', Math.round(viewW / 2), watermarkY);
        ctx.restore();
      }

      // Throttled HUD telemetry update (~15Hz)
      if (onHudUpdate && now - st.lastHudTime > 65) {
        st.lastHudTime = now;
        onHudUpdate({
          activeClipName: activeClip?.name ?? '—',
          frameIndex: currentFrameIdx + 1,
          frameCount,
          facing: st.facing,
          stateLabel,
          flipped: flipX,
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [asset, mapping, activeSetId, activeCharacterId, settings, previewClipId, onHudUpdate]);

  // Helpers for virtual touch / click controls
  const pressVirtual = (key: string) => {
    if (previewClipId) onClearPreviewClip();
    if (key === 'a' || key === 'd') stateRef.current.lastAxis = 'x';
    else if (key === 'w' || key === 's') stateRef.current.lastAxis = 'y';
    virtualKeysRef.current.add(key);
    setPressedDisplay(Array.from(new Set([...keysRef.current, ...virtualKeysRef.current])));
  };

  const releaseVirtual = (key: string) => {
    virtualKeysRef.current.delete(key);
    setPressedDisplay(Array.from(new Set([...keysRef.current, ...virtualKeysRef.current])));
  };

  const triggerAction = (action: CustomActionBinding) => {
    if (previewClipId) onClearPreviewClip();
    if (action.mode === 'oneshot') {
      stateRef.current.oneshotAction = action;
      stateRef.current.seqIndex = 0;
      stateRef.current.frameTimer = 0;
    } else {
      stateRef.current.holdAction =
        stateRef.current.holdAction?.id === action.id ? null : action;
    }
  };

  const isKeyVisualActive = (k: string) =>
    pressedDisplay.includes(k) ||
    (k === 'w' && pressedDisplay.includes('arrowup')) ||
    (k === 'a' && pressedDisplay.includes('arrowleft')) ||
    (k === 's' && pressedDisplay.includes('arrowdown')) ||
    (k === 'd' && pressedDisplay.includes('arrowright'));

  return (
    <div ref={containerRef} className="stage-canvas-wrap">
      <canvas
        ref={canvasRef}
        className="stage-canvas"
        draggable={false}
        onContextMenu={(e) => {
          if (settings.clientMode) e.preventDefault();
        }}
      />

      {/* Floating Character & Animation Set Switchers */}
      {!previewClipId && (characters.length > 1 || sets.length > 1) && (
        <div className="stage-switchers-stack">
          {characters.length > 1 && onSelectCharacter && (
            <div className="stage-set-switcher char-switcher" role="tablist" aria-label="Characters">
              {characters.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  role="tab"
                  aria-selected={ch.id === activeCharacterId}
                  className={`stage-set-pill char-pill ${ch.id === activeCharacterId ? 'active' : ''}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectCharacter(ch.id);
                  }}
                >
                  <MiniCharThumb asset={ch.asset} />
                  <span>{ch.name}</span>
                </button>
              ))}
            </div>
          )}

          {sets.length > 1 && (
            <div className="stage-set-switcher" role="tablist" aria-label="Animation sets">
              {sets.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={s.id === activeSetId}
                  className={`stage-set-pill ${s.id === activeSetId ? 'active' : ''}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectSet(s.id);
                  }}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Unmapped set indicator so users never confuse an empty set with another set */}
      {!previewClipId &&
        !(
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
        ) && (
          <div className="preview-banner">
            <span>
              Set <strong>{sets.find((s) => s.id === activeSetId)?.name ?? 'Current'}</strong> has no
              clips mapped yet — assign clips in Mapping.
            </span>
          </div>
        )}

      {/* Preview override banner */}
      {previewClipId && (
        <div className="preview-banner">
          <span>
            Inspecting clip:{' '}
            <strong>{asset.clips.find((c) => c.id === previewClipId)?.name}</strong>
          </span>
          <button type="button" onClick={onClearPreviewClip} className="preview-banner-btn">
            Back to WASD
          </button>
        </div>
      )}

      {/* On-screen WASD / D-Pad + Action pills */}
      {settings.showHud && (
        <div className="stage-controls-overlay">
          <div
            className="wasd-pad"
            aria-label="Interactive WASD controls"
            onContextMenu={(e) => e.preventDefault()}
          >
            <div className="wasd-row">
              {settings.mode === 'topdown' ? (
                <button
                  type="button"
                  className={`key-cap ${isKeyVisualActive('w') ? 'active' : ''}`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    pressVirtual('w');
                  }}
                  onPointerUp={() => releaseVirtual('w')}
                  onPointerCancel={() => releaseVirtual('w')}
                  onPointerLeave={() => releaseVirtual('w')}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  W
                </button>
              ) : (
                settings.enableJump && (
                  <button
                    type="button"
                    className={`key-cap wide ${isKeyVisualActive(' ') || isKeyVisualActive('w') ? 'active' : ''}`}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      pressVirtual(' ');
                    }}
                    onPointerUp={() => releaseVirtual(' ')}
                    onPointerCancel={() => releaseVirtual(' ')}
                    onPointerLeave={() => releaseVirtual(' ')}
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    JUMP
                  </button>
                )
              )}
            </div>
            <div className="wasd-row">
              <button
                type="button"
                className={`key-cap ${isKeyVisualActive('a') ? 'active' : ''}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  pressVirtual('a');
                }}
                onPointerUp={() => releaseVirtual('a')}
                onPointerCancel={() => releaseVirtual('a')}
                onPointerLeave={() => releaseVirtual('a')}
                onContextMenu={(e) => e.preventDefault()}
              >
                A
              </button>
              {settings.mode === 'topdown' && (
                <button
                  type="button"
                  className={`key-cap ${isKeyVisualActive('s') ? 'active' : ''}`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    pressVirtual('s');
                  }}
                  onPointerUp={() => releaseVirtual('s')}
                  onPointerCancel={() => releaseVirtual('s')}
                  onPointerLeave={() => releaseVirtual('s')}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  S
                </button>
              )}
              <button
                type="button"
                className={`key-cap ${isKeyVisualActive('d') ? 'active' : ''}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  pressVirtual('d');
                }}
                onPointerUp={() => releaseVirtual('d')}
                onPointerCancel={() => releaseVirtual('d')}
                onPointerLeave={() => releaseVirtual('d')}
                onContextMenu={(e) => e.preventDefault()}
              >
                D
              </button>
            </div>
          </div>

          <div className="action-triggers" onContextMenu={(e) => e.preventDefault()}>
            <button
              type="button"
              className={`action-pill ${pressedDisplay.includes('shift') ? 'active' : ''}`}
              onPointerDown={(e) => {
                e.preventDefault();
                pressVirtual('shift');
              }}
              onPointerUp={() => releaseVirtual('shift')}
              onPointerCancel={() => releaseVirtual('shift')}
              onPointerLeave={() => releaseVirtual('shift')}
              onContextMenu={(e) => e.preventDefault()}
            >
              <kbd>Shift</kbd> Sprint
            </button>
            {mapping.actions.map((act) => (
              <button
                key={act.id}
                type="button"
                className={`action-pill ${pressedDisplay.includes(act.key.toLowerCase()) ? 'active' : ''}`}
                onClick={() => triggerAction(act)}
                onContextMenu={(e) => e.preventDefault()}
              >
                <kbd>{act.key.toUpperCase()}</kbd> {act.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
