import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Feedback } from './Shared.jsx';

const number = value => new Intl.NumberFormat('en-EG').format(value);
function useVisitors(days) {
  const [revision, setRevision] = useState(0), [state, setState] = useState({ data: null, error: '', loading: true });
  useEffect(() => {
    const controller = new AbortController();
    setState(previous => ({ data: previous.data?.days === Number(days) ? previous.data : null, error: '', loading: true }));
    api('/admin/dashboard/visitors?days=' + days, { signal: controller.signal })
      .then(data => setState({ data, error: '', loading: false }))
      .catch(error => { if (error.name !== 'AbortError') setState(previous => ({ ...previous, error: error.message, loading: false })); });
    return () => controller.abort();
  }, [days, revision]);
  useEffect(() => {
    const interval = setInterval(() => { if (document.visibilityState === 'visible') setRevision(value => value + 1); }, 30000);
    return () => clearInterval(interval);
  }, []);
  return { ...state, refresh: () => setRevision(value => value + 1) };
}
function VisitorCards({ data, today = false }) {
  const totals = today ? data.today : data.current;
  return <div className="admin-stats visitor-stats">{[
    ['Active now', data.activeNow, 'Seen in the last 5 minutes'],
    [today ? 'Visitors today' : 'Visitors', totals.visitors, today ? 'Estimated browsers today · UTC' : 'Daily unique browser counts, added together'],
    [today ? 'Visits today' : 'Visits', totals.visits, 'New visit after 30 minutes away or a new tab'],
    [today ? 'Page views today' : 'Page views', totals.pageViews, 'Public page visits, including product pages'],
  ].map(([label, value, help]) => <article key={label}><span>{label === 'Active now' && <i className="visitor-live-dot" aria-hidden="true" />}{label}</span><strong>{number(value)}</strong><small>{help}</small></article>)}</div>;
}
export function VisitorOverview({ open }) {
  const { data, error, loading, refresh } = useVisitors(7);
  return <section className="visitor-overview" aria-label="Website visitors">
    <div className="visitor-section-heading"><h3>WEBSITE VISITORS</h3><div><button onClick={open}>View visitor analytics ↗</button><button aria-label="Refresh visitor counts" disabled={loading} onClick={refresh}>Refresh</button></div></div>
    {!data && loading && <p role="status">Loading visitor counts…</p>}
    {error && <Feedback error={error} />}
    {data && <><VisitorCards data={data} today /><p className="visitor-note">Updates every 30 seconds. Staff activity and privacy opt-outs are excluded.</p></>}
  </section>;
}
const pageLabel = page => ({ '/': 'Homepage', '/collection': 'Collection', '/checkout': 'Checkout', '/wishlist': 'Wishlist', '/about': 'Our story', '/lookbook': 'Lookbook', '/community': 'Community' })[page] || 'Product / ' + page.replace('/products/', '');

export function Visitors() {
  const [days, setDays] = useState('30'), [metric, setMetric] = useState('visitors');
  const { data, error, loading, refresh } = useVisitors(days);
  const max = data ? Math.max(1, ...data.daily.map(row => row[metric])) : 1;
  return <section>
    <div className="admin-heading"><div><span className="micro">WHO’S FINDING YOME</span><h2>VISITORS.</h2></div><div className="button-row"><label className="field">Date range<select aria-label="Visitor date range" value={days} onChange={event => setDays(event.target.value)}>{['7', '30', '90'].map(value => <option key={value} value={value}>Last {value} days</option>)}</select></label><button disabled={loading} onClick={refresh}>Refresh</button></div></div>
    <p className="visitor-note">Anonymous, first-party traffic counts · UTC · Today is partial. Visitors are estimated per browser per day, so returning browsers are counted again on a new day. Active visitors refresh every 30 seconds.</p>
    {!data && loading && <p role="status">Loading visitor analytics…</p>}
    {error && <Feedback error={error} />}
    {data && <>
      <VisitorCards data={data} />
      {!data.current.pageViews && <div className="visitor-empty"><strong>Your next visitor starts the story.</strong><p>Public visits will appear here after tracking starts. Earlier website traffic cannot be recovered. Admin activity is excluded.</p></div>}
      <article className="order-panel"><div className="visitor-section-heading"><h3>TRAFFIC OVER TIME</h3><div className="visitor-metric-toggle"><button aria-pressed={metric === 'visitors'} onClick={() => setMetric('visitors')}>Visitors</button><button aria-pressed={metric === 'pageViews'} onClick={() => setMetric('pageViews')}>Page views</button></div></div>
        <div className="analytics-chart visitor-chart" role="img" aria-label={`${metric === 'visitors' ? 'Daily visitor' : 'Daily page view'} counts over ${data.days} days. Exact values are available in the daily table.`}>{data.daily.map(row => <div className="analytics-column" key={row.date}><div style={{ height: `${row[metric] / max * 100}%` }} title={`${row.date}: ${number(row.visitors)} visitors · ${number(row.visits)} visits · ${number(row.pageViews)} page views`} /></div>)}</div>
        <div className="analytics-axis"><span>{data.daily[0].date}</span><span>{data.daily.at(-1).date}</span></div>
        <details><summary>View daily values</summary><div className="analytics-table-wrap"><table className="analytics-table"><thead><tr><th>Date (UTC)</th><th>Visitors</th><th>Visits</th><th>Page views</th></tr></thead><tbody>{data.daily.map(row => <tr key={row.date}><td>{row.date}</td><td>{number(row.visitors)}</td><td>{number(row.visits)}</td><td>{number(row.pageViews)}</td></tr>)}</tbody></table></div></details>
      </article>
      <div className="visitor-report-grid"><article className="order-panel"><h3>MOST VIEWED PAGES</h3>{data.pages.length ? <table className="analytics-table"><thead><tr><th>Page</th><th>Views</th></tr></thead><tbody>{data.pages.map(row => <tr key={row.page}><td>{pageLabel(row.page)}</td><td>{number(row.views)}</td></tr>)}</tbody></table> : <p>No page views recorded yet.</p>}</article>
        <article className="order-panel"><h3>TRAFFIC SOURCES</h3><p className="visitor-note">First referring website for each visit. Direct also includes visits with no referrer.</p>{data.sources.length ? <table className="analytics-table"><thead><tr><th>Source</th><th>Visits</th></tr></thead><tbody>{data.sources.map(row => <tr key={row.source}><td>{row.source === 'direct' ? 'Direct / unknown' : row.source}</td><td>{number(row.visits)}</td></tr>)}</tbody></table> : <p>No sources recorded yet.</p>}</article></div>
      <article className="order-panel"><h3>DEVICES</h3><div className="visitor-devices">{['mobile', 'desktop', 'tablet'].map(device => { const count = data.devices.find(row => row.device === device)?.visits || 0; return <div key={device}><span>{device}</span><strong>{number(count)}</strong><small>{data.current.visits ? Math.round(count / data.current.visits * 100) : 0}% of visits</small></div>; })}</div></article>
      <p className="visitor-note">Counts are estimates, not identified people. Browser privacy settings, blocked scripts and automated traffic can affect totals. Visitor analytics store no customer contact details or IP addresses. Updated {new Date(data.updatedAt).toLocaleTimeString()}.</p>
    </>}
  </section>;
}
