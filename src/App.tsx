import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  Film,
  FolderOpen,
  Grid3X3,
  Minus,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Redo2,
  Save,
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
  CharacterSlot,
  SavedLibraryItem,
  SavedLibraryRecord,
  SerializedShowcaseBundle,
  SharedCloudLink,
  StagePreset,
  ViewerSettings,
} from './types';
import { parseAsepriteBuffer } from './loaders/asepriteParser';
import { loadAsepriteSpriteSheet } from './loaders/spriteSheetLoader';
import { createClipFromPngSequence, loadPngSequenceFiles } from './loaders/pngSequenceLoader';
import {
  applyDefaultClipActiveFrames,
  DEFAULT_IDLE_DURATION_MS,
  DEFAULT_WALK_DURATION_MS,
  extractSemanticGroupTokens,
  inferAnimationMapping,
  inferAnimationSets,
  isMappingPopulated,
  nextAnimationSetId,
} from './loaders/autoMapper';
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
import { LibraryModal } from './components/LibraryModal';
import { ClientTuningPopover } from './components/ClientTuningPopover';
import {
  deleteLibraryProject,
  deleteLibraryProjects,
  duplicateLibraryProject,
  exportAllLibraryProjects,
  getAutoSaveEnabled,
  getLastOpenedProjectId,
  getLibraryRecord,
  importLibraryRecords,
  listLibraryItems,
  listSharedCloudLinks,
  removeSharedCloudLinkRecord,
  renameLibraryProject,
  saveProjectToLibrary,
  saveSharedCloudLink,
  setAutoSaveEnabled,
  setLastOpenedProjectId,
} from './storage/projectLibrary';

function fitInitialClientZoom(frameWidth: number, frameHeight: number, requestedZoom?: number): number | undefined {
  if (typeof window === 'undefined' || requestedZoom === undefined) return requestedZoom;
  const maxDim = Math.max(frameWidth, frameHeight, 1);
  const avail = Math.min(window.innerWidth * 0.72, (window.innerHeight - 200) * 0.68);
  if (avail > 0 && maxDim * requestedZoom > avail) {
    return Math.max(1, Math.min(requestedZoom, Math.floor(avail / maxDim)));
  }
  return requestedZoom;
}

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
    groupDurationMs: {
      idle: DEFAULT_IDLE_DURATION_MS,
      walk: DEFAULT_WALK_DURATION_MS,
    },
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

let charSeq = 0;
function nextCharacterId(name: string): string {
  charSeq += 1;
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'char';
  return `char-${Date.now()}-${charSeq}-${Math.random().toString(36).slice(2, 5)}-${slug}`;
}

interface ProjectSnapshot {
  projectName: string;
  characters: CharacterSlot[];
  activeCharacterId: string | null;
}

const DEFAULT_SET: AnimationSet = {
  id: 'set-default',
  name: 'Default',
  mapping: createEmptyMapping(),
};

const INITIAL_PROJECT: ProjectSnapshot = {
  projectName: '',
  characters: [],
  activeCharacterId: null,
};

function updateActiveCharacter(
  prev: ProjectSnapshot,
  updater: (ch: CharacterSlot) => CharacterSlot | null
): ProjectSnapshot {
  const target =
    (prev.activeCharacterId
      ? prev.characters.find((c) => c.id === prev.activeCharacterId)
      : null) ?? prev.characters[0];
  if (!target) return prev;
  const updated = updater(target);
  if (updated === target) return prev;
  if (updated === null) {
    const nextChars = prev.characters.filter((c) => c.id !== target.id);
    return {
      projectName: nextChars.length === 1 ? nextChars[0].name : prev.projectName,
      characters: nextChars,
      activeCharacterId: nextChars[0]?.id ?? null,
    };
  }
  const nextChars = prev.characters.map((c) => (c.id === target.id ? updated : c));
  return {
    ...prev,
    projectName: prev.characters.length === 1 ? updated.name : prev.projectName,
    characters: nextChars,
  };
}

