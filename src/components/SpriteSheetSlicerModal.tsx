import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Grid3X3, X } from 'lucide-react';
import type { AnimationClip, CharacterAsset, SpriteFrame } from '../types';

interface SpriteSheetSlicerModalProps {
  file: File;
  hasExistingCharacter?: boolean;
  defaultAddCharacter?: boolean;
  onClose: () => void;
  onApply: (asset: CharacterAsset, action: 'replace' | 'append' | 'add-character') => void;
}

function isCanvasEmpty(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d');
  if (!ctx) return true;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 0) return false;
  }
  return true;
}

const DEFAULT_ROW_NAMES = ['walk_down', 'walk_left', 'walk_right', 'walk_up', 'idle_down', 'idle_up'];

export const SpriteSheetSlicerModal: React.FC<SpriteSheetSlicerModalProps> = ({
  file,
  hasExistingCharacter = false,
  defaultAddCharacter = false,
  onClose,
  onApply,
}) => {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [colsText, setColsText] = useState('4');
  const [rowsText, setRowsText] = useState('1');
  const [durationText, setDurationText] = useState('120');
  const [splitMode, setSplitMode] = useState<'per-row' | 'single'>('per-row');
  const [skipEmpty, setSkipEmpty] = useState(true);
  const [rowNames, setRowNames] = useState<string[]>([]);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const cleanBaseName = useMemo(() => file.name.replace(/\.[^.]+$/, ''), [file.name]);

  // Load image and guess sensible initial grid (e.g. square tiles)
  useEffect(() => {
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => {
      setImg(el);
      // Heuristic: if wide strip, guess cols = round(w / h); if square-ish sheet, guess 4x4 or power-of-2
      if (el.width > el.height * 1.4) {
        const guessedCols = Math.max(1, Math.round(el.width / el.height));
        setColsText(String(guessedCols));
        setRowsText('1');
        setSplitMode('single');
      } else if (el.width === el.height && el.width >= 64) {
        setColsText('4');
        setRowsText('4');
        setSplitMode('per-row');
      } else {
        setColsText('4');
        setRowsText('1');
        setSplitMode('single');
      }
      URL.revokeObjectURL(url);
    };
    el.onerror = () => URL.revokeObjectURL(url);
    el.src = url;
  }, [file]);

  const cols = Math.max(1, Math.min(64, Number(colsText) || 1));
  const rows = Math.max(1, Math.min(64, Number(rowsText) || 1));
  const frameW = img ? Math.max(1, Math.floor(img.width / cols)) : 0;
  const frameH = img ? Math.max(1, Math.floor(img.height / rows)) : 0;

  // Keep rowNames length synced
  useEffect(() => {
    setRowNames((prev) => {
      const next = [...prev];
      while (next.length < rows) {
        const idx = next.length;
        next.push(
          rows === 1 ? cleanBaseName : (DEFAULT_ROW_NAMES[idx] ?? `${cleanBaseName}_row${idx + 1}`)
        );
      }
      return next.slice(0, rows);
    });
  }, [rows, cleanBaseName]);

  // Render live preview with slice grid
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !img) return;
    const maxPreviewW = 460;
    const maxPreviewH = 220;
    const scale = Math.min(maxPreviewW / img.width, maxPreviewH / img.height, 4);
    const drawW = Math.max(1, Math.round(img.width * scale));
    const drawH = Math.max(1, Math.round(img.height * scale));

    canvas.width = drawW;
    canvas.height = drawH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, drawW, drawH);
    ctx.drawImage(img, 0, 0, drawW, drawH);

    // Draw grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < cols; c++) {
      const x = Math.round(((c * frameW) / img.width) * drawW) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, drawH);
    }
    for (let r = 1; r < rows; r++) {
      const y = Math.round(((r * frameH) / img.height) * drawH) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(drawW, y);
    }
    ctx.stroke();
  }, [img, cols, rows, frameW, frameH]);

  const handleConfirm = (action: 'replace' | 'append' | 'add-character') => {
    if (!img) return;
    const duration = Math.max(0, Math.min(10000, Math.round(Number(durationText) || 120)));

    const sliceCell = (col: number, row: number): SpriteFrame | null => {
      const c = document.createElement('canvas');
      c.width = frameW;
      c.height = frameH;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, col * frameW, row * frameH, frameW, frameH, 0, 0, frameW, frameH);
      }
      if (skipEmpty && isCanvasEmpty(c)) return null;
      return { canvas: c, width: frameW, height: frameH, duration };
    };

    const clips: AnimationClip[] = [];

    const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    if (splitMode === 'single') {
      const frames: SpriteFrame[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const f = sliceCell(c, r);
          if (f) frames.push(f);
        }
      }
      if (frames.length > 0) {
        clips.push({
          id: `slice-${batchId}-${cleanBaseName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
          name: rowNames[0]?.trim() || cleanBaseName,
          frames,
          loopDirection: 'forward',
        });
      }
    } else {
      for (let r = 0; r < rows; r++) {
        const frames: SpriteFrame[] = [];
        for (let c = 0; c < cols; c++) {
          const f = sliceCell(c, r);
          if (f) frames.push(f);
        }
        if (frames.length > 0) {
          const name = rowNames[r]?.trim() || `row_${r + 1}`;
          clips.push({
            id: `slice-${batchId}-${r}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
            name,
            frames,
            loopDirection: 'forward',
          });
        }
      }
    }

    if (clips.length === 0) return;

    onApply(
      {
        name: cleanBaseName,
        sourceType: 'spritesheet',
        frameWidth: frameW,
        frameHeight: frameH,
        clips,
      },
      action
    );
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel slicer-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Grid3X3 size={15} /> Slice Sprite Sheet
            </h2>
            <p>
              {file.name} {img ? `· ${img.width}×${img.height}px → ${frameW}×${frameH}px / frame` : ''}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="slicer-preview-box">
            <canvas ref={previewCanvasRef} className="slicer-preview-canvas" />
          </div>

          <div className="slicer-grid-inputs">
            <label className="field-block">
              <span>Columns</span>
              <input
                type="text"
                inputMode="numeric"
                className="studio-input"
                value={colsText}
                onChange={(e) => setColsText(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
              />
            </label>
            <label className="field-block">
              <span>Rows</span>
              <input
                type="text"
                inputMode="numeric"
                className="studio-input"
                value={rowsText}
                onChange={(e) => setRowsText(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
              />
            </label>
            <label className="field-block">
              <span>Duration (ms)</span>
              <input
                type="text"
                inputMode="numeric"
                className="studio-input"
                value={durationText}
                onChange={(e) => setDurationText(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
              />
            </label>
          </div>

          <div className="segmented">
            <button
              type="button"
              className={splitMode === 'per-row' ? 'active' : ''}
              onClick={() => setSplitMode('per-row')}
            >
              1 Row = 1 Clip ({rows} clips)
            </button>
            <button
              type="button"
              className={splitMode === 'single' ? 'active' : ''}
              onClick={() => setSplitMode('single')}
            >
              All Frames = 1 Clip
            </button>
          </div>

          <label className="toggle-row">
            <span>Skip empty transparent cells</span>
            <input
              type="checkbox"
              checked={skipEmpty}
              onChange={(e) => setSkipEmpty(e.target.checked)}
            />
          </label>

          <div className="slicer-row-names">
            {(splitMode === 'single' ? [rowNames[0] ?? cleanBaseName] : rowNames).map(
              (rName, idx) => (
                <div key={idx} className="slicer-name-row">
                  <span className="slicer-row-tag">
                    {splitMode === 'single' ? 'Clip' : `Row ${idx + 1}`}
                  </span>
                  <input
                    type="text"
                    className="studio-input"
                    value={rName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRowNames((prev) => prev.map((n, i) => (i === idx ? val : n)));
                    }}
                  />
                </div>
              )
            )}
          </div>

          <div className="share-card-actions" style={{ justifyContent: 'flex-end' }}>
            {hasExistingCharacter && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => handleConfirm('append')}
              >
                Append Clips
              </button>
            )}
            {hasExistingCharacter && (
              <button
                type="button"
                className={defaultAddCharacter ? 'btn-primary' : 'btn-secondary'}
                onClick={() => handleConfirm('add-character')}
              >
                Add as New Character
              </button>
            )}
            <button
              type="button"
              className={hasExistingCharacter && defaultAddCharacter ? 'btn-secondary' : 'btn-primary'}
              onClick={() => handleConfirm('replace')}
            >
              {hasExistingCharacter ? 'Replace Active' : 'Load as Character'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
