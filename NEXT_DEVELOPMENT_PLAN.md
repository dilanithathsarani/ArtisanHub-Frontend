# ArtisanHub Next Development Plan

## Current baseline

The frontend already includes the main buyer routes:

- Home, shop, categories, artisans, and product details
- Cart, checkout, order success, my orders, and wishlist
- Authentication and password-reset screens

Authenticated carts and wishlists now use the backend; guest selections remain in `localStorage`. Checkout
and my orders contain partial API integration. The next implementation stage
should move these flows to a consistent backend-backed experience without
removing the existing UI behavior.

## Shared foundation

Complete these cross-cutting pieces before expanding marketplace features:

- [x] Confirm the backend API contract, authentication token format, resource
      shapes, error responses, pagination, and order status values.
- [x] Add a shared Axios client using `VITE_API_URL`, request authentication,
      and consistent error handling.
- [x] Add reusable auth and API-loading patterns for protected pages.
- [x] Define shared product, cart, wishlist, address, order, and user data
      shapes.
- [x] Decide how guest cart/wishlist data is merged or discarded at login.
- [x] Add environment configuration documentation and backend connectivity
      checks.

Shared client and route authentication are implemented. `ProtectedRoute` handles login redirects and local role gates; protected data flows use reusable cart/wishlist stores and order-loading hooks, with abort/session guards and shared loading/error UI in the seller/admin pages. The API contract has been checked against the neighboring backend routes, controllers, middleware, and Mongoose models. Confirmed details include JWT Bearer tokens, `{ success, message }` errors, role-protected routes, resource fields, and the lack of server-side pagination for buyer/seller order histories. Backend order states are `placed`, `confirmed`, `processing`, `shipped`, `delivered`, and `cancelled`; the frontend keeps a defensive fallback for unknown future values. Shared domain declarations now include those server shapes, including seller `not-applicable` and product `draft` states. Authenticated live acceptance still needs dedicated role tokens; source verification does not replace that check. API/session regression tests use `npm test`.

## Phase 1: Buyer functionality

### 1. Cart integration

- [x] Add an authenticated `Add to Cart` action to `ProductCard` and
      `ProductDetailsPage`.
- [x] Fetch the current cart from the backend when `CartPage` loads.
- [x] Support quantity updates and item removal through backend endpoints.
- [x] Show loading, empty, stock-limit, authentication, and API error states.
- [x] Keep local cart data only as a deliberate guest fallback, then synchronize
      it after login.
- [x] Update cart counts and totals after every successful mutation.

Implemented against the neighboring backend cart routes/controllers. Guest merge keeps the larger per-product quantity and removes guest entries only after acknowledgement. Checkout consumes the shared server cart without replacing it. Regression tests cover persistence, stock limits, failure preservation, guest retries, and session changes. Local products connectivity returned HTTP 200. Authenticated browser and cross-device acceptance testing remain pending.

**Acceptance criteria:** a buyer can add a product, refresh the page, change
quantity, remove an item, and see the same cart from another authenticated
session.

### 2. Wishlist integration

- [x] Replace the local-only wishlist source with backend fetch, add, remove,
      and clear operations for logged-in users.
- [x] Update the heart state consistently across product cards, product
      details, and the wishlist page.
- [x] Handle duplicate requests, unavailable products, and failed
      synchronization explicitly.
- [x] Define guest wishlist behavior and merge rules at login.

Implemented against `../../Backend/routes/wishlistRoutes.js` and its controller. Shared state updates cards, product details, navbar counts, and the wishlist page. Guest items merge by unique product ID and remain in device storage until server acknowledgement. Duplicate adds reconcile against server state; failed mutations preserve saved items. Unavailable guest entries expose retry/discard controls. Regression tests pass; authenticated browser and cross-device acceptance testing remain pending.

**Acceptance criteria:** wishlist changes persist across refreshes and devices
for the same buyer, and all wishlist surfaces remain synchronized.

### 3. Checkout and order placement

- [x] Load checkout items and authoritative prices from the backend cart.
- [x] Validate delivery details with field-level messages and server-side
      validation feedback.
