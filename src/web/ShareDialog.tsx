import { useEffect, useRef, useState } from 'react';
import { ApiError, createShare, saveAlbum } from './api';

type Props = {
  open: boolean;
  onClose: () => void;
  year: number;
  seed: number;
};

function messageOf(error: unknown): string {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return String(error);
}

export function ShareDialog({ open, onClose, year, seed }: Props) {
  const [days, setDays] = useState(30);
  const [link, setLink] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [albumMessage, setAlbumMessage] = useState<string | null>(null);
  const [albumError, setAlbumError] = useState(false);
  const [albumUrl, setAlbumUrl] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setDays(30);
    setLink('');
    setExpiresAt('');
    setCreating(false);
    setCopied(false);
    setError(null);
    setSaving(false);
    setAlbumMessage(null);
    setAlbumError(false);
    setAlbumUrl(null);
  }, [open, year, seed]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const when = expiresAt
    ? new Date(expiresAt).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : '';

  async function create(): Promise<void> {
    setCreating(true);
    setError(null);
    setCopied(false);
    try {
      const created = await createShare(year, seed, days);
      setLink(`${window.location.origin}${created.path}`);
      setExpiresAt(created.expiresAt);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setCreating(false);
    }
  }

  async function copy(): Promise<void> {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      inputRef.current?.focus();
      inputRef.current?.select();
      setError('Copy failed — the link is selected, copy it manually.');
    }
  }

  async function save(): Promise<void> {
    setSaving(true);
    setAlbumMessage(null);
    setAlbumError(false);
    setAlbumUrl(null);
    try {
      const album = await saveAlbum(year, seed);
      setAlbumMessage(`Saved ${album.count} photos to “${album.name}”.`);
      setAlbumUrl(album.url ?? null);
    } catch (err) {
      setAlbumError(true);
      setAlbumMessage(messageOf(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Share recap"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <p className="eyebrow">Share</p>
            <h3>Your {year} recap</h3>
          </div>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <div className="modal-row">
          <label className="field">
            <span>Link expires in</span>
            <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
              <option value={7}>7 days</option>
              <option value={30}>30 days</option>
              <option value={90}>90 days</option>
            </select>
          </label>
          <button className="btn primary" type="button" onClick={create} disabled={creating}>
            {creating ? 'Creating…' : 'Create link'}
          </button>
        </div>

        {error && <p className="modal-error">{error}</p>}

        {link && (
          <div className="share-box">
            <div className="share-link">
              <input
                ref={inputRef}
                readOnly
                value={link}
                onFocus={(event) => event.currentTarget.select()}
                aria-label="Share link"
              />
              <button className="btn" type="button" onClick={copy}>
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="muted tiny">
              Anyone with this link can view the cards and photos{when ? ` until ${when}` : ''}.
            </p>
          </div>
        )}

        <div className="modal-sep" />

        <div className="album-block">
          <h4>Keep the highlights</h4>
          <p className="muted tiny">
            Creates a “Recap {year}” album from the year’s featured photos.
          </p>
          <button
            className="btn"
            type="button"
            onClick={save}
            disabled={saving || (albumMessage !== null && !albumError)}
          >
            {saving ? 'Saving…' : 'Save to Immich album'}
          </button>
          {albumMessage && (
            <p className={albumError ? 'modal-error' : 'modal-ok'}>
              {albumMessage}
              {albumUrl && (
                <>
                  {' · '}
                  <a href={albumUrl} target="_blank" rel="noreferrer">
                    Open album
                  </a>
                </>
              )}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
