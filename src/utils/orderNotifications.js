export const ORDER_NOTIFICATION_PREFERENCE = "artisanhub-order-notifications";
const SNAPSHOT_PREFIX = "artisanhub-order-snapshot:";
const NOTIFICATIONS_PREFIX = "artisanhub-order-events:";

export function notificationAccountKey(user) {
  const id = user?.id || user?._id;
  if (!id || !["buyer", "seller"].includes(user?.role)) return "";
  return `${user.role}:${String(id)}`;
}

function readJson(storage, key, fallback) {
  try {
    const value = JSON.parse(storage.getItem(key) || "null");
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

export function readOrderSnapshot(accountKey) {
  if (!accountKey) return null;
  return readJson(sessionStorage, `${SNAPSHOT_PREFIX}${accountKey}`, null);
}

export function writeOrderSnapshot(accountKey, snapshot) {
  if (!accountKey) return;
  try {
    sessionStorage.setItem(`${SNAPSHOT_PREFIX}${accountKey}`, JSON.stringify(snapshot));
  } catch {
    // The current session can still receive notifications when browser storage is unavailable.
  }
}

export function clearOrderSnapshot(accountKey) {
  if (!accountKey) return;
  try {
    sessionStorage.removeItem(`${SNAPSHOT_PREFIX}${accountKey}`);
  } catch {
    // Keep the preference toggle working when browser storage is unavailable.
  }
}

export function readOrderNotifications(accountKey) {
  if (!accountKey) return [];
  const entries = readJson(sessionStorage, `${NOTIFICATIONS_PREFIX}${accountKey}`, []);
  return Array.isArray(entries)
    ? entries.filter((entry) => entry && typeof entry.id === "string" && typeof entry.message === "string").slice(0, 50)
    : [];
}

export function writeOrderNotifications(accountKey, entries) {
  if (!accountKey) return;
  try {
    sessionStorage.setItem(`${NOTIFICATIONS_PREFIX}${accountKey}`, JSON.stringify(entries.slice(0, 50)));
  } catch {
    // Keep the in-memory notification list usable for this page session.
  }
}

export function diffOrderNotifications(role, previousSnapshot, orders) {
  const nextSnapshot = {};
  const events = [];

  for (const order of orders) {
    if (!order?._id || typeof order.orderStatus !== "string") continue;
    const id = String(order._id);
    const previous = previousSnapshot?.[id];
    nextSnapshot[id] = { orderStatus: order.orderStatus };

    if (!previous && role === "seller" && order.orderStatus === "placed") {
      events.push({
        id: `${id}:placed:new`,
        orderId: id,
        label: order.orderId || "New order",
        kind: "new-order",
        message: `New order ${order.orderId || "received"} is waiting for review.`,
        href: "/seller/orders",
        createdAt: new Date().toISOString(),
        read: false,
      });
    } else if (previous && role === "buyer" && previous.orderStatus !== order.orderStatus) {
      const status = order.orderStatus.charAt(0).toUpperCase() + order.orderStatus.slice(1);
      events.push({
        id: `${id}:${order.orderStatus}`,
        orderId: id,
        label: order.orderId || "Order update",
        kind: "status-update",
        message: `Order ${order.orderId || "status"} is now ${status.toLowerCase()}.`,
        href: `/orders/${encodeURIComponent(id)}`,
        createdAt: new Date().toISOString(),
        read: false,
      });
    }
  }

  return { snapshot: nextSnapshot, events };
}

export function notificationPreferenceKey(accountKey) {
  return accountKey ? `${ORDER_NOTIFICATION_PREFERENCE}:${accountKey}` : "";
}
