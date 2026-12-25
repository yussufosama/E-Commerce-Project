// API contracts: https://docs.bosta.co/api/ and its API-key how-to.
// Never accept a caller-supplied host or follow redirects with the secret key.
export class BostaError extends Error {
  constructor(message, status = 502, rejected = false) {
    super(message); this.status = status; this.rejected = rejected;
  }
}

export function createBostaClient({ apiKey = process.env.BOSTA_API_KEY?.trim(), fetchImpl = fetch } = {}) {
  async function request(route, { method = 'GET', body } = {}) {
    if (!apiKey) throw new BostaError('Add your Bosta API key in the private backend settings first.', 409, true);
    let response, payload;
    try {
      response = await fetchImpl(`https://app.bosta.co/api/v2${route}`, {
        method, redirect: 'error', signal: AbortSignal.timeout(12000),
        headers: { Authorization: apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new BostaError('Bosta did not return a confirmed result. Check Bosta before retrying a shipment.');
    }
    if (!response.ok) {
      // Raw provider messages may reflect request/customer data or credentials.
      const rejected = response.status >= 400 && response.status < 500 && response.status !== 408;
      const message = [401, 403].includes(response.status)
        ? 'Bosta rejected the API key or its permissions. Check your Bosta integration settings.'
        : response.status === 429 ? 'Bosta is rate limiting requests. Try again later.'
          : 'Bosta could not complete this request. Check the address, account and Bosta dashboard.';
      await response.body?.cancel().catch(() => {});
      throw new BostaError(message, response.status === 429 ? 429 : 502, rejected);
    }
    try {
      const reader = response.body?.getReader();
      if (!reader) throw new Error('Empty provider response');
      let size = 0;
      const chunks = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 1024 * 1024) { await reader.cancel(); throw new Error('Oversized provider response'); }
        chunks.push(Buffer.from(value));
      }
      payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch { throw new BostaError('Bosta returned an incomplete result. Check the dashboard before retrying a shipment.'); }
    if (payload?.success === false) throw new BostaError('Bosta rejected this request. Check the account and shipment details.', 502, true);
    if (payload?.success !== true || payload.data === undefined) throw new BostaError('Bosta returned an unexpected response. Check the dashboard before retrying.');
    return payload.data;
  }
  return {
    pickups: () => request('/pickup-locations'),
    cities: () => request('/cities?countryId=60e4482c7cb7d4bc4849c4d5'),
    districts: id => request(`/cities/${encodeURIComponent(id)}/districts`),
    createDelivery: body => request('/deliveries?apiVersion=1', { method: 'POST', body }),
    delivery: tracking => request(`/deliveries/business/${encodeURIComponent(tracking)}`),
    estimate: params => request(`/pricing/shipment/calculator?${new URLSearchParams(params)}`),
  };
}
