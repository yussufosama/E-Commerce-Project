import React, { useState, useEffect } from 'react';
import { api } from '../api.js';
import { defaultSiteSettings, validateSiteSettings } from '../../../shared/site-settings.js';
import { SiteTheme, Wordmark, Announcement, Homepage, Footer } from './SiteContent.jsx';
import { Icon } from './Icons.jsx';

export function SitePreview() {
  const [settings, setSettings] = useState(defaultSiteSettings);
  const [ready, setReady] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const message = event => {
      if (event.origin === location.origin && event.source === window.parent && event.data?.type === 'yome-preview-settings' && validateSiteSettings(event.data.settings)) setSettings(event.data.settings);
    };
    window.addEventListener('message', message);
    api('/admin/site').then(data => {
      if (!active) return;
      setSettings(data.draft); setReady(true);
      window.parent.postMessage({ type: 'yome-preview-ready' }, location.origin);
    }).catch(error => { if (active) setError(error.message); });
    return () => { active = false; window.removeEventListener('message', message); };
  }, []);
  const select = id => window.parent.postMessage({ type: 'yome-select-section', id }, location.origin);
  if (error || !ready) return <p className="empty">{error || 'Loading your draft…'}</p>;
  return <SiteTheme settings={settings}><div onClick={() => select('announcement')} className="editor-preview-section"><Announcement /></div><header className="site-header editor-preview-section" onClick={() => select('header')}><Icon name="menu" /><Wordmark /><div className="header-actions"><Icon name="account" /><Icon name="bag" /></div></header><main id="main"><Homepage onProduct={() => {}} category="" setCategory={() => {}} selectSection={select} /></main><div onClickCapture={event => { event.preventDefault(); select('footer'); }} className="editor-preview-section"><Footer openAccount={() => {}} /></div></SiteTheme>;
}