- [x] Keep payment handling secure; never send or persist raw card data unless a
      backend-approved payment provider flow is in place.
- [x] Submit one validated order request and handle duplicate-submit prevention.
- [x] Clear the cart only after confirmed order creation.
- [x] Display the created order number, totals, delivery details, and next
      steps on the order-success page.

Frontend implementation complete: delivery fields show accessible validation and server feedback; only cash on delivery is offered; a synchronous submission lock prevents concurrent requests. Uncertain results block automatic retries and direct buyers to My Orders. Receipts use confirmed server orders and sum delivery fees per artisan. No order request was submitted against the live API during development. Backend delivery quotes and idempotency are still required for confirmed pre-submit totals and exactly-once guarantees across reloads/devices; authenticated end-to-end acceptance testing remains pending.

**Acceptance criteria:** invalid checkout data cannot create an order, a
successful order is stored once, and a failed request leaves the cart intact.

### 4. My Orders and tracking

- [x] Fetch paginated buyer order history from the backend.
- [x] Add order detail access with items, totals, address summary, and dates.
- [x] Implement cancellation only when the backend says the order is
      cancellable.
- [x] Display the tracking timeline:
      `Placed -> Confirmed -> Processing -> Shipped -> Delivered`.
- [x] Support cancelled and failed states without treating them as successful
      delivery states.
- [x] Add refresh/retry behavior and accessible status labels.

Order history now uses `orderStatus` and the actual `placed`/`confirmed` cancellation rules. Added protected `/orders/:id` details, server snapshot items/totals, address and dates, status filters, a five-stage accessible timeline, server-side pages, and refresh/retry controls. `GET /orders/mine` accepts `page`, `limit` (capped at 100), and `status`, and returns `total`, `page`, and `totalPages`; buyer pages use five rows. Full-history consumers fetch all server pages. Cancellation fetches the latest order first, accepts only a server-confirmed cancelled response, and refreshes after either success or rejection. Request/session guards prevent stale responses being displayed. The backend currently emits no failed order status; failed/unknown statuses are handled defensively without showing a completed delivery. Authenticated browser/cross-device acceptance tests remain pending.

**Acceptance criteria:** buyers can view current and historical orders, see
the server status, and cancel eligible orders without stale UI state.

### 5. Product reviews

- [x] Add a review endpoint and buyer eligibility check for delivered orders.
- [x] Add rating and review form validation.
- [x] Display approved reviews and aggregate rating data on product details.
- [x] Prevent duplicate reviews and expose moderation/error responses.

Implemented using the existing backend review routes/controller. Product details now show visible reviews and server aggregate ratings, with a buyer form restricted to delivered purchases containing that product. The form validates a whole-number 1–5 rating and a trimmed 5–1,000 character comment; submission rechecks the selected order. Visible reviews exclude already-reviewed purchases from selection, concurrent requests are blocked, and backend duplicate/permission/moderation errors are surfaced without clearing the draft. The backend makes reviews visible by default and provides admin visibility controls rather than a pending-approval workflow. Hidden existing reviews are not exposed by the public endpoint, so duplicate enforcement for those remains server-authoritative. All regression checks pass; live verification remains pending because the local catalog returned no products and no browser connection was available. No live review was submitted.

## Phase 2: Seller functionality

### 6. Seller registration and profile

- [x] Build seller application form with validation and submission status.
- [x] Add seller profile/shop data, location, description, and image handling.
- [ ] Show pending, approved, rejected, and resubmission states.

Seller signup now submits the supported seller role and routes buyers to login with the seller account destination. `/seller` reads the authenticated server profile, shows pending/approved/rejected approval status, and lets approved sellers create or update their shop, location, description, contact details, craft categories, and hosted logo/banner URLs. Client validation and server errors preserve drafts; duplicate saves and stale session responses are guarded. My Shop navigation is available to sellers. The existing backend restricts profile writes to approved sellers and has no resubmission endpoint, so rejected applicants are directed to contact support; resubmission remains unfinished. Image upload is not supported by this contract. Authenticated browser acceptance checks remain pending.

