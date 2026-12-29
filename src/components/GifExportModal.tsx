import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Film, FlipHorizontal2, X } from 'lucide-react';
import type { AnimationClip } from '../types';
import { buildClipPlaybackFrames, exportClipToGif } from '../exporter/gifExporter';

interface GifExportModalProps {
  clips: AnimationClip[];
  initialClipId: string;
  defaultSpeed?: number;
  onClose: () => void;
}

const SCALE_PRESETS = [100, 200, 300, 400, 500, 600, 800, 1000];
const MAX_GIF_SCALE = 5000;
const MAX_GIF_DIM = 4096;

const BG_OPTIONS: { id: string; label: string; color: string | null; swatch: string }[] = [
  { id: 'transparent', label: 'Transparent', color: null, swatch: 'transparent' },
  { id: 'dark', label: 'Dark', color: '#09090b', swatch: '#09090b' },
  { id: 'light', label: 'Light', color: '#ffffff', swatch: '#ffffff' },
  { id: 'chroma', label: 'Chroma', color: '#00e65b', swatch: '#00e65b' },
];

export const GifExportModal: React.FC<GifExportModalProps> = ({
  clips,
  initialClipId,
  defaultSpeed = 1,
  onClose,
}) => {
  const [selectedClipId, setSelectedClipId] = useState(
    clips.some((c) => c.id === initialClipId) ? initialClipId : clips[0]?.id ?? ''
  );
  const [scalePercent, setScalePercent] = useState(400);
  const [scaleDraft, setScaleDraft] = useState('400');
  const [bgId, setBgId] = useState<string>('transparent');
  const [flipHorizontal, setFlipHorizontal] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState(defaultSpeed);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const clip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) ?? clips[0] ?? null,
    [clips, selectedClipId]
  );

  const playbackFrames = useMemo(
    () => (clip ? buildClipPlaybackFrames(clip) : []),
    [clip]
  );

  const bgColor = useMemo(
    () => BG_OPTIONS.find((b) => b.id === bgId)?.color ?? null,
    [bgId]
  );

  const srcW = playbackFrames[0]?.width ?? 0;
  const srcH = playbackFrames[0]?.height ?? 0;
  const outW = Math.max(1, Math.round((srcW * scalePercent) / 100));
  const outH = Math.max(1, Math.round((srcH * scalePercent) / 100));
  const exceedsSafety = outW > MAX_GIF_DIM || outH > MAX_GIF_DIM;

  const totalDurationMs = useMemo(
    () =>
      Math.round(
        playbackFrames.reduce(
          (sum, f) => sum + Math.max(20, f.duration / Math.max(0.1, speedMultiplier)),
          0
        )
      ),
    [playbackFrames, speedMultiplier]
  );

  // Live animated preview
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || playbackFrames.length === 0) return;

    const maxPreview = 184;
    const fitScale = Math.max(
      1,
      Math.min(Math.floor(maxPreview / Math.max(srcW, srcH, 1)), 8)
    );
    const drawW = Math.max(1, srcW * fitScale);
    const drawH = Math.max(1, srcH * fitScale);
    canvas.width = drawW;
    canvas.height = drawH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let frameIdx = 0;
    let elapsed = 0;
    let lastTs = performance.now();

    const drawFrame = () => {
      const f = playbackFrames[frameIdx % playbackFrames.length];
      if (!f) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, drawW, drawH);

      if (bgColor) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, drawW, drawH);
      }

      if (flipHorizontal) {
        ctx.translate(drawW, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(f.canvas, 0, 0, srcW, srcH, 0, 0, drawW, drawH);
    };

    drawFrame();

    const tick = (now: number) => {
      const dt = Math.min(100, now - lastTs);
      lastTs = now;
      if (playbackFrames.length > 1) {
        const current = playbackFrames[frameIdx % playbackFrames.length];
        const dur = Math.max(20, (current?.duration ?? 100) / Math.max(0.1, speedMultiplier));
        elapsed += dt;
        if (elapsed >= dur) {
          elapsed %= dur;
          frameIdx = (frameIdx + 1) % playbackFrames.length;
          drawFrame();
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playbackFrames, srcW, srcH, bgColor, flipHorizontal, speedMultiplier]);

  const applyScale = (next: number) => {
    const clamped = Math.max(100, Math.min(MAX_GIF_SCALE, Math.round(next)));
    setScalePercent(clamped);
    setScaleDraft(String(clamped));
    setError(null);
  };

  const handleDownload = () => {
    if (!clip || exceedsSafety) return;
    setExporting(true);
    setError(null);

    // Yield one frame so the button updates cleanly before synchronous encoding
    window.setTimeout(() => {
      try {
        const result = exportClipToGif(clip, {
          scalePercent,
          backgroundColor: bgColor,
          flipHorizontal,
          speedMultiplier,
        });

        const safeName =
          clip.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'clip';
        const suffix = flipHorizontal ? '-flipped' : '';
        const filename = `${safeName}${suffix}-${scalePercent}pct.gif`;

        const url = URL.createObjectURL(result.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to encode GIF.');
      } finally {
        setExporting(false);
      }
    }, 20);
  };

  if (!clip) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel gif-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Film size={15} /> Export Clip to GIF
            </h2>
            <p>
              Crisp pixel-perfect GIF · {playbackFrames.length} frames · {totalDurationMs} ms loop
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="gif-preview-stage">
            <canvas ref={previewCanvasRef} className="gif-preview-canvas" />
            <div className="gif-size-badge">
              {srcW}×{srcH} → <strong>{outW}×{outH} px</strong> ({scalePercent}% /{' '}
              {(scalePercent / 100).toFixed(scalePercent % 100 === 0 ? 0 : 1)}×)
            </div>
          </div>

          <label className="field-block">
            <span>Clip</span>
            <select
              className="studio-select"
              value={clip.id}
              onChange={(e) => {
                setSelectedClipId(e.target.value);
                setError(null);
              }}
            >
              {clips.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.activeFrames ?? c.frames.length}f)
                </option>
              ))}
            </select>
          </label>

          <div className="field-block">
            <div className="slider-head">
              <span>Export Scale (presets 100%–1000%, custom up to 5000%)</span>
              <div className="gif-scale-input-wrap">
                <input
                  type="text"
                  inputMode="numeric"
                  className="gif-scale-input"
                  value={scaleDraft}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
                    setScaleDraft(digits);
                    const n = Number(digits);
                    if (n >= 100 && n <= MAX_GIF_SCALE) {
                      setScalePercent(n);
                      setError(null);
                    }
                  }}
                  onBlur={() => {
                    const n = Number(scaleDraft);
                    applyScale(Number.isFinite(n) && n >= 100 ? n : scalePercent);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      const n = Number(scaleDraft);
                      applyScale(Number.isFinite(n) && n >= 100 ? n : scalePercent);
                      e.currentTarget.blur();
                    }
                  }}
                />
                <span className="ms-unit">%</span>
              </div>
            </div>
            <input
              type="range"
              min={100}
              max={1000}
              step={50}
              value={Math.min(1000, scalePercent)}
              onChange={(e) => applyScale(Number(e.target.value))}
              style={{ width: '100%', accentColor: 'var(--text)' }}
            />
            <div className="gif-preset-row">
              {SCALE_PRESETS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  className={`gif-preset-chip ${scalePercent === pct ? 'active' : ''}`}
                  onClick={() => applyScale(pct)}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          <div className="gif-options-grid">
            <div className="field-block">
              <span>Background</span>
              <div className="gif-bg-row">
                {BG_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`gif-bg-chip ${bgId === opt.id ? 'active' : ''}`}
                    onClick={() => setBgId(opt.id)}
                  >
                    <span
                      className={`swatch ${opt.color === null ? 'checker' : ''}`}
                      style={opt.color ? { background: opt.swatch } : undefined}
                    />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="gif-toggles-row">
              <label className="toggle-row" style={{ flex: 1 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <FlipHorizontal2 size={13} /> Flip Horizontal
                </span>
                <input
                  type="checkbox"
                  checked={flipHorizontal}
                  onChange={(e) => setFlipHorizontal(e.target.checked)}
                />
              </label>

              <div className="gif-speed-wrap">
                <span>Speed</span>
                <select
                  className="studio-select"
                  style={{ width: 76 }}
                  value={String(speedMultiplier)}
                  onChange={(e) => setSpeedMultiplier(Number(e.target.value))}
                >
                  <option value="0.5">0.5×</option>
                  <option value="0.75">0.75×</option>
                  <option value="1">1×</option>
                  <option value="1.5">1.5×</option>
                  <option value="2">2×</option>
                </select>
              </div>
            </div>
          </div>

          {(error || exceedsSafety) && (
            <div className="error-banner">
              {error ??
                `Output size (${outW}×${outH}px) exceeds the ${MAX_GIF_DIM}px browser GIF limit. Reduce scale.`}
            </div>
          )}

          <div className="share-card-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={exporting || exceedsSafety}
              onClick={handleDownload}
            >
              <Download size={14} />
              {exporting ? 'Encoding GIF…' : `Download GIF (${scalePercent}%)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
