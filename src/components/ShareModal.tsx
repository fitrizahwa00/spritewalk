import React, { useMemo, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileJson,
  Link2,
  Loader2,
  X,
} from 'lucide-react';
import type {
  AnimationSet,
  CharacterAsset,
  CharacterSlot,
  SharedCloudLink,
  ViewerSettings,
} from '../types';
import { encodeBundleToHash, serializeShowcaseBundle } from '../engine/spriteAtlas';
import { generateStandaloneShowcaseHtml } from '../exporter/standaloneHtmlExporter';
import { createAssetThumbnailDataUrl } from '../storage/projectLibrary';

interface ShareModalProps {
  projectName?: string;
  asset: CharacterAsset;
  sets: AnimationSet[];
  activeSetId: string;
  characters?: CharacterSlot[];
  activeCharacterId?: string;
  settings: ViewerSettings;
  onClose: () => void;
  onEnterClientMode: () => void;
  onCloudLinkCreated?: (link: SharedCloudLink) => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  projectName,
  asset,
  sets,
  activeSetId,
  characters = [],
  activeCharacterId,
  settings,
  onClose,
  onEnterClientMode,
  onCloudLinkCreated,
}) => {
  const [projectTitle, setProjectTitle] = useState(projectName || asset.name);
  const [cloudUrl, setCloudUrl] = useState<string | null>(null);
  const [cloudTitle, setCloudTitle] = useState<string>('');
  const [cloudSaving, setCloudSaving] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [copiedCloud, setCopiedCloud] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);

  const bundle = useMemo(
    () =>
      serializeShowcaseBundle(
        { ...asset, name: projectTitle || asset.name },
        sets,
        activeSetId,
        settings,
        {
          projectName: projectTitle || projectName || asset.name,
          characters: characters.length > 0 ? characters : undefined,
          activeCharacterId,
        }
      ),
    [asset, projectTitle, projectName, sets, activeSetId, characters, activeCharacterId, settings]
  );

  const bundleByteSize = useMemo(() => {
    try {
      return new Blob([JSON.stringify(bundle)]).size;
    } catch {
      return 0;
    }
  }, [bundle]);

  const bundleSizeKb = (bundleByteSize / 1024).toFixed(1);
  const exceedsCloudLimit = bundleByteSize > 4 * 1024 * 1024;

  const encodedHash = useMemo(() => {
    try {
      return encodeBundleToHash(bundle);
    } catch {
      return '';
    }
  }, [bundle]);

  const hashShareUrl = useMemo(() => {
    if (!encodedHash) return '';
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}?mode=client#share=${encodedHash}`;
  }, [encodedHash]);

  const isLocalhost =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

  const slug =
    (projectTitle || 'character')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'character';

  const activeCloudUrl = cloudUrl && cloudTitle === projectTitle ? cloudUrl : null;

  const copyText = async (text: string, onSuccess: () => void) => {
    try {
      await navigator.clipboard.writeText(text);
      onSuccess();
    } catch {
      window.prompt('Copy showcase link:', text);
    }
  };

  const handleCreateCloudLink = async () => {
    if (activeCloudUrl) {
      await copyText(activeCloudUrl, () => {
        setCopiedCloud(true);
        setTimeout(() => setCopiedCloud(false), 2200);
      });
      return;
    }

    setCloudSaving(true);
    setCloudError(null);
    try {
      const res = await fetch('/api/showcase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bundle),
      });
      const data = (await res.json().catch(() => null)) as
        | { id?: string; deleteToken?: string; error?: string }
        | null;

      if (!res.ok || !data?.id) {
        throw new Error(
          data?.error ||
            (isLocalhost
              ? 'Cloud links work on the live web app (spritewalk.vercel.app), not localhost.'
              : 'Failed to create cloud link. Please try again.')
        );
      }

      const shortUrl = `${window.location.origin}/?s=${data.id}`;
      setCloudUrl(shortUrl);
      setCloudTitle(projectTitle);

      if (onCloudLinkCreated && data.deleteToken) {
        onCloudLinkCreated({
          id: data.id,
          url: shortUrl,
          title: (projectTitle || asset.name).trim() || 'Untitled Showcase',
          createdAt: Date.now(),
          byteSize: new Blob([JSON.stringify(bundle)]).size,
          deleteToken: data.deleteToken,
          thumbDataUrl: createAssetThumbnailDataUrl(asset),
        });
      }

      await copyText(shortUrl, () => {
        setCopiedCloud(true);
        setTimeout(() => setCopiedCloud(false), 2400);
      });
    } catch (err) {
      setCloudError(
        err instanceof Error
          ? err.message
          : 'Could not reach cloud storage. Try Standalone HTML instead.'
      );
    } finally {
      setCloudSaving(false);
    }
  };

  const downloadBlob = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadHtml = () => {
    const html = generateStandaloneShowcaseHtml(bundle);
    downloadBlob(html, `${slug}-showcase.html`, 'text/html;charset=utf-8');
  };

  const handleDownloadJson = () => {
    downloadBlob(JSON.stringify(bundle, null, 2), `${slug}.showcase.json`, 'application/json');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Share Showcase</h2>
            <p>
              Create a short cloud link or export an interactive WASD preview
              {characters.length > 1
                ? ` (includes all ${characters.length} characters)`
                : sets.length > 1
                  ? ` (includes all ${sets.length} animation sets)`
                  : ''}
              .
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <label className="field-block">
            <span>Showcase title</span>
            <input
              type="text"
              className="studio-input"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              placeholder="Hero Walk Cycle v1"
            />
          </label>

          <div className="share-options">
            <div className="share-card primary">
              <div className="share-card-head">
                <Cloud size={16} />
                <div>
                  <h3>Cloud Short Link ({bundleSizeKb} KB)</h3>
                  <p>
                    Uploads your showcase to Vercel Cloud and generates a short, permanent link
                    that works 24/7 on phones and clients&apos; browsers — even when your laptop is
                    off.
                  </p>
                </div>
              </div>

              {activeCloudUrl && (
                <div className="cloud-link-row">
                  <input
                    type="text"
                    readOnly
                    className="studio-input cloud-link-input"
                    value={activeCloudUrl}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() =>
                      copyText(activeCloudUrl, () => {
                        setCopiedCloud(true);
                        setTimeout(() => setCopiedCloud(false), 2200);
                      })
                    }
                  >
                    {copiedCloud ? <Check size={14} /> : <Copy size={14} />}
                    {copiedCloud ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}

              {exceedsCloudLimit && (
                <div className="error-banner">
                  Pack size ({(bundleByteSize / (1024 * 1024)).toFixed(2)} MB) exceeds the 4 MB
                  cloud link limit. Remove a character or download Standalone HTML instead.
                </div>
              )}

              {cloudError && <div className="error-banner">{cloudError}</div>}

              <div className="share-card-actions">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={cloudSaving || exceedsCloudLimit}
                  onClick={() => void handleCreateCloudLink()}
                >
                  {cloudSaving ? (
                    <>
                      <Loader2 size={14} className="spin" /> Creating Link…
                    </>
                  ) : activeCloudUrl ? (
                    <>
                      {copiedCloud ? <Check size={14} /> : <Copy size={14} />}
                      {copiedCloud ? 'Short Link Copied' : 'Copy Short Link'}
                    </>
                  ) : (
                    <>
                      <Link2 size={14} /> Create Short Link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    onClose();
                    onEnterClientMode();
                  }}
                >
                  <Eye size={14} /> Preview Client View
                </button>
              </div>
            </div>

            <div className="share-card">
              <div className="share-card-head">
                <FileCode2 size={16} />
                <div>
                  <h3>Standalone HTML</h3>
                  <p>
                    Single self-contained <code>.html</code> file with spritesheet and WASD player.
                    Works offline or drag-and-drop onto itch.io / Drive.
                  </p>
                </div>
              </div>
              <button type="button" className="btn-secondary" onClick={handleDownloadHtml}>
                <Download size={14} /> Download {slug}-showcase.html
              </button>
            </div>

            <div className="share-card">
              <div className="share-card-head">
                <FileJson size={16} />
                <div>
                  <h3>Backup &amp; Offline Options</h3>
                  <p>
                    Save a reusable <code>.showcase.json</code> backup or copy a self-contained URL
                    hash (no server needed, longer link).
                  </p>
                </div>
              </div>
              <div className="share-card-actions">
                <button type="button" className="btn-secondary" onClick={handleDownloadJson}>
                  <Download size={14} /> Download JSON
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={!hashShareUrl}
                  onClick={() =>
                    copyText(hashShareUrl, () => {
                      setCopiedHash(true);
                      setTimeout(() => setCopiedHash(false), 2200);
                    })
                  }
                >
                  {copiedHash ? <Check size={14} /> : <Copy size={14} />}
                  {copiedHash ? 'Copied Hash Link' : 'Copy Offline Hash Link'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
