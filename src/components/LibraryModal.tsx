import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  FolderOpen,
  Pencil,
  Plus,
  Save,
  Search,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { SavedLibraryItem, SavedLibraryRecord, SharedCloudLink } from '../types';

interface LibraryModalProps {
  items: SavedLibraryItem[];
  cloudLinks: SharedCloudLink[];
  activeProjectId: string | null;
  hasActiveAsset: boolean;
  hasUnsavedChanges: boolean;
  autoSaveEnabled: boolean;
  onToggleAutoSave: (enabled: boolean) => void;
  onClose: () => void;
  onNewBlank: () => void;
  onSaveCurrent: () => void;
  onSaveAsNew: () => void;
  onLoadProject: (id: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onDeleteSelectedProjects: (ids: string[]) => void;
  onDeleteCloudLink: (link: SharedCloudLink) => Promise<void>;
  onExportSingle: (id: string) => void;
  onExportAllBackup: () => void;
  onImportBackup: (records: SavedLibraryRecord[]) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const LibraryModal: React.FC<LibraryModalProps> = ({
  items,
  cloudLinks,
  activeProjectId,
  hasActiveAsset,
  hasUnsavedChanges,
  autoSaveEnabled,
  onToggleAutoSave,
  onClose,
  onNewBlank,
  onSaveCurrent,
  onSaveAsNew,
  onLoadProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onDeleteSelectedProjects,
  onDeleteCloudLink,
  onExportSingle,
  onExportAllBackup,
  onImportBackup,
}) => {
  const [tab, setTab] = useState<'local' | 'cloud'>('local');
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [deletingCloudId, setDeletingCloudId] = useState<string | null>(null);
  const [confirmCloudDeleteId, setConfirmCloudDeleteId] = useState<string | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const totalBytes = useMemo(
    () => items.reduce((sum, item) => sum + (item.byteSize || 0), 0),
    [items]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.name.toLowerCase().includes(q));
  }, [items, query]);

  const startRename = (item: SavedLibraryItem) => {
    setEditingId(item.id);
    setEditDraft(item.name);
    setConfirmDeleteId(null);
  };

  const commitRename = () => {
    if (editingId && editDraft.trim()) {
      onRenameProject(editingId, editDraft.trim());
    }
    setEditingId(null);
  };

  const toggleSelect = (id: string) => {
    setConfirmBulkDelete(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkDelete = () => {
    if (selectedIds.size === 0) return;
    if (!confirmBulkDelete) {
      setConfirmBulkDelete(true);
      return;
    }
    onDeleteSelectedProjects(Array.from(selectedIds));
    setSelectedIds(new Set());
    setSelectMode(false);
    setConfirmBulkDelete(false);
  };

  const handleCopyCloudUrl = async (link: SharedCloudLink) => {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopiedLinkId(link.id);
      setTimeout(() => setCopiedLinkId((cur) => (cur === link.id ? null : cur)), 2000);
    } catch {
      window.prompt('Copy client link:', link.url);
    }
  };

  const handleBackupFile = async (file: File) => {
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const records = Array.isArray(parsed)
        ? (parsed as SavedLibraryRecord[])
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { projects?: unknown }).projects)
          ? (parsed as { projects: SavedLibraryRecord[] }).projects
          : [];
      if (records.length === 0) {
        throw new Error('No saved projects found in this backup file.');
      }
      onImportBackup(records);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to read library backup.');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel library-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <FolderOpen size={15} /> My Library
            </h2>
            <p>
              Private to this browser · {items.length}{' '}
              {items.length === 1 ? 'sprite' : 'sprites'}
              {items.length > 0 ? ` · ${formatBytes(totalBytes)}` : ''}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close library">
            <X size={16} />
          </button>
        </div>

        <div className="library-tabs-bar">
          <button
            type="button"
            className={`library-tab-btn ${tab === 'local' ? 'active' : ''}`}
            onClick={() => setTab('local')}
          >
            <FolderOpen size={13} /> Saved Sprites ({items.length})
          </button>
          <button
            type="button"
            className={`library-tab-btn ${tab === 'cloud' ? 'active' : ''}`}
            onClick={() => setTab('cloud')}
          >
            <Cloud size={13} /> Cloud Links ({cloudLinks.length})
          </button>
        </div>

