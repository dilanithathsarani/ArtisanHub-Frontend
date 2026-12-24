# ArtisanHub frontend

React 19 marketplace frontend built with Vite and Tailwind CSS.

Desktop and mobile storefront previews use fixture catalog data:

| Desktop | Mobile |
| --- | --- |
| ![ArtisanHub home at desktop width](docs/screenshots/home-desktop.png) | ![ArtisanHub home at mobile width](docs/screenshots/home-mobile.png) |

## Local setup

1. Install Node.js compatible with the installed Vite version, then run `npm ci`.
2. Copy `.env.example` to `.env` and set `VITE_API_URL` to the backend API root, including `/api` when required.
3. Start the backend separately, then run `npm run dev`.
4. Run `npm run lint`, `npm test`, and `npm run build` before shipping changes.
5. For browser workflows, install Chromium with `npx playwright install chromium`, then run `npm run test:e2e`.

Vite environment variables are public browser configuration. Do not put secrets in them. Restart Vite after changing `.env`. Production hosting needs an SPA fallback to `index.html` for direct route visits, and the backend must allow the frontend origin through CORS.

## Production environment

Before a production build, set `VITE_API_URL` to the HTTPS URL of the deployed backend API, including its `/api` prefix when used by the backend. `.env.production.example` shows the expected format; replace the example hostname with the real API host. Vite embeds `VITE_` values in the browser bundle, so keep credentials and private monitoring keys on the server. After deployment, verify catalog loading, sign-in, and protected API calls from the production frontend origin.

## API and authentication foundation

All API calls use `src/utils/api.js`: one base URL, a 15-second timeout, request-time Bearer authentication, and shared user-facing error messages. Authentication endpoints do not inherit a previous session token. An authenticated 401 clears that session; a late response cannot clear a newer login. Checkout, order success, and order history redirect unauthenticated visitors to login and preserve the return path.

Login accepts `token`, `accessToken`, or `access_token`, directly or inside `data`, and an optional `user` at either level. Missing tokens fail login. Tokens remain in localStorage to preserve the current application contract. The Remember Me checkbox currently records a preference only; it does not change session lifetime. Backend authorization remains required for every protected action.

## Backend verification required

The neighboring `../../Backend` directory contains the API source. Frontend route contracts and protected route boundaries have been checked against that source. The live API smoke suite checks public response shapes and missing-credential rejection. Role-token checks are opt-in and remain skipped until test tokens are configured.

| Area | Existing requests |
| --- | --- |
| Authentication | POST `/auth/login`, `/auth/register`, `/auth/forgotPassword`, `/auth/reset-password/:token` |
| Catalog | GET `/products`, `/products/:id`, `/categories` |
| Artisans | GET `/sellers`, `/sellers/:slug`; existing fallbacks use `/artisans` and product seller data |
| Contact | POST `/contact` |
| Wishlist | GET `/wishlist`; POST `/wishlist` with `{ productId }`; DELETE `/wishlist/:productId`; DELETE `/wishlist` |
| Cart | GET `/cart`; POST `/cart/items` with `{ productId, quantity }`; PUT `/cart/items/:productId` with `{ quantity }`; DELETE `/cart/items/:productId`; DELETE `/cart` |
| Orders | POST `/orders`; GET `/orders/mine`; GET `/orders/seller`; GET `/orders/:id`; PUT `/orders/:id/cancel`; PUT `/orders/:id/status` |
| Seller products | GET `/products/mine`; POST `/products`; PUT `/products/:id`; PUT `/products/:id/status`; DELETE `/products/:id` |
| Admin | GET `/admin/users`; PUT `/admin/users/:id/status`; GET `/dashboard/admin`; GET `/orders/admin/all`; PUT `/orders/admin/:id/status`; GET `/products/admin/all`; PUT `/products/:id/review`; PUT `/products/admin/:id/status`; PUT `/admin/sellers/:id/approval` |

Connectivity check: with the backend running, open Shop and confirm the products request succeeds in the browser Network panel. Then sign in and confirm `/orders/mine` uses Bearer authentication. Verify the browser origin is allowed by CORS. A successful production build does not verify backend connectivity.

