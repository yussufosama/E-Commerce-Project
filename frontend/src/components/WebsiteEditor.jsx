import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Feedback } from './Shared.jsx';
import { PhotoInput } from './PhotoInput.jsx';
import { defaultSiteSettings, sectionNames, validateSiteSettings } from '../../../shared/site-settings.js';
import './website-editor.css';

const copy = value => structuredClone(value);
const labels = { eyebrow: 'Small heading', title: 'Heading', text: 'Text', lead: 'Opening paragraph', button: 'Button text', caption: 'Caption', note: 'Image note', tagline: 'Tagline', alt: 'Image description', first: 'First message', second: 'Second message', third: 'Third message' };
const names = { theme: 'Theme settings', header: 'Header & logo', announcement: 'Announcement bar', ...sectionNames, footer: 'Footer', contact: 'Contact & social', policies: 'Policies & size guide' };
// Accept a pasted profile link or @name and keep only the account name.
const handle = value => value.trim().replace(/^https?:\/\/(www\.)?(instagram|tiktok|facebook|fb)\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 50);
const phone = value => value.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '').slice(0, 16);
function Choice({ label, value, options, change }) {
  return <label className="field">{label}<select value={value} onChange={event => change(event.target.value)}>{options.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>;
}

export function WebsiteEditor({ onPublish, notify, onDirty }) {
  const [record, setRecord] = useState(null), [draft, setDraft] = useState(null), [saved, setSaved] = useState('');
  const [selected, setSelected] = useState('hero'), [device, setDevice] = useState('desktop'), [dragging, setDragging] = useState(null);
  const [busy, setBusy] = useState(false), [uploading, setUploading] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const frame = useRef(null), currentDraft = useRef(null);
  currentDraft.current = draft;
  const dirty = draft && JSON.stringify(draft) !== saved;
  const unpublished = record && JSON.stringify(draft) !== JSON.stringify(record.published);
  async function load() {
    setBusy(true); setError('');
    try { const next = await api('/admin/site'); setRecord(next); setDraft(copy(next.draft)); setSaved(JSON.stringify(next.draft)); setMessage(''); }
    catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  useEffect(() => { load(); }, []);
  useEffect(() => { onDirty?.(Boolean(dirty)); return () => onDirty?.(false); }, [dirty, onDirty]);
  useEffect(() => {
    const beforeUnload = event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);
  useEffect(() => {
    const receive = event => {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === 'yome-preview-ready') frame.current?.contentWindow.postMessage({ type: 'yome-preview-settings', settings: currentDraft.current }, location.origin);
      if (event.data?.type === 'yome-select-section' && names[event.data.id]) setSelected(event.data.id);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);
  useEffect(() => { if (draft) frame.current?.contentWindow.postMessage({ type: 'yome-preview-settings', settings: draft }, location.origin); }, [draft]);
  function change(group, key, value) { setMessage(''); setDraft(prev => ({ ...prev, [group]: { ...prev[group], [key]: value } })); }
  function move(id, target) {
    setDraft(prev => { const sections = [...prev.sections]; const index = sections.findIndex(s => s.id === id); if (target < 0 || target >= sections.length) return prev; const [item] = sections.splice(index, 1); sections.splice(target, 0, item); return { ...prev, sections }; });
  }
  async function persist(publish) {
    setBusy(true); setError(''); setMessage('');
    try {
      let next = record;
      if (dirty) next = await api('/admin/site/draft', { method: 'PUT', body: { settings: draft, revision: record.revision } });
      setRecord(next); setSaved(JSON.stringify(next.draft));
      if (publish) {
        next = await api('/admin/site/publish', { method: 'POST', body: { revision: next.revision } });
        setRecord(next); onPublish(next.published); notify('Website changes published.');
      }
      setMessage(publish ? 'Published. Your storefront now uses this design.' : 'Draft saved. Your storefront is unchanged until you publish.');
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  const disabled = busy || uploading;
  if (!draft) return <div><h2>WEBSITE EDITOR.</h2>{error ? <><Feedback error={error} /><button onClick={load}>Try again</button></> : <p role="status">Loading the editor…</p>}</div>;
  const editableText = ['theme', 'contact', 'policies'].includes(selected) ? [] : Object.keys(draft[selected]).filter(key => typeof draft[selected][key] === 'string' && labels[key]);
  const imageGroup = ['header', 'hero', 'lookbook'].includes(selected);
  return <section className="website-editor">
    <div className="admin-heading editor-heading"><div><span className="micro">YOUR WEBSITE. YOUR WAY.</span><h2>WEBSITE EDITOR.</h2><p>Click a section in the preview to edit it. Save a draft, then publish when ready.</p></div><div className="editor-actions"><span className="editor-state">{dirty ? 'Unsaved changes' : unpublished ? 'Draft saved · unpublished' : 'Published design'}</span><button disabled={disabled || !dirty || !validateSiteSettings(draft)} onClick={() => persist(false)}>Save draft</button><button className="primary" disabled={disabled || !validateSiteSettings(draft) || !unpublished} onClick={() => persist(true)}>{busy ? 'Saving…' : 'Publish changes ↗'}</button></div></div>
    {error && <Feedback error={error} />}{message && <Feedback>{message}</Feedback>}
    {!validateSiteSettings(draft) && <Feedback error="Check the image links and the WhatsApp number (8 to 15 digits), and keep at least one homepage section visible." />}
    <div className="editor-workspace">
      <aside className="editor-controls"><fieldset disabled={disabled}>
        <div className="editor-control-nav"><button aria-pressed={selected === 'theme'} onClick={() => setSelected('theme')}>◐ Theme settings</button><button aria-pressed={selected === 'header'} onClick={() => setSelected('header')}>Header & logo</button><button aria-pressed={selected === 'announcement'} onClick={() => setSelected('announcement')}>Announcement bar</button></div>
        <div className="editor-section-title"><span className="micro">HOMEPAGE SECTIONS</span><small>Drag to reorder, or use the arrows.</small></div>
        <div className="editor-section-list">{draft.sections.map((section, index) => <div key={section.id} draggable={!disabled} onDragStart={() => setDragging(section.id)} onDragEnd={() => setDragging(null)} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); if (dragging) move(dragging, index); setDragging(null); }} className={selected === section.id ? 'selected' : ''}><button className="editor-section-name" aria-pressed={selected === section.id} onClick={() => setSelected(section.id)}><span aria-hidden="true">⠿</span>{sectionNames[section.id]}</button><input type="checkbox" aria-label={`Show ${sectionNames[section.id]}`} checked={section.visible} onChange={event => setDraft(prev => ({ ...prev, sections: prev.sections.map(s => s.id === section.id ? { ...s, visible: event.target.checked } : s) }))} /><button aria-label={`Move ${sectionNames[section.id]} up`} disabled={index === 0} onClick={() => move(section.id, index - 1)}>↑</button><button aria-label={`Move ${sectionNames[section.id]} down`} disabled={index === draft.sections.length - 1} onClick={() => move(section.id, index + 1)}>↓</button></div>)}</div>
        <div className="editor-control-nav"><button aria-pressed={selected === 'footer'} onClick={() => setSelected('footer')}>Footer</button><button aria-pressed={selected === 'contact'} onClick={() => setSelected('contact')}>Contact & social</button><button aria-pressed={selected === 'policies'} onClick={() => setSelected('policies')}>Policies & size guide</button></div>
        <div className="editor-fields"><h3>{names[selected]}</h3>
          {selected === 'theme' && <><span className="micro">START WITH A PALETTE</span><div className="editor-palettes">{[['YOME', '#f0f0ee', '#171717', '#b70017', '#dcdcd8'], ['Sand', '#f6f1e7', '#312820', '#923819', '#e5d9c6'], ['Midnight', '#171717', '#f6f4ef', '#ff6d75', '#2c2c2c']].map(([label, background, text, accent, panel]) => <button key={label} onClick={() => setDraft(prev => ({ ...prev, theme: { ...prev.theme, background, text, accent, panel } }))}>{label}</button>)}</div>{[['background', 'Background'], ['text', 'Text colour'], ['accent', 'Accent colour'], ['panel', 'Lookbook panel']].map(([key, label]) => <label className="editor-colour" key={key}>{label}<input type="color" aria-label={label} value={draft.theme[key]} onChange={event => change('theme', key, event.target.value)} /><code>{draft.theme[key]}</code></label>)}<Choice label="Typography" value={draft.theme.font} options={[[ 'sans', 'Clean sans serif' ], ['serif', 'Editorial serif'], ['mono', 'Studio monospace']]} change={value => change('theme', 'font', value)} /><Choice label="Section spacing" value={draft.theme.spacing} options={[[ 'compact', 'Compact' ], ['regular', 'Regular'], ['airy', 'Airy']]} change={value => change('theme', 'spacing', value)} /></>}
          {imageGroup && <PhotoInput key={selected} label={selected === 'header' ? 'Logo' : `${sectionNames[selected]} photo`} value={draft[selected][selected === 'header' ? 'logo' : 'image']} change={value => change(selected, selected === 'header' ? 'logo' : 'image', value)} disabled={disabled} onBusy={setUploading} />}
          {selected === 'header' && <><label className="field">Logo width · {draft.header.logoWidth}px<input type="range" min="45" max="150" value={draft.header.logoWidth} onChange={event => change('header', 'logoWidth', Number(event.target.value))} /></label><label className="editor-check"><input type="checkbox" checked={draft.header.cropLogo} onChange={event => change('header', 'cropLogo', event.target.checked)} />Crop the white margin around the YOME logo</label></>}
          {selected === 'announcement' && <><label className="editor-check"><input type="checkbox" checked={draft.announcement.visible} onChange={event => change('announcement', 'visible', event.target.checked)} />Show announcement bar</label><label className="field">Announcement text<input value={draft.announcement.text} maxLength={300} onChange={event => change('announcement', 'text', event.target.value)} /></label></>}
          {selected === 'hero' && <><Choice label="Image fit" value={draft.hero.fit} options={[[ 'contain', 'Show the whole photo' ], ['cover', 'Fill the banner']]} change={value => change('hero', 'fit', value)} /><Choice label="Banner height" value={draft.hero.height} options={[[ 'short', 'Short' ], ['regular', 'Regular'], ['tall', 'Tall']]} change={value => change('hero', 'height', value)} /></>}
          {selected === 'collection' && <><Choice label="Products per row on desktop" value={draft.collection.columns} options={[[2, '2 columns'], [3, '3 columns'], [4, '4 columns']]} change={value => change('collection', 'columns', Number(value))} /><label className="editor-check"><input type="checkbox" checked={draft.collection.showTitle} onChange={event => change('collection', 'showTitle', event.target.checked)} />Show collection heading</label></>}
          {selected === 'contact' && <><p className="editor-help">Shown in the footer, on the help page and on product pages. Leave a field empty to hide it.</p>
            <label className="field">WhatsApp number<input type="tel" inputMode="tel" placeholder="01012345678" value={draft.contact.whatsapp} onChange={event => change('contact', 'whatsapp', phone(event.target.value))} /></label>
            {[['instagram', 'Instagram username'], ['tiktok', 'TikTok username'], ['facebook', 'Facebook page name']].map(([key, label]) => <label className="field" key={key}>{label}<input placeholder="yourbrand" value={draft.contact[key]} onChange={event => change('contact', key, handle(event.target.value))} /></label>)}</>}
          {selected === 'policies' && <><p className="editor-help">Shown on product pages and the help page. Leave a field empty to hide it. Arabic or English both work.</p>
            <label className="field">Delivery details<textarea rows={4} maxLength={2000} placeholder="How long delivery takes and which areas you cover." value={draft.policies.delivery} onChange={event => change('policies', 'delivery', event.target.value)} /></label>
            <label className="field">Returns & exchanges<textarea rows={4} maxLength={2000} placeholder="How many days, in what condition, and who pays for delivery." value={draft.policies.returns} onChange={event => change('policies', 'returns', event.target.value)} /></label>
            <label className="field">Size guide<textarea rows={6} maxLength={2000} placeholder={'Size | Chest (cm) | Length (cm)\nS | … | …\nM | … | …\nL | … | …'} value={draft.policies.sizeGuide} onChange={event => change('policies', 'sizeGuide', event.target.value)} /></label>
            <p className="editor-help">For a size table, put each size on its own line and separate the columns with | . The first line is the heading.</p></>}
          {selected === 'lookbook' && <Choice label="Photo position on desktop" value={draft.lookbook.imageSide} options={[[ 'left', 'Left' ], ['right', 'Right']]} change={value => change('lookbook', 'imageSide', value)} />}
          {editableText.filter(key => !(selected === 'announcement' && key === 'text')).map(key => <label className="field" key={`${selected}-${key}`}>{labels[key]}{['title', 'text', 'lead'].includes(key) ? <textarea rows={key === 'text' || key === 'lead' ? 4 : 2} maxLength={key === 'title' ? 300 : 2000} value={draft[selected][key]} onChange={event => change(selected, key, event.target.value)} /> : <input maxLength={300} value={draft[selected][key]} onChange={event => change(selected, key, event.target.value)} />}</label>)}
        </div>
        <div className="editor-reset"><button onClick={() => { setDraft(copy(record.published)); setMessage('Restored the published design in your preview.'); }}>Restore published design</button><button onClick={() => { if (!dirty || window.confirm('Discard unsaved edits and load the latest saved draft?')) load(); }}>Reload saved draft</button></div>
      </fieldset></aside>
      <div className="editor-preview"><div className="editor-preview-toolbar"><span className="micro">LIVE PREVIEW</span><div><button aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')}>Desktop</button><button aria-pressed={device === 'mobile'} onClick={() => setDevice('mobile')}>Mobile</button></div><a href="/#shop" target="_blank" rel="noreferrer">View storefront ↗</a></div><p className="editor-preview-help">Preview only. Click a section to select it; shopping is disabled here.</p><div className={`editor-frame-stage ${device}`}><iframe ref={frame} title="Website design preview" src="/?editorPreview=1" /></div></div>
    </div>
  </section>;
}
