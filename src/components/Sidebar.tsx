import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Film,
  FlipHorizontal2,
  Grid3X3,
  GripVertical,
  Play,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AnimationClip,
  AnimationMapping,
  AnimationSet,
  CharacterAsset,
  CharacterSlot,
  StagePreset,
  ViewerSettings,
} from '../types';
import { AnimationMapper } from './AnimationMapper';
import { classifyClipKind, MAX_WALK_FRAMES } from '../loaders/autoMapper';

interface SidebarProps {
  asset: CharacterAsset | null;
  characters: CharacterSlot[];
  activeCharacterId: string;
  sets: AnimationSet[];
  activeSetId: string;
  mapping: AnimationMapping;
  settings: ViewerSettings;
  previewClipId: string | null;
  errorMsg: string | null;
  onImportFiles: (files: FileList | File[]) => void;
  onAddCharacterFiles: (files: FileList | File[]) => void;
  onSelectCharacter: (charId: string) => void;
  onRenameCharacter: (charId: string, name: string) => void;
  onDeleteCharacter: (charId: string) => void;
  onReorderCharacters: (fromIndex: number, toIndex: number) => void;
  onOpenSpriteSheetSlicer: (file: File) => void;
  onAddClipFiles: (files: FileList | File[], clipName: string, durationMs: number) => void;
  onLoadDemo: (kind: 'topdown' | 'sidescroller') => void;
  onSelectPreviewClip: (clipId: string | null) => void;
  onDeleteClip: (clipId: string) => void;
  onDuplicateFlippedClip: (clipId: string) => void;
  onExportGifClip: (clipId: string) => void;
  onUpdateClipDuration: (clipId: string, durationMs: number) => void;
  onUpdateClipActiveFrames: (clipId: string, activeFrames: number | undefined) => void;
  onSelectSet: (setId: string) => void;
  onCreateSet: (duplicateCurrent?: boolean) => void;
  onRenameSet: (setId: string, name: string) => void;
  onDeleteSet: (setId: string) => void;
  onMappingChange: (next: AnimationMapping) => void;
  onSettingsChange: (patch: Partial<ViewerSettings>) => void;
}

const STAGE_OPTIONS: { id: StagePreset; label: string; swatch: string }[] = [
  { id: 'grid-dark', label: 'Dark Grid', swatch: '#111113' },
  { id: 'grid-light', label: 'Light Grid', swatch: '#f4f4f5' },
  { id: 'meadow', label: 'Meadow', swatch: '#3d7a4a' },
  { id: 'dungeon', label: 'Dungeon', swatch: '#282b3a' },
  { id: 'solid-dark', label: 'Solid Dark', swatch: '#09090b' },
  { id: 'solid-light', label: 'Solid Light', swatch: '#fafafa' },
  { id: 'chroma-green', label: 'Chroma', swatch: '#00e65b' },
];

const ClipThumb: React.FC<{ clip: AnimationClip }> = ({ clip }) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const first = clip.frames[0];
    if (!canvas || !first) return;
    canvas.width = first.width;
    canvas.height = first.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(first.canvas, 0, 0);
    }
  }, [clip]);

  return <canvas ref={ref} className="clip-thumb-canvas" />;
};

const DurationInput: React.FC<{
  value: number;
  min?: number;
  max?: number;
  onCommit: (val: number) => void;
}> = ({ value, min = 0, max = 10000, onCommit }) => {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commitDraft = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === '') {
      setDraft(String(value));
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(min, Math.min(max, Math.round(parsed)));
      setDraft(String(clamped));
      onCommit(clamped);
    } else {
      setDraft(String(value));
    }
  };

  return (
    <div className="ms-input-wrap" title={`Frame duration (${min}–${max} ms)`}>
      <input
        type="text"
        inputMode="numeric"
        className="ms-mini-input"
        value={draft}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const digitsOnly = e.target.value.replace(/[^0-9]/g, '').slice(0, 5);
          setDraft(digitsOnly);
          if (digitsOnly !== '') {
            const parsed = Number(digitsOnly);
            if (parsed >= min && parsed <= max) {
              onCommit(parsed);
            }
          }
        }}
        onBlur={() => {
          setFocused(false);
          commitDraft(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitDraft(draft);
            e.currentTarget.blur();
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            const next = Math.min(max, (Number(draft) || 0) + 10);
            setDraft(String(next));
            onCommit(next);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            const next = Math.max(min, (Number(draft) || 0) - 10);
            setDraft(String(next));
            onCommit(next);
          }
        }}
      />
      <span className="ms-unit">ms</span>
    </div>
  );
};