        <div className="modal-body">
          {tab === 'local' ? (
            <>
              <div className="library-toolbar">
                <div className="library-toolbar-left">
                  {hasActiveAsset && (
                    <>
                      <button type="button" className="btn-primary" onClick={onSaveCurrent}>
                        <Save size={13} />
                        {activeProjectId
                          ? hasUnsavedChanges
                            ? 'Save Changes'
                            : 'Saved'
                          : 'Save Current'}
                      </button>
                      {activeProjectId && (
                        <button type="button" className="btn-secondary" onClick={onSaveAsNew}>
                          <Plus size={13} /> Copy
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={onNewBlank}
                        title="Start a blank stage (current sprite stays saved in Library)"
                      >
                        <FilePlus2 size={13} /> New
                      </button>
                    </>
                  )}
                </div>

                <div className="library-toolbar-right">
                  <label className="autosave-pill" title="Automatically save edits & restore on reload">
                    <input
                      type="checkbox"
                      checked={autoSaveEnabled}
                      onChange={(e) => onToggleAutoSave(e.target.checked)}
                    />
                    <span>Auto-save</span>
                  </label>
                  {items.length > 0 && (
                    <button
                      type="button"
                      className={`btn-ghost ${selectMode ? 'active-select' : ''}`}
                      onClick={() => {
                        setSelectMode((v) => !v);
                        setSelectedIds(new Set());
                        setConfirmBulkDelete(false);
                      }}
                    >
                      <CheckSquare size={13} /> {selectMode ? 'Done' : 'Select'}
                    </button>
                  )}
                </div>
              </div>

              {selectMode && items.length > 0 && (
                <div className="library-bulk-bar">
                  <span>{selectedIds.size} selected</span>
                  <div className="library-bulk-actions">
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => {
                        setConfirmBulkDelete(false);
                        if (selectedIds.size === filtered.length) {
                          setSelectedIds(new Set());
                        } else {
                          setSelectedIds(new Set(filtered.map((i) => i.id)));
                        }
                      }}
                    >
                      {selectedIds.size === filtered.length ? 'Deselect All' : 'Select All'}
                    </button>
                    <button
                      type="button"
                      className={`mini-btn ${confirmBulkDelete ? 'danger-confirm' : ''}`}
                      disabled={selectedIds.size === 0}
                      onClick={handleBulkDelete}
                    >
                      <Trash2 size={11} />
                      {confirmBulkDelete
                        ? `Confirm Delete (${selectedIds.size})?`
                        : `Delete Selected (${selectedIds.size})`}
                    </button>
                  </div>
                </div>
              )}

              {items.length > 3 && (
                <div className="library-search-wrap">
                  <Search size={13} className="library-search-icon" />
                  <input
                    type="text"
                    className="studio-input library-search-input"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search saved sprites…"
                  />
                </div>
              )}

              {importError && <div className="error-banner">{importError}</div>}

              {filtered.length === 0 ? (
                <div className="library-empty">
                  {items.length === 0 ? (
                    <>
                      <strong>Your library is empty</strong>
                      <span>
                        Drop any <code>.aseprite</code> or sprite sheet in Studio — with Auto-save
                        on, it saves automatically and restores even if you reload the page.
                      </span>
                    </>
                  ) : (
                    <>
                      <strong>No matching sprites</strong>
                      <span>Try another search term.</span>
                    </>
                  )}
                </div>
              ) : (
                <div className="library-grid">
                  {filtered.map((item) => {
                    const isOpen = item.id === activeProjectId;
                    const isEditing = item.id === editingId;
                    const isConfirmDelete = item.id === confirmDeleteId;
                    const isSelected = selectedIds.has(item.id);
                    return (
                      <div
                        key={item.id}
                        className={`library-card ${isOpen ? 'active' : ''} ${isSelected ? 'selected' : ''}`}
                        onClick={() => {
                          if (selectMode) {
                            toggleSelect(item.id);
                          } else if (!isEditing) {
                            onLoadProject(item.id);
                          }
                        }}
                      >
                        <div className="library-card-top">
                          {selectMode && (
                            <span className="library-select-check" aria-hidden="true">
                              {isSelected ? <CheckSquare size={15} /> : <Square size={15} />}
                            </span>
                          )}
                          <div className="library-thumb-box">
                            {item.thumbDataUrl ? (
                              <img
                                src={item.thumbDataUrl}
                                alt={item.name}
                                className="library-thumb-img"
                              />
                            ) : (
                              <span className="library-thumb-empty">—</span>
                            )}
                          </div>

                          <div className="library-card-info">
                            {isEditing ? (
                              <div
                                className="library-rename-row"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="text"
                                  className="studio-input"
                                  autoFocus
                                  value={editDraft}
                                  onChange={(e) => setEditDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitRename();
                                    if (e.key === 'Escape') setEditingId(null);
                                  }}
                                  onBlur={commitRename}
                                />
                                <button
                                  type="button"
                                  className="mini-icon-btn active"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    commitRename();
                                  }}
                                  title="Confirm rename"
                                >
                                  <Check size={11} />
                                </button>
                              </div>
                            ) : (
                              <div className="library-card-title-row">
                                <span className="library-card-name" title={item.name}>
                                  {item.name}
                                </span>
                                {isOpen && <span className="library-open-badge">Open</span>}
                              </div>
                            )}
                            <div className="library-card-meta">
                              {item.characterCount && item.characterCount > 1
                                ? `${item.characterCount} chars · `
                                : `${item.frameWidth}×${item.frameHeight} · `}
                              {item.clipCount}c · {item.setCount}s ·{' '}
                              {item.mode === 'topdown' ? 'Top-Down' : 'Side'}
                            </div>
                            <div className="library-card-sub">
                              {formatRelativeTime(item.updatedAt)} · {formatBytes(item.byteSize)}
                            </div>
                          </div>
                        </div>

                        {!selectMode && (
                          <div
                            className="library-card-actions"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className="mini-btn"
                              onClick={() => onLoadProject(item.id)}
                            >
                              Open
                            </button>
                            <div className="library-card-icon-group">
                              <button
                                type="button"
                                className="mini-icon-btn"
                                title="Rename"
                                onClick={() => startRename(item)}
                              >
                                <Pencil size={11} />
                              </button>
                              <button
                                type="button"
                                className="mini-icon-btn"
                                title="Duplicate"
                                onClick={() => onDuplicateProject(item.id)}
                              >
                                <Copy size={11} />
                              </button>
                              <button
                                type="button"
                                className="mini-icon-btn"
                                title="Download .showcase.json backup"
                                onClick={() => onExportSingle(item.id)}
                              >
                                <Download size={11} />
                              </button>
                              {isConfirmDelete ? (
                                <button
                                  type="button"
                                  className="mini-btn danger-confirm"
                                  onClick={() => {
                                    setConfirmDeleteId(null);
                                    onDeleteProject(item.id);
                                  }}
                                >
                                  Delete?
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="mini-icon-btn danger"
                                  title="Delete from library"
                                  onClick={() => setConfirmDeleteId(item.id)}
                                >
                                  <Trash2 size={11} />
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="library-footer">
                <input
                  ref={backupInputRef}
                  type="file"
                  accept=".json"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      void handleBackupFile(f);
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => backupInputRef.current?.click()}
                >
                  <Upload size={13} /> Import Backup
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={items.length === 0}
                  onClick={onExportAllBackup}
                >
                  <Download size={13} /> Backup All ({items.length})
                </button>
              </div>
            </>
          ) : (
            <div className="cloud-links-section">
              {cloudLinks.length === 0 ? (
                <div className="library-empty">
                  <strong>No cloud links created yet</strong>
                  <span>
                    When you click <code>Share → Create Short Link</code> on the live web app, your
                    active client links will appear here so you can copy or delete them anytime.
                  </span>
                </div>
              ) : (
                <div className="cloud-links-list">
                  {cloudLinks.map((link) => {
                    const isDeleting = deletingCloudId === link.id;
                    const isConfirm = confirmCloudDeleteId === link.id;
                    const isCopied = copiedLinkId === link.id;
                    return (
                      <div key={link.id} className="cloud-link-item">
                        <div className="library-thumb-box small">
                          {link.thumbDataUrl ? (
                            <img
                              src={link.thumbDataUrl}
                              alt={link.title}
                              className="library-thumb-img"
                            />
                          ) : (
                            <Cloud size={14} />
                          )}
                        </div>
                        <div className="library-card-info">
                          <div className="library-card-name">{link.title}</div>
                          <div className="library-card-meta" style={{ fontSize: 10.5 }}>
                            {link.url.replace(/^https?:\/\//, '')}
                          </div>
                          <div className="library-card-sub">
                            {formatRelativeTime(link.createdAt)} · {formatBytes(link.byteSize)}
                          </div>
                        </div>
                        <div className="library-card-icon-group">
                          <button
                            type="button"
                            className="mini-icon-btn"
                            title="Copy short link"
                            onClick={() => void handleCopyCloudUrl(link)}
                          >
                            {isCopied ? <Check size={12} /> : <Copy size={12} />}
                          </button>
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noreferrer"
                            className="mini-icon-btn"
                            title="Open client link in new tab"
                          >
                            <ExternalLink size={12} />
                          </a>
                          {isConfirm ? (
                            <button
                              type="button"
                              className="mini-btn danger-confirm"
                              disabled={isDeleting}
                              onClick={async () => {
                                setDeletingCloudId(link.id);
                                try {
                                  await onDeleteCloudLink(link);
                                } finally {
                                  setDeletingCloudId(null);
                                  setConfirmCloudDeleteId(null);
                                }
                              }}
                            >
                              {isDeleting ? 'Deleting…' : 'Revoke?'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="mini-icon-btn danger"
                              title="Delete from cloud (revokes client link)"
                              onClick={() => setConfirmCloudDeleteId(link.id)}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
