import React, { useEffect, useState } from 'react';
import { Copy, FlipHorizontal2, Plus, Sparkles, Trash2 } from 'lucide-react';
import type {
  AnimationClip,
  AnimationMapping,
  AnimationSet,
  CustomActionBinding,
  GroupDurationMs,
  MappingSlotKey,
  ViewMode,
} from '../types';
import {
  extractSemanticGroupTokens,
  getDefaultSlotFrameLimit,
  inferAnimationMapping,
  isWalkOrRunSlot,
  MAX_WALK_FRAMES,
} from '../loaders/autoMapper';

interface AnimationMapperProps {
  clips: AnimationClip[];
  sets: AnimationSet[];
  activeSetId: string;
  mapping: AnimationMapping;
  mode: ViewMode;
  allowDiagonal: boolean;
  onSelectSet: (setId: string) => void;
  onCreateSet: (duplicateCurrent?: boolean) => void;
  onRenameSet: (setId: string, name: string) => void;
  onDeleteSet: (setId: string) => void;
  onToggleDiagonal: (allow: boolean) => void;
  onChange: (next: AnimationMapping) => void;
}

const SlotFrameInput: React.FC<{
  totalFrames: number;
  clipDefaultFrames: number;
  maxAllowed?: number;
  limit: number | undefined;
  onCommit: (limit: number | undefined) => void;
}> = ({ totalFrames, clipDefaultFrames, maxAllowed, limit, onCommit }) => {
  const cap = maxAllowed ? Math.min(totalFrames, maxAllowed) : totalFrames;
  const fallback = Math.min(cap, Math.max(1, clipDefaultFrames));
  const effective = limit !== undefined ? Math.min(cap, Math.max(1, limit)) : fallback;
  const [draft, setDraft] = useState(String(effective));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(effective));
    }
  }, [effective, focused]);

  const toStoredLimit = (val: number): number | undefined =>
    val === fallback ? undefined : val;

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === '') {
      setDraft(String(fallback));
      onCommit(undefined);
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(1, Math.min(cap, Math.round(parsed)));
      setDraft(String(clamped));
      onCommit(toStoredLimit(clamped));
    } else {
      setDraft(String(effective));
    }
  };

  const isTrimmed = effective < cap;

  return (
    <div
      className={`slot-frames-wrap ${isTrimmed ? 'trimmed' : ''}`}
      title={`Frames to play (1–${cap})`}
    >
      <input
        type="text"
        inputMode="numeric"
        className="slot-frames-input"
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
              onCommit(toStoredLimit(parsed));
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
            onCommit(toStoredLimit(next));
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            const next = Math.max(1, (Number(draft) || 1) - 1);
            setDraft(String(next));
            onCommit(toStoredLimit(next));
          }
        }}
      />
      <span className="slot-frames-unit">/{cap}f</span>
    </div>
  );
};

const GroupTimingInput: React.FC<{
  value: number | undefined;
  label?: string;
  onCommit: (val: number | undefined) => void;
}> = ({ value, label, onCommit }) => {
  const [draft, setDraft] = useState(value !== undefined ? String(value) : '');
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(value !== undefined ? String(value) : '');
    }
  }, [value, focused]);

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === '') {
      setDraft('');
      onCommit(undefined);
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(0, Math.min(10000, Math.round(parsed)));
      setDraft(String(clamped));
      onCommit(clamped);
    } else {
      setDraft(value !== undefined ? String(value) : '');
    }
  };

  return (
    <div
      className={`group-timing-wrap ${value !== undefined ? 'active' : ''}`}
      title="Override frame timing for all clips in this group (0–10000 ms; leave empty to use clip timing)"
    >
      {label && <span className="group-timing-label">{label}</span>}
      <input
        type="text"
        inputMode="numeric"
        className="group-timing-input"
        placeholder="auto"
        value={draft}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 5);
          setDraft(digits);
          if (digits === '') {
            onCommit(undefined);
          } else {
            const parsed = Number(digits);
            if (parsed >= 0 && parsed <= 10000) {
              onCommit(parsed);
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
            const next = Math.min(10000, (Number(draft) || 100) + 10);
            setDraft(String(next));
            onCommit(next);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            const next = Math.max(0, (Number(draft) || 100) - 10);
            setDraft(String(next));
            onCommit(next);
          }
        }}
      />
      <span className="ms-unit">ms</span>
    </div>
  );
};

