import { isIP } from 'node:net';

// Trust only explicitly named infrastructure, never all forwarded headers.
// TRUST_PROXY_HOPS is a separate, explicit opt-in for hosts whose proxy IPs change (e.g. Render).
export function getTrustedProxies(value = process.env.TRUSTED_PROXY_IPS, hops = process.env.TRUST_PROXY_HOPS) {
  if (hops?.trim()) {
    if (!/^[1-3]$/.test(hops.trim())) throw new Error('TRUST_PROXY_HOPS must be 1, 2 or 3.');
    if (value?.trim()) throw new Error('Set TRUSTED_PROXY_IPS or TRUST_PROXY_HOPS, not both.');
    return Number(hops.trim());
  }
  if (!value?.trim()) return false;
  const addresses = value.split(',').map(address => address.trim());
  if (addresses.some(address => !isIP(address))) {
    throw new Error('TRUSTED_PROXY_IPS must contain comma-separated proxy IP addresses.');
  }
  return addresses;
}
