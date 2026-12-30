import React, { useEffect, useRef, useState } from 'react';
import { Gauge, RotateCcw, X } from 'lucide-react';

interface ClientTuningPopoverProps {
  moveSpeed: number;
  idleMs: number | undefined;
  walkMs: number | undefined;
  isModified: boolean;
  onChangeMoveSpeed: (val: number) => void;
  onChangeIdleMs: (val: number | undefined) => void;
  onChangeWalkMs: (val: number | undefined) => void;
  onReset: () => void;
}

const NumericMsBox: React.FC<{
  value: number | undefined;
  min: number;
  max: number;
  unit: string;
  placeholder?: string;
  allowEmpty?: boolean;
  onCommit: (val: number | undefined) => void;
}> = ({ value, min, max, unit, placeholder = 'auto', allowEmpty = true, onCommit }) => {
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
      if (allowEmpty) {
        setDraft('');
        onCommit(undefined);
      } else {
        setDraft(value !== undefined ? String(value) : String(min));
      }
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(min, Math.min(max, Math.round(parsed)));
      setDraft(String(clamped));
      onCommit(clamped);
    } else {
      setDraft(value !== undefined ? String(value) : '');
    }
  };

  return (
    <div className="client-tuning-num">
      <input
        type="text"
        inputMode="numeric"
        className="client-tuning-input"
        placeholder={placeholder}
        value={draft}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 5);
          setDraft(digits);
          if (digits === '' && allowEmpty) {
            onCommit(undefined);
          } else if (digits !== '') {
            const parsed = Number(digits);
            if (parsed >= min && parsed <= max) {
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
            const step = unit === 'px/s' ? 5 : 10;
            const next = Math.min(max, (Number(draft) || min) + step);
            setDraft(String(next));
            onCommit(next);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            const step = unit === 'px/s' ? 5 : 10;
            const next = Math.max(min, (Number(draft) || min) - step);
            setDraft(String(next));
            onCommit(next);
          }
        }}
      />
      <span className="client-tuning-unit">{unit}</span>
    </div>
  );
};

export const ClientTuningPopover: React.FC<ClientTuningPopoverProps> = ({
  moveSpeed,
  idleMs,
  walkMs,
  isModified,
  onChangeMoveSpeed,
  onChangeIdleMs,
  onChangeWalkMs,
  onReset,
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const idleSliderVal = Math.max(50, Math.min(2000, idleMs ?? 1000));
  const walkSliderVal = Math.max(30, Math.min(1000, walkMs ?? 180));

  return (
    <div ref={wrapRef} className="client-tuning-wrap">
      <button
        type="button"
        className={`header-btn client-tuning-trigger ${open ? 'active' : ''}`}
        onClick={(e) => {
          e.currentTarget.blur();
          setOpen((v) => !v);
        }}
        title="Adjust Walk Speed, Idle timing, and Walk timing"
        aria-expanded={open}
      >
        <Gauge size={13} />
        <span className="client-tuning-btn-label">Speed</span>
        {isModified && <span className="unsaved-dot" />}
      </button>

      {open && (
        <div className="client-tuning-popover" role="dialog" aria-label="Speed and timing controls">
          <div className="client-tuning-head">
            <span>Speed &amp; Timing</span>
            <div className="client-tuning-head-actions">
              {isModified && (
                <button
                  type="button"
                  className="mini-btn"
                  onClick={onReset}
                  title="Reset to default settings"
                >
                  <RotateCcw size={11} /> Reset
                </button>
              )}
              <button
                type="button"
                className="mini-icon-btn"
                onClick={() => setOpen(false)}
                aria-label="Close speed panel"
              >
                <X size={13} />
              </button>
            </div>
          </div>

          <div className="client-tuning-body">
            <div className="client-tuning-row">
              <div className="client-tuning-row-top">
                <span className="client-tuning-label">Walk Speed</span>
                <NumericMsBox
                  value={moveSpeed}
                  min={5}
                  max={500}
                  unit="px/s"
                  allowEmpty={false}
                  onCommit={(v) => {
                    if (v !== undefined) onChangeMoveSpeed(v);
                  }}
                />
              </div>
              <input
                type="range"
                min={10}
                max={220}
                step={5}
                value={Math.max(10, Math.min(220, moveSpeed))}
                onChange={(e) => onChangeMoveSpeed(Number(e.target.value))}
              />
            </div>

            <div className="client-tuning-row">
              <div className="client-tuning-row-top">
                <span className="client-tuning-label">Idle Timing</span>
                <NumericMsBox
                  value={idleMs}
                  min={0}
                  max={10000}
                  unit="ms"
                  onCommit={onChangeIdleMs}
                />
              </div>
              <input
                type="range"
                min={50}
                max={2000}
                step={10}
                value={idleSliderVal}
                onChange={(e) => onChangeIdleMs(Number(e.target.value))}
              />
            </div>

            <div className="client-tuning-row">
              <div className="client-tuning-row-top">
                <span className="client-tuning-label">Walk Timing</span>
                <NumericMsBox
                  value={walkMs}
                  min={0}
                  max={10000}
                  unit="ms"
                  onCommit={onChangeWalkMs}
                />
              </div>
              <input
                type="range"
                min={30}
                max={1000}
                step={10}
                value={walkSliderVal}
                onChange={(e) => onChangeWalkMs(Number(e.target.value))}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