### 7. Seller dashboard

- [x] Add protected seller routes and role checks.
- [x] Display product count, order count, and revenue overview.
- [x] Add sales trends.
- [x] Add date-range and status filters with clear empty states.

The dashboard overview is available at `/seller/dashboard` through My Shop and the seller profile page. It verifies the current account using `/auth/profile` before requesting `/dashboard/seller`; the backend independently enforces active, approved seller access. The overview displays all-time product moderation counts, total/active/delivered order counts, paid delivered item-subtotal revenue (excluding delivery fees), the latest five orders, and active approved products with stock at or below five. Loading, empty, error/retry, refresh, malformed-response validation, and session-change guards are implemented. Five dashboard regression tests cover access restrictions, authenticated requests, zero/malformed data, session changes, and server failures. All 55 tests and the production build pass; lint has one pre-existing shop-page warning. Authenticated live/browser acceptance checks remain pending. Seller order actions remain a separate feature.

Order activity filters are available on `/seller/dashboard` in a separate section. GET `/orders/seller` returns the complete seller history; filtering and ten-row pagination run locally. Inclusive start/end dates use order placement dates in `Asia/Colombo`, and status options match backend values. Apply/Clear controls, validation, result counts, empty states, refresh/retry and stale-session guards are implemented. Orders without valid placement dates are excluded and disclosed when date filters apply. The all-time overview and delivery-based sales trends retain their original scope. Five filter/API regression tests pass (65 total), and production build passes; lint retains one pre-existing shop-page warning. No backend changes were needed. Authenticated browser acceptance remains pending. If the endpoint becomes paginated, this implementation must fetch every page or move filtering to the server.

Sales trends are implemented as a separate dashboard section using the existing authenticated GET `/orders/seller?status=delivered` endpoint, which currently returns the complete matching seller history. Six calendar months, including the current partial month, display paid delivered order counts and subtotal revenue by `deliveredAt` in `Asia/Colombo`. Delivery fees, unpaid/refunded orders, and orders outside the period are excluded. Missing, invalid or future delivery dates are reported as excluded rather than assigned a guessed month. A bar chart has an accessible data table; empty/error/retry states and session guards are included. No backend change was needed. Five new regression tests pass (60 total); production build passes and lint retains one pre-existing warning. Authenticated browser acceptance remains pending. Server aggregation should replace client grouping if histories grow or the endpoint becomes paginated.

### 8. Product and shop management

- [ ] Add create, edit, delete, availability, category, stock, price, and image
      workflows. (Create, edit, availability, category, stock, price, and hosted image URL workflows are implemented; permanent deletion has no backend endpoint.)
- [x] Add server validation and confirmation for destructive actions.
- [x] Add shop name, description, location, and profile-image editing.

Seller product management is available at `/seller/products`, linked from `/seller/dashboard` and `/seller`. It verifies approved seller access via GET `/auth/profile` before calling GET `/products/mine` and GET `/categories`. Sellers can filter listings by search, moderation status, and availability; create products with POST `/products`; edit name, description, price, stock, active category, materials, customization availability, and up to five hosted HTTP/HTTPS image URLs via PUT `/products/:id` (with disclosure that edits reset moderation status to `pending`); and activate or deactivate listings via PUT `/products/:id/status` with inline confirmation before deactivation. Client validation mirrors backend bounds, concurrent submissions are locked, server errors preserve drafts, and stale session responses are ignored. Permanent product deletion and binary image upload have no backend endpoints in `Backend/routes/productRoutes.js`, so deletion remains pending backend support and sellers deactivate listings instead. Shop name, description, location, and logo/banner image URL editing live on `/seller`. Regression tests (`src/utils/sellerProducts.test.js`, 71 total) pass, and lint and production build pass; authenticated live/browser acceptance checks remain pending.

### 9. Seller order management

- [x] List seller-owned order items with buyer-safe delivery information.
- [x] Allow valid status transitions only.
- [ ] Notify the buyer when an order status changes.

