import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  clearOrderSnapshot,
  diffOrderNotifications,
  notificationAccountKey,
  readOrderNotifications,
  readOrderSnapshot,
  writeOrderNotifications,
  writeOrderSnapshot,
} from "./orderNotifications.js";

function makeStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

beforeEach(() => {
  globalThis.sessionStorage = makeStorage();
});

test("notification state is scoped to buyer or seller account and can be cleared", () => {
  const accountKey = notificationAccountKey({ _id: "buyer-1", role: "buyer" });
  assert.equal(accountKey, "buyer:buyer-1");
  assert.equal(notificationAccountKey({ _id: "admin-1", role: "admin" }), "");

  writeOrderSnapshot(accountKey, { order1: { orderStatus: "placed" } });
  writeOrderNotifications(accountKey, [{ id: "order1:confirmed", message: "Order confirmed", read: false }]);
  assert.deepEqual(readOrderSnapshot(accountKey), { order1: { orderStatus: "placed" } });
  assert.equal(readOrderNotifications(accountKey).length, 1);

  clearOrderSnapshot(accountKey);
  assert.equal(readOrderSnapshot(accountKey), null);
  assert.deepEqual(readOrderNotifications("buyer:buyer-2"), []);
});

test("buyer notifications are created only when an existing order changes status", () => {
  const previous = {
    order1: { orderStatus: "placed" },
    order2: { orderStatus: "shipped" },
  };
  const { snapshot, events } = diffOrderNotifications("buyer", previous, [
    { _id: "order1", orderId: "ORD-00001", orderStatus: "confirmed" },
    { _id: "order2", orderId: "ORD-00002", orderStatus: "shipped" },
    { _id: "order3", orderId: "ORD-00003", orderStatus: "placed" },
  ]);

  assert.deepEqual(events.map((event) => event.id), ["order1:confirmed"]);
  assert.match(events[0].message, /ORD-00001.*confirmed/);
  assert.equal(events[0].href, "/orders/order1");
  assert.deepEqual(snapshot.order3, { orderStatus: "placed" });
});

test("seller notifications are created for newly placed orders, not prior orders", () => {
  const previous = {
    existing: { orderStatus: "placed" },
    updated: { orderStatus: "confirmed" },
  };
  const { events } = diffOrderNotifications("seller", previous, [
    { _id: "existing", orderId: "ORD-00001", orderStatus: "placed" },
    { _id: "updated", orderId: "ORD-00002", orderStatus: "shipped" },
    { _id: "new", orderId: "ORD-00003", orderStatus: "placed" },
  ]);

  assert.deepEqual(events.map((event) => event.id), ["new:placed:new"]);
  assert.equal(events[0].kind, "new-order");
  assert.equal(events[0].href, "/seller/orders");
});
