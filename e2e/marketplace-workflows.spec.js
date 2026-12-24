import { expect, test } from "@playwright/test";

const basket = {
  _id: "product-1",
  productId: "PRD-00001",
  name: "Clay bowl",
  description: "Hand thrown in Kandy.",
  price: 1200,
  stock: 5,
  category: { _id: "category-1", name: "Pottery" },
  images: [],
  materials: ["Clay"],
  status: "approved",
  isActive: true,
};

async function setupPage(page, role, user, customHandler = async () => null) {
  await page.addInitScript(({ token, savedUser }) => {
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(savedUser));
  }, { token: `${role}-test-token`, savedUser: user });

  await page.route("**/api/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/api/, "");
    let body;
    try { body = request.postDataJSON(); } catch { body = undefined; }
    const custom = await customHandler(path, request.method(), body);
    if (custom) {
      await route.fulfill({ status: custom.status || 200, json: custom.body });
      return;
    }

    if (path === "/auth/profile" && request.method() === "GET") {
      await route.fulfill({ json: { success: true, user } });
    } else if (path === "/cart" && request.method() === "GET") {
      await route.fulfill({ json: { success: true, cart: { items: [{ product: basket, quantity: 1, subtotal: basket.price }], totalItems: 1, totalAmount: basket.price } } });
    } else if (path === "/orders/mine" && request.method() === "GET") {
      await route.fulfill({ json: { success: true, orders: [], total: 0, page: 1, limit: 5, totalPages: 0 } });
    } else if (path === "/products/mine" && request.method() === "GET") {
      await route.fulfill({ json: { success: true, products: [basket] } });
    } else if (path === "/categories" && request.method() === "GET") {
      await route.fulfill({ json: { success: true, categories: [{ _id: "category-1", name: "Pottery", slug: "pottery" }] } });
    } else {
      await route.fulfill({ json: { success: true, users: [], orders: [], products: [] } });
    }
  });
}

test("buyer checkout shows field-level validation without placing an order", async ({ page }) => {
  const buyer = { id: "buyer-1", role: "buyer", name: "" };
  let orderPosts = 0;
  await setupPage(page, "buyer", buyer, (path, method) => {
    if (path === "/orders" && method === "POST") {
      orderPosts += 1;
      return { status: 201, body: { success: true, orders: [] } };
    }
    return null;
  });

  await page.goto("/checkout");
  await page.getByRole("heading", { name: "Checkout" }).waitFor();
  await page.getByRole("button", { name: "Place cash-on-delivery order" }).click();
  await expect(page.getByText("Full name is required.")).toBeVisible();
  await expect(page.getByText("District is required.")).toBeVisible();
  expect(orderPosts).toBe(0);
});

test("approved seller can open product management and see their listing", async ({ page }) => {
  const seller = { id: "seller-1", role: "seller", sellerApprovalStatus: "approved", name: "Saman" };
  await setupPage(page, "seller", seller);

  await page.goto("/seller/products");
  await expect(page.getByRole("heading", { name: "Manage products" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Clay bowl" })).toBeVisible();
});

test("admin can deactivate a buyer account with server confirmation", async ({ page }) => {
  const admin = { id: "admin-1", role: "admin", name: "Admin" };
  const buyer = { _id: "buyer-1", name: "Nimali", email: "nimali@example.test", role: "buyer", isActive: true, createdAt: "2026-01-01T00:00:00.000Z" };
  let isActive = true;
  await setupPage(page, "admin", admin, (path, method, body) => {
    if (path === "/admin/users" && method === "GET") {
      return { body: { success: true, users: [{ ...admin, _id: admin.id, isActive: true, createdAt: "2026-01-01T00:00:00.000Z" }, { ...buyer, isActive }] } };
    }
    if (path === "/admin/users/buyer-1/status" && method === "PUT") {
      isActive = body.isActive;
      return { body: { success: true, message: "User deactivated successfully", user: { ...buyer, isActive } } };
    }
    return null;
  });

  await page.goto("/admin/users");
  await expect(page.getByRole("heading", { name: "User management" })).toBeVisible();
  const buyerRow = page.getByRole("row").filter({ hasText: "nimali@example.test" });
  await buyerRow.getByRole("button", { name: "Deactivate" }).click();
  await buyerRow.getByRole("button", { name: "Confirm" }).click();
  await expect(buyerRow.getByText("Deactivated")).toBeVisible();
});

test("buyer pages fit mobile, tablet, and desktop viewports without horizontal overflow", async ({ page }) => {
  const buyer = { id: "buyer-1", role: "buyer", name: "Nimali" };
  await setupPage(page, "buyer", buyer);

  for (const viewport of [
    { name: "mobile", width: 375, height: 812 },
    { name: "tablet", width: 768, height: 1024 },
    { name: "desktop", width: 1366, height: 900 },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });

    for (const path of ["/", "/shop", "/cart", "/checkout", "/orders"]) {
      await page.goto(path);
      await expect(page.locator("#root")).toBeVisible();
      const dimensions = await page.evaluate(() => ({
        viewportWidth: document.documentElement.clientWidth,
        pageWidth: document.documentElement.scrollWidth,
        overflow: [...document.querySelectorAll("body *")]
          .map(element => ({
            tag: element.tagName,
            className: typeof element.className === "string" ? element.className : "",
            text: element.textContent?.trim().slice(0, 60),
            right: Math.round(element.getBoundingClientRect().right),
          }))
          .filter(element => element.right > document.documentElement.clientWidth)
          .slice(0, 5),
      }));
      expect(dimensions.pageWidth, `${viewport.name} ${path} should not overflow horizontally: ${JSON.stringify(dimensions.overflow)}`).toBeLessThanOrEqual(dimensions.viewportWidth);
    }
  }
});
