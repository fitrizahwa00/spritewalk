import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eye,
  Film,
  Grid3X3,
  Minus,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Redo2,
  Share2,
  SlidersHorizontal,
  Sun,
  Undo2,
  Upload,
} from 'lucide-react';
import type {
  AnimationMapping,
  AnimationSet,
  CharacterAsset,
  SerializedShowcaseBundle,
  StagePreset,
  ViewerSettings,
} from './types';
import { parseAsepriteBuffer } from './loaders/asepriteParser';
import { loadAsepriteSpriteSheet } from './loaders/spriteSheetLoader';
import { createClipFromPngSequence, loadPngSequenceFiles } from './loaders/pngSequenceLoader';
import { inferAnimationMapping } from './loaders/autoMapper';
import {
  createSideScrollerDemoCharacter,
  createTopDownDemoCharacter,
} from './loaders/demoCharacters';
import { decodeBundleFromHash, deserializeShowcaseBundle } from './engine/spriteAtlas';
import { StageCanvas, type HudTelemetry } from './engine/StageCanvas';
import { Sidebar } from './components/Sidebar';
import { ShareModal } from './components/ShareModal';
import { SpriteSheetSlicerModal } from './components/SpriteSheetSlicerModal';
import { GifExportModal } from './components/GifExportModal';

function recommendZoom(width: number, height: number): number {
  const maxDim = Math.max(width, height);
  if (maxDim <= 24) return 6;
  if (maxDim <= 40) return 5;
  if (maxDim <= 64) return 4;
  if (maxDim <= 96) return 3;
  if (maxDim <= 160) return 2;
  return 1;
}

function createEmptyMapping(base?: Partial<AnimationMapping>): AnimationMapping {
  return {
    idle: null,
    idleDown: null,
    idleUp: null,
    idleLeft: null,
    idleRight: null,
    walk: null,
    walkDown: null,
    walkUp: null,
    walkLeft: null,
    walkRight: null,
    run: null,
    runDown: null,
    runUp: null,
    runLeft: null,
    runRight: null,
    jump: null,
    fall: null,
    flipSlots: {},
    slotFrameLimit: {},
    groupDurationMs: {},
    autoFlipHorizontal: base?.autoFlipHorizontal ?? true,
    defaultFacing: base?.defaultFacing ?? 'right',
    actions: [],
  };
}

function cleanMappingClipRefs(mapping: AnimationMapping, clipId: string): AnimationMapping {
  const clean = (id: string | null) => (id === clipId ? null : id);
  return {
    ...mapping,
    idle: clean(mapping.idle),
    idleDown: clean(mapping.idleDown),
    idleUp: clean(mapping.idleUp),
    idleLeft: clean(mapping.idleLeft),
    idleRight: clean(mapping.idleRight),
    walk: clean(mapping.walk),
    walkDown: clean(mapping.walkDown),
    walkUp: clean(mapping.walkUp),
    walkLeft: clean(mapping.walkLeft),
    walkRight: clean(mapping.walkRight),
    run: clean(mapping.run),
    runDown: clean(mapping.runDown),
    runUp: clean(mapping.runUp),
    runLeft: clean(mapping.runLeft),
    runRight: clean(mapping.runRight),
    jump: clean(mapping.jump),
    fall: clean(mapping.fall),
    actions: mapping.actions.filter((a) => a.clipId !== clipId),
  };
}

interface ProjectSnapshot {
  asset: CharacterAsset | null;
  sets: AnimationSet[];
  activeSetId: string;
}

const DEFAULT_SET: AnimationSet = {
  id: 'set-default',
  name: 'Default',
  mapping: createEmptyMapping(),
};

const INITIAL_PROJECT: ProjectSnapshot = {
  asset: null,
  sets: [DEFAULT_SET],
  activeSetId: DEFAULT_SET.id,
};

const DEFAULT_SETTINGS: ViewerSettings = {
  mode: 'topdown',
  zoom: 6,
  moveSpeed: 75,
  runMultiplier: 1.6,
  animSpeed: 1.0,
  stage: 'grid-light',
  showShadow: true,
  showHitbox: false,
  showHud: true,
  allowDiagonal: false,
  enableJump: true,
  clientMode: false,
};

function detectSharedClientUrl(): boolean {
  const params = new URLSearchParams(window.location.search);
  return Boolean(
    params.get('s')?.trim() ||
      params.get('showcase')?.trim() ||
      params.get('mode') === 'client' ||
      window.location.hash.startsWith('#share=')
  );
}

