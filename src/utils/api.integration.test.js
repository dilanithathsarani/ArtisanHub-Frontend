import { test } from "node:test";
import assert from "node:assert/strict";

const baseUrl = (process.env.API_TEST_URL || "http://localhost:5000/api").trim().replace(/\/+$/, "");
const buyerToken = process.env.API_TEST_BUYER_TOKEN || "";
const sellerToken = process.env.API_TEST_SELLER_TOKEN || "";
const adminToken = process.env.API_TEST_ADMIN_TOKEN || "";

async function request(path, { method = "GET", token = "", body } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    // Status assertions below report an unexpected response without logging its body.
  }
  return { response, data };
}

const get = (path, token = "") => request(path, { token });

test("live public catalog endpoints return expected response shapes", async () => {
  const [productsResult, categoriesResult] = await Promise.all([
    get("/products"),
    get("/categories"),
  ]);

  assert.equal(productsResult.response.status, 200);
  assert.equal(productsResult.data?.success, true);
  assert.ok(Array.isArray(productsResult.data.products));
  assert.equal(categoriesResult.response.status, 200);
  assert.equal(categoriesResult.data?.success, true);
  assert.ok(Array.isArray(categoriesResult.data.categories));

  const productId = productsResult.data.products[0]?._id;
  if (productId) {
    const reviewsResult = await get(`/reviews/product/${encodeURIComponent(productId)}`);
    assert.equal(reviewsResult.response.status, 200);
    assert.equal(reviewsResult.data?.success, true);
    assert.ok(Array.isArray(reviewsResult.data.reviews));
  }
});

test("live protected buyer, seller, and admin reads reject missing credentials", async () => {
  const paths = [
    "/auth/profile",
    "/cart",
    "/wishlist",
    "/orders/mine",
    "/orders/seller",
    "/orders/admin/all",
    "/products/mine",
    "/products/admin/all",
    "/sellers/me",
    "/admin/users",
    "/dashboard/seller",
    "/dashboard/admin",
  ];
  const results = await Promise.all(paths.map((path) => get(path)));
  results.forEach(({ response, data }) => {
    assert.equal(response.status, 401);
    assert.equal(data?.success, false);
  });
});

test("live buyer credentials cannot read seller or admin resources", { skip: !buyerToken }, async () => {
  const paths = [
    "/orders/seller",
    "/orders/admin/all",
    "/products/admin/all",
    "/admin/users",
    "/dashboard/admin",
  ];
  const results = await Promise.all(paths.map((path) => get(path, buyerToken)));
  results.forEach(({ response, data }) => {
    assert.equal(response.status, 403);
    assert.equal(data?.success, false);
  });
});

test("live seller credentials cannot read buyer or admin resources", { skip: !sellerToken }, async () => {
  const paths = [
    "/cart",
    "/wishlist",
    "/orders/mine",
    "/orders/admin/all",
    "/products/admin/all",
    "/admin/users",
    "/dashboard/admin",
  ];
  const results = await Promise.all(paths.map((path) => get(path, sellerToken)));
  results.forEach(({ response, data }) => {
    assert.equal(response.status, 403);
    assert.equal(data?.success, false);
  });
});

test("live admin credentials cannot read buyer or seller resources", { skip: !adminToken }, async () => {
  const paths = [
    "/cart",
    "/wishlist",
    "/orders/mine",
    "/orders/seller",
    "/products/mine",
  ];
  const results = await Promise.all(paths.map((path) => get(path, adminToken)));
  results.forEach(({ response, data }) => {
    assert.equal(response.status, 403);
    assert.equal(data?.success, false);
  });
});

test("live protected mutation routes reject requests before processing their payloads", async () => {
  const requests = [
    request("/cart/items", { method: "POST", body: {} }),
    request("/cart", { method: "DELETE" }),
    request("/wishlist", { method: "POST", body: {} }),
    request("/wishlist", { method: "DELETE" }),
    request("/orders", { method: "POST", body: {} }),
    request("/orders/not-a-real-order/status", { method: "PUT", body: { status: "delivered" } }),
    request("/orders/admin/not-a-real-order/status", { method: "PUT", body: { status: "delivered" } }),
    request("/orders/not-a-real-order/cancel", { method: "PUT", body: {} }),
    request("/sellers", { method: "POST", body: {} }),
    request("/sellers/me", { method: "PUT", body: {} }),
    request("/products", { method: "POST", body: {} }),
    request("/products/not-a-real-product/status", { method: "PUT", body: { isActive: true } }),
    request("/products/admin/not-a-real-product/status", { method: "PUT", body: { isActive: false } }),
    request("/products/not-a-real-product", { method: "DELETE" }),
    request("/products/not-a-real-product/review", { method: "PUT", body: { status: "approved" } }),
    request("/admin/sellers/not-a-real-user/approval", { method: "PUT", body: { status: "approved" } }),
    request("/admin/users/not-a-real-user/status", { method: "PUT", body: { isActive: false } }),
    request("/auth/seller/resubmit", { method: "PUT" }),
  ];
  const results = await Promise.all(requests);
  results.forEach(({ response, data }) => {
    assert.equal(response.status, 401);
    assert.equal(data?.success, false);
  });
});

test("live buyer cart, wishlist, and order-history reads accept a buyer test token", { skip: !buyerToken }, async () => {
  const [cartResult, wishlistResult, ordersResult] = await Promise.all([
    get("/cart", buyerToken),
    get("/wishlist", buyerToken),
    get("/orders/mine", buyerToken),
  ]);
  assert.deepEqual([cartResult.response.status, wishlistResult.response.status, ordersResult.response.status], [200, 200, 200]);
  assert.ok(Array.isArray(cartResult.data?.cart?.items));
  assert.ok(Array.isArray(wishlistResult.data?.wishlist?.products));
  assert.ok(Array.isArray(ordersResult.data?.orders));
});

test("live seller order and dashboard reads accept an approved seller test token", { skip: !sellerToken }, async () => {
  const [profileResult, ordersResult, dashboardResult] = await Promise.all([
    get("/auth/profile", sellerToken),
    get("/orders/seller", sellerToken),
    get("/dashboard/seller", sellerToken),
  ]);
  assert.equal(profileResult.response.status, 200);
  assert.equal(profileResult.data?.user?.role, "seller");
  assert.equal(profileResult.data?.user?.sellerApprovalStatus, "approved");
  assert.equal(ordersResult.response.status, 200);
  assert.ok(Array.isArray(ordersResult.data?.orders));
  assert.equal(dashboardResult.response.status, 200);
  assert.ok(dashboardResult.data?.dashboard);
});

test("live admin overview and directory reads accept an admin test token", { skip: !adminToken }, async () => {
  const [profileResult, dashboardResult, usersResult, ordersResult] = await Promise.all([
    get("/auth/profile", adminToken),
    get("/dashboard/admin", adminToken),
    get("/admin/users", adminToken),
    get("/orders/admin/all", adminToken),
  ]);
  assert.equal(profileResult.response.status, 200);
  assert.equal(profileResult.data?.user?.role, "admin");
  assert.equal(dashboardResult.response.status, 200);
  assert.ok(dashboardResult.data?.dashboard);
  assert.equal(usersResult.response.status, 200);
  assert.ok(Array.isArray(usersResult.data?.users));
  assert.equal(ordersResult.response.status, 200);
  assert.ok(Array.isArray(ordersResult.data?.orders));
});
