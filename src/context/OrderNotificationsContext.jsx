import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { AUTH_EVENT, getToken, getUser } from "../utils/auth";
import { fetchBuyerOrders } from "../utils/orders";
import { loadSellerOrders } from "../utils/sellerOrders";
import {
  diffOrderNotifications,
  clearOrderSnapshot,
  notificationAccountKey,
  notificationPreferenceKey,
  readOrderNotifications,
  readOrderSnapshot,
  writeOrderNotifications,
  writeOrderSnapshot,
} from "../utils/orderNotifications";

const OrderNotificationsContext = createContext(null);

function preferenceEnabled(accountKey) {
  const key = notificationPreferenceKey(accountKey);
  if (!key) return false;
  try {
    return localStorage.getItem(key) === "enabled";
  } catch {
    return false;
  }
}

export function OrderNotificationsProvider({ children }) {
  const [user, setUser] = useState(getUser);
  const [revision, setRevision] = useState(0);
  const [refreshRevision, setRefreshRevision] = useState(0);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const accountKey = notificationAccountKey(user);
  const enabled = useMemo(() => preferenceEnabled(accountKey), [accountKey, revision]);
  const notifications = useMemo(() => readOrderNotifications(accountKey), [accountKey, revision]);
  const unreadCount = notifications.reduce((count, entry) => count + (entry.read ? 0 : 1), 0);

  useEffect(() => {
    const updateUser = () => setUser(getUser());
    window.addEventListener(AUTH_EVENT, updateUser);
    window.addEventListener("storage", updateUser);
    return () => {
      window.removeEventListener(AUTH_EVENT, updateUser);
      window.removeEventListener("storage", updateUser);
    };
  }, []);

  useEffect(() => {
    setError("");
    if (!accountKey || !enabled || !getToken()) {
      setChecking(false);
      return undefined;
    }

    let active = true;
    let inFlight = false;
    let baselineLoaded = readOrderSnapshot(accountKey) !== null;
    const poll = async () => {
      if (!active || inFlight || document.visibilityState === "hidden") return;
      inFlight = true;
      setChecking(true);
      try {
        let orders;
        if (user.role === "buyer") {
          orders = await fetchBuyerOrders();
        } else {
          const result = await loadSellerOrders();
          if (result?.access !== "approved") {
            if (active) setError("Order notifications are available after seller approval.");
            return;
          }
          orders = result.orders;
        }
        if (!active) return;

        const previous = readOrderSnapshot(accountKey);
        if (baselineLoaded && previous !== null) {
          const { snapshot, events } = diffOrderNotifications(user.role, previous, orders);
          writeOrderSnapshot(accountKey, snapshot);
          if (events.length) {
            const current = readOrderNotifications(accountKey);
            const known = new Set(current.map((entry) => entry.id));
            const additions = events.filter((entry) => !known.has(entry.id));
            if (additions.length) {
              const updated = [...additions, ...current].slice(0, 50);
              writeOrderNotifications(accountKey, updated);
              additions.forEach((entry) => toast(entry.message));
              setRevision((value) => value + 1);
            }
          }
        } else {
          writeOrderSnapshot(accountKey, Object.fromEntries(
            orders.filter((order) => order?._id && typeof order.orderStatus === "string")
              .map((order) => [String(order._id), { orderStatus: order.orderStatus }]),
          ));
          baselineLoaded = true;
        }
        setError("");
      } catch (failure) {
        if (active) setError(failure?.message || "Unable to check for order updates.");
      } finally {
        inFlight = false;
        if (active) setChecking(false);
      }
    };

    void poll();
    const interval = window.setInterval(() => void poll(), 90_000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [accountKey, enabled, refreshRevision, user?.role]);

  const setOptIn = useCallback((nextEnabled) => {
    const key = notificationPreferenceKey(accountKey);
    if (!key) return;
    try {
      if (nextEnabled) localStorage.setItem(key, "enabled");
      else {
        localStorage.removeItem(key);
        clearOrderSnapshot(accountKey);
      }
    } catch {
      if (nextEnabled) setError("Browser storage is unavailable, so this preference could not be saved.");
    }
    setRevision((value) => value + 1);
  }, [accountKey]);

  const markRead = useCallback((id) => {
    const updated = readOrderNotifications(accountKey).map((entry) =>
      entry.id === id ? { ...entry, read: true } : entry,
    );
    writeOrderNotifications(accountKey, updated);
    setRevision((value) => value + 1);
  }, [accountKey]);

  const markAllRead = useCallback(() => {
    writeOrderNotifications(accountKey, readOrderNotifications(accountKey).map((entry) => ({ ...entry, read: true })));
    setRevision((value) => value + 1);
  }, [accountKey]);

  const clearNotifications = useCallback(() => {
    writeOrderNotifications(accountKey, []);
    setRevision((value) => value + 1);
  }, [accountKey]);

  const refresh = useCallback(() => setRefreshRevision((value) => value + 1), []);

  const value = useMemo(() => ({
    accountKey,
    enabled,
    notifications,
    unreadCount,
    checking,
    error,
    setOptIn,
    markRead,
    markAllRead,
    clearNotifications,
    refresh,
  }), [accountKey, enabled, notifications, unreadCount, checking, error, setOptIn, markRead, markAllRead, clearNotifications, refresh]);

  return <OrderNotificationsContext.Provider value={value}>{children}</OrderNotificationsContext.Provider>;
}

export function useOrderNotifications() {
  const value = useContext(OrderNotificationsContext);
  if (!value) throw new Error("useOrderNotifications must be used within OrderNotificationsProvider.");
  return value;
}