For API checks, run `npm run test:api` with the backend online. The suite checks public catalog/review response shapes and missing-credential rejection. Cross-role checks and authenticated reads run when dedicated `API_TEST_BUYER_TOKEN`, `API_TEST_SELLER_TOKEN`, and/or `API_TEST_ADMIN_TOKEN` variables are set; seller tokens must belong to approved sellers. Set `API_TEST_URL` to override the default `http://localhost:5000/api`. These tokens are server-side test configuration and must never use a `VITE_` prefix or be committed. The current local run had three passing credential-free checks and six skipped role-token checks.

`npm run test:e2e` runs Playwright browser workflows against mocked API responses. It covers checkout validation, seller product access, admin account deactivation, and horizontal overflow checks at 375px, 768px, and 1366px across buyer pages. These browser checks do not replace live authenticated acceptance testing.

The configured local Node suite currently runs 108 tests. The browser suite runs four Playwright workflows. Release scope and current backend-dependent gaps are listed in [CHANGELOG.md](CHANGELOG.md).

GitHub Actions runs dependency installation, lint, the configured Node test suite, and a production build for pushes and pull requests.

## Cart behavior

Authenticated buyer carts use the server as their source of truth. Every mutation returns `{ success, cart: { items: [{ product, quantity, subtotal }], totalItems, totalAmount } }`. Product `_id` identifies cart items; PUT sets an absolute quantity and POST adds quantity. Server prices and stock are displayed after successful responses. Failed mutations leave the displayed cart intact. Sellers and admins cannot use buyer carts.

Guests keep `artisanhub-cart` on this device. Login triggers synchronization without clearing the server cart. For a product present in both carts, the larger quantity wins; quantities are not added together. This makes retrying after a lost response safe. Guest entries are removed only after acknowledgement. Failed entries remain available for retry; the cart page also offers an explicit action to discard guest entries and use the saved cart. Stock errors are surfaced rather than silently reducing quantities. Wishlist synchronization is implemented as described below.

Checkout now reads the server-backed cart and no longer clears/rebuilds it from localStorage. Checkout validation, cash-on-delivery placement, server-derived receipts, and frontend duplicate-submit prevention are implemented. A payment-provider flow remains future work.

The backend order schema accepts a `card` payment method, but there is no payment-session, provider callback, or webhook route. The frontend therefore offers cash on delivery only; do not enable card checkout until a provider-hosted or tokenized backend flow can confirm payment before treating an order as paid.

## Wishlist behavior

Buyer wishlists use the backend response `{ success, wishlist: { products: [...] } }`. Shared state drives product-card hearts, the product-details save action, wishlist grid, and navbar count. Save, remove, and clear operations update the UI after server confirmation. Repeated clicks are blocked while a request is pending. Duplicate-add and already-removed responses are reconciled with a fresh server fetch; unrelated errors remain visible. The backend filters inactive or unapproved products from returned lists.

Guests save items under `artisanhub-wishlist`. Login merges the union of unique product IDs without clearing the saved server list. Each guest entry is removed only after acknowledgement. Failed or unavailable entries remain for retry, and the wishlist page offers an explicit action to discard remaining guest entries. Logout/account changes reset shared state so another buyer cannot see the previous list. The wishlist page provides a refresh action for updates made elsewhere.

## Personalization and order notifications

Homepage recommendations are opt-in. When enabled, the frontend ranks available products using the buyer's saved items, cart, and recent product views. Recent views stay in account-scoped browser storage and are never sent to the API; turning personalization off deletes that local history. Guests have a separate local history from signed-in accounts.

Order notifications are also opt-in and in-app only. While the application is open and visible, buyers check `GET /orders/mine` and approved sellers check `GET /orders/seller` every 90 seconds. A buyer is notified when an order status changes; a seller is notified about newly placed orders. The event list and status snapshot are held in the current browser tab's session storage. Email, push, and alerts while the app is closed require backend notification delivery support.