Seller order management is available at `/seller/orders`, linked from `/seller/dashboard`, `/seller/products`, and `/seller`. It verifies approved seller access via GET `/auth/profile` before calling GET `/orders/seller`, renders seller-owned item snapshots, totals, payment status, and buyer-safe shipping delivery details (omitting buyer email/account IDs), and supports search, status filtering, and ten-order pagination. Status updates recheck GET `/orders/:id` before calling PUT `/orders/:id/status` and enforce backend transition rules (`placed -> confirmed/cancelled`, `confirmed -> processing/cancelled`, `processing -> shipped`, `shipped -> delivered`), with inline confirmation for cancellations (including an optional reason) and deliveries, concurrent-request locks, and session-change guards. Buyers see updated statuses immediately in My Orders, while automated email/push notifications have no backend support in `Backend/controllers/orderController.js` yet. Regression tests (`src/utils/sellerOrders.test.js`, 77 total) pass, along with lint and production build; authenticated live/browser acceptance checks remain pending.

## Phase 3: Admin functionality

- [x] Add protected admin routes and role-based authorization checks.
- [x] Build marketplace dashboard statistics.
- [x] Add seller application approval and rejection workflows.
- [ ] Add product moderation and availability controls. (Product moderation is implemented; admin toggling of `isActive` availability has no backend endpoint.)
- [ ] Add all-order management with filters and status actions. (All-order inspection, detail lookup, search, status, and Sri Lanka date filters are implemented; admin status transitions have no backend endpoint.)
- [x] Add an admin directory for buyer, seller, and admin accounts with account-state filters.
- [ ] Add server-backed account-state actions.
- [x] Record and surface admin success and error feedback across admin pages for the signed-in session.

Protected admin routing (`/admin`), role-based guarding in `ProtectedRoute`, navbar/login routing for `admin` users, and the marketplace statistics overview (`GET /auth/profile` verification followed by `GET /dashboard/admin`) are implemented. The overview displays user, category, product, review, order, delivered-paid revenue (`totalAmount`), and recent order counts along with a timestamped session activity log. Seller application review lives at `/admin/sellers`, loading seller accounts from `GET /admin/users`, prioritizing `pending` applications, supporting `PUT /admin/sellers/:id/approval` (`approved` / `rejected`) with inline rejection confirmation, concurrent-action locks, session guards, and an audit log. Product moderation lives at `/admin/products`, loading `GET /products/admin/all` and `GET /categories` with server-side status/category filters and pagination, supporting `PUT /products/:id/review` (`approved` or `rejected` with a required `rejectionReason`), and recording actions in a session audit log; `Backend/routes/productRoutes.js` restricts `PUT /products/:id/status` (`isActive`) to `approvedSellerOnly`, so admins cannot toggle `isActive` directly and reject listings to hide them from buyers. Marketplace order oversight lives at `/admin/orders`, loading `GET /orders/admin/all` and `GET /orders/:id` with status, search, and inclusive `Asia/Colombo` placement-date filters, ten-order pagination, and an audit log; `Backend/routes/orderRoutes.js` restricts `PUT /orders/:id/status` to `approvedSellerOnly` and `PUT /orders/:id/cancel` to buyers, so admin status actions remain pending backend support. The user directory lives at `/admin/users`, verifies administrator access, loads `GET /admin/users` for buyer, seller, and admin account rows, and provides identity search, role/account-state filters, client-side pagination, and a session activity log. Account-state actions remain pending because no admin update endpoint is available in the frontend's documented API contract. Admin page audit entries are now retained in session storage under a non-reversible token-derived key (up to 50 entries) and shown together on the dashboard; browser storage failures fall back to page-local feedback. Existing regression tests were not changed; authenticated live/browser acceptance checks remain pending.

## Phase 4: Additional marketplace features

Implement after the core buyer, seller, and admin workflows are stable:

1. [x] Search and filters by product name, category, price, and artisan
   The shop now searches product and artisan names, filters by category,
   artisan, and minimum/maximum price, and retains sorting and shareable
   category/artisan links. Filtering currently runs over the catalog returned
   by `GET /products`; server-side search and pagination remain dependent on
   backend API support.
