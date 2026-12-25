// A pending checkout survives a refresh in this tab so retrying cannot create a
// second order. Delivery details are removed on success or a definite rejection.
const key = 'yome-pending-checkout-v1';
export function loadCheckoutAttempt() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (saved && Date.now() - saved.createdAt < 24 * 60 * 60 * 1000 && typeof saved.key === 'string' && saved.body?.address) return saved;
    sessionStorage.removeItem(key);
  } catch { /* Storage can be unavailable in privacy mode. */ }
  return null;
}
export function saveCheckoutAttempt(attempt) {
  try { sessionStorage.setItem(key, JSON.stringify(attempt)); } catch { /* In-memory retry remains available. */ }
}
export function clearCheckoutAttempt() {
  try { sessionStorage.removeItem(key); } catch { /* No stored attempt. */ }
}