export const AnimationMapper: React.FC<AnimationMapperProps> = ({
  clips,
  sets,
  activeSetId,
  mapping,
  mode,
  allowDiagonal,
  onSelectSet,
  onCreateSet,
  onRenameSet,
  onDeleteSet,
  onToggleDiagonal,
  onChange,
}) => {
  const activeSet = sets.find((s) => s.id === activeSetId) ?? sets[0];

  const updateSlot = (key: MappingSlotKey, value: string) => {
    const nextLimits = { ...(mapping.slotFrameLimit ?? {}) };
    if (value) {
      const selected = clips.find((c) => c.id === value);
      const total = selected ? selected.frames.length : 0;
      const clipEff = selected ? selected.activeFrames ?? selected.frames.length : 0;
      const defLimit = total > 0 ? getDefaultSlotFrameLimit(key, total) : undefined;
      if (defLimit !== undefined && defLimit !== clipEff) nextLimits[key] = defLimit;
      else delete nextLimits[key];
    } else {
      delete nextLimits[key];
    }

    const previousClipId = mapping[key];
    const patch: Partial<AnimationMapping> = {
      [key]: value || null,
      slotFrameLimit: nextLimits,
    };

    // In Side-Scroller mode, changing primary Idle/Walk/Run clears stale directional overrides
    // so the newly chosen clip takes effect immediately instead of being shadowed.
    if (mode === 'sidescroller') {
      if (key === 'idle') {
        patch.idleLeft = null;
        patch.idleRight = null;
      } else if (key === 'walk') {
        patch.walkLeft = null;
        patch.walkRight = null;
      } else if (key === 'run') {
        patch.runLeft = null;
        patch.runRight = null;
      }
    } else if (mode === 'topdown' && previousClipId) {
      // In Top-Down mode, if Fallback still pointed to the same stale clip being replaced on a
      // directional slot (e.g. after duplicating Healthy -> Sick), clear Fallback so it won't leak.
      if (
        (key === 'idleDown' || key === 'idleUp' || key === 'idleLeft' || key === 'idleRight') &&
        mapping.idle === previousClipId
      ) {
        patch.idle = null;
        delete nextLimits.idle;
      } else if (
        (key === 'walkDown' || key === 'walkUp' || key === 'walkLeft' || key === 'walkRight') &&
        mapping.walk === previousClipId
      ) {
        patch.walk = null;
        delete nextLimits.walk;
      } else if (
        (key === 'runDown' || key === 'runUp' || key === 'runLeft' || key === 'runRight') &&
        mapping.run === previousClipId
      ) {
        patch.run = null;
        delete nextLimits.run;
      }
    }

    onChange({
      ...mapping,
      ...patch,
    });
  };

  const handleAutoMapFromTags = () => {
    if (clips.length === 0) return;
    const otherSetTokens = sets
      .filter((s) => s.id !== activeSet.id)
      .flatMap((s) => extractSemanticGroupTokens(s.name));
    const inferred = inferAnimationMapping(clips, activeSet.name, {
      excludeGroupTokens: otherSetTokens,
    });
    onChange({
      ...inferred.mapping,
      groupDurationMs: mapping.groupDurationMs ?? {},
      actions: mapping.actions,
    });
  };

  const updateSlotFrameLimit = (key: MappingSlotKey, limit: number | undefined) => {
    const nextLimits = { ...(mapping.slotFrameLimit ?? {}) };
    if (limit === undefined) {
      delete nextLimits[key];
    } else {
      nextLimits[key] = limit;
    }
    onChange({
      ...mapping,
      slotFrameLimit: nextLimits,
    });
  };

  const updateGroupDuration = (group: keyof GroupDurationMs, val: number | undefined) => {
    const next = { ...(mapping.groupDurationMs ?? {}) };
    if (val === undefined) {
      delete next[group];
    } else {
      next[group] = val;
    }
    onChange({
      ...mapping,
      groupDurationMs: next,
    });
  };

  const toggleSlotFlip = (key: MappingSlotKey) => {
    const current = Boolean(mapping.flipSlots?.[key]);
    onChange({
      ...mapping,
      flipSlots: {
        ...(mapping.flipSlots ?? {}),
        [key]: !current,
      },
    });
  };

  const renderSelect = (
    label: string,
    slotKey: MappingSlotKey,
    options?: { hint?: string; allowFlip?: boolean; emptyLabel?: string }
  ) => {
    const isFlipped = Boolean(mapping.flipSlots?.[slotKey]);
    const allowFlip = options?.allowFlip ?? false;
    const assignedClipId = mapping[slotKey];
    const assignedClip = assignedClipId ? clips.find((c) => c.id === assignedClipId) : null;

    return (
      <div className="map-row" key={`${activeSet.id}-${slotKey}`}>
        <span className="map-label">
          {label}
          {options?.hint && <small className="map-hint">{options.hint}</small>}
        </span>
        <div className="map-slot-control">
          <select
            className="studio-select"
            value={assignedClipId ?? ''}
            onChange={(e) => updateSlot(slotKey, e.target.value)}
          >
            <option value="">{options?.emptyLabel ?? 'None'}</option>
            {clips.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {assignedClip && assignedClip.frames.length > 1 && (
            <SlotFrameInput
              totalFrames={assignedClip.frames.length}
              clipDefaultFrames={assignedClip.activeFrames ?? assignedClip.frames.length}
              maxAllowed={isWalkOrRunSlot(slotKey) ? MAX_WALK_FRAMES : undefined}
              limit={mapping.slotFrameLimit?.[slotKey]}
              onCommit={(lim) => updateSlotFrameLimit(slotKey, lim)}
            />
          )}
          {allowFlip && (
            <button
              type="button"
              className={`slot-flip-btn ${isFlipped ? 'active' : ''}`}
              title={
                isFlipped ? 'Flipped horizontally (click to reset)' : 'Flip this slot horizontally'
              }
              onClick={() => toggleSlotFlip(slotKey)}
            >
              <FlipHorizontal2 size={13} />
            </button>
          )}
        </div>
      </div>
    );
  };

  const addAction = () => {
    const firstClip = clips[0];
    if (!firstClip) return;
    const usedKeys = new Set(mapping.actions.map((a) => a.key.toUpperCase()));
    const candidates = ['J', 'K', 'L', 'E', 'Q', '1', '2', '3', '4'];
    const key = candidates.find((k) => !usedKeys.has(k)) ?? 'F';
    const nextAction: CustomActionBinding = {
      id: `act-${Date.now()}`,
      label: firstClip.name,
      clipId: firstClip.id,
      key,
      mode: 'oneshot',
    };
    onChange({ ...mapping, actions: [...mapping.actions, nextAction] });
  };

  const updateAction = (id: string, patch: Partial<CustomActionBinding>) => {
    onChange({
      ...mapping,
      actions: mapping.actions.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    });
  };

  const removeAction = (id: string) => {
    onChange({
      ...mapping,
      actions: mapping.actions.filter((a) => a.id !== id),
    });
  };

  return (
    <>
      {/* Animation Sets (e.g. Healthy / Sick / Armed) */}
      <div className="inspector-section">
        <div className="section-header-inline">
          <div className="section-title">Animation Sets</div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className="mini-btn"
              disabled={clips.length === 0}
              onClick={handleAutoMapFromTags}
              title="Auto-map Idle & Walk slots from Aseprite tag names (matches set name too)"
            >
              <Sparkles size={11} /> Auto-map
            </button>
            <button
              type="button"
              className="mini-btn"
              onClick={() => onCreateSet(false)}
              title="Create a new Idle/Walk animation set (e.g. Sick, Injured, Armed)"
            >
              <Plus size={12} /> New Set
            </button>
          </div>
        </div>

        <div className="set-chips">
          {sets.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`set-chip ${s.id === activeSet.id ? 'active' : ''}`}
              onClick={(e) => {
                e.currentTarget.blur();
                onSelectSet(s.id);
              }}
            >
              {s.name}
            </button>
          ))}
        </div>

        <div className="inline-form">
          <input
            type="text"
            className="studio-input"
            value={activeSet.name}
            placeholder="Set name (e.g. Healthy)"
            onChange={(e) => onRenameSet(activeSet.id, e.target.value)}
          />
          <button
            type="button"
            className="slot-flip-btn"
            title="Duplicate this set"
            onClick={() => onCreateSet(true)}
          >
            <Copy size={12} />
          </button>
          {sets.length > 1 && (
            <button
              type="button"
              className="icon-danger-btn"
              title="Delete this set"
              onClick={() => onDeleteSet(activeSet.id)}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
        <p className="muted-note">
          Create multiple sets (e.g. Healthy, Sick) to preview separate Idle &amp; Walk cycles on the
          stage.
        </p>
      </div>

      <div className="inspector-section">
        <div className="section-title">Orientation &amp; Movement</div>
        <label className="toggle-row">
          <span>Auto-flip missing Left / Right</span>
          <input
            type="checkbox"
            checked={mapping.autoFlipHorizontal}
            onChange={(e) => onChange({ ...mapping, autoFlipHorizontal: e.target.checked })}
          />
        </label>
        {mode === 'topdown' && (
          <label className="toggle-row">
            <span>Allow Diagonal Movement</span>
            <input
              type="checkbox"
              checked={allowDiagonal}
              onChange={(e) => onToggleDiagonal(e.target.checked)}
            />
          </label>
        )}
        <div className="map-row">
          <span className="map-label">Default</span>
          <select
            className="studio-select"
            value={mapping.defaultFacing}
            onChange={(e) =>
              onChange({ ...mapping, defaultFacing: e.target.value as 'right' | 'left' })
            }
          >
            <option value="right">Facing Right →</option>
            <option value="left">← Facing Left</option>
          </select>
        </div>
      </div>

      {mode === 'topdown' ? (
        <>
          <div className="inspector-section">
            <div className="section-header-inline">
              <div className="section-title">Idle</div>
              <GroupTimingInput
                value={mapping.groupDurationMs?.idle}
                onCommit={(v) => updateGroupDuration('idle', v)}
              />
            </div>
            {renderSelect('Down', 'idleDown')}
            {renderSelect('Up', 'idleUp')}
            {renderSelect('Right', 'idleRight', {
              allowFlip: true,
              emptyLabel:
                mapping.autoFlipHorizontal && mapping.idleLeft ? 'Auto-flip from Left' : 'None',
            })}
            {renderSelect('Left', 'idleLeft', {
              allowFlip: true,
              emptyLabel:
                mapping.autoFlipHorizontal && mapping.idleRight ? 'Auto-flip from Right' : 'None',
            })}
            {renderSelect('Fallback', 'idle', { allowFlip: true })}
          </div>

          <div className="inspector-section">
            <div className="section-header-inline">
              <div className="section-title">Walk</div>
              <GroupTimingInput
                value={mapping.groupDurationMs?.walk}
                onCommit={(v) => updateGroupDuration('walk', v)}
              />
            </div>
            {renderSelect('Down', 'walkDown')}
            {renderSelect('Up', 'walkUp')}
            {renderSelect('Right', 'walkRight', {
              allowFlip: true,
              emptyLabel:
                mapping.autoFlipHorizontal && mapping.walkLeft ? 'Auto-flip from Left' : 'None',
            })}
            {renderSelect('Left', 'walkLeft', {
              allowFlip: true,
              emptyLabel:
                mapping.autoFlipHorizontal && mapping.walkRight ? 'Auto-flip from Right' : 'None',
            })}
            {renderSelect('Fallback', 'walk', { allowFlip: true })}
          </div>

          <div className="inspector-section">
            <div className="section-header-inline">
              <div className="section-title">Sprint (Optional)</div>
              <GroupTimingInput
                value={mapping.groupDurationMs?.run}
                onCommit={(v) => updateGroupDuration('run', v)}
              />
            </div>
            {renderSelect('Fallback', 'run', { allowFlip: true })}
            {renderSelect('Down', 'runDown')}
            {renderSelect('Up', 'runUp')}
            {renderSelect('Right', 'runRight', {
              allowFlip: true,
              emptyLabel:
                mapping.autoFlipHorizontal && mapping.runLeft ? 'Auto-flip from Left' : 'None',
            })}
            {renderSelect('Left', 'runLeft', {
              allowFlip: true,
              emptyLabel:
                mapping.autoFlipHorizontal && mapping.runRight ? 'Auto-flip from Right' : 'None',
            })}
          </div>
        </>
      ) : (
        <>
          <div className="inspector-section">
            <div className="section-title">Group Timing</div>
            <div className="group-timing-grid">
              <GroupTimingInput
                label="Idle"
                value={mapping.groupDurationMs?.idle}
                onCommit={(v) => updateGroupDuration('idle', v)}
              />
              <GroupTimingInput
                label="Walk"
                value={mapping.groupDurationMs?.walk}
                onCommit={(v) => updateGroupDuration('walk', v)}
              />
              <GroupTimingInput
                label="Run"
                value={mapping.groupDurationMs?.run}
                onCommit={(v) => updateGroupDuration('run', v)}
              />
            </div>
          </div>

          <div className="inspector-section">
            <div className="section-title">States</div>
            {renderSelect('Idle', 'idle', { allowFlip: true })}
            {renderSelect('Walk', 'walk', { allowFlip: true })}
            {renderSelect('Run', 'run', { allowFlip: true })}
            {renderSelect('Jump', 'jump', { allowFlip: true })}
            {renderSelect('Fall', 'fall', { allowFlip: true })}
          </div>

          <div className="inspector-section">
            <div className="section-title">Directional Overrides</div>
            {renderSelect('Walk Right', 'walkRight', {
              allowFlip: true,
              emptyLabel:
                mapping.autoFlipHorizontal && mapping.walkLeft ? 'Auto-flip from Left' : 'None',
            })}
            {renderSelect('Walk Left', 'walkLeft', {
              allowFlip: true,
              emptyLabel:
                mapping.autoFlipHorizontal && mapping.walkRight ? 'Auto-flip from Right' : 'None',
            })}
            {renderSelect('Idle Right', 'idleRight', {
              allowFlip: true,
              emptyLabel:
                mapping.autoFlipHorizontal && mapping.idleLeft ? 'Auto-flip from Left' : 'None',
            })}
            {renderSelect('Idle Left', 'idleLeft', {
              allowFlip: true,
              emptyLabel:
                mapping.autoFlipHorizontal && mapping.idleRight ? 'Auto-flip from Right' : 'None',
            })}
          </div>
        </>
      )}

      <div className="inspector-section">
        <div className="section-header-inline">
          <div className="section-title">Extra Actions</div>
          <button type="button" className="mini-btn" onClick={addAction} disabled={clips.length === 0}>
            <Plus size={12} /> Add
          </button>
        </div>

        {mapping.actions.length === 0 ? (
          <div className="empty-mini">Bind extra clips (attack, emote, crouch) to keys.</div>
        ) : (
          <div className="action-list">
            {mapping.actions.map((act) => {
              const actClip = clips.find((c) => c.id === act.clipId);
              return (
                <div key={act.id} className="action-item">
                  <div className="action-item-top">
                    <input
                      type="text"
                      className="studio-input key-input"
                      value={act.key}
                      maxLength={5}
                      title="Trigger key"
                      onChange={(e) =>
                        updateAction(act.id, { key: e.target.value.slice(0, 5) || 'J' })
                      }
                    />
                    <input
                      type="text"
                      className="studio-input"
                      value={act.label}
                      placeholder="Label"
                      onChange={(e) => updateAction(act.id, { label: e.target.value })}
                    />
                    <button
                      type="button"
                      className="icon-danger-btn"
                      title="Remove action"
                      onClick={() => removeAction(act.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                  <div className="action-item-bottom">
                    <select
                      className="studio-select"
                      value={act.clipId}
                      onChange={(e) => {
                        const clip = clips.find((c) => c.id === e.target.value);
                        updateAction(act.id, {
                          clipId: e.target.value,
                          label: clip ? clip.name : act.label,
                          maxFrames: undefined,
                        });
                      }}
                    >
                      {clips.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    {actClip && actClip.frames.length > 1 && (
                      <SlotFrameInput
                        totalFrames={actClip.frames.length}
                        clipDefaultFrames={actClip.activeFrames ?? actClip.frames.length}
                        limit={act.maxFrames}
                        onCommit={(lim) => updateAction(act.id, { maxFrames: lim })}
                      />
                    )}
                    <select
                      className="studio-select mode-select"
                      value={act.mode}
                      onChange={(e) =>
                        updateAction(act.id, { mode: e.target.value as 'oneshot' | 'hold' })
                      }
                    >
                      <option value="oneshot">One-shot</option>
                      <option value="hold">Hold</option>
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
};
