import React, { useState } from 'react';
import { uploadPhoto } from '../api.js';
import { Feedback } from './Shared.jsx';
import { validImageUrl } from '../../../shared/site-settings.js';

export function PhotoInput({ label, value, change, disabled, onBusy }) {
  const [uploading, setUploading] = useState(false), [error, setError] = useState('');
  async function upload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(''); setUploading(true); onBusy?.(true);
    try { change((await uploadPhoto(file)).url); }
    catch (error) { setError(error.message); }
    finally { setUploading(false); onBusy?.(false); event.target.value = ''; }
  }
  return <div className="photo-picker"><span className="micro">{label}</span>{validImageUrl(value) && <img src={value} alt={`${label} preview`} />}<label className="upload-button">{uploading ? 'Uploading…' : 'Upload from your PC'}<input type="file" aria-label={`Upload ${label}`} accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={disabled || uploading} /></label><label className="field">Image link<input value={value} onChange={event => change(event.target.value)} disabled={disabled || uploading} maxLength={2048} placeholder="https://…" /></label><small>JPG, PNG or WebP · maximum 5 MB</small>{error && <Feedback error={error} />}</div>;
}

export function ProductPhotos({ images, save, disabled }) {
  const [links, setLinks] = useState(images.join('\n')), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const photos = links.split('\n').map(s => s.trim()).filter(Boolean);
  async function upload(event) {
    const files = [...(event.target.files || [])];
    if (!files.length) return;
    if (photos.length + files.length > 10) { setError('Use up to ten photos per product.'); event.target.value = ''; return; }
    setBusy(true); setError('');
    let next = [...photos];
    try {
      for (const file of files) { next.push((await uploadPhoto(file)).url); setLinks(next.join('\n')); }
    } catch (error) { setError(error.message); }
    finally { setBusy(false); event.target.value = ''; }
  }
  return <div className="product-photo-editor"><p className="micro">PRODUCT PHOTOS · FIRST PHOTO IS THE COVER</p><div className="product-photo-thumbs">{photos.map((url, index) => <div key={`${url}-${index}`}>{validImageUrl(url) && <img src={url} alt={`Product photo ${index + 1}`} />}<button type="button" aria-label={`Remove photo ${index + 1}`} disabled={disabled || busy} onClick={() => setLinks(photos.filter((_, i) => i !== index).join('\n'))}>×</button></div>)}</div><label className="upload-button">{busy ? 'Uploading…' : 'Upload product photos'}<input aria-label="Upload product photos" type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={disabled || busy} /></label><label className="field">Photo links (one per line, up to 10)<textarea rows={3} value={links} disabled={disabled || busy} onChange={event => setLinks(event.target.value)} /></label><button type="button" disabled={disabled || busy} onClick={() => save(photos)}>Save photos</button><small>Upload JPG, PNG or WebP files up to 5 MB, then save.</small>{error && <Feedback error={error} />}</div>;
}