const ClipFramesInput: React.FC<{
  totalFrames: number;
  maxAllowed?: number;
  activeFrames: number | undefined;
  onCommit: (val: number | undefined) => void;
}> = ({ totalFrames, maxAllowed, activeFrames, onCommit }) => {
  const cap = maxAllowed ? Math.min(totalFrames, maxAllowed) : totalFrames;
  const effective = activeFrames ? Math.min(cap, Math.max(1, activeFrames)) : cap;
  const [draft, setDraft] = useState(String(effective));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(String(effective));
  }, [effective, focused]);

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === '') {
      setDraft(String(cap));
      onCommit(cap >= totalFrames ? undefined : cap);
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(1, Math.min(cap, Math.round(parsed)));
      setDraft(String(clamped));
      onCommit(clamped >= totalFrames ? undefined : clamped);
    } else {
      setDraft(String(effective));
    }
  };

  const isTrimmed = activeFrames !== undefined && activeFrames < totalFrames;

  return (
    <div
      className={`clip-frames-wrap ${isTrimmed ? 'trimmed' : ''}`}
      title={`Usable frames for this clip (1–${cap})`}
    >
      <input
        type="text"
        inputMode="numeric"
        className="clip-frames-input"
        value={draft}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 3);
          setDraft(digits);
          if (digits !== '') {
            const parsed = Number(digits);
            if (parsed >= 1 && parsed <= cap) {
              onCommit(parsed >= totalFrames ? undefined : parsed);
            }
          }
        }}
        onBlur={() => {
          setFocused(false);
          commit(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit(draft);
            e.currentTarget.blur();
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            const next = Math.min(cap, (Number(draft) || 1) + 1);
            setDraft(String(next));
            onCommit(next >= totalFrames ? undefined : next);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            const next = Math.max(1, (Number(draft) || 1) - 1);
            setDraft(String(next));
            onCommit(next >= totalFrames ? undefined : next);
          }
        }}
      />
      <span className="ms-unit">/{cap}f</span>
    </div>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({
  asset,
  characters,
  activeCharacterId,
  sets,
  activeSetId,
  mapping,
  settings,
  previewClipId,
  errorMsg,
  onImportFiles,
  onAddCharacterFiles,
  onSelectCharacter,
  onRenameCharacter,
  onDeleteCharacter,
  onReorderCharacters,
  onOpenSpriteSheetSlicer,
  onAddClipFiles,
  onLoadDemo,
  onSelectPreviewClip,
  onDeleteClip,
  onDuplicateFlippedClip,
  onExportGifClip,
  onUpdateClipDuration,
  onUpdateClipActiveFrames,
  onSelectSet,
  onCreateSet,
  onRenameSet,
  onDeleteSet,
  onMappingChange,
  onSettingsChange,
}) => {
  const [tab, setTab] = useState<'import' | 'mapping' | 'stage'>('import');
  const [dragOver, setDragOver] = useState(false);
  const [charDragOver, setCharDragOver] = useState(false);
  const [draggingCharIdx, setDraggingCharIdx] = useState<number | null>(null);
  const [dropTargetCharIdx, setDropTargetCharIdx] = useState<number | null>(null);
  const [newClipName, setNewClipName] = useState('walk');
  const [newClipFpsText, setNewClipFpsText] = useState('9');

  const mainInputRef = useRef<HTMLInputElement>(null);
  const addCharInputRef = useRef<HTMLInputElement>(null);
  const addClipInputRef = useRef<HTMLInputElement>(null);
  const slicerInputRef = useRef<HTMLInputElement>(null);

  const clips = asset?.clips ?? [];
  const activeCharacter = characters.find((c) => c.id === activeCharacterId) ?? characters[0] ?? null;

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onImportFiles(e.dataTransfer.files);
    }
  };

  return (
    <aside className="studio-sidebar">
      <div className="sidebar-tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'import' ? 'active' : ''}`}
          onClick={() => setTab('import')}
        >
          Assets
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'mapping' ? 'active' : ''}`}
          onClick={() => setTab('mapping')}
        >
          Mapping
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'stage' ? 'active' : ''}`}
          onClick={() => setTab('stage')}
        >
          Stage
        </button>
      </div>

      <div className="sidebar-scroll">
        {tab === 'import' && (
          <>
            {characters.length > 0 && activeCharacter && (
              <div
                className={`inspector-section char-pack-section ${charDragOver ? 'drag-over' : ''}`}
                onDragOver={(e) => {
                  if (!Array.from(e.dataTransfer.types).includes('Files')) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setCharDragOver(true);
                }}
                onDragLeave={() => setCharDragOver(false)}
                onDrop={(e) => {
                  if (!e.dataTransfer.files?.length) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setCharDragOver(false);
                  onAddCharacterFiles(e.dataTransfer.files);
                }}
              >
                <div className="section-header-inline">
                  <div className="section-title">Characters ({characters.length})</div>
                  <input
                    ref={addCharInputRef}
                    type="file"
                    multiple
                    accept=".ase,.aseprite,.png,.json,.webp"
                    hidden
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        onAddCharacterFiles(e.target.files);
                        e.target.value = '';
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => addCharInputRef.current?.click()}
                    title="Add another separate character (e.g. Cow alongside Cat) into this showcase"
                  >
                    <Plus size={12} /> Add Character
                  </button>
                </div>

                <div className="char-pack-list">
                  {characters.map((ch, idx) => {
                    const isActive = ch.id === activeCharacter.id;
                    const firstClip = ch.asset.clips[0];
                    const isDragging = draggingCharIdx === idx;
                    const isDropTarget =
                      dropTargetCharIdx === idx && draggingCharIdx !== null && draggingCharIdx !== idx;
                    return (
                      <div
                        key={ch.id}
                        draggable={characters.length > 1}
                        onDragStart={(e) => {
                          setDraggingCharIdx(idx);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', ch.id);
                        }}
                        onDragOver={(e) => {
                          if (draggingCharIdx === null) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dropTargetCharIdx !== idx) setDropTargetCharIdx(idx);
                        }}
                        onDragLeave={() => {
                          if (dropTargetCharIdx === idx) setDropTargetCharIdx(null);
                        }}
                        onDrop={(e) => {
                          if (draggingCharIdx === null) return;
                          e.preventDefault();
                          e.stopPropagation();
                          if (draggingCharIdx !== idx) {
                            onReorderCharacters(draggingCharIdx, idx);
                          }
                          setDraggingCharIdx(null);
                          setDropTargetCharIdx(null);
                        }}
                        onDragEnd={() => {
                          setDraggingCharIdx(null);
                          setDropTargetCharIdx(null);
                        }}
                        className={`char-pack-row ${isActive ? 'active' : ''} ${isDragging ? 'dragging' : ''} ${isDropTarget ? 'drop-target' : ''}`}
                        onClick={() => onSelectCharacter(ch.id)}
                      >
                        {characters.length > 1 && (
                          <span className="char-drag-handle" title="Drag to reorder">
                            <GripVertical size={12} />
                          </span>
                        )}
                        <div className="clip-thumb-box char-thumb-sm">
                          {firstClip && <ClipThumb clip={firstClip} />}
                        </div>
                        <div className="clip-info">
                          <div className="clip-name">{ch.name}</div>
                          <div className="clip-meta">
                            {ch.asset.frameWidth}×{ch.asset.frameHeight} · {ch.sets.length}{' '}
                            {ch.sets.length === 1 ? 'set' : 'sets'} · {ch.asset.clips.length}c
                          </div>
                        </div>
                        {characters.length > 1 && (
                          <div className="char-row-actions" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="mini-icon-btn"
                              disabled={idx === 0}
                              title="Move up"
                              onClick={() => onReorderCharacters(idx, idx - 1)}
                            >
                              <ChevronUp size={12} />
                            </button>
                            <button
                              type="button"
                              className="mini-icon-btn"
                              disabled={idx === characters.length - 1}
                              title="Move down"
                              onClick={() => onReorderCharacters(idx, idx + 1)}
                            >
                              <ChevronDown size={12} />
                            </button>
                            <button
                              type="button"
                              className="mini-icon-btn danger"
                              title="Remove character (Ctrl+Z to undo)"
                              onClick={() => onDeleteCharacter(ch.id)}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="inline-form">
                  <input
                    type="text"
                    className="studio-input"
                    value={activeCharacter.name}
                    placeholder="Character name (e.g. Cat)"
                    onChange={(e) => onRenameCharacter(activeCharacter.id, e.target.value)}
                  />
                </div>
                <p className="muted-note">
                  Each character keeps its own clips, sets &amp; size — share all in 1 link.
                </p>
              </div>
            )}

            <div className="inspector-section">
              <div
                className={`dropzone ${dragOver ? 'drag-over' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                onClick={() => mainInputRef.current?.click()}
              >
                <input
                  ref={mainInputRef}
                  type="file"
                  multiple
                  accept=".ase,.aseprite,.png,.json,.webp"
                  hidden
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      onImportFiles(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
                <div className="dropzone-icon">
                  <Upload size={18} />
                </div>
                <div className="dropzone-title">
                  {characters.length > 0 ? 'Replace active character' : 'Drop .aseprite or sprite sheet'}
                </div>
                <div className="dropzone-sub">
                  .aseprite / .ase · PNG sheet · .png + .json · PNG seq
                </div>
              </div>

              <input
                ref={slicerInputRef}
                type="file"
                accept=".png,.webp"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onOpenSpriteSheetSlicer(file);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                className="btn-secondary full"
                onClick={() => slicerInputRef.current?.click()}
              >
                <Grid3X3 size={13} /> Slice PNG Sprite Sheet
              </button>

              {errorMsg && <div className="error-banner">{errorMsg}</div>}
            </div>

            <div className="inspector-section">
              <div className="section-header-inline">
                <div className="section-title">Clips ({clips.length})</div>
                {asset && (
                  <span className="dim-pill">
                    {asset.frameWidth}×{asset.frameHeight}px
                  </span>
                )}
              </div>

              {clips.length === 0 ? (
                <div className="empty-mini">No clips loaded yet.</div>
              ) : (
                <div className="clip-list">
                  {clips.map((clip) => {
                    const isPreview = previewClipId === clip.id;
                    const avgMs = Math.round(
                      clip.frames.reduce((s, f) => s + f.duration, 0) /
                        Math.max(1, clip.frames.length)
                    );
                    return (
                      <div
                        key={clip.id}
                        className={`clip-row ${isPreview ? 'active' : ''}`}
                        onClick={() => onSelectPreviewClip(isPreview ? null : clip.id)}
                      >
                        <div className="clip-row-main">
                          <div className="clip-thumb-box">
                            <ClipThumb clip={clip} />
                          </div>
                          <div className="clip-info">
                            <div className="clip-name">{clip.name}</div>
                            <div className="clip-meta">
                              {clip.activeFrames ?? clip.frames.length}f · {clip.loopDirection}
                            </div>
                          </div>
                          <div className="clip-actions" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="mini-icon-btn"
                              title="Export clip as GIF (100%–5000%)"
                              onClick={() => onExportGifClip(clip.id)}
                            >
                              <Film size={12} />
                            </button>
                            <button
                              type="button"
                              className="mini-icon-btn"
                              title="Duplicate horizontally flipped clip"
                              onClick={() => onDuplicateFlippedClip(clip.id)}
                            >
                              <FlipHorizontal2 size={12} />
                            </button>
                            <button
                              type="button"
                              className={`mini-icon-btn ${isPreview ? 'active' : ''}`}
                              title="Inspect clip"
                              onClick={() => onSelectPreviewClip(isPreview ? null : clip.id)}
                            >
                              <Play size={11} />
                            </button>
                            <button
                              type="button"
                              className="mini-icon-btn danger"
                              title="Delete clip (Ctrl+Z to undo)"
                              onClick={() => onDeleteClip(clip.id)}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                        <div className="clip-row-controls" onClick={(e) => e.stopPropagation()}>
                          <DurationInput
                            value={avgMs}
                            min={0}
                            max={10000}
                            onCommit={(val) => onUpdateClipDuration(clip.id, val)}
                          />
                          {clip.frames.length > 1 && (
                            <ClipFramesInput
                              totalFrames={clip.frames.length}
                              maxAllowed={
                                classifyClipKind(clip.name) === 'walk'
                                  ? MAX_WALK_FRAMES
                                  : undefined
                              }
                              activeFrames={clip.activeFrames}
                              onCommit={(val) => onUpdateClipActiveFrames(clip.id, val)}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="inspector-section">
              <div className="section-title">Append Clip (.aseprite / PNG)</div>
              <div className="inline-form">
                <input
                  type="text"
                  className="studio-input"
                  value={newClipName}
                  onChange={(e) => setNewClipName(e.target.value)}
                  placeholder="Clip name (e.g. walk)"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  className="studio-input fps-input"
                  value={newClipFpsText}
                  onChange={(e) =>
                    setNewClipFpsText(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))
                  }
                  onBlur={() => {
                    const n = Math.max(1, Math.min(60, Number(newClipFpsText) || 9));
                    setNewClipFpsText(String(n));
                  }}
                  title="FPS (1–60)"
                />
                <span className="unit-tag">fps</span>
              </div>
              <input
                ref={addClipInputRef}
                type="file"
                multiple
                accept=".ase,.aseprite,.png,.webp"
                hidden
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    const fps = Math.max(1, Math.min(60, Number(newClipFpsText) || 9));
                    const duration = Math.round(1000 / fps);
                    onAddClipFiles(e.target.files, newClipName, duration);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                className="btn-secondary full"
                onClick={() => addClipInputRef.current?.click()}
              >
                <Plus size={13} /> Append .aseprite or PNGs
              </button>
            </div>

            <div className="inspector-section">
              <div className="section-title">Demos</div>
              <div className="demo-grid">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onLoadDemo('topdown')}
                >
                  Top-Down
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onLoadDemo('sidescroller')}
                >
                  Side-Scroller
                </button>
              </div>
            </div>
          </>
        )}

        {tab === 'mapping' && (
          <AnimationMapper
            clips={clips}
            sets={sets}
            activeSetId={activeSetId}
            mapping={mapping}
            mode={settings.mode}
            allowDiagonal={settings.allowDiagonal}
            onSelectSet={onSelectSet}
            onCreateSet={onCreateSet}
            onRenameSet={onRenameSet}
            onDeleteSet={onDeleteSet}
            onToggleDiagonal={(allowDiagonal) => onSettingsChange({ allowDiagonal })}
            onChange={onMappingChange}
          />
        )}

        {tab === 'stage' && (
          <>
            <div className="inspector-section">
              <div className="section-title">Movement</div>
              <div className="segmented">
                <button
                  type="button"
                  className={settings.mode === 'topdown' ? 'active' : ''}
                  onClick={() => onSettingsChange({ mode: 'topdown' })}
                >
                  Top-Down
                </button>
                <button
                  type="button"
                  className={settings.mode === 'sidescroller' ? 'active' : ''}
                  onClick={() => onSettingsChange({ mode: 'sidescroller' })}
                >
                  Side-Scroller
                </button>
              </div>
              {settings.mode === 'topdown' && (
                <div className="segmented">
                  <button
                    type="button"
                    className={!settings.allowDiagonal ? 'active' : ''}
                    onClick={() => onSettingsChange({ allowDiagonal: false })}
                  >
                    4-Dir (↑↓←→)
                  </button>
                  <button
                    type="button"
                    className={settings.allowDiagonal ? 'active' : ''}
                    onClick={() => onSettingsChange({ allowDiagonal: true })}
                  >
                    8-Dir (Diagonal)
                  </button>
                </div>
              )}
            </div>

            <div className="inspector-section">
              <div className="section-title">Tuning</div>
              <label className="slider-row">
                <div className="slider-head">
                  <span>Zoom</span>
                  <code>{settings.zoom}×</code>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={settings.zoom}
                  onChange={(e) => onSettingsChange({ zoom: Number(e.target.value) })}
                />
              </label>

              <label className="slider-row">
                <div className="slider-head">
                  <span>Walk Speed</span>
                  <code>{settings.moveSpeed} px/s</code>
                </div>
                <input
                  type="range"
                  min={20}
                  max={220}
                  step={5}
                  value={settings.moveSpeed}
                  onChange={(e) => onSettingsChange({ moveSpeed: Number(e.target.value) })}
                />
              </label>

              <label className="slider-row">
                <div className="slider-head">
                  <span>Animation Speed</span>
                  <code>{settings.animSpeed.toFixed(2)}×</code>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={2.5}
                  step={0.05}
                  value={settings.animSpeed}
                  onChange={(e) => onSettingsChange({ animSpeed: Number(e.target.value) })}
                />
              </label>

              <label className="slider-row">
                <div className="slider-head">
                  <span>Sprint Multiplier</span>
                  <code>{settings.runMultiplier.toFixed(1)}×</code>
                </div>
                <input
                  type="range"
                  min={1.0}
                  max={2.5}
                  step={0.1}
                  value={settings.runMultiplier}
                  onChange={(e) => onSettingsChange({ runMultiplier: Number(e.target.value) })}
                />
              </label>
            </div>

            <div className="inspector-section">
              <div className="section-title">Backdrop</div>
              <div className="stage-grid">
                {STAGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`stage-chip ${settings.stage === opt.id ? 'active' : ''}`}
                    onClick={() => onSettingsChange({ stage: opt.id })}
                  >
                    <span className="swatch" style={{ background: opt.swatch }} />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="inspector-section">
              <div className="section-title">Display</div>
              <label className="toggle-row">
                <span>Ground Shadow</span>
                <input
                  type="checkbox"
                  checked={settings.showShadow}
                  onChange={(e) => onSettingsChange({ showShadow: e.target.checked })}
                />
              </label>
              <label className="toggle-row">
                <span>Frame Bounds &amp; Pivot</span>
                <input
                  type="checkbox"
                  checked={settings.showHitbox}
                  onChange={(e) => onSettingsChange({ showHitbox: e.target.checked })}
                />
              </label>
              <label className="toggle-row">
                <span>On-screen Controls</span>
                <input
                  type="checkbox"
                  checked={settings.showHud}
                  onChange={(e) => onSettingsChange({ showHud: e.target.checked })}
                />
              </label>
              {settings.mode === 'topdown' ? (
                <label className="toggle-row">
                  <span>Allow Diagonal Movement</span>
                  <input
                    type="checkbox"
                    checked={settings.allowDiagonal}
                    onChange={(e) => onSettingsChange({ allowDiagonal: e.target.checked })}
                  />
                </label>
              ) : (
                <label className="toggle-row">
                  <span>Jump Physics</span>
                  <input
                    type="checkbox"
                    checked={settings.enableJump}
                    onChange={(e) => onSettingsChange({ enableJump: e.target.checked })}
                  />
                </label>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
