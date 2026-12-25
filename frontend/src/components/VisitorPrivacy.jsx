import React, { useState } from 'react';
import { analyticsDisabled, setAnalyticsDisabled, browserPrivacyEnabled } from '../visitor-tracking.js';

export function VisitorPrivacy() {
  const [disabled, setDisabled] = useState(analyticsDisabled);
  return <details className="visitor-privacy"><summary>Privacy & visitor counts</summary>
    <p>YOME counts anonymous visits to improve the store. Visitor analytics contain no names, contact details, IP addresses or full referring URLs. Anonymous browser identifiers reset daily; a new visit starts after 30 minutes away from the page.</p>
    {browserPrivacyEnabled() ? <p>Anonymous tracking is disabled by your browser’s privacy preference.</p> : <button type="button" onClick={() => { setAnalyticsDisabled(!disabled); setDisabled(!disabled); }}>{disabled ? 'Allow anonymous visitor counts' : 'Disable anonymous visitor counts'}</button>}
  </details>;
}
