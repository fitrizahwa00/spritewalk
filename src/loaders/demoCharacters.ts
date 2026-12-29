import type { AnimationClip, CharacterAsset, SpriteFrame } from '../types';

type PixelGrid = string[];

const PALETTE: Record<string, string> = {
  '.': '',
  'K': '#16161e', // dark outline
  'S': '#f6caa0', // skin
  's': '#d89b72', // skin shadow
  'H': '#5b3a29', // hair
  'h': '#3d2418', // hair dark
  'E': '#1a1c2c', // eyes
  'C': '#3b82f6', // tunic blue
  'c': '#2563eb', // tunic shade
  'R': '#ef4444', // scarf / accent red
  'r': '#b91c1c', // scarf dark
  'G': '#22c55e', // tunic green (topdown)
  'g': '#15803d', // tunic green dark
  'Y': '#facc15', // gold buckle / trim
  'P': '#334155', // pants
  'p': '#1e293b', // pants dark
  'B': '#78350f', // boots
  'W': '#e2e8f0', // sword / highlight
  'w': '#94a3b8', // sword shadow
};

function renderGrid(grid: PixelGrid, width = 20, height = 24): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < grid.length && y < height; y++) {
    const row = grid[y];
    for (let x = 0; x < row.length && x < width; x++) {
      const ch = row[x];
      const color = PALETTE[ch];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return canvas;
}

function makeFrame(grid: PixelGrid, duration: number, width = 20, height = 24): SpriteFrame {
  return {
    canvas: renderGrid(grid, width, height),
    width,
    height,
    duration,
  };
}

function shiftDown(grid: PixelGrid, rows: number): PixelGrid {
  const empty = '.'.repeat(grid[0].length);
  if (rows === 0) return grid;
  return [...Array(rows).fill(empty), ...grid.slice(0, grid.length - rows)];
}

// ============================================================================
// DEMO 1: Top-Down 4-Direction Adventurer (20x24)
// ============================================================================

const TD_DOWN_IDLE: PixelGrid = [
  '....................',
  '......KKKKKKKK......',
  '.....KHHHHHHHHK.....',
  '....KHHHHHHHHHHK....',
  '....KHHhHHHHhHHK....',
  '....KHSSEssESSHK....',
  '....KHSSESSSESHK....',
  '.....KSSSSSSSSK.....',
  '......KRRRRRRK......',
  '.....KGRRRRRRGK.....',
  '....KGGgGGGGgGGK....',
  '....KSKGGGGGGKSK....',
  '....KSKGGYYGGKSK....',
  '....KKKggggggKKK....',
  '......KPPPPPPK......',
  '......KPPKKPPK......',
  '......KPPKKPPK......',
  '......KBBKKBBK......',
  '......KKKKKKKK......',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

const TD_DOWN_WALK1: PixelGrid = [
  '....................',
  '......KKKKKKKK......',
  '.....KHHHHHHHHK.....',
  '....KHHHHHHHHHHK....',
  '....KHHhHHHHhHHK....',
  '....KHSSEssESSHK....',
  '....KHSSESSSESHK....',
  '.....KSSSSSSSSK.....',
  '......KRRRRRRK......',
  '....KKGRRRRRRGK.....',
  '...KSSKGGGGGGgGK....',
  '....KKKGGGGGGKSK....',
  '......KGGYYGGKSK....',
  '......KggggggKKK....',
  '......KPPPPPPK......',
  '.....KPPPK.KPPK.....',
  '.....KBBK...KPK.....',
  '.....KKKK...KBK.....',
  '............KKK.....',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

const TD_DOWN_WALK2: PixelGrid = [
  '....................',
  '......KKKKKKKK......',
  '.....KHHHHHHHHK.....',
  '....KHHHHHHHHHHK....',
  '....KHHhHHHHhHHK....',
  '....KHSSEssESSHK....',
  '....KHSSESSSESHK....',
  '.....KSSSSSSSSK.....',
  '......KRRRRRRK......',
  '.....KGRRRRRRGKK....',
  '....KgGGGGGGKSSK....',
  '....KSKGGGGGGKKK....',
  '....KSKGGYYGGK......',
  '....KKKggggggK......',
  '......KPPPPPPK......',
  '.....KPPK.KPPPK.....',
  '.....KPK...KBBK.....',
  '.....KBK...KKKK.....',
  '.....KKK............',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

const TD_UP_IDLE: PixelGrid = [
  '....................',
  '......KKKKKKKK......',
  '.....KHHHHHHHHK.....',
  '....KHHHHHHHHHHK....',
  '....KHHHHHHHHHHK....',
  '....KHhHHHHHHhHK....',
  '....KhhHHHHHHhhK....',
  '.....KhhhhhhhhK.....',
  '......KRRRRRRK......',
  '.....KGRRRRRRGK.....',
  '....KGGgGGGGgGGK....',
  '....KSKGGGGGGKSK....',
  '....KSKggggggKSK....',
  '....KKKggggggKKK....',
  '......KPPPPPPK......',
  '......KPPKKPPK......',
  '......KPPKKPPK......',
  '......KBBKKBBK......',
  '......KKKKKKKK......',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

const TD_UP_WALK1: PixelGrid = [
  '....................',
  '......KKKKKKKK......',
  '.....KHHHHHHHHK.....',
  '....KHHHHHHHHHHK....',
  '....KHHHHHHHHHHK....',
  '....KHhHHHHHHhHK....',
  '....KhhHHHHHHhhK....',
  '.....KhhhhhhhhK.....',
  '......KRRRRRRK......',
  '....KKGRRRRRRGK.....',
  '...KSSKGGGGGGgGK....',
  '....KKKGGGGGGKSK....',
  '......KggggggKSK....',
  '......KggggggKKK....',
  '......KPPPPPPK......',
  '.....KPPPK.KPPK.....',
  '.....KBBK...KPK.....',
  '.....KKKK...KBK.....',
  '............KKK.....',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

const TD_UP_WALK2: PixelGrid = [
  '....................',
  '......KKKKKKKK......',
  '.....KHHHHHHHHK.....',
  '....KHHHHHHHHHHK....',
  '....KHHHHHHHHHHK....',
  '....KHhHHHHHHhHK....',
  '....KhhHHHHHHhhK....',
  '.....KhhhhhhhhK.....',
  '......KRRRRRRK......',
  '.....KGRRRRRRGKK....',
  '....KgGGGGGGKSSK....',
  '....KSKGGGGGGKKK....',
  '....KSKggggggK......',
  '....KKKggggggK......',
  '......KPPPPPPK......',
  '.....KPPK.KPPPK.....',
  '.....KPK...KBBK.....',
  '.....KBK...KKKK.....',
  '.....KKK............',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

const TD_RIGHT_IDLE: PixelGrid = [
  '....................',
  '......KKKKKKK.......',
  '.....KHHHHHHHK......',
  '....KHHHHHHHHHK.....',
  '....KHHHHHHSSSK.....',
  '....KHHHhhSSESK.....',
  '....KHHHhhSSESK.....',
  '.....KhhhhSSSSK.....',
  '......KRRRRRRK......',
  '.....KRrGGGGGKK.....',
  '....KrrGGGGGGGK.....',
  '.....KKGGKSSKGK.....',
  '......KGGKSSKYK.....',
  '......KggKKKggK.....',
  '......KPPPPPPK......',
  '.......KPPPPK.......',
  '.......KPPPK........',
  '.......KBBBK........',
  '.......KKKKK........',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

const TD_RIGHT_WALK1: PixelGrid = [
  '....................',
  '......KKKKKKK.......',
  '.....KHHHHHHHK......',
  '....KHHHHHHHHHK.....',
  '....KHHHHHHSSSK.....',
  '....KHHHhhSSESK.....',
  '....KHHHhhSSESK.....',
  '.....KhhhhSSSSK.....',
  '......KRRRRRRK......',
  '....KRrrGGGGGKK.....',
  '...KrrKGGGGGGGK.....',
  '....KKKGGGGGKSK.....',
  '......KGGGGYKSK.....',
  '......KgggggKKK.....',
  '.....KPPPPPPPK......',
  '....KPPPK..KPPK.....',
  '....KBBK....KBBK....',
  '....KKKK....KKKK....',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

const TD_RIGHT_WALK2: PixelGrid = [
  '....................',
  '......KKKKKKK.......',
  '.....KHHHHHHHK......',
  '....KHHHHHHHHHK.....',
  '....KHHHHHHSSSK.....',
  '....KHHHhhSSESK.....',
  '....KHHHhhSSESK.....',
  '.....KhhhhSSSSK.....',
  '......KRRRRRRK......',
  '.....KRrGGGGGKK.....',
  '....KrrKGGGGGGK.....',
  '.....KSSKGGGGGK.....',
  '.....KSSKGGGYGK.....',
  '.....KKKggggggK.....',
  '......KPPPPPPK......',
  '.....KPPK..KPPK.....',
  '.....KBBK..KBBK.....',
  '.....KKKK..KKKK.....',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

const TD_WAVE_1: PixelGrid = [
  '...............KK...',
  '......KKKKKKKKKSSK..',
  '.....KHHHHHHHHKSSK..',
  '....KHHHHHHHHHHKK...',
  '....KHHhHHHHhHHK....',
  '....KHSSEssESSHK....',
  '....KHSSESSSESHK....',
  '.....KSSSSSSSSK.....',
  '......KRRRRRRK......',
  '.....KGRRRRRRGK.....',
  '....KGGgGGGGgGGK....',
  '....KSKGGGGGGKK.....',
  '....KSKGGYYGGK......',
  '....KKKggggggK......',
  '......KPPPPPPK......',
  '......KPPKKPPK......',
  '......KPPKKPPK......',
  '......KBBKKBBK......',
  '......KKKKKKKK......',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

const TD_WAVE_2: PixelGrid = [
  '................KK..',
  '......KKKKKKKK.KSSK.',
  '.....KHHHHHHHHKKSSK.',
  '....KHHHHHHHHHHK.KK.',
  '....KHHhHHHHhHHK....',
  '....KHSSEssESSHK....',
  '....KHSSESSSESHK....',
  '.....KSSSSSSSSK.....',
  '......KRRRRRRK......',
  '.....KGRRRRRRGK.....',
  '....KGGgGGGGgGGK....',
  '....KSKGGGGGGKK.....',
  '....KSKGGYYGGK......',
  '....KKKggggggK......',
  '......KPPPPPPK......',
  '......KPPKKPPK......',
  '......KPPKKPPK......',
  '......KBBKKBBK......',
  '......KKKKKKKK......',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

// ============================================================================
// DEMO 2: Side-Scroller Blue Knight / Runner (20x24)
// ============================================================================

const SS_IDLE_1: PixelGrid = [
  '....................',
  '....................',
  '......KKKKKKK.......',
  '.....KHHHHHHHK......',
  '....KHHHHHHHHHK.....',
  '....KHHHHHHSSSK.....',
  '....KHHHhhSSESK.....',
  '....KHHHhhSSESK.....',
  '.....KhhhhSSSSK.....',
  '.....KRRRRRRRRK.....',
  '....KRrCCCCCCCK.....',
  '...KrrKCCCCCCCK.....',
  '....KKKCCKSSKCK.....',
  '......KCCKSSKYK.....',
  '......KccKKKccK.....',
  '......KPPPPPPK......',
  '......KPPKKPPK......',
  '......KPPKKPPK......',
  '......KBBKKBBK......',
  '......KKKKKKKK......',
  '....................',
  '....................',
  '....................',
  '....................',
];

const SS_WALK_1: PixelGrid = [
  '....................',
  '....................',
  '......KKKKKKK.......',
  '.....KHHHHHHHK......',
  '....KHHHHHHHHHK.....',
  '....KHHHHHHSSSK.....',
  '....KHHHhhSSESK.....',
  '....KHHHhhSSESK.....',
  '.....KhhhhSSSSK.....',
  '....KRRRRRRRRK......',
  '...KRrrCCCCCCK......',
  '..KrrKCCCCCCCCK.....',
  '...KKKCCCCCKSSK.....',
  '......CCCCYKSSK.....',
  '......KccccKKK......',
  '.....KPPPPPPPK......',
  '....KPPPK..KPPK.....',
  '....KBBK....KBBK....',
  '....KKKK....KKKK....',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

const SS_WALK_2: PixelGrid = [
  '....................',
  '....................',
  '......KKKKKKK.......',
  '.....KHHHHHHHK......',
  '....KHHHHHHHHHK.....',
  '....KHHHHHHSSSK.....',
  '....KHHHhhSSESK.....',
  '....KHHHhhSSESK.....',
  '.....KhhhhSSSSK.....',
  '.....KRRRRRRRRK.....',
  '....KRrCCCCCCCK.....',
  '...KrrKCCCCCCCK.....',
  '....KSSKCCCCCCK.....',
  '....KSSKCCCYCCK.....',
  '....KKKcccccccK.....',
  '......KPPPPPPK......',
  '.....KPPK..KPPK.....',
  '.....KBBK..KBBK.....',
  '.....KKKK..KKKK.....',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

const SS_JUMP: PixelGrid = [
  '......KKKKKKK.......',
  '.....KHHHHHHHK......',
  '....KHHHHHHHHHK.....',
  '....KHHHHHHSSSK.....',
  '....KHHHhhSSESK.....',
  '....KHHHhhSSESK.....',
  '.....KhhhhSSSSK.....',
  '...KKKRRRRRRRRK.....',
  '..KrrRCCCCCCCCK.KK..',
  '..KrrKCCCCCCCCKKSSK.',
  '...KKKCCCCCCCYKKSSK.',
  '......KcccccccK.KK..',
  '.....KPPPPPPPPK.....',
  '....KPPPK..KPPPK....',
  '....KBBK....KBBK....',
  '....KKKK....KKKK....',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

const SS_SLASH_1: PixelGrid = [
  '....................',
  '....................',
  '......KKKKKKK.......',
  '.....KHHHHHHHK......',
  '....KHHHHHHHHHK.....',
  '....KHHHHHHSSSK.....',
  '....KHHHhhSSESK.....',
  '....KHHHhhSSESK.....',
  '.....KhhhhSSSSK.....',
  '.....KRRRRRRRRK..KK.',
  '....KRrCCCCCCCK.KWWK',
  '...KrrKCCCCCCCKKWWK.',
  '....KKKCCCCCCSSYYK..',
  '......KCCCCCYSSKK...',
  '......KccccccKK.....',
  '.....KPPPPPPPK......',
  '....KPPPK..KPPK.....',
  '....KBBK....KBBK....',
  '....KKKK....KKKK....',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

const SS_SLASH_2: PixelGrid = [
  '....................',
  '....................',
  '......KKKKKKK.......',
  '.....KHHHHHHHK......',
  '....KHHHHHHHHHK.....',
  '....KHHHHHHSSSK.....',
  '....KHHHhhSSESK.....',
  '....KHHHhhSSESK.....',
  '.....KhhhhSSSSK.....',
  '.....KRRRRRRRRK.....',
  '....KRrCCCCCCCK.....',
  '...KrrKCCCCCCCK.....',
  '....KKKCCCCCCSSYKKKK',
  '......KCCCCCYSSWWWWK',
  '......KccccccKKwwKK.',
  '.....KPPPPPPPK......',
  '....KPPPK..KPPK.....',
  '....KBBK....KBBK....',
  '....KKKK....KKKK....',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];

export function createTopDownDemoCharacter(): CharacterAsset {
  const clips: AnimationClip[] = [
    {
      id: 'demo-idle-down',
      name: 'idle_down',
      loopDirection: 'forward',
      frames: [
        makeFrame(shiftDown(TD_DOWN_IDLE, 2), 340),
        makeFrame(shiftDown(TD_DOWN_IDLE, 3), 340),
      ],
    },
    {
      id: 'demo-idle-up',
      name: 'idle_up',
      loopDirection: 'forward',
      frames: [
        makeFrame(shiftDown(TD_UP_IDLE, 2), 340),
        makeFrame(shiftDown(TD_UP_IDLE, 3), 340),
      ],
    },
    {
      id: 'demo-idle-right',
      name: 'idle_right',
      loopDirection: 'forward',
      frames: [
        makeFrame(shiftDown(TD_RIGHT_IDLE, 2), 340),
        makeFrame(shiftDown(TD_RIGHT_IDLE, 3), 340),
      ],
    },
    {
      id: 'demo-walk-down',
      name: 'walk_down',
      loopDirection: 'forward',
      frames: [
        makeFrame(shiftDown(TD_DOWN_WALK1, 1), 130),
        makeFrame(shiftDown(TD_DOWN_IDLE, 2), 110),
        makeFrame(shiftDown(TD_DOWN_WALK2, 1), 130),
        makeFrame(shiftDown(TD_DOWN_IDLE, 2), 110),
      ],
    },
    {
      id: 'demo-walk-up',
      name: 'walk_up',
      loopDirection: 'forward',
      frames: [
        makeFrame(shiftDown(TD_UP_WALK1, 1), 130),
        makeFrame(shiftDown(TD_UP_IDLE, 2), 110),
        makeFrame(shiftDown(TD_UP_WALK2, 1), 130),
        makeFrame(shiftDown(TD_UP_IDLE, 2), 110),
      ],
    },
    {
      id: 'demo-walk-right',
      name: 'walk_right',
      loopDirection: 'forward',
      frames: [
        makeFrame(shiftDown(TD_RIGHT_WALK1, 1), 130),
        makeFrame(shiftDown(TD_RIGHT_IDLE, 2), 110),
        makeFrame(shiftDown(TD_RIGHT_WALK2, 1), 130),
        makeFrame(shiftDown(TD_RIGHT_IDLE, 2), 110),
      ],
    },
    {
      id: 'demo-wave',
      name: 'emote_wave',
      loopDirection: 'forward',
      frames: [
        makeFrame(shiftDown(TD_WAVE_1, 2), 150),
        makeFrame(shiftDown(TD_WAVE_2, 2), 150),
        makeFrame(shiftDown(TD_WAVE_1, 2), 150),
        makeFrame(shiftDown(TD_WAVE_2, 2), 150),
      ],
    },
  ];

  return {
    name: 'Adventurer Demo (Top-Down)',
    sourceType: 'demo',
    frameWidth: 20,
    frameHeight: 24,
    clips,
  };
}

export function createSideScrollerDemoCharacter(): CharacterAsset {
  const clips: AnimationClip[] = [
    {
      id: 'ss-idle',
      name: 'idle',
      loopDirection: 'forward',
      frames: [
        makeFrame(shiftDown(SS_IDLE_1, 1), 320),
        makeFrame(shiftDown(SS_IDLE_1, 2), 320),
      ],
    },
    {
      id: 'ss-walk',
      name: 'walk',
      loopDirection: 'forward',
      frames: [
        makeFrame(shiftDown(SS_WALK_1, 0), 120),
        makeFrame(shiftDown(SS_IDLE_1, 1), 100),
        makeFrame(shiftDown(SS_WALK_2, 0), 120),
        makeFrame(shiftDown(SS_IDLE_1, 1), 100),
      ],
    },
    {
      id: 'ss-run',
      name: 'run',
      loopDirection: 'forward',
      frames: [
        makeFrame(shiftDown(SS_WALK_1, 0), 75),
        makeFrame(shiftDown(SS_IDLE_1, 1), 65),
        makeFrame(shiftDown(SS_WALK_2, 0), 75),
        makeFrame(shiftDown(SS_IDLE_1, 1), 65),
      ],
    },
    {
      id: 'ss-jump',
      name: 'jump',
      loopDirection: 'forward',
      frames: [makeFrame(SS_JUMP, 180)],
    },
    {
      id: 'ss-attack',
      name: 'attack_slash',
      loopDirection: 'forward',
      frames: [
        makeFrame(shiftDown(SS_SLASH_1, 1), 90),
        makeFrame(shiftDown(SS_SLASH_2, 1), 150),
        makeFrame(shiftDown(SS_SLASH_1, 1), 80),
      ],
    },
  ];

  return {
    name: 'Knight Runner Demo (Side-Scroller)',
    sourceType: 'demo',
    frameWidth: 20,
    frameHeight: 24,
    clips,
  };
}
