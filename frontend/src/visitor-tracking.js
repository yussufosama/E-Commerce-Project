import { useEffect, useRef, useState } from 'react';

const visitorKey = 'yome-visitor-day-v1', sessionKey = 'yome-visit-session-v1', optOutKey = 'yome-analytics-opt-out';
const preferenceEvent = 'yome-analytics-preference';
let memoryVisitor, memorySession, memoryOptOut = false;
const randomId = () => crypto.randomUUID().replaceAll('-', '');
export const browserPrivacyEnabled = () => navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true;
export function analyticsDisabled() {
  if (memoryOptOut || browserPrivacyEnabled()) return true;
  try { return localStorage.getItem(optOutKey) === '1'; } catch { return false; }
}
export function setAnalyticsDisabled(disabled) {
  memoryOptOut = disabled;
  try {
    if (disabled) { localStorage.setItem(optOutKey, '1'); localStorage.removeItem(visitorKey); sessionStorage.removeItem(sessionKey); }
    else localStorage.removeItem(optOutKey);
  } catch { /* Browser storage may be unavailable. */ }
  memoryVisitor = memorySession = undefined;
  window.dispatchEvent(new Event(preferenceEvent));
}
function context() {
  const now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
  let visitor = memoryVisitor, session = memorySession;
  try { visitor = JSON.parse(localStorage.getItem(visitorKey)) || visitor; } catch { /* Use memory. */ }
  try { session = JSON.parse(sessionStorage.getItem(sessionKey)) || session; } catch { /* Use memory. */ }
  if (visitor?.day !== day || !/^[a-f0-9]{32}$/.test(visitor?.id || '')) visitor = { day, id: randomId() };
  if (session?.day !== day || now - session.lastSeen > 30 * 60000 || !/^[a-f0-9]{32}$/.test(session?.id || '')) session = { day, id: randomId() };
  session.lastSeen = now; memoryVisitor = visitor; memorySession = session;
  try { localStorage.setItem(visitorKey, JSON.stringify(visitor)); sessionStorage.setItem(sessionKey, JSON.stringify(session)); } catch { /* Use memory. */ }
  return { visitorId: visitor.id, sessionId: session.id, day };
}
export function visitorPage(view, fragment = location.hash) {
  if (view === 'shop') return ['collection', 'lookbook', 'about', 'community'].includes(fragment.slice(1)) ? '/' + fragment.slice(1) : '/';
  if (/^product\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(view) && view.length <= 165) return '/products/' + view.slice(8);
  if (view === 'bag') return '/checkout';
  if (view === 'wishlist') return '/wishlist';
  return null; // No admin, account, recovery tokens or personal order URLs.
}
function source() {
  try {
    const host = new URL(document.referrer).hostname.toLowerCase();
    return host.replace(/^www\./, '') === location.hostname.replace(/^www\./, '') || !/^(?=.*[a-z])[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(host) ? 'direct' : host;
  } catch { return 'direct'; }
}
export function useVisitorTracking(view, enabled) {
  const [privacyRevision, setPrivacyRevision] = useState(0), [fragment, setFragment] = useState(location.hash), lastPage = useRef(null);
  const page = visitorPage(view, fragment);
  useEffect(() => {
    const changed = event => { if (event.type === preferenceEvent || event.key === optOutKey) setPrivacyRevision(value => value + 1); };
    const navigated = () => setFragment(location.hash);
    window.addEventListener(preferenceEvent, changed); window.addEventListener('storage', changed);
    window.addEventListener('hashchange', navigated);
    return () => { window.removeEventListener(preferenceEvent, changed); window.removeEventListener('storage', changed); window.removeEventListener('hashchange', navigated); };
  }, []);
  useEffect(() => {
    if (!enabled || !page || analyticsDisabled()) return;
    function record() {
      if (document.visibilityState !== 'visible' || analyticsDisabled()) return;
      const identity = context(), key = identity.day + ':' + identity.sessionId + ':' + page;
      if (lastPage.current?.key !== key) lastPage.current = { key, eventId: randomId(), acknowledged: false };
      const entry = lastPage.current;
      const body = { kind: entry.acknowledged ? 'heartbeat' : 'pageview', visitorId: identity.visitorId, sessionId: identity.sessionId,
        ...(entry.acknowledged ? {} : { eventId: entry.eventId, page, source: source(), device: innerWidth < 768 ? 'mobile' : innerWidth < 1024 ? 'tablet' : 'desktop' }) };
      fetch('/api/visits', { method: 'POST', credentials: 'same-origin', keepalive: true,
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TripleSeven' }, body: JSON.stringify(body) })
        .then(response => { if (response.ok && lastPage.current === entry) entry.acknowledged = true; }).catch(() => {});
    }
    record();
    const interval = setInterval(record, 30000);
    document.addEventListener('visibilitychange', record);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', record); };
  }, [page, enabled, privacyRevision]);
}
