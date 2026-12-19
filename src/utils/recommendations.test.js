import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  isPersonalizationEnabled,
  readRecentProductViews,
  recommendProducts,
  recordProductView,
  setPersonalizationEnabled,
} from "./recommendations.js";

function makeStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

beforeEach(() => {
  globalThis.localStorage = makeStorage();
  globalThis.localStorage.setItem("user", JSON.stringify({ _id: "buyer-1", role: "buyer" }));
});

test("personalization is opt-in, account-scoped, and disabling it clears recent views", () => {
  assert.equal(isPersonalizationEnabled(), false);
  assert.equal(readRecentProductViews().length, 0);

  const product = { _id: "product-1", category: { _id: "category-1" }, seller: { _id: "seller-1" }, materials: ["clay"] };
  recordProductView(product);
  assert.equal(readRecentProductViews().length, 0);

  assert.equal(setPersonalizationEnabled(true), true);
  recordProductView(product);
  assert.equal(isPersonalizationEnabled(), true);
  const viewed = readRecentProductViews()[0];
  assert.deepEqual({
    productId: viewed.productId,
    categoryId: viewed.categoryId,
    sellerId: viewed.sellerId,
    materials: viewed.materials,
  }, {
    productId: "product-1",
    categoryId: "category-1",
    sellerId: "seller-1",
    materials: ["clay"],
  });
  assert.ok(Number.isFinite(viewed.viewedAt));

  globalThis.localStorage.setItem("user", JSON.stringify({ _id: "buyer-2", role: "buyer" }));
  assert.equal(isPersonalizationEnabled(), false);
  assert.equal(readRecentProductViews().length, 0);

  globalThis.localStorage.setItem("user", JSON.stringify({ _id: "buyer-1", role: "buyer" }));
  assert.equal(setPersonalizationEnabled(false), true);
  assert.equal(readRecentProductViews().length, 0);
});

test("recommendations rank matching categories and omit saved, cart, recent, inactive, and out-of-stock products", () => {
  const products = [
    { _id: "seed", name: "Saved bowl", category: "clay", seller: "seller-1", stock: 2, status: "approved" },
    { _id: "category-match", name: "Clay vase", category: "clay", seller: "seller-2", stock: 2, status: "approved" },
    { _id: "seller-match", name: "Seller one textile", category: "textile", seller: "seller-1", stock: 2, status: "approved" },
    { _id: "other", name: "Wood carving", category: "wood", seller: "seller-3", stock: 2, status: "approved" },
    { _id: "unavailable", name: "Hidden pot", category: "clay", seller: "seller-4", stock: 2, status: "pending" },
    { _id: "empty", name: "Sold out pot", category: "clay", seller: "seller-4", stock: 0, status: "approved" },
  ];

  const result = recommendProducts(products, {
    savedItems: [products[0]],
    cartItems: [{ productId: "other" }],
    recentViews: [{ productId: "seller-match", categoryId: "textile", sellerId: "seller-1", materials: [] }],
    limit: 4,
  });

  assert.deepEqual(result.map((product) => product._id), ["category-match"]);
});
