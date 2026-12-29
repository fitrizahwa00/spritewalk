export type ViewMode = 'topdown' | 'sidescroller';

export type Direction4 = 'down' | 'up' | 'left' | 'right';

export type LoopDirection = 'forward' | 'reverse' | 'pingpong' | 'pingpong_reverse';

export interface SpriteFrame {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  duration: number; // milliseconds (0..10000)
}

export interface AnimationClip {
  id: string;
  name: string;
  frames: SpriteFrame[];
  activeFrames?: number; // non-destructive frame count limit (1..frames.length)
  loopDirection: LoopDirection;
}

export interface CustomActionBinding {
  id: string;
  label: string;
  clipId: string;
  key: string; // e.g., 'J', 'K', 'E', '1'
  mode: 'oneshot' | 'hold';
  maxFrames?: number;
}

export type MappingSlotKey =
  | 'idle'
  | 'idleDown'
  | 'idleUp'
  | 'idleLeft'
  | 'idleRight'
  | 'walk'
  | 'walkDown'
  | 'walkUp'
  | 'walkLeft'
  | 'walkRight'
  | 'run'
  | 'runDown'
  | 'runUp'
  | 'runLeft'
  | 'runRight'
  | 'jump'
  | 'fall';

export interface GroupDurationMs {
  idle?: number;
  walk?: number;
  run?: number;
}

export interface AnimationMapping {
  idle: string | null;
  idleDown: string | null;
  idleUp: string | null;
  idleLeft: string | null;
  idleRight: string | null;
  walk: string | null;
  walkDown: string | null;
  walkUp: string | null;
  walkLeft: string | null;
  walkRight: string | null;
  run: string | null;
  runDown: string | null;
  runUp: string | null;
  runLeft: string | null;
  runRight: string | null;
  jump: string | null;
  fall: string | null;
  flipSlots?: Partial<Record<MappingSlotKey, boolean>>;
  slotFrameLimit?: Partial<Record<MappingSlotKey, number>>;
  groupDurationMs?: GroupDurationMs;
  autoFlipHorizontal: boolean;
  defaultFacing: 'right' | 'left';
  actions: CustomActionBinding[];
}

export interface AnimationSet {
  id: string;
  name: string;
  mapping: AnimationMapping;
}

export type StagePreset =
  | 'meadow'
  | 'dungeon'
  | 'grid-dark'
  | 'grid-light'
  | 'solid-dark'
  | 'solid-light'
  | 'chroma-green';

export interface ViewerSettings {
  mode: ViewMode;
  zoom: number;
  moveSpeed: number;
  runMultiplier: number;
  animSpeed: number;
  stage: StagePreset;
  showShadow: boolean;
  showHitbox: boolean;
  showHud: boolean;
  allowDiagonal: boolean;
  enableJump: boolean;
  clientMode: boolean;
}

export interface CharacterAsset {
  name: string;
  sourceType: 'demo' | 'aseprite' | 'spritesheet' | 'png-sequence' | 'showcase';
  frameWidth: number;
  frameHeight: number;
  clips: AnimationClip[];
  layers?: { name: string; visible: boolean }[];
}

export interface CharacterSlot {
  id: string;
  name: string;
  asset: CharacterAsset;
  sets: AnimationSet[];
  activeSetId: string;
}

export interface SerializedCharacterSlot {
  id: string;
  name: string;
  frameWidth: number;
  frameHeight: number;
  atlasDataUrl: string; // empty string means reuse top-level bundle.atlasDataUrl
  columns: number;
  clips: {
    id: string;
    name: string;
    activeFrames?: number;
    loopDirection: LoopDirection;
    frames: { index: number; duration: number }[];
  }[];
  mapping: AnimationMapping;
  sets: AnimationSet[];
  activeSetId: string;
}

export interface SerializedShowcaseBundle {
  version: 1;
  name: string;
  frameWidth: number;
  frameHeight: number;
  atlasDataUrl: string;
  columns: number;
  clips: {
    id: string;
    name: string;
    activeFrames?: number;
    loopDirection: LoopDirection;
    frames: { index: number; duration: number }[];
  }[];
  mapping: AnimationMapping;
  sets?: AnimationSet[];
  activeSetId?: string;
  characters?: SerializedCharacterSlot[];
  activeCharacterId?: string;
  settings: Partial<ViewerSettings>;
}

export interface SavedLibraryItem {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  frameWidth: number;
  frameHeight: number;
  clipCount: number;
  setCount: number;
  characterCount?: number;
  mode: ViewMode;
  thumbDataUrl: string;
  byteSize: number;
}

export interface SavedLibraryRecord extends SavedLibraryItem {
  bundle: SerializedShowcaseBundle;
}

export interface SharedCloudLink {
  id: string;
  url: string;
  title: string;
  createdAt: number;
  byteSize: number;
  deleteToken: string;
  thumbDataUrl?: string;
}