AI product-description generation and image-based similarity search are not available: the backend currently exposes neither a configured AI generation endpoint nor a visual-search endpoint.

Verification: `npm test` covers guest and server-backed operations, malformed and unsafe inputs, duplicate requests, unavailable products, and logout races. `npm run test:e2e` covers browser interactions and responsive viewport overflow. Live authenticated and cross-device acceptance testing still requires role test accounts.

## Checkout and receipts

Checkout validates required delivery fields, Sri Lankan phone format, five-digit postal codes, and the selected district. It maps the backend's required-field messages and structured field errors into accessible inline messages. It submits only a trimmed shipping address and `paymentMethod: cash-on-delivery`. Card fields and unsupported order notes were removed; raw payment-card data is never collected.

The order controller groups cart items by seller, validates server prices/stock, charges `DELIVERY_FEE` per seller order, and clears the cart in its database transaction. There is no checkout quote endpoint, so the frontend shows the items subtotal and explains delivery fees separately instead of displaying an incorrect single delivery fee. The success page uses confirmed server order numbers, item snapshots, shipping addresses, payment status, per-order totals, and aggregate fees. A missing or malformed receipt shows a link to order history, not a success claim. Receipts are associated with the signed-in buyer in route state; no receipt is written to localStorage.

A synchronous UI lock and a shared request lock prevent concurrent submissions in this frontend instance. Timeout/network errors, server errors, and malformed success responses are treated as uncertain outcomes. Automatic retries are blocked in memory until the buyer checks My Orders and explicitly reloads the cart. The backend does not implement idempotency keys; exactly-once guarantees across page reloads, tabs, or devices require backend support. A delivery quote endpoint is also needed to confirm final shipping costs before submission. These backend gaps remain open. Failed requests never clear the cart in frontend code.

`npm test` includes checkout validation, sanitized payloads, concurrent requests, uncertain outcomes, server field feedback, malformed receipts, multiple-artisan fee totals, and account-change regression cases. The browser checkout test confirms invalid fields prevent an order request. No live order was created during verification.

## Order history and tracking

`/orders` fetches `/orders/mine?page=<page>&limit=5`, filters on the server by `orderStatus`, and displays five newest-first orders per page. The response includes `orders`, `total`, `page`, `limit`, and `totalPages`; requested limits are capped at 100. The page clamps out-of-range requests to the last available page (or page 1 when empty). Other buyer features that need full order history fetch all pages through the same API helper. Protected `/orders/:id` fetches `/orders/:id` and supports both database IDs and order numbers, as the backend does.

Order displays use saved order-item snapshots, server totals, payment status, seller name, shipping address, creation/update dates, and delivered date when present. The timeline follows `placed -> confirmed -> processing -> shipped -> delivered`. Cancelled, failed, and unknown states never mark a successful delivery timeline; failed payment status is shown separately. The current backend schema does not emit a failed order status or per-stage timestamps, so those are not fabricated.

Cancellation checks a fresh server detail response and allows only `placed` or `confirmed` orders, respecting an explicit `canCancel: false` if supplied. It sends PUT `/orders/:id/cancel` and requires a returned cancelled order before showing success. Both success and failure trigger a refresh so status changes by sellers are reflected. Concurrent duplicate cancellations are blocked. Server authorization remains authoritative. No live cancellation was made during verification.

The order-loading hook aborts superseded/unmounted requests and separates results by token and order identifier. API services also reject responses after account changes. Regression tests cover status mapping, eligibility, fresh checks, failed and duplicate cancellation, filtering/pages, authorization/session changes, malformed responses, and date fallbacks. Live authenticated order acceptance still requires a buyer test account.

## Product reviews

Product details load GET `/reviews/product/:productId`, render visible reviews, and update the header with the server's `averageRating` and `reviewCount`. Public review errors and buyer eligibility errors have separate feedback and retry controls. The backend makes new reviews visible by default; admins may hide them. There is no pending-approval state, and the frontend does not invent one.

