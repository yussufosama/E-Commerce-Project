export const shopper = owner => typeof owner === 'string' ? { user: owner } : owner;

// Guest capabilities are resolved from a protected cookie, never from the body.
export function ownedOrders(owner) {
  const { user, guest } = shopper(owner);
  if (user && guest) return { $or: [{ user }, { guest }] };
  return user ? { user } : { guest };
}