2. Payment gateway integration using a provider-hosted or tokenized flow
3. [x] Buyer and seller notifications for order events
   Added opt-in in-app notifications in the navigation menu. Buyers are
   notified when an order status changes; approved sellers are notified about
   new placed orders. The frontend checks the authenticated buyer/seller
   order-history endpoint every 90 seconds while the app is visible, keeps a
   per-session event list, and supports mark-read, clear, refresh, and failure
   feedback. Email, push, and delivery while the app is closed still require
   backend notification delivery support.
4. AI-generated product descriptions with seller confirmation before saving
   Pending an authenticated backend generation endpoint and configured AI
   provider; no such API exists in the current backend.
5. Image-based similarity search
   Pending an image similarity/search endpoint; the current backend exposes
   no image embedding or visual search API.
6. [x] Personalized product recommendations
   Added an explicit opt-in on the home page. Recommendations rank available
   catalog products using saved items from `GET /wishlist`, cart items from
   `GET /cart`, and the buyer's recent product views stored locally on this
   device. Recent views are account-scoped and deleted when personalization is
   turned off; no browsing history is sent to the backend.

Each feature should have an explicit API contract, loading/error states,
permission checks, and an opt-in or feature flag where rollout risk is high.

## Phase 5: Testing and release

- [ ] Add component tests for product cards, cart mutations, forms, and status
      displays. Static render coverage now exercises product cards, checkout
      fields, order cards, and tracking; DOM-level interaction tests still need
      a browser/DOM test harness.
- [x] Add focused utility regression tests for recommendation opt-in/history,
      ranking/exclusions, notification storage, and buyer/seller event detection.
- [ ] Add API integration tests for authentication, cart, wishlist, checkout,
      orders, seller actions, and admin actions. Existing service tests use
      mocked HTTP adapters. A separate read-only `npm run test:api` smoke suite
      now exercises public API shapes and unauthenticated 401 responses; live
      authenticated reads still need dedicated role tokens.
- [ ] Test buyer, seller, and admin workflows end to end. This workspace has no
      browser automation harness or test-account credentials.
- [ ] Test authorization boundaries and invalid/malicious input handling.
      Client-side authorization/validation regressions and live unauthenticated
      401 checks exist; authenticated server-side abuse cases remain untested.
- [ ] Test responsive layouts on mobile, tablet, and desktop breakpoints. No
      browser/viewport automation is installed.
- [x] Run the configured lint, production build, and test suites locally. The
      104-test suite, Oxlint, and production build all pass.
- [x] Add GitHub Actions CI for dependency installation, lint, tests, and
      production build. The workflow's first remote run will occur after push.
- [ ] Configure production API URLs, environment variables, logging, and error
      monitoring.
- [ ] Update README, setup instructions, API prerequisites, screenshots, and
      release notes.

Current test progress: all 104 configured Node tests pass, including six
server-rendered component checks. The local API smoke check returned HTTP 200
with expected shapes for products, categories, and public product reviews;
unauthenticated cart, wishlist, buyer orders, seller orders, and admin dashboard
requests and protected mutations returned 401. The optional live API suite
passes its three credential-free checks and skips three authenticated checks
because no role tokens are configured. Authenticated end-to-end tests still
need test accounts. Oxlint and the Vite production build pass locally. The new
CI workflow has not run remotely yet. Responsive browser checks remain pending
because no browser automation or DOM test dependency is installed.

## Recommended implementation order

1. Shared Axios/auth/API foundation
2. Cart integration
3. Wishlist integration
4. Checkout and order placement
5. My Orders, cancellation, and tracking
6. Product reviews
7. Seller registration and dashboard
8. Seller product, shop, and order management
9. Admin dashboard and moderation
10. Testing, deployment, and documentation

## Definition of done for each feature

- Backend contract is documented and verified against a running API.
- Protected operations enforce authentication and authorization.
- Loading, empty, validation, success, and failure states are implemented.
- Refreshing the page does not lose server-backed state.
- Existing navigation and responsive layout remain functional.
- The smallest relevant lint, build, and test commands pass.