Buyer eligibility comes from delivered orders containing the actual product database ID. Visible reviews matching the current buyer/order are excluded from the form. Submission fetches the selected order again, then POSTs `/reviews` with `{ productId, orderId, rating, comment }`. Ratings must be whole numbers from 1 to 5; trimmed comments must contain 5–1,000 characters. The server enforces authorization, delivered-purchase eligibility, and the unique buyer/product/order constraint. Concurrent duplicate submissions are blocked in the frontend. The public endpoint excludes hidden reviews, so an existing hidden duplicate may still appear selectable; the backend rejects it and its response is shown to the buyer. Failed submissions retain the draft. Successful submissions refresh both reviews and aggregate ratings.

Regression tests cover rating/comment boundaries, product/order eligibility, duplicate selection, public filtering and aggregates, sanitized request fields, unauthorized users, stale order status, duplicate/moderation errors, concurrent requests, malformed responses, and session changes. No live review was created. The local catalog returned no products for a live public-review read; authenticated/browser acceptance checks remain pending.

## Development order

Dashboard order activity reads the complete authenticated GET `/orders/seller` history and offers inclusive placement-date filters in `Asia/Colombo`, supported order statuses, Apply/Clear controls, result counts and ten-row client pagination. Filters affect only the activity section, not all-time metrics or delivery-based sales trends. Invalid ranges preserve the last applied filters. Invalid/missing placement dates remain visible without date filters and are disclosed as excluded when a date bound applies. Loading, empty, retry and session-change handling are included. Server pagination will require adapting this client-side filtering contract.


Sales trends on `/seller/dashboard` read GET `/orders/seller?status=delivered`. The current backend returns all matching seller orders without pagination; the client groups paid delivered order subtotals into six calendar months by `deliveredAt` in `Asia/Colombo`. The current month is partial. Delivery fees are excluded, matching overview revenue semantics. Missing, invalid and future delivery dates are disclosed as exclusions. The chart includes a data table, independent loading/error/retry states and session protection. No order mutations are made. If this endpoint becomes paginated, fetch all pages or add server aggregation before relying on these totals.

The seller dashboard overview lives at `/seller/dashboard`, linked from My Shop and `/seller`. It first verifies the server account through GET `/auth/profile`, then calls GET `/dashboard/seller` for approved sellers. The backend checks authentication, active account status, seller role and approval independently. The response is `{ success, dashboard: { products: { total, approved, pending, rejected }, orders: { total, active, delivered }, totalRevenue, lowStockProducts, recentOrders } }`. Figures cover all time. Revenue sums seller order subtotals only for delivered, paid orders, excluding delivery fees. Recent orders are limited to five; low-stock products are active and approved with stock at or below five. The UI provides refresh/retry, empty states and stale-session protection. Sales trends appear below the overview; order activity filters appear in their own section; seller order actions remain a separate feature. Contracts were verified against backend source; authenticated live/browser acceptance remains pending.

Seller registration is available through the account type selector on `/signup`. Seller login defaults to `/seller`; the My Shop navigation link opens the same page. This page verifies the account with GET `/auth/profile` rather than relying on the locally stored role. Pending sellers can check their status, rejected sellers can resubmit with PUT `/auth/seller/resubmit`, and only approved sellers can create or edit their shop. The resubmission endpoint accepts only authenticated seller accounts currently marked `rejected` and returns them to `pending`. Existing buyers cannot change their role through profile editing.

Shop creation uses POST `/sellers`; editing uses PUT `/sellers/me`. Both require an active, approved seller. Payload fields are shopName, bio, city, district, country, contactEmail, contactPhone, craftCategories (category IDs from GET `/categories`), logo, bannerImage, website, facebook, and instagram. The create response contains `seller.sellerProfile`; update returns `sellerProfile`. Images use hosted HTTP(S) URLs. There is no image upload endpoint. These contracts were checked against the neighboring backend source; authenticated live acceptance testing remains pending.