const DEFAULT_SETTINGS: ViewerSettings = {
  mode: 'topdown',
  zoom: 6,
  moveSpeed: 40,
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

  const { projectName, characters, activeCharacterId } = history.present;
  const activeCharacter =
    (activeCharacterId ? characters.find((c) => c.id === activeCharacterId) : null) ??
    characters[0] ??
    null;
  const asset = activeCharacter?.asset ?? null;
  const sets = activeCharacter?.sets ?? [DEFAULT_SET];
  const activeSetId = activeCharacter?.activeSetId ?? DEFAULT_SET.id;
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
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryItems, setLibraryItems] = useState<SavedLibraryItem[]>([]);
  const [cloudLinks, setCloudLinks] = useState<SharedCloudLink[]>([]);
  const [activeLibraryId, setActiveLibraryId] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [autoSaveEnabled, setAutoSaveEnabledState] = useState<boolean>(() => getAutoSaveEnabled());
  const [autoSaving, setAutoSaving] = useState(false);
  const [gifExportClipId, setGifExportClipId] = useState<string | null>(null);
  const [slicerFile, setSlicerFile] = useState<File | null>(null);
  const [slicerDefaultAddChar, setSlicerDefaultAddChar] = useState(false);
  const [clientOverride, setClientOverride] = useState<{
    moveSpeed?: number;
    idleMs?: number | null;
    walkMs?: number | null;
  }>({});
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
      setHasUnsavedChanges(true);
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

  const refreshLibrary = useCallback(async () => {
    if (lockedClientMode) return;
    try {
      const [items, links] = await Promise.all([listLibraryItems(), listSharedCloudLinks()]);
      setLibraryItems(items);
      setCloudLinks(links);
    } catch {
      // Ignore if IndexedDB is unavailable in private browsing
    }
  }, [lockedClientMode]);

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  // Auto-restore last opened project on reload (Studio mode only)
  useEffect(() => {
    if (lockedClientMode) return;
    const lastId = getLastOpenedProjectId();
    if (!lastId) return;

    let cancelled = false;
    const restoreLast = async () => {
      try {
        const rec = await getLibraryRecord(lastId);
        if (!rec || cancelled) return;
        const hydrated = await deserializeShowcaseBundle(rec.bundle);
        if (cancelled) return;
        setHistory({
          past: [],
          present: {
            projectName: hydrated.projectName,
            characters: hydrated.characters,
            activeCharacterId: hydrated.activeCharacterId,
          },
          future: [],
        });
        setSettings((prev) => ({
          ...prev,
          ...hydrated.settings,
          clientMode: false,
        }));
        setActiveLibraryId(rec.id);
        setHasUnsavedChanges(false);
      } catch {
        setLastOpenedProjectId(null);
      }
    };
    void restoreLast();
    return () => {
      cancelled = true;
    };
  }, [lockedClientMode]);

  const handleToggleAutoSave = useCallback((enabled: boolean) => {
    setAutoSaveEnabledState(enabled);
    setAutoSaveEnabled(enabled);
  }, []);

  const handleSaveToLibrary = useCallback(
    async (asNewCopy = false, silent = false) => {
      if (!asset || lockedClientMode) return;
      try {
        if (silent) setAutoSaving(true);
        const baseName = projectName.trim() || asset.name;
        const saved = await saveProjectToLibrary({
          id: asNewCopy ? undefined : activeLibraryId ?? undefined,
          name: asNewCopy ? `${baseName} Copy` : baseName,
          asset,
          sets,
          activeSetId: activeSet.id,
          characters,
          activeCharacterId: activeCharacter?.id,
          settings,
        });
        setActiveLibraryId(saved.id);
        setLastOpenedProjectId(saved.id);
        setHasUnsavedChanges(false);
        await refreshLibrary();
        if (!silent) {
          showToast(asNewCopy ? `Saved copy "${saved.name}"` : `Saved "${saved.name}" to Library`);
        }
      } catch (err) {
        if (!silent) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to save to local library.');
        }
      } finally {
        if (silent) setAutoSaving(false);
      }
    },
    [
      asset,
      projectName,
      lockedClientMode,
      activeLibraryId,
      sets,
      activeSet.id,
      characters,
      activeCharacter?.id,
      settings,
      refreshLibrary,
      showToast,
    ]
  );

  // Debounced auto-save (~1.2s after any change) so reloading never loses work
  useEffect(() => {
    if (lockedClientMode || !autoSaveEnabled || !asset || !hasUnsavedChanges) return;
    const timer = window.setTimeout(() => {
      void handleSaveToLibrary(false, true);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [lockedClientMode, autoSaveEnabled, asset, hasUnsavedChanges, handleSaveToLibrary]);

  const handleNewBlankProject = useCallback(() => {
    setHistory({
      past: [],
      present: INITIAL_PROJECT,
      future: [],
    });
    setActiveLibraryId(null);
    setLastOpenedProjectId(null);
    setHasUnsavedChanges(false);
    setPreviewClipId(null);
    setErrorMsg(null);
    setLibraryOpen(false);
    showToast('Started new blank canvas');
  }, [showToast]);

  const handleLoadFromLibrary = useCallback(
    async (id: string) => {
      try {
        const rec = await getLibraryRecord(id);
        if (!rec) {
          showToast('Saved project not found');
          return;
        }
        const hydrated = await deserializeShowcaseBundle(rec.bundle);
        setHistory({
          past: [],
          present: {
            projectName: hydrated.projectName,
            characters: hydrated.characters,
            activeCharacterId: hydrated.activeCharacterId,
          },
          future: [],
        });
        setSettings((prev) => ({
          ...prev,
          ...hydrated.settings,
          clientMode: false,
        }));
        setActiveLibraryId(rec.id);
        setLastOpenedProjectId(rec.id);
        setHasUnsavedChanges(false);
        setPreviewClipId(null);
        setErrorMsg(null);
        setLibraryOpen(false);
        showToast(`Loaded "${rec.name}"`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load saved project.');
      }
    },
    [showToast]
  );

  const handleRenameLibrary = useCallback(
    async (id: string, name: string) => {
      const updated = await renameLibraryProject(id, name);
      if (!updated) return;
      if (activeLibraryId === id) {
        setHistory((h) => ({
          ...h,
          present: {
            ...h.present,
            projectName: updated.name,
            characters:
              h.present.characters.length === 1
                ? h.present.characters.map((ch) => ({
                    ...ch,
                    name: updated.name,
                    asset: { ...ch.asset, name: updated.name },
                  }))
                : h.present.characters,
          },
        }));
      }
      await refreshLibrary();
      showToast(`Renamed to "${updated.name}"`);
    },
    [activeLibraryId, refreshLibrary, showToast]
  );

  const handleDuplicateLibrary = useCallback(
    async (id: string) => {
      const copy = await duplicateLibraryProject(id);
      if (copy) {
        await refreshLibrary();
        showToast(`Duplicated "${copy.name}"`);
      }
    },
    [refreshLibrary, showToast]
  );

  const handleDeleteLibrary = useCallback(
    async (id: string) => {
      await deleteLibraryProject(id);
      if (activeLibraryId === id) {
        setActiveLibraryId(null);
        setLastOpenedProjectId(null);
        setHasUnsavedChanges(true);
      }
      await refreshLibrary();
      showToast('Deleted from Library');
    },
    [activeLibraryId, refreshLibrary, showToast]
  );

  const handleDeleteSelectedLibrary = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      await deleteLibraryProjects(ids);
      if (activeLibraryId && ids.includes(activeLibraryId)) {
        setActiveLibraryId(null);
        setLastOpenedProjectId(null);
        setHasUnsavedChanges(true);
      }
      await refreshLibrary();
      showToast(`Deleted ${ids.length} ${ids.length === 1 ? 'sprite' : 'sprites'}`);
    },
    [activeLibraryId, refreshLibrary, showToast]
  );

  const handleCloudLinkCreated = useCallback(
    async (link: SharedCloudLink) => {
      try {
        await saveSharedCloudLink(link);
        await refreshLibrary();
      } catch {
        // Non-fatal
      }
    },
    [refreshLibrary]
  );

  const handleDeleteCloudLink = useCallback(
    async (link: SharedCloudLink) => {
      try {
        const res = await fetch(`/api/showcase?id=${encodeURIComponent(link.id)}`, {
          method: 'DELETE',
          headers: { 'x-delete-token': link.deleteToken },
        });
        if (!res.ok && res.status !== 404) {
          const data = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(data?.error || 'Failed to revoke cloud link.');
        }
        await removeSharedCloudLinkRecord(link.id);
        await refreshLibrary();
        showToast('Cloud link deleted');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to delete cloud link.');
      }
    },
    [refreshLibrary, showToast]
  );

  const handleExportSingleLibrary = useCallback(async (id: string) => {
    const rec = await getLibraryRecord(id);
    if (!rec) return;
    const slug =
      rec.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'sprite';
    const blob = new Blob([JSON.stringify(rec.bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.showcase.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, []);

  const handleExportAllLibrary = useCallback(async () => {
    const records = await exportAllLibraryProjects();
    if (records.length === 0) return;
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      projects: records,
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `spritewalk-library-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Exported ${records.length} projects`);
  }, [showToast]);

  const handleImportLibraryBackup = useCallback(
    async (records: SavedLibraryRecord[]) => {
      const count = await importLibraryRecords(records);
      await refreshLibrary();
      showToast(`Imported ${count} ${count === 1 ? 'project' : 'projects'}`);
    },
    [refreshLibrary, showToast]
  );

  // Global Ctrl+S / Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y shortcuts (and block Ctrl+S in locked client view)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!lockedClientMode && asset) {
          void handleSaveToLibrary(false);
        }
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
  }, [
    lockedClientMode,
    asset,
    handleSaveToLibrary,
    history.past.length,
    history.future.length,
    handleUndo,
    handleRedo,
  ]);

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
              projectName: hydrated.projectName,
              characters: hydrated.characters,
              activeCharacterId: hydrated.activeCharacterId,
            },
            future: [],
          });
          setSettings((prev) => ({
            ...prev,
            ...hydrated.settings,
            zoom:
              fitInitialClientZoom(
                hydrated.asset.frameWidth,
                hydrated.asset.frameHeight,
                hydrated.settings.zoom ?? prev.zoom
              ) ?? prev.zoom,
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
              projectName: hydrated.projectName,
              characters: hydrated.characters,
              activeCharacterId: hydrated.activeCharacterId,
            },
            future: [],
          });
          setSettings((prev) => ({
            ...prev,
            ...hydrated.settings,
            zoom:
              fitInitialClientZoom(
                hydrated.asset.frameWidth,
                hydrated.asset.frameHeight,
                hydrated.settings.zoom ?? prev.zoom
              ) ?? prev.zoom,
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
              projectName: hydrated.projectName,
              characters: hydrated.characters,
              activeCharacterId: hydrated.activeCharacterId,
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
    (
      loaded: CharacterAsset,
      options?: { keepMode?: boolean; addAsCharacter?: boolean }
    ) => {
      const normalizedAsset: CharacterAsset = {
        ...loaded,
        clips: applyDefaultClipActiveFrames(loaded.clips),
      };
      const inferred = inferAnimationSets(normalizedAsset.clips);
      const newSlot: CharacterSlot = {
        id: nextCharacterId(normalizedAsset.name),
        name: normalizedAsset.name,
        asset: normalizedAsset,
        sets: inferred.sets,
        activeSetId: inferred.sets[0].id,
      };

      if (options?.addAsCharacter) {
        commitProject((prev) => {
          if (prev.characters.length === 0) {
            return {
              projectName: newSlot.name,
              characters: [newSlot],
              activeCharacterId: newSlot.id,
            };
          }
          const nextChars = [...prev.characters, newSlot];
          const nextName =
            prev.characters.length === 1 && prev.projectName === prev.characters[0].name
              ? `${prev.characters[0].name} & ${newSlot.name}`
              : prev.projectName || `${prev.characters[0].name} Pack`;
          return {
            projectName: nextName,
            characters: nextChars,
            activeCharacterId: newSlot.id,
          };
        });
        setPreviewClipId(null);
        setErrorMsg(null);
        showToast(`Added character "${newSlot.name}"`);
        return;
      }

      commitProject((prev) => {
        if (prev.characters.length > 1) {
          // Replace only the currently active character inside a multi-character pack
          return updateActiveCharacter(prev, () => newSlot);
        }
        return {
          projectName: newSlot.name,
          characters: [newSlot],
          activeCharacterId: newSlot.id,
        };
      });
      if (characters.length <= 1) {
        setActiveLibraryId(null);
      }
      setPreviewClipId(null);
      setErrorMsg(null);
      setSettings((prev) => ({
        ...prev,
        mode: options?.keepMode ? prev.mode : inferred.suggestedMode,
        zoom: recommendZoom(normalizedAsset.frameWidth, normalizedAsset.frameHeight),
      }));
    },
    [characters.length, commitProject, showToast]
  );

  const handleImportFiles = useCallback(
    async (fileInput: FileList | File[], addAsCharacter = false) => {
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
            projectName: hydrated.projectName,
            characters: hydrated.characters,
            activeCharacterId: hydrated.activeCharacterId,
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
            applyLoadedAsset(parsedAssets[0], { addAsCharacter });
          } else {
            const maxW = Math.max(...parsedAssets.map((a) => a.frameWidth));
            const maxH = Math.max(...parsedAssets.map((a) => a.frameHeight));
            // Compute distinguishing semantic tokens per file (excluding words shared by all files
            // and excluding generic action/direction tokens) so dropping "char_healthy.aseprite" +
            // "char_sick.aseprite" ALWAYS preserves "healthy" and "sick" on colliding tags!
            const rawTagNames = parsedAssets.flatMap((a) => a.clips.map((c) => c.name.toLowerCase()));
            const hasDuplicateTagNames = new Set(rawTagNames).size < rawTagNames.length;
            const fileSemanticLists = parsedAssets.map((a) => extractSemanticGroupTokens(a.name));
            const sharedTokens = new Set(
              (fileSemanticLists[0] ?? []).filter((tok) =>
                fileSemanticLists.every((list) => list.includes(tok))
              )
            );
            const mergedClips = parsedAssets.flatMap((a, fileIdx) => {
              const uniqueTokens = fileSemanticLists[fileIdx].filter((t) => !sharedTokens.has(t));
              const prefixLabel = uniqueTokens.length > 0 ? uniqueTokens.join('_') : a.name;
              return a.clips.map((clip) => {
                const clipGroupSet = new Set(extractSemanticGroupTokens(clip.name));
                const alreadyDistinguished =
                  uniqueTokens.length > 0 && uniqueTokens.every((t) => clipGroupSet.has(t));
                const resolvedName =
                  hasDuplicateTagNames && !alreadyDistinguished
                    ? `${prefixLabel}_${clip.name}`
                    : clip.name;
                return {
                  ...clip,
                  name: resolvedName,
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
                };
              });
            });
            applyLoadedAsset(
              {
                name:
                  parsedAssets[0].name.replace(
                    /[_-]?(idle|walk|run|down|up|left|right|side).*$/i,
                    ''
                  ) || 'Aseprite Character',
                sourceType: 'aseprite',
                frameWidth: maxW,
                frameHeight: maxH,
                clips: mergedClips,
              },
              { addAsCharacter }
            );
          }
          return;
        }

        const jsonFile = files.find((f) => /\.json$/i.test(f.name));
        const pngFiles = files.filter((f) => /\.(png|webp|gif)$/i.test(f.name));
        if (jsonFile && pngFiles.length >= 1) {
          const loaded = await loadAsepriteSpriteSheet(pngFiles[0], jsonFile);
          applyLoadedAsset(loaded, { addAsCharacter });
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
            setSlicerDefaultAddChar(addAsCharacter);
            setSlicerFile(singlePng);
            return;
          }
        }

        if (pngFiles.length > 0) {
          const loaded = await loadPngSequenceFiles(pngFiles, 110);
          applyLoadedAsset(loaded, { addAsCharacter });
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

  const handleAddCharacterFiles = useCallback(
    (fileInput: FileList | File[]) => {
      void handleImportFiles(fileInput, true);
    },
    [handleImportFiles]
  );

  const handleSelectCharacter = useCallback(
    (charId: string) => {
      setPreviewClipId(null);
      commitProject((prev) => ({ ...prev, activeCharacterId: charId }), false);
    },
    [commitProject]
  );

  const handleRenameCharacter = useCallback(
    (charId: string, name: string) => {
      commitProject(
        (prev) => {
          const nextChars = prev.characters.map((ch) =>
            ch.id === charId ? { ...ch, name, asset: { ...ch.asset, name } } : ch
          );
          return {
            ...prev,
            projectName: nextChars.length === 1 ? name : prev.projectName,
            characters: nextChars,
          };
        },
        false
      );
    },
    [commitProject]
  );

  const handleDeleteCharacter = useCallback(
    (charId: string) => {
      commitProject((prev) => {
        if (prev.characters.length <= 1) return prev;
        const idx = prev.characters.findIndex((c) => c.id === charId);
        const nextChars = prev.characters.filter((c) => c.id !== charId);
        const nextActiveId =
          prev.activeCharacterId === charId
            ? (nextChars[Math.max(0, idx - 1)]?.id ?? nextChars[0]?.id ?? null)
            : prev.activeCharacterId;
        return {
          ...prev,
          projectName: nextChars.length === 1 ? nextChars[0].name : prev.projectName,
          characters: nextChars,
          activeCharacterId: nextActiveId,
        };
      });
      setPreviewClipId(null);
      showToast('Character removed · Ctrl+Z to undo');
    },
    [commitProject, showToast]
  );

  const handleReorderCharacters = useCallback(
    (fromIndex: number, toIndex: number) => {
      commitProject((prev) => {
        if (
          fromIndex === toIndex ||
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= prev.characters.length ||
          toIndex >= prev.characters.length
        ) {
          return prev;
        }
        const nextChars = [...prev.characters];
        const [moved] = nextChars.splice(fromIndex, 1);
        nextChars.splice(toIndex, 0, moved);
        return {
          ...prev,
          characters: nextChars,
        };
      });
    },
    [commitProject]
  );

  const appendClipsToAsset = useCallback(
    (
      incomingClips: CharacterAsset['clips'],
      incomingW: number,
      incomingH: number,
      fallbackName?: string,
      incomingSetHint?: string
    ) => {
      const normalizedIncoming = applyDefaultClipActiveFrames(incomingClips);
      if (!asset) {
        applyLoadedAsset({
          name: fallbackName || normalizedIncoming[0]?.name || 'Character',
          sourceType: 'png-sequence',
          frameWidth: incomingW,
          frameHeight: incomingH,
          clips: normalizedIncoming,
        });
        return;
      }

      let createdSetName: string | null = null;

      commitProject((prev) =>
        updateActiveCharacter(prev, (ch) => {
          const nextW = Math.max(ch.asset.frameWidth, incomingW);
          const nextH = Math.max(ch.asset.frameHeight, incomingH);
          const nextClips = [...ch.asset.clips, ...normalizedIncoming];
          const active = ch.sets.find((s) => s.id === ch.activeSetId) ?? ch.sets[0];
          const activeAlreadyPopulated = active ? isMappingPopulated(active.mapping) : false;

          // Detect if the appended clips represent a distinct new group (e.g. appending sick.aseprite
          // onto an already-mapped Healthy/Default character). Never mix them into the existing set!
          const incomingTokens = new Set([
            ...(incomingSetHint ? extractSemanticGroupTokens(incomingSetHint) : []),
            ...normalizedIncoming.flatMap((c) => extractSemanticGroupTokens(c.name)),
          ]);
          const activeTokens = new Set(active ? extractSemanticGroupTokens(active.name) : []);
          const existingSetTokens = new Set(
            ch.sets.flatMap((s) => extractSemanticGroupTokens(s.name))
          );
          const incomingHasDistinctGroup =
            activeAlreadyPopulated &&
            normalizedIncoming.length >= 2 &&
            incomingTokens.size > 0 &&
            !Array.from(incomingTokens).some((t) => activeTokens.has(t)) &&
            !Array.from(incomingTokens).some((t) => existingSetTokens.has(t));

          if (incomingHasDistinctGroup) {
            const hintToken =
              (incomingSetHint ? extractSemanticGroupTokens(incomingSetHint)[0] : undefined) ??
              Array.from(incomingTokens)[0];
            const setName = hintToken
              ? hintToken.charAt(0).toUpperCase() + hintToken.slice(1)
              : `Set ${ch.sets.length + 1}`;
            const newInferred = inferAnimationMapping(normalizedIncoming, setName);
            const newSet: AnimationSet = {
              id: nextAnimationSetId(hintToken || 'appended'),
              name: setName,
              mapping: newInferred.mapping,
            };
            createdSetName = setName;
            return {
              ...ch,
              asset: {
                ...ch.asset,
                frameWidth: nextW,
                frameHeight: nextH,
                clips: nextClips,
              },
              sets: [...ch.sets, newSet],
              activeSetId: newSet.id,
            };
          }

          // Otherwise only fill empty slots in the active set from the incoming clips themselves
          const activeHint = active?.name;
          const activeHintTokens = activeHint ? extractSemanticGroupTokens(activeHint) : [];
          const matchingIncoming =
            activeHintTokens.length > 0
              ? normalizedIncoming.filter((c) => {
                  const ct = new Set(extractSemanticGroupTokens(c.name));
                  return activeHintTokens.some((t) => ct.has(t));
                })
              : normalizedIncoming;

          const inferred =
            matchingIncoming.length > 0
              ? inferAnimationMapping(matchingIncoming, activeHint)
              : null;

          const nextSets = ch.sets.map((s) => {
            if (s.id !== active?.id || !inferred) return s;
            const m = s.mapping;
            return {
              ...s,
              mapping: {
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
                slotFrameLimit: {
                  ...(inferred.mapping.slotFrameLimit ?? {}),
                  ...(m.slotFrameLimit ?? {}),
                },
              },
            };
          });

          return {
            ...ch,
            asset: {
              ...ch.asset,
              frameWidth: nextW,
              frameHeight: nextH,
              clips: nextClips,
            },
            sets: nextSets,
          };
        })
      );

      if (createdSetName) {
        showToast(`Created separate "${createdSetName}" set`);
      }
    },
    [asset, applyLoadedAsset, commitProject, showToast]
  );

  const handleAddClipFiles = useCallback(
    async (fileInput: FileList | File[], clipName: string, durationMs: number) => {
      const files = Array.from(fileInput);
      if (files.length === 0) return;
      setErrorMsg(null);
      try {
        const aseFiles = files.filter((f) => /\.(aseprite|ase)$/i.test(f.name));
        if (aseFiles.length > 0) {
          if (!asset && aseFiles.length > 1) {
            await handleImportFiles(aseFiles);
            return;
          }
          const seenNames = new Set((asset?.clips ?? []).map((c) => c.name.toLowerCase()));
          for (const aseFile of aseFiles) {
            const buf = await aseFile.arrayBuffer();
            const parsed = parseAsepriteBuffer(buf, aseFile.name);
            const fileSemantic = extractSemanticGroupTokens(parsed.name);
            const hasCollision = parsed.clips.some((c) => seenNames.has(c.name.toLowerCase()));
            const disambiguated = parsed.clips.map((clip) => {
              const clipSemantic = new Set(extractSemanticGroupTokens(clip.name));
              const missingFileToken =
                fileSemantic.length > 0 && !fileSemantic.every((t) => clipSemantic.has(t));
              const needsPrefix =
                seenNames.has(clip.name.toLowerCase()) || (hasCollision && missingFileToken);
              const nextName = needsPrefix ? `${parsed.name}_${clip.name}` : clip.name;
              seenNames.add(nextName.toLowerCase());
              return nextName !== clip.name ? { ...clip, name: nextName } : clip;
            });
            appendClipsToAsset(
              disambiguated,
              parsed.frameWidth,
              parsed.frameHeight,
              parsed.name,
              parsed.name
            );
          }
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
    [asset, appendClipsToAsset, handleImportFiles]
  );

  const handleApplySlicedSheet = useCallback(
    (sliced: CharacterAsset, action: 'replace' | 'append' | 'add-character') => {
      if (action === 'append' && asset) {
        appendClipsToAsset(sliced.clips, sliced.frameWidth, sliced.frameHeight, sliced.name);
      } else if (action === 'add-character') {
        applyLoadedAsset(sliced, { addAsCharacter: true });
      } else {
        applyLoadedAsset(sliced);
      }
      setSlicerDefaultAddChar(false);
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
      commitProject((prev) =>
        updateActiveCharacter(prev, (ch) => {
          const nextClips = ch.asset.clips.filter((c) => c.id !== clipId);
          const nextSets = ch.sets.map((s) => ({
            ...s,
            mapping: cleanMappingClipRefs(s.mapping, clipId),
          }));
          if (nextClips.length === 0) {
            return null;
          }
          return {
            ...ch,
            asset: { ...ch.asset, clips: nextClips },
            sets: nextSets,
          };
        })
      );
      if (previewClipId === clipId) setPreviewClipId(null);
      showToast('Clip deleted · Ctrl+Z to undo');
    },
    [commitProject, previewClipId, showToast]
  );

  const handleUpdateClipDuration = useCallback(
    (clipId: string, durationMs: number) => {
      const clamped = Math.max(0, Math.min(10000, Math.round(durationMs)));
      commitProject((prev) =>
        updateActiveCharacter(prev, (ch) => ({
          ...ch,
          asset: {
            ...ch.asset,
            clips: ch.asset.clips.map((c) =>
              c.id === clipId
                ? { ...c, frames: c.frames.map((f) => ({ ...f, duration: clamped })) }
                : c
            ),
          },
        }))
      );
    },
    [commitProject]
  );

  const handleUpdateClipActiveFrames = useCallback(
    (clipId: string, activeFrames: number | undefined) => {
      commitProject((prev) =>
        updateActiveCharacter(prev, (ch) => ({
          ...ch,
          asset: {
            ...ch.asset,
            clips: ch.asset.clips.map((c) => {
              if (c.id !== clipId) return c;
              const normalized =
                activeFrames === undefined || activeFrames >= c.frames.length
                  ? undefined
                  : Math.max(1, Math.round(activeFrames));
              return { ...c, activeFrames: normalized };
            }),
          },
        }))
      );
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
        id: `flip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${newName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        name: newName,
        frames: flippedFrames,
        loopDirection: source.loopDirection,
      };

      commitProject((prev) =>
        updateActiveCharacter(prev, (ch) => {
          const nextSets = ch.sets.map((s) => {
            if (s.id !== ch.activeSetId) return s;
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
            ...ch,
            asset: { ...ch.asset, clips: [...ch.asset.clips, newClip] },
            sets: nextSets,
          };
        })
      );
    },
    [asset, commitProject]
  );

  // Mapping & Animation Sets handlers
  const handleMappingChange = useCallback(
    (nextMapping: AnimationMapping) => {
      setPreviewClipId(null);
      commitProject((prev) =>
        updateActiveCharacter(prev, (ch) => {
          const targetId = ch.sets.some((s) => s.id === ch.activeSetId)
            ? ch.activeSetId
            : ch.sets[0]?.id;
          return {
            ...ch,
            sets: ch.sets.map((s) => (s.id === targetId ? { ...s, mapping: nextMapping } : s)),
          };
        })
      );
    },
    [commitProject]
  );

  const handleSelectSet = useCallback(
    (setId: string) => {
      setPreviewClipId(null);
      commitProject(
        (prev) => updateActiveCharacter(prev, (ch) => ({ ...ch, activeSetId: setId })),
        false
      );
    },
    [commitProject]
  );

  const handleCreateSet = useCallback(
    (duplicateCurrent = false) => {
      setPreviewClipId(null);
      commitProject((prev) =>
        updateActiveCharacter(prev, (ch) => {
          const current = ch.sets.find((s) => s.id === ch.activeSetId) ?? ch.sets[0];
          const nextIdx = ch.sets.length + 1;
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
            id: nextAnimationSetId(`set${nextIdx}`),
            name: duplicateCurrent ? `${current.name} Copy` : `Set ${nextIdx}`,
            mapping: baseMapping,
          };
          return {
            ...ch,
            sets: [...ch.sets, newSet],
            activeSetId: newSet.id,
          };
        })
      );
    },
    [commitProject]
  );

  const handleRenameSet = useCallback(
    (setId: string, name: string) => {
      commitProject(
        (prev) =>
          updateActiveCharacter(prev, (ch) => ({
            ...ch,
            sets: ch.sets.map((s) => (s.id === setId ? { ...s, name } : s)),
          })),
        false
      );
    },
    [commitProject]
  );

  const handleDeleteSet = useCallback(
    (setId: string) => {
      commitProject((prev) =>
        updateActiveCharacter(prev, (ch) => {
          if (ch.sets.length <= 1) return ch;
          const nextSets = ch.sets.filter((s) => s.id !== setId);
          const nextActiveId = ch.activeSetId === setId ? nextSets[0].id : ch.activeSetId;
          return {
            ...ch,
            sets: nextSets,
            activeSetId: nextActiveId,
          };
        })
      );
      showToast('Set deleted · Ctrl+Z to undo');
    },
    [commitProject, showToast]
  );

  const updateSettings = useCallback((patch: Partial<ViewerSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    if (
      patch.mode !== undefined ||
      patch.zoom !== undefined ||
      patch.moveSpeed !== undefined ||
      patch.animSpeed !== undefined ||
      patch.stage !== undefined ||
      patch.allowDiagonal !== undefined ||
      patch.enableJump !== undefined
    ) {
      setHasUnsavedChanges(true);
    }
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

  const hasClientOverride =
    clientOverride.moveSpeed !== undefined ||
    clientOverride.idleMs !== undefined ||
    clientOverride.walkMs !== undefined;

  const effectiveSettings: ViewerSettings = useMemo(() => {
    if (settings.clientMode && clientOverride.moveSpeed !== undefined) {
      return { ...settings, moveSpeed: clientOverride.moveSpeed };
    }
    return settings;
  }, [settings, clientOverride.moveSpeed]);

  const effectiveMapping: AnimationMapping = useMemo(() => {
    if (
      settings.clientMode &&
      (clientOverride.idleMs !== undefined || clientOverride.walkMs !== undefined)
    ) {
      const nextGroup = { ...(mapping.groupDurationMs ?? {}) };
      if (clientOverride.idleMs !== undefined) {
        if (clientOverride.idleMs === null) delete nextGroup.idle;
        else nextGroup.idle = clientOverride.idleMs;
      }
      if (clientOverride.walkMs !== undefined) {
        if (clientOverride.walkMs === null) delete nextGroup.walk;
        else nextGroup.walk = clientOverride.walkMs;
      }
      return {
        ...mapping,
        groupDurationMs: nextGroup,
      };
    }
    return mapping;
  }, [settings.clientMode, mapping, clientOverride.idleMs, clientOverride.walkMs]);

  return (
    <div
      className={`app-shell ${lockedClientMode ? 'locked-client' : ''}`}
      onContextMenu={(e) => {
        if (lockedClientMode) e.preventDefault();
      }}
      onDragOver={(e) => {
        if (settings.clientMode || lockedClientMode) return;
        if (!Array.from(e.dataTransfer.types).includes('Files')) return;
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
      <header className={`app-header ${settings.clientMode ? 'client-header' : ''}`}>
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
            <span className="asset-title">
              {asset ? (characters.length > 1 ? projectName || asset.name : asset.name) : 'SpriteWalk'}
            </span>
            {asset && (
              <>
                <span className="header-divider" />
                <div className="hud-inline">
                  <span className={`state-dot ${isMovingState ? 'moving' : ''}`} />
                  {characters.length > 1 && activeCharacter && !previewClipId && (
                    <>
                      <strong>{activeCharacter.name}</strong>
                      <span>·</span>
                    </>
                  )}
                  {sets.length > 1 && !previewClipId && (
                    <>
                      <strong>{activeSet.name}</strong>
                      <span>·</span>
                    </>
                  )}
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
              <div className="zoom-stepper mobile-client-zoom">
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
              {asset && (
                <ClientTuningPopover
                  moveSpeed={effectiveSettings.moveSpeed}
                  idleMs={effectiveMapping.groupDurationMs?.idle}
                  walkMs={effectiveMapping.groupDurationMs?.walk}
                  isModified={hasClientOverride}
                  onChangeMoveSpeed={(val) =>
                    setClientOverride((prev) => ({ ...prev, moveSpeed: val }))
                  }
                  onChangeIdleMs={(val) =>
                    setClientOverride((prev) => ({ ...prev, idleMs: val ?? null }))
                  }
                  onChangeWalkMs={(val) =>
                    setClientOverride((prev) => ({ ...prev, walkMs: val ?? null }))
                  }
                  onReset={() => setClientOverride({})}
                />
              )}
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
                  onClick={() => {
                    setClientOverride({});
                    updateSettings({ clientMode: false });
                  }}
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
                onClick={() => setLibraryOpen(true)}
                title="Open personal saved library"
              >
                <FolderOpen size={13} /> Library
                {libraryItems.length > 0 && (
                  <span className="header-count-pill">{libraryItems.length}</span>
                )}
              </button>
              <button
                type="button"
                className="header-btn"
                disabled={!asset}
                onClick={() => void handleSaveToLibrary(false)}
                title={
                  autoSaveEnabled
                    ? 'Auto-save is ON · Click or press Ctrl+S to save now'
                    : 'Save to personal library (Ctrl+S)'
                }
              >
                <Save size={13} />
                {autoSaving
                  ? 'Saving…'
                  : activeLibraryId && !hasUnsavedChanges
                    ? 'Saved'
                    : 'Save'}
                {asset && hasUnsavedChanges && !autoSaving && <span className="unsaved-dot" />}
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
              mapping={effectiveMapping}
              sets={sets}
              activeSetId={activeSet.id}
              onSelectSet={handleSelectSet}
              characters={characters}
              activeCharacterId={activeCharacter?.id ?? ''}
              onSelectCharacter={handleSelectCharacter}
              settings={effectiveSettings}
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
                      {libraryItems.length > 0 && (
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => setLibraryOpen(true)}
                        >
                          <FolderOpen size={14} /> My Library ({libraryItems.length})
                        </button>
                      )}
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
            characters={characters}
            activeCharacterId={activeCharacter?.id ?? ''}
            sets={sets}
            activeSetId={activeSet.id}
            mapping={mapping}
            settings={settings}
            previewClipId={previewClipId}
            errorMsg={errorMsg}
            onImportFiles={(files) => void handleImportFiles(files, false)}
            onAddCharacterFiles={handleAddCharacterFiles}
            onSelectCharacter={handleSelectCharacter}
            onRenameCharacter={handleRenameCharacter}
            onDeleteCharacter={handleDeleteCharacter}
            onReorderCharacters={handleReorderCharacters}
            onOpenSpriteSheetSlicer={(file) => {
              setSlicerDefaultAddChar(false);
              setSlicerFile(file);
            }}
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

      {!lockedClientMode && libraryOpen && (
        <LibraryModal
          items={libraryItems}
          cloudLinks={cloudLinks}
          activeProjectId={activeLibraryId}
          hasActiveAsset={Boolean(asset)}
          hasUnsavedChanges={hasUnsavedChanges}
          autoSaveEnabled={autoSaveEnabled}
          onToggleAutoSave={handleToggleAutoSave}
          onClose={() => setLibraryOpen(false)}
          onNewBlank={handleNewBlankProject}
          onSaveCurrent={() => void handleSaveToLibrary(false)}
          onSaveAsNew={() => void handleSaveToLibrary(true)}
          onLoadProject={(id) => void handleLoadFromLibrary(id)}
          onRenameProject={(id, name) => void handleRenameLibrary(id, name)}
          onDuplicateProject={(id) => void handleDuplicateLibrary(id)}
          onDeleteProject={(id) => void handleDeleteLibrary(id)}
          onDeleteSelectedProjects={(ids) => void handleDeleteSelectedLibrary(ids)}
          onDeleteCloudLink={handleDeleteCloudLink}
          onExportSingle={(id) => void handleExportSingleLibrary(id)}
          onExportAllBackup={() => void handleExportAllLibrary()}
          onImportBackup={(records) => void handleImportLibraryBackup(records)}
        />
      )}

      {!lockedClientMode && shareOpen && asset && (
        <ShareModal
          projectName={projectName || asset.name}
          asset={asset}
          sets={sets}
          activeSetId={activeSet.id}
          characters={characters}
          activeCharacterId={activeCharacter?.id ?? ''}
          settings={settings}
          onClose={() => setShareOpen(false)}
          onEnterClientMode={() => updateSettings({ clientMode: true })}
          onCloudLinkCreated={(link) => void handleCloudLinkCreated(link)}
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
          hasExistingCharacter={Boolean(asset)}
          defaultAddCharacter={slicerDefaultAddChar}
          onClose={() => {
            setSlicerFile(null);
            setSlicerDefaultAddChar(false);
          }}
          onApply={handleApplySlicedSheet}
        />
      )}
    </div>
  );
};

export default App;