const MAX_HISTORY = 50;

export const App: React.FC = () => {
  const [history, setHistory] = useState<{
    past: ProjectSnapshot[];
    present: ProjectSnapshot;
    future: ProjectSnapshot[];
  }>({
    past: [],
    present: INITIAL_PROJECT,
    future: [],
  });

  const { asset, sets, activeSetId } = history.present;
  const activeSet = sets.find((s) => s.id === activeSetId) ?? sets[0];
  const mapping = activeSet.mapping;

  const [lockedClientMode] = useState<boolean>(() => detectSharedClientUrl());
  const [settings, setSettings] = useState<ViewerSettings>(() => ({
    ...DEFAULT_SETTINGS,
    clientMode: detectSharedClientUrl(),
  }));
  const [theme, setTheme] = useState<'dark' | 'light'>('light');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [previewClipId, setPreviewClipId] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [gifExportClipId, setGifExportClipId] = useState<string | null>(null);
  const [slicerFile, setSlicerFile] = useState<File | null>(null);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [globalDrag, setGlobalDrag] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const emptyFileInputRef = useRef<HTMLInputElement>(null);
  const emptySlicerInputRef = useRef<HTMLInputElement>(null);

  const [hud, setHud] = useState<HudTelemetry>({
    activeClipName: '—',
    frameIndex: 0,
    frameCount: 0,
    facing: 'down',
    stateLabel: 'Idle',
    flipped: false,
  });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2000);
  }, []);

  const commitProject = useCallback(
    (updater: (prev: ProjectSnapshot) => ProjectSnapshot, recordHistory = true) => {
      setHistory((h) => {
        const next = updater(h.present);
        if (next === h.present) return h;
        if (!recordHistory) {
          return { ...h, present: next };
        }
        return {
          past: [...h.past.slice(-(MAX_HISTORY - 1)), h.present],
          present: next,
          future: [],
        };
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      return {
        past: h.past.slice(0, -1),
        present: previous,
        future: [h.present, ...h.future],
      };
    });
    setPreviewClipId(null);
    showToast('Undone');
  }, [showToast]);

  const handleRedo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      return {
        past: [...h.past, h.present],
        present: next,
        future: h.future.slice(1),
      };
    });
    setPreviewClipId(null);
    showToast('Redone');
  }, [showToast]);

  // Global Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y shortcuts (and block Ctrl+S in locked client view)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (lockedClientMode && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        return;
      }
      if (lockedClientMode) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        if (history.past.length > 0) handleUndo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        if (history.future.length > 0) handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lockedClientMode, history.past.length, history.future.length, handleUndo, handleRedo]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Load from Cloud short link (?s=...), URL hash (#share=...), or query (?showcase=...&mode=client)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shortId = params.get('s')?.trim();
    const wantsClient = params.get('mode') === 'client';
    const showcaseSlug = params.get('showcase');
    const hash = window.location.hash;

    const loadExternal = async () => {
      try {
        if (shortId) {
          setLoadingCloud(true);
          const res = await fetch(`/api/showcase?id=${encodeURIComponent(shortId)}`);
          if (!res.ok) {
            throw new Error('This showcase link could not be found or has expired.');
          }
          const bundle = (await res.json()) as SerializedShowcaseBundle;
          const hydrated = await deserializeShowcaseBundle(bundle);
          setHistory({
            past: [],
            present: {
              asset: hydrated.asset,
              sets: hydrated.sets,
              activeSetId: hydrated.activeSetId,
            },
            future: [],
          });
          setSettings((prev) => ({
            ...prev,
            ...hydrated.settings,
            clientMode: true,
          }));
          return;
        }

        if (hash.startsWith('#share=')) {
          const payload = hash.slice('#share='.length);
          const bundle = decodeBundleFromHash(payload);
          const hydrated = await deserializeShowcaseBundle(bundle);
          setHistory({
            past: [],
            present: {
              asset: hydrated.asset,
              sets: hydrated.sets,
              activeSetId: hydrated.activeSetId,
            },
            future: [],
          });
          setSettings((prev) => ({
            ...prev,
            ...hydrated.settings,
            clientMode: true,
          }));
          return;
        }

        if (showcaseSlug) {
          const res = await fetch(`./showcase/${encodeURIComponent(showcaseSlug)}.json`);
          if (!res.ok) throw new Error(`Showcase "${showcaseSlug}" not found.`);
          const bundle = (await res.json()) as SerializedShowcaseBundle;
          const hydrated = await deserializeShowcaseBundle(bundle);
          setHistory({
            past: [],
            present: {
              asset: hydrated.asset,
              sets: hydrated.sets,
              activeSetId: hydrated.activeSetId,
            },
            future: [],
          });
          setSettings((prev) => ({
            ...prev,
            ...hydrated.settings,
            clientMode: wantsClient || true,
          }));
          return;
        }

        if (wantsClient) {
          setSettings((prev) => ({ ...prev, clientMode: true }));
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load showcase from URL.');
      } finally {
        setLoadingCloud(false);
      }
    };

    void loadExternal();
  }, []);

  const applyLoadedAsset = useCallback(
    (loaded: CharacterAsset, keepMode?: boolean) => {
      const inferred = inferAnimationMapping(loaded.clips);
      const firstSet: AnimationSet = {
        id: `set-${Date.now()}`,
        name: 'Default',
        mapping: inferred.mapping,
      };
      commitProject(() => ({
        asset: loaded,
        sets: [firstSet],
        activeSetId: firstSet.id,
      }));
      setPreviewClipId(null);
      setErrorMsg(null);
      setSettings((prev) => ({
        ...prev,
        mode: keepMode ? prev.mode : inferred.suggestedMode,
        zoom: recommendZoom(loaded.frameWidth, loaded.frameHeight),
      }));
    },
    [commitProject]
  );

  const handleImportFiles = useCallback(
    async (fileInput: FileList | File[]) => {
      const files = Array.from(fileInput);
      if (files.length === 0) return;
      setErrorMsg(null);

      try {
        const showcaseJson = files.find((f) => /\.showcase\.json$/i.test(f.name));
        if (showcaseJson) {
          const text = await showcaseJson.text();
          const bundle = JSON.parse(text) as SerializedShowcaseBundle;
          const hydrated = await deserializeShowcaseBundle(bundle);
          commitProject(() => ({
            asset: hydrated.asset,
            sets: hydrated.sets,
            activeSetId: hydrated.activeSetId,
          }));
          setPreviewClipId(null);
          setSettings((prev) => ({ ...prev, ...hydrated.settings }));
          return;
        }

        const aseFiles = files.filter((f) => /\.(aseprite|ase)$/i.test(f.name));
        if (aseFiles.length > 0) {
          const parsedAssets: CharacterAsset[] = [];
          for (const aseFile of aseFiles) {
            const buf = await aseFile.arrayBuffer();
            parsedAssets.push(parseAsepriteBuffer(buf, aseFile.name));
          }
          if (parsedAssets.length === 1) {
            applyLoadedAsset(parsedAssets[0]);
          } else {
            const maxW = Math.max(...parsedAssets.map((a) => a.frameWidth));
            const maxH = Math.max(...parsedAssets.map((a) => a.frameHeight));
            const mergedClips = parsedAssets.flatMap((a) =>
              a.clips.map((clip) => ({
                ...clip,
                frames: clip.frames.map((frame) => {
                  if (frame.width === maxW && frame.height === maxH) return frame;
                  const c = document.createElement('canvas');
                  c.width = maxW;
                  c.height = maxH;
                  const ctx = c.getContext('2d');
                  if (ctx) {
                    ctx.imageSmoothingEnabled = false;
                    ctx.drawImage(
                      frame.canvas,
                      Math.floor((maxW - frame.width) / 2),
                      maxH - frame.height
                    );
                  }
                  return { ...frame, canvas: c, width: maxW, height: maxH };
                }),
              }))
            );
            applyLoadedAsset({
              name:
                parsedAssets[0].name.replace(
                  /[_-]?(idle|walk|run|down|up|left|right|side).*$/i,
                  ''
                ) || 'Aseprite Character',
              sourceType: 'aseprite',
              frameWidth: maxW,
              frameHeight: maxH,
              clips: mergedClips,
            });
          }
          return;
        }

        const jsonFile = files.find((f) => /\.json$/i.test(f.name));
        const pngFiles = files.filter((f) => /\.(png|webp|gif)$/i.test(f.name));
        if (jsonFile && pngFiles.length >= 1) {
          const loaded = await loadAsepriteSpriteSheet(pngFiles[0], jsonFile);
          applyLoadedAsset(loaded);
          return;
        }

        if (pngFiles.length === 1) {
          const singlePng = pngFiles[0];
          const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
            const u = URL.createObjectURL(singlePng);
            const im = new Image();
            im.onload = () => {
              URL.revokeObjectURL(u);
              resolve({ w: im.width, h: im.height });
            };
            im.onerror = () => {
              URL.revokeObjectURL(u);
              reject(new Error(`Failed to read ${singlePng.name}`));
            };
            im.src = u;
          });
          if (dims.w >= dims.h * 1.6 || dims.w >= 96) {
            setSlicerFile(singlePng);
            return;
          }
        }

        if (pngFiles.length > 0) {
          const loaded = await loadPngSequenceFiles(pngFiles, 110);
          applyLoadedAsset(loaded);
          return;
        }

        setErrorMsg(
          'Unsupported file format. Use .aseprite/.ase, a PNG sprite sheet (.png or .png + .json), or a PNG sequence.'
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load dropped files.');
      }
    },
    [applyLoadedAsset, commitProject]
  );

  const appendClipsToAsset = useCallback(
    (incomingClips: CharacterAsset['clips'], incomingW: number, incomingH: number, fallbackName?: string) => {
      if (!asset) {
        applyLoadedAsset({
          name: fallbackName || incomingClips[0]?.name || 'Character',
          sourceType: 'png-sequence',
          frameWidth: incomingW,
          frameHeight: incomingH,
          clips: incomingClips,
        });
        return;
      }

      commitProject((prev) => {
        if (!prev.asset) return prev;
        const nextW = Math.max(prev.asset.frameWidth, incomingW);
        const nextH = Math.max(prev.asset.frameHeight, incomingH);
        const nextClips = [...prev.asset.clips, ...incomingClips];
        const inferred = inferAnimationMapping(nextClips);

        const nextSets = prev.sets.map((s) => {
          if (s.id !== prev.activeSetId) return s;
          const m = s.mapping;
          return {
            ...s,
            mapping: {
              ...inferred.mapping,
              ...m,
              idle: m.idle ?? inferred.mapping.idle,
              walk: m.walk ?? inferred.mapping.walk,
              idleDown: m.idleDown ?? inferred.mapping.idleDown,
              idleUp: m.idleUp ?? inferred.mapping.idleUp,
              idleLeft: m.idleLeft ?? inferred.mapping.idleLeft,
              idleRight: m.idleRight ?? inferred.mapping.idleRight,
              walkDown: m.walkDown ?? inferred.mapping.walkDown,
              walkUp: m.walkUp ?? inferred.mapping.walkUp,
              walkLeft: m.walkLeft ?? inferred.mapping.walkLeft,
              walkRight: m.walkRight ?? inferred.mapping.walkRight,
            },
          };
        });

        return {
          ...prev,
          asset: {
            ...prev.asset,
            frameWidth: nextW,
            frameHeight: nextH,
            clips: nextClips,
          },
          sets: nextSets,
        };
      });
    },
    [asset, applyLoadedAsset, commitProject]
  );

  const handleAddClipFiles = useCallback(
    async (fileInput: FileList | File[], clipName: string, durationMs: number) => {
      const files = Array.from(fileInput);
      if (files.length === 0) return;
      setErrorMsg(null);
      try {
        const aseFiles = files.filter((f) => /\.(aseprite|ase)$/i.test(f.name));
        if (aseFiles.length > 0) {
          const addedClips: CharacterAsset['clips'] = [];
          let maxW = asset?.frameWidth ?? 0;
          let maxH = asset?.frameHeight ?? 0;
          let firstName = '';
          for (const aseFile of aseFiles) {
            const buf = await aseFile.arrayBuffer();
            const parsed = parseAsepriteBuffer(buf, aseFile.name);
            if (!firstName) firstName = parsed.name;
            maxW = Math.max(maxW, parsed.frameWidth);
            maxH = Math.max(maxH, parsed.frameHeight);
            addedClips.push(...parsed.clips);
          }
          appendClipsToAsset(addedClips, maxW, maxH, firstName);
          return;
        }

        const newClip = await createClipFromPngSequence(
          files,
          clipName,
          asset?.frameWidth ?? 1,
          asset?.frameHeight ?? 1,
          durationMs
        );
        appendClipsToAsset(
          [newClip],
          newClip.frames[0]?.width ?? 1,
          newClip.frames[0]?.height ?? 1,
          clipName
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to append clip.');
      }
    },
    [asset, appendClipsToAsset]
  );

  const handleApplySlicedSheet = useCallback(
    (sliced: CharacterAsset, append: boolean) => {
      if (append && asset) {
        appendClipsToAsset(sliced.clips, sliced.frameWidth, sliced.frameHeight, sliced.name);
      } else {
        applyLoadedAsset(sliced);
      }
    },
    [asset, appendClipsToAsset, applyLoadedAsset]
  );

  const handleLoadDemo = useCallback(
    (kind: 'topdown' | 'sidescroller') => {
      const demo =
        kind === 'topdown' ? createTopDownDemoCharacter() : createSideScrollerDemoCharacter();
      applyLoadedAsset(demo);
      setSettings((prev) => ({
        ...prev,
        mode: kind,
        zoom: 6,
      }));
    },
    [applyLoadedAsset]
  );

  const handleDeleteClip = useCallback(
    (clipId: string) => {
      commitProject((prev) => {
        if (!prev.asset) return prev;
        const nextClips = prev.asset.clips.filter((c) => c.id !== clipId);
        const nextSets = prev.sets.map((s) => ({
          ...s,
          mapping: cleanMappingClipRefs(s.mapping, clipId),
        }));
        if (nextClips.length === 0) {
          return {
            asset: null,
            sets: nextSets,
            activeSetId: prev.activeSetId,
          };
        }
        return {
          ...prev,
          asset: { ...prev.asset, clips: nextClips },
          sets: nextSets,
        };
      });
      if (previewClipId === clipId) setPreviewClipId(null);
      showToast('Clip deleted · Ctrl+Z to undo');
    },
    [commitProject, previewClipId, showToast]
  );

  const handleUpdateClipDuration = useCallback(
    (clipId: string, durationMs: number) => {
      const clamped = Math.max(0, Math.min(10000, Math.round(durationMs)));
      commitProject((prev) => {
        if (!prev.asset) return prev;
        return {
          ...prev,
          asset: {
            ...prev.asset,
            clips: prev.asset.clips.map((c) =>
              c.id === clipId
                ? { ...c, frames: c.frames.map((f) => ({ ...f, duration: clamped })) }
                : c
            ),
          },
        };
      });
    },
    [commitProject]
  );

  const handleUpdateClipActiveFrames = useCallback(
    (clipId: string, activeFrames: number | undefined) => {
      commitProject((prev) => {
        if (!prev.asset) return prev;
        return {
          ...prev,
          asset: {
            ...prev.asset,
            clips: prev.asset.clips.map((c) => {
              if (c.id !== clipId) return c;
              const normalized =
                activeFrames === undefined || activeFrames >= c.frames.length
                  ? undefined
                  : Math.max(1, Math.round(activeFrames));
              return { ...c, activeFrames: normalized };
            }),
          },
        };
      });
    },
    [commitProject]
  );

  const handleDuplicateFlippedClip = useCallback(
    (clipId: string) => {
      if (!asset) return;
      const source = asset.clips.find((c) => c.id === clipId);
      if (!source) return;

      const flippedFrames = source.frames.map((frame) => {
        const canvas = document.createElement('canvas');
        canvas.width = frame.width;
        canvas.height = frame.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = false;
          ctx.translate(frame.width, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(frame.canvas, 0, 0);
        }
        return { ...frame, canvas };
      });

      let newName = `${source.name}_flipped`;
      if (/right/i.test(source.name)) {
        newName = source.name.replace(/right/i, 'left');
      } else if (/left/i.test(source.name)) {
        newName = source.name.replace(/left/i, 'right');
      }

      const newClip = {
        id: `flip-${Date.now()}-${newName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        name: newName,
        frames: flippedFrames,
        loopDirection: source.loopDirection,
      };

      commitProject((prev) => {
        if (!prev.asset) return prev;
        const nextSets = prev.sets.map((s) => {
          if (s.id !== prev.activeSetId) return s;
          const m = { ...s.mapping };
          if (m.walkRight === clipId && !m.walkLeft) m.walkLeft = newClip.id;
          else if (m.walkLeft === clipId && !m.walkRight) m.walkRight = newClip.id;
          if (m.idleRight === clipId && !m.idleLeft) m.idleLeft = newClip.id;
          else if (m.idleLeft === clipId && !m.idleRight) m.idleRight = newClip.id;
          if (m.runRight === clipId && !m.runLeft) m.runLeft = newClip.id;
          else if (m.runLeft === clipId && !m.runRight) m.runRight = newClip.id;
          return { ...s, mapping: m };
        });
        return {
          ...prev,
          asset: { ...prev.asset, clips: [...prev.asset.clips, newClip] },
          sets: nextSets,
        };
      });
    },
    [asset, commitProject]
  );

  // Mapping & Animation Sets handlers
  const handleMappingChange = useCallback(
    (nextMapping: AnimationMapping) => {
      commitProject((prev) => ({
        ...prev,
        sets: prev.sets.map((s) => (s.id === prev.activeSetId ? { ...s, mapping: nextMapping } : s)),
      }));
    },
    [commitProject]
  );

  const handleSelectSet = useCallback(
    (setId: string) => {
      commitProject((prev) => ({ ...prev, activeSetId: setId }), false);
    },
    [commitProject]
  );

  const handleCreateSet = useCallback(
    (duplicateCurrent = false) => {
      commitProject((prev) => {
        const current = prev.sets.find((s) => s.id === prev.activeSetId) ?? prev.sets[0];
        const nextIdx = prev.sets.length + 1;
        const baseMapping = duplicateCurrent
          ? {
              ...current.mapping,
              flipSlots: { ...(current.mapping.flipSlots ?? {}) },
              slotFrameLimit: { ...(current.mapping.slotFrameLimit ?? {}) },
              groupDurationMs: { ...(current.mapping.groupDurationMs ?? {}) },
              actions: current.mapping.actions.map((a) => ({ ...a })),
            }
          : createEmptyMapping({
              autoFlipHorizontal: current.mapping.autoFlipHorizontal,
              defaultFacing: current.mapping.defaultFacing,
            });
        const newSet: AnimationSet = {
          id: `set-${Date.now()}`,
          name: duplicateCurrent ? `${current.name} Copy` : `Set ${nextIdx}`,
          mapping: baseMapping,
        };
        return {
          ...prev,
          sets: [...prev.sets, newSet],
          activeSetId: newSet.id,
        };
      });
    },
    [commitProject]
  );

  const handleRenameSet = useCallback(
    (setId: string, name: string) => {
      commitProject(
        (prev) => ({
          ...prev,
          sets: prev.sets.map((s) => (s.id === setId ? { ...s, name } : s)),
        }),
        false
      );
    },
    [commitProject]
  );

  const handleDeleteSet = useCallback(
    (setId: string) => {
      commitProject((prev) => {
        if (prev.sets.length <= 1) return prev;
        const nextSets = prev.sets.filter((s) => s.id !== setId);
        const nextActiveId =
          prev.activeSetId === setId ? nextSets[0].id : prev.activeSetId;
        return {
          ...prev,
          sets: nextSets,
          activeSetId: nextActiveId,
        };
      });
      showToast('Set deleted · Ctrl+Z to undo');
    },
    [commitProject, showToast]
  );

  const updateSettings = useCallback((patch: Partial<ViewerSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (next === 'light' && settings.stage === 'grid-dark') {
      updateSettings({ stage: 'grid-light' });
    } else if (next === 'dark' && settings.stage === 'grid-light') {
      updateSettings({ stage: 'grid-dark' });
    }
  };

  const isMovingState = hud.stateLabel !== 'Idle';

  return (
    <div
      className={`app-shell ${lockedClientMode ? 'locked-client' : ''}`}
      onContextMenu={(e) => {
        if (lockedClientMode) e.preventDefault();
      }}
      onDragOver={(e) => {
        if (settings.clientMode || lockedClientMode) return;
        e.preventDefault();
        setGlobalDrag(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setGlobalDrag(false);
      }}
      onDrop={(e) => {
        if (settings.clientMode || lockedClientMode) return;
        e.preventDefault();
        setGlobalDrag(false);
        if (e.dataTransfer.files?.length) {
          void handleImportFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Docked 48px Top Header */}
      <header className="app-header">
        <div className="header-left">
          <div className="logo-mark" aria-hidden="true">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
              <rect x="2" y="2" width="5" height="5" rx="1" />
              <rect x="9" y="2" width="5" height="5" rx="1" opacity="0.45" />
              <rect x="2" y="9" width="5" height="5" rx="1" opacity="0.45" />
              <rect x="9" y="9" width="5" height="5" rx="1" />
            </svg>
          </div>
          <div className="header-title-wrap">
            <span className="asset-title">{asset ? asset.name : 'SpriteWalk'}</span>
            {asset && (
              <>
                <span className="header-divider" />
                <div className="hud-inline">
                  <span className={`state-dot ${isMovingState ? 'moving' : ''}`} />
                  <span>{hud.activeClipName}</span>
                  <span>
                    {hud.frameIndex}/{hud.frameCount}
                  </span>
                  <span>·</span>
                  <span>
                    {asset.frameWidth}×{asset.frameHeight}
                  </span>
                  {hud.flipped && <span className="flip-tag">FLIP</span>}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="header-center">
          {!settings.clientMode && (
            <div className="segmented-pill">
              <button
                type="button"
                className={settings.mode === 'topdown' ? 'active' : ''}
                onClick={() => updateSettings({ mode: 'topdown' })}
              >
                Top-Down
              </button>
              <button
                type="button"
                className={settings.mode === 'sidescroller' ? 'active' : ''}
                onClick={() => updateSettings({ mode: 'sidescroller' })}
              >
                Side-Scroller
              </button>
            </div>
          )}

          <div className="zoom-stepper">
            <button
              type="button"
              onClick={() => updateSettings({ zoom: Math.max(1, settings.zoom - 1) })}
              aria-label="Zoom out"
            >
              <Minus size={13} />
            </button>
            <span>{settings.zoom}×</span>
            <button
              type="button"
              onClick={() => updateSettings({ zoom: Math.min(10, settings.zoom + 1) })}
              aria-label="Zoom in"
            >
              <Plus size={13} />
            </button>
          </div>
        </div>

        <div className="header-right">
          {settings.clientMode ? (
            <>
              <select
                className="header-select"
                value={settings.stage}
                onChange={(e) => updateSettings({ stage: e.target.value as StagePreset })}
                aria-label="Stage backdrop"
              >
                <option value="grid-dark">Dark Grid</option>
                <option value="grid-light">Light Grid</option>
                <option value="meadow">Meadow</option>
                <option value="dungeon">Dungeon</option>
                <option value="solid-dark">Solid Dark</option>
                <option value="solid-light">Solid Light</option>
              </select>
              <button
                type="button"
                className="header-btn icon-only"
                onClick={toggleTheme}
                title="Switch theme"
              >
                {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              </button>
              {!lockedClientMode && (
                <button
                  type="button"
                  className="header-btn"
                  onClick={() => updateSettings({ clientMode: false })}
                >
                  <SlidersHorizontal size={13} /> Studio
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                className="header-btn icon-only"
                disabled={history.past.length === 0}
                onClick={handleUndo}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
              >
                <Undo2 size={14} />
              </button>
              <button
                type="button"
                className="header-btn icon-only"
                disabled={history.future.length === 0}
                onClick={handleRedo}
                title="Redo (Ctrl+Shift+Z)"
                aria-label="Redo"
              >
                <Redo2 size={14} />
              </button>
              <button
                type="button"
                className="header-btn icon-only"
                onClick={toggleTheme}
                title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              </button>
              <button
                type="button"
                className="header-btn"
                disabled={!asset || asset.clips.length === 0}
                onClick={() =>
                  setGifExportClipId(previewClipId ?? asset?.clips[0]?.id ?? null)
                }
                title="Export clip to GIF (100%–5000%)"
              >
                <Film size={13} /> GIF
              </button>
              <button
                type="button"
                className="header-btn"
                disabled={!asset}
                onClick={() => updateSettings({ clientMode: true })}
                title="Preview clean Client View"
              >
                <Eye size={13} /> Preview
              </button>
              <button
                type="button"
                className="header-btn primary"
                disabled={!asset}
                onClick={() => setShareOpen(true)}
              >
                <Share2 size={13} /> Share
              </button>
              <button
                type="button"
                className="header-btn icon-only"
                onClick={() => setSidebarOpen((v) => !v)}
                title={sidebarOpen ? 'Hide inspector' : 'Show inspector'}
                aria-label="Toggle inspector"
              >
                {sidebarOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
              </button>
            </>
          )}
        </div>
      </header>

      <div className="workspace-body">
        <main className="stage-area">
          {asset ? (
            <StageCanvas
              asset={asset}
              mapping={mapping}
              sets={sets}
              activeSetId={activeSet.id}
              onSelectSet={handleSelectSet}
              settings={settings}
              previewClipId={previewClipId}
              onClearPreviewClip={() => setPreviewClipId(null)}
              onHudUpdate={setHud}
            />
          ) : (
            <div className="empty-stage">
              <input
                ref={emptyFileInputRef}
                type="file"
                multiple
                accept=".ase,.aseprite,.png,.json,.webp"
                hidden
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handleImportFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <input
                ref={emptySlicerInputRef}
                type="file"
                accept=".png,.webp"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setSlicerFile(f);
                    e.target.value = '';
                  }
                }}
              />
              <div className="empty-card">
                <div className="empty-icon">
                  <Upload size={20} />
                </div>
                <h1>{loadingCloud ? 'Loading showcase…' : 'No sprite loaded'}</h1>
                <p>
                  {loadingCloud
                    ? 'Fetching interactive sprite showcase from cloud storage.'
                    : (
                      <>
                        Drop a <code>.aseprite</code> file, sprite sheet, or PNG sequence anywhere to
                        preview with WASD.
                      </>
                    )}
                </p>
                {errorMsg && <div className="error-banner">{errorMsg}</div>}
                {!lockedClientMode && (
                  <>
                    <div className="empty-actions">
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => emptyFileInputRef.current?.click()}
                      >
                        <Upload size={14} /> Open Files
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => emptySlicerInputRef.current?.click()}
                      >
                        <Grid3X3 size={14} /> Slice PNG Sheet
                      </button>
                    </div>
                    <div className="empty-demos">
                      <span>Or try a demo:</span>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => handleLoadDemo('topdown')}
                      >
                        Top-Down
                      </button>
                      <span>·</span>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => handleLoadDemo('sidescroller')}
                      >
                        Side-Scroller
                      </button>
                    </div>
                  </>
                )}
              </div>
              <div className="stage-watermark-pill" aria-hidden="true">
                made by pipiyopi
              </div>
            </div>
          )}

          {toast && <div className="toast-pill">{toast}</div>}

          {globalDrag && !settings.clientMode && (
            <div className="global-drop-overlay">
              <div className="global-drop-box">
                Drop <strong>.aseprite</strong>, <strong>sprite sheet</strong>, or{' '}
                <strong>PNG sequence</strong> to load
              </div>
            </div>
          )}
        </main>

        {!settings.clientMode && sidebarOpen && (
          <Sidebar
            asset={asset}
            sets={sets}
            activeSetId={activeSet.id}
            mapping={mapping}
            settings={settings}
            previewClipId={previewClipId}
            errorMsg={errorMsg}
            onImportFiles={handleImportFiles}
            onOpenSpriteSheetSlicer={(file) => setSlicerFile(file)}
            onAddClipFiles={handleAddClipFiles}
            onLoadDemo={handleLoadDemo}
            onSelectPreviewClip={setPreviewClipId}
            onDeleteClip={handleDeleteClip}
            onDuplicateFlippedClip={handleDuplicateFlippedClip}
            onExportGifClip={(clipId) => setGifExportClipId(clipId)}
            onUpdateClipDuration={handleUpdateClipDuration}
            onUpdateClipActiveFrames={handleUpdateClipActiveFrames}
            onSelectSet={handleSelectSet}
            onCreateSet={handleCreateSet}
            onRenameSet={handleRenameSet}
            onDeleteSet={handleDeleteSet}
            onMappingChange={handleMappingChange}
            onSettingsChange={updateSettings}
          />
        )}
      </div>

      {!lockedClientMode && shareOpen && asset && (
        <ShareModal
          asset={asset}
          sets={sets}
          activeSetId={activeSet.id}
          settings={settings}
          onClose={() => setShareOpen(false)}
          onEnterClientMode={() => updateSettings({ clientMode: true })}
        />
      )}

      {!lockedClientMode && gifExportClipId && asset && asset.clips.length > 0 && (
        <GifExportModal
          clips={asset.clips}
          initialClipId={gifExportClipId}
          defaultSpeed={settings.animSpeed}
          onClose={() => setGifExportClipId(null)}
        />
      )}

      {!lockedClientMode && slicerFile && (
        <SpriteSheetSlicerModal
          file={slicerFile}
          onClose={() => setSlicerFile(null)}
          onApply={handleApplySlicedSheet}
        />
      )}
    </div>
  );
};

export default App;
