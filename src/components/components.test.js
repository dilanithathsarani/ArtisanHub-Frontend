import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";

let server;
let MemoryRouter;
let ProductCard;
let CheckoutPage;
let OrderTracking;
let OrderCard;
let OrderNotificationsProvider;

function makeStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

function render(element, { notifications = false } = {}) {
  const content = notifications
    ? React.createElement(OrderNotificationsProvider, null, element)
    : element;
  return renderToStaticMarkup(React.createElement(MemoryRouter, null, content));
}

before(async () => {
  globalThis.localStorage = makeStorage({
    "artisanhub-cart": JSON.stringify([{ productId: "bowl-1", name: "Clay bowl", price: 1200, quantity: 2, stock: 5, image: "bowl.jpg" }]),
    "artisanhub-wishlist": "[]",
  });

  server = await createServer({
    configFile: false,
    root: process.cwd(),
    plugins: [react()],
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  const [cardModule, checkoutModule, trackingModule, orderCardModule, routerModule, cartModule, wishlistModule, notificationModule] = await Promise.all([
    server.ssrLoadModule("/src/components/ProductCard.jsx"),
    server.ssrLoadModule("/src/pages/checkoutPage.jsx"),
    server.ssrLoadModule("/src/components/OrderTracking.jsx"),
    server.ssrLoadModule("/src/components/OrderCard.jsx"),
    import("react-router-dom"),
    server.ssrLoadModule("/src/utils/cart.js"),
    server.ssrLoadModule("/src/utils/wishlist.js"),
    server.ssrLoadModule("/src/context/OrderNotificationsContext.jsx"),
  ]);

  MemoryRouter = routerModule.default?.MemoryRouter || routerModule.MemoryRouter;
  ProductCard = cardModule.default;
  CheckoutPage = checkoutModule.default;
  OrderTracking = trackingModule.default;
  OrderCard = orderCardModule.default;
  OrderNotificationsProvider = notificationModule.OrderNotificationsProvider;
  await cartModule.loadCart();
  await wishlistModule.loadWishlist();
});

after(async () => {
  await server?.close();
});

test("product card renders product details, accessible wishlist action, and enabled cart action", () => {
  const markup = render(React.createElement(ProductCard, {
    product: {
      _id: "bowl-1",
      name: "Clay bowl",
      description: "Hand-thrown and glazed by hand.",
      price: 1200,
      stock: 5,
      status: "approved",
      images: ["bowl.jpg"],
    },
    onAddToCart: async () => {},
  }));

  assert.match(markup, /Clay bowl/);
  assert.match(markup, /Hand-thrown and glazed by hand/);
  assert.match(markup, /src="bowl\.jpg"/);
  assert.match(markup, /href="\/products\/bowl-1"/);
  assert.match(markup, /aria-label="Save to wishlist"/);
  assert.match(markup, />Add to cart</);
  assert.doesNotMatch(markup, /disabled=""[^>]*>Add to cart/);
});

test("out-of-stock product card disables cart action and provides an image fallback", () => {
  const markup = render(React.createElement(ProductCard, {
    product: { _id: "sold-out", name: "Sold out carving", price: 500, stock: 0, status: "approved" },
  }));

  assert.match(markup, /Image unavailable/);
  assert.match(markup, /disabled=""[^>]*>Out of stock/);
});

test("product card escapes untrusted product names instead of rendering markup", () => {
  const markup = render(React.createElement(ProductCard, {
    product: { _id: "unsafe", name: '<img src=x onerror="alert(1)">', price: 500, stock: 1, status: "approved" },
  }));

  assert.match(markup, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.doesNotMatch(markup, /<img src=x onerror=/);
});

test("checkout form renders labeled shipping fields and the cash-on-delivery action", () => {
  const markup = render(React.createElement(CheckoutPage), { notifications: true });

  assert.match(markup, /Delivery details/);
  assert.match(markup, /for="shipping-fullName"/);
  assert.match(markup, /for="shipping-phone"/);
  assert.match(markup, /for="shipping-district"/);
  assert.match(markup, /Place cash-on-delivery order/);
});

test("order tracking presents completed/current/future stages and safe cancelled state", () => {
  const shipped = render(React.createElement(OrderTracking, { status: "shipped" }));
  assert.match(shipped, /aria-label="Order tracking: Shipped"/);
  assert.match(shipped, /aria-current="step"/);
  assert.match(shipped, /Delivered/);

  const cancelled = render(React.createElement(OrderTracking, { status: "cancelled" }));
  assert.match(cancelled, /role="status"/);
  assert.match(cancelled, /delivery will not continue/);
  assert.doesNotMatch(cancelled, /Order tracking: Delivered/);
});

test("order card hides cancellation for terminal orders and shows status/payment summary", () => {
  const order = {
    _id: "order-1",
    orderId: "ORD-00001",
    orderStatus: "delivered",
    paymentMethod: "cash-on-delivery",
    paymentStatus: "paid",
    items: [{ productId: "BOWL-1", name: "Clay bowl", quantity: 1, price: 1200, subtotal: 1200 }],
    shippingAddress: { fullName: "Nimali", city: "Kandy", district: "Kandy" },
    totalAmount: 1550,
  };
  const markup = render(React.createElement(OrderCard, { order, refresh: async () => {} }));

  assert.match(markup, /Delivered/);
  assert.match(markup, /Cash on delivery · Payment paid/);
  assert.doesNotMatch(markup, /Cancel order/);
});