Seller product management lives at `/seller/products`, linked from `/seller/dashboard` and `/seller`. It verifies an approved seller via GET `/auth/profile`, then loads GET `/products/mine` and GET `/categories`. Approved sellers can create listings (POST `/products`), edit details (PUT `/products/:id`, which resets moderation `status` to `pending` for admin review), toggle availability (PUT `/products/:id/status` with `{ isActive }`), and permanently delete their own listings (DELETE `/products/:id`) after confirmation. Product images use up to five hosted HTTP(S) URLs; file uploads are not implemented by the backend API. Contracts were verified against `../../Backend/routes/productRoutes.js` and its controller; authenticated live acceptance testing remains pending.

Seller order management lives at `/seller/orders`, linked from `/seller/dashboard`, `/seller/products`, and `/seller`. After verifying approved seller access via GET `/auth/profile`, it loads GET `/orders/seller` and displays seller-owned item snapshots, totals, payment status, and buyer-safe shipping delivery details (omitting buyer account emails and IDs). Status updates re-verify GET `/orders/:id` before calling PUT `/orders/:id/status` using backend transition rules (`placed -> confirmed/cancelled`, `confirmed -> processing/cancelled`, `processing -> shipped`, `shipped -> delivered`), with inline confirmation for cancellation and delivery completion. Buyers see updated statuses in My Orders; automated email/push notifications are not yet implemented by the backend. Contracts were verified against `../../Backend/routes/orderRoutes.js` and its controller; authenticated live/browser acceptance testing remains pending.

Admin marketplace statistics live at `/admin` (linked from the Admin navbar item and default admin login redirect). `ProtectedRoute` enforces role restrictions when a user role is present locally, and the page verifies the server account via GET `/auth/profile` before requesting GET `/dashboard/admin`. The overview displays user, category, product, order, review, and delivered-paid revenue totals (`totalAmount`), the latest five orders, and a timestamped session activity log. Contract verified against `../../Backend/routes/dashboardRoutes.js` and its controller; authenticated live/browser acceptance testing remains pending.

Seller application review lives at `/admin/sellers`, linked from `/admin`. After verifying administrator access via GET `/auth/profile`, it loads GET `/admin/users`, filters seller accounts with pending applications first, and updates approval status via PUT `/admin/sellers/:id/approval` (`{ status: 'approved' | 'rejected' }`) with inline rejection confirmation and an audit log. The backend does not store a seller rejection reason field. Contract verified against `../../Backend/routes/adminRoutes.js` and its controller; authenticated live acceptance testing remains pending.

Admin account management lives at `/admin/users`. Administrators can filter accounts by role and active state, then deactivate or reactivate a buyer or seller through PUT `/admin/users/:id/status` with `{ isActive }`. The UI blocks deactivation of the current admin account; the backend remains responsible for enforcing administrator access.

Admin product moderation lives at `/admin/products`, linked from `/admin` and `/admin/sellers`. After verifying administrator access via GET `/auth/profile`, it loads GET `/products/admin/all` (with server-side `status`, `category`, `page`, and `limit`) and GET `/categories`, updates listing review status via PUT `/products/:id/review`, and controls availability via PUT `/products/admin/:id/status` with `{ isActive }`. Contracts verified against `../../Backend/routes/productRoutes.js` and its controller; authenticated live acceptance testing remains pending.

Admin order oversight lives at `/admin/orders`, linked from `/admin`, `/admin/sellers`, and `/admin/products`. After verifying administrator access via GET `/auth/profile`, it loads GET `/orders/admin/all` and supports on-demand detail inspection via GET `/orders/:id`, status/search/Sri Lanka date filtering, ten-order pagination, and an audit log. Admin status updates use PUT `/orders/admin/:id/status`; the backend enforces valid transitions, restores stock on cancellation, and marks cash-on-delivery orders paid at delivery. Contracts verified against `../../Backend/routes/orderRoutes.js` and its controller; authenticated live acceptance testing remains pending.

Before release, complete authenticated buyer/seller/admin acceptance checks, confirm server pagination where current pages client-filter complete order histories, and resolve payment/idempotency and notification-delivery backend gaps if those capabilities are required. Review `NEXT_DEVELOPMENT_PLAN.md` for remaining API-dependent work.
