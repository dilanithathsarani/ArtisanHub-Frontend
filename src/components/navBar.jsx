import useWishlist from "../hooks/useWishlist";
import useCart from "../hooks/useCart";
import { useState, useEffect} from "react";
import { AUTH_EVENT, clearSession, getUser } from "../utils/auth";
import { Link, NavLink } from "react-router-dom";
import {
  Search,
  ShoppingBag,
  Menu,
  X,
  Heart,
  ArrowRight,
  UserRound,
  Package,
  Bell,
  RefreshCw,
} from "lucide-react";
import { useOrderNotifications } from "../context/OrderNotificationsContext";

const Navbar = () => {
  const [menuOpen, setMenuOpen] = useState(false);
  const { items: cartItems } = useCart();
  const cartCount = cartItems.reduce((total, item) => total + Number(item.quantity), 0);
  const { items: wishlistItems } = useWishlist();
  const wishlistCount = wishlistItems.length;
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const {
    enabled: notificationsEnabled,
    notifications,
    unreadCount,
    checking: checkingNotifications,
    error: notificationsError,
    setOptIn,
    markRead,
    markAllRead,
    clearNotifications,
    refresh: refreshNotifications,
  } = useOrderNotifications();
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "null");
    } catch {
      return null;
    }
  });

  const handleLogout = () => {
    clearSession();
    setCurrentUser(null);
    window.location.href = "/";
  };

  useEffect(() => {
    const updateUser = () => setCurrentUser(getUser());
    window.addEventListener(AUTH_EVENT, updateUser);
    window.addEventListener("storage", updateUser);
    return () => {
      window.removeEventListener(AUTH_EVENT, updateUser);
      window.removeEventListener("storage", updateUser);
    };
  }, []);



  const navLinks = [
    { name: "Home", path: "/" },
    { name: "Shop", path: "/shop" },
    { name: "Categories", path: "/categories" },
    { name: "Our Artisans", path: "/artisans" },
    { name: "Wishlist", path: "/wishlist" },
    { name: "About", path: "/about" },
    ...(currentUser?.role === "seller" ? [{ name: "My Shop", path: "/seller/dashboard" }] : []),
    ...(currentUser?.role === "admin" ? [{ name: "Admin", path: "/admin" }] : []),
  ];

  const navClass = ({ isActive }) =>
    `relative py-2 text-sm font-medium transition-colors duration-200 ${isActive
      ? "text-[#8b5e3c] after:absolute after:bottom-0 after:left-0 after:h-0.5 after:w-full after:bg-[#a56d42]"
      : "text-stone-600 hover:text-[#8b5e3c]"
    }`;

  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="sticky top-0 z-50 bg-[#fffdf9]/95 shadow-sm backdrop-blur-md">
      {/* Announcement strip */}
      <div className="bg-[#8b5e3c] px-4 py-2 text-center text-xs tracking-wide text-white sm:text-sm">
        <span className="inline-flex items-center justify-center gap-2">
          <Heart size={13} />
          Celebrate handmade. Support local artisans.
          <ArrowRight size={13} />
        </span>
      </div>

      {/* Main navbar */}
      <nav className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <Link
          to="/"
          onClick={closeMenu}
          className="flex shrink-0 items-center gap-2.5"
        >
          <svg
            viewBox="0 0 48 60"
            className="h-11 w-auto shrink-0 transition-transform duration-300 hover:scale-105 sm:h-12"
            fill="none"
          >
            <path
              d="M16 3h16v6l-4 5v6c8 5 13 13 13 22 0 9-7 15-17 15S7 51 7 42c0-9 5-17 13-22v-6l-4-5V3Z"
              fill="#85451e"
            />
            <path
              d="M24 49V25M24 39C13 35 12 26 12 26c9 0 12 8 12 13ZM24 34c9-4 10-12 10-12-8 1-10 7-10 12ZM24 48c-7-2-10-7-10-12M24 43c7-2 10-7 10-12"
              stroke="#fff4e5"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>

          <div>
            <span className="block text-xl font-bold tracking-tight text-[#493324] sm:text-4xl">
              ArtisanHub<span className="text-[#a56d42]">.</span>
            </span>
            <span className="hidden text-[10px] tracking-[0.13em] text-stone-500 sm:block">
              EVERY PIECE TELLS A STORY
            </span>
          </div>
        </Link>

        {/* Desktop links */}
        <div className="hidden items-center gap-5 lg:flex xl:gap-8">
          {navLinks.map((link) => (
            <NavLink
              key={link.path}
              to={link.path}
              end={link.path === "/"}
              className={navClass}
            >
              {link.name}
            </NavLink>
          ))}
        </div>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-2">
          <Link
            to="/shop"
            aria-label="Search crafts"
            className="hidden h-10 w-10 items-center justify-center rounded-full text-stone-600 transition hover:bg-[#f4eadb] hover:text-[#8b5e3c] sm:flex"
          >
            <Search size={20} strokeWidth={1.7} />
          </Link>

          {["buyer", "seller"].includes(currentUser?.role) && (
            <div className="relative">
              <button
                type="button"
                aria-label={`Order notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
                aria-expanded={notificationsOpen}
                aria-controls="order-notifications-panel"
                onClick={() => setNotificationsOpen((open) => !open)}
                className="relative flex h-10 w-10 items-center justify-center rounded-full text-stone-600 transition hover:bg-[#f4eadb] hover:text-[#8b5e3c]"
              >
                <Bell size={20} strokeWidth={1.7} />
                {notificationsEnabled && unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white ring-2 ring-[#fffdf9]">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <section
                  id="order-notifications-panel"
                  aria-label="Order notifications"
                  className="absolute right-0 top-full z-[60] mt-3 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-[#eadfd3] bg-white p-4 shadow-xl"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-bold text-[#493324]">Order updates</h2>
                      <p className="mt-1 text-xs leading-5 text-stone-500">
                        In-app checks while you’re signed in. Email and push alerts aren’t available.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={refreshNotifications}
                      disabled={!notificationsEnabled || checkingNotifications}
                      aria-label="Check for order updates now"
                      className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 disabled:opacity-40"
                    >
                      <RefreshCw size={16} className={checkingNotifications ? "animate-spin" : ""} />
                    </button>
                  </div>

                  <button
                    type="button"
                    aria-pressed={notificationsEnabled}
                    onClick={() => setOptIn(!notificationsEnabled)}
                    className={`mt-4 w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${notificationsEnabled ? "bg-emerald-50 text-emerald-800" : "bg-[#f4eadb] text-[#70472c]"}`}
                  >
                    {notificationsEnabled ? "Notifications are on · Turn off" : "Turn on order notifications"}
                  </button>

                  {notificationsEnabled && (
                    <p className="mt-2 text-xs text-stone-500">Checks every 90 seconds when this page is visible.</p>
                  )}
                  {notificationsError && <p role="alert" className="mt-3 text-xs text-red-700">{notificationsError}</p>}

                  {notifications.length > 0 && (
                    <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3 text-xs">
                      <span className="text-stone-500">{unreadCount} unread</span>
                      <div className="flex gap-3">
                        {unreadCount > 0 && <button type="button" onClick={markAllRead} className="font-medium text-[#8b5e3c] hover:underline">Mark all read</button>}
                        <button type="button" onClick={clearNotifications} className="text-stone-500 hover:underline">Clear</button>
                      </div>
                    </div>
                  )}

                  <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                    {notifications.map((notification) => (
                      <li key={notification.id}>
                        <Link
                          to={notification.href}
                          onClick={() => { markRead(notification.id); setNotificationsOpen(false); }}
                          className={`block rounded-xl p-3 text-sm transition hover:bg-[#faf7f2] ${notification.read ? "text-stone-600" : "bg-[#fff9f0] font-medium text-[#493324]"}`}
                        >
                          <span className="flex items-start gap-2">
                            {!notification.read && <span aria-label="Unread" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#a56d42]" />}
                            <span>{notification.message}</span>
                          </span>
                          {notification.createdAt && <time className="mt-2 block pl-4 text-[11px] font-normal text-stone-500">{new Date(notification.createdAt).toLocaleString("en-LK")}</time>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {notificationsEnabled && notifications.length === 0 && !notificationsError && (
                    <p role="status" className="py-5 text-center text-sm text-stone-500">
                      {checkingNotifications ? "Checking for updates…" : "You’re all caught up."}
                    </p>
                  )}
                </section>
              )}
            </div>
          )}

          <Link
            to="/wishlist"
            aria-label="Saved creations"
            className="relative flex h-10 w-10 items-center justify-center rounded-full text-stone-600 transition hover:bg-[#f4eadb] hover:text-rose-500"
          >
            <Heart size={20} strokeWidth={1.7} />

            {wishlistCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-[#fffdf9]">
                {wishlistCount > 99 ? "99+" : wishlistCount}
              </span>
            )}
          </Link>

          <Link
            to="/cart"
            aria-label="Shopping bag"
            className="relative flex h-10 w-10 items-center justify-center rounded-full text-stone-600 transition hover:bg-[#f4eadb] hover:text-[#8b5e3c]"
          >
            <ShoppingBag size={20} strokeWidth={1.7} />

            {cartCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#8b5e3c] px-1 text-[10px] font-bold text-white ring-2 ring-[#fffdf9]">
                {cartCount > 99 ? "99+" : cartCount}
              </span>
            )}
          </Link>

          {currentUser ? (
            <div className="hidden items-center gap-2 md:flex">
              <Link
                to="/orders"
                className="flex items-center gap-1.5 rounded-full border border-[#d9c7b4] px-4 py-2 text-xs font-semibold text-[#70472c] transition hover:border-[#8b5e3c] hover:bg-[#f4eadb]"
              >
                <Package size={15} />
                My Orders
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-full bg-stone-100 px-3.5 py-2 text-xs font-semibold text-stone-600 transition hover:bg-stone-200"
              >
                Logout
              </button>
            </div>
          ) : (
            <>
              <Link
                to="/login"
                className="hidden items-center gap-2 rounded-full border border-[#d9c7b4] px-4 py-2.5 text-sm font-semibold text-[#70472c] transition hover:border-[#8b5e3c] hover:bg-[#f4eadb] md:flex"
              >
                <UserRound size={16} />
                Login
              </Link>

              <Link
                to="/signup"
                className="hidden rounded-full bg-[#8b5e3c] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#70472c] md:inline-flex"
              >
                Join Us
              </Link>
            </>
          )}

          {/* Mobile menu toggle */}
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f4eadb] text-[#70472c] transition hover:bg-[#e9dac8] lg:hidden"
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </nav>

      {/* Responsive menu */}
      {menuOpen && (
        <div className="border-t border-[#eadfd3] bg-[#fffdf9] px-4 pb-5 pt-3 shadow-lg lg:hidden">
          <div className="mx-auto flex max-w-7xl flex-col">
            {navLinks.map((link) => (
              <NavLink
                key={link.path}
                to={link.path}
                end={link.path === "/"}
                onClick={closeMenu}
                className={({ isActive }) =>
                  `rounded-xl px-4 py-3 text-sm font-medium transition ${isActive
                    ? "bg-[#f4eadb] text-[#8b5e3c]"
                    : "text-stone-700 hover:bg-[#faf3e9] hover:text-[#8b5e3c]"
                  }`
                }
              >
                {link.name}
              </NavLink>
            ))}

            <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#eadfd3] pt-4">
              {currentUser ? (
                <>
                  <Link
                    to="/orders"
                    onClick={closeMenu}
                    className="rounded-full border border-[#d9c7b4] px-4 py-3 text-center text-sm font-semibold text-[#70472c] transition hover:bg-[#f4eadb]"
                  >
                    My Orders
                  </Link>

                  <button
                    type="button"
                    onClick={() => {
                      closeMenu();
                      handleLogout();
                    }}
                    className="rounded-full bg-stone-100 px-4 py-3 text-center text-sm font-semibold text-stone-600 transition hover:bg-stone-200"
                  >
                    Logout
                  </button>
                </>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={closeMenu}
                    className="rounded-full border border-[#d9c7b4] px-4 py-3 text-center text-sm font-semibold text-[#70472c] transition hover:bg-[#f4eadb]"
                  >
                    Login
                  </Link>

                  <Link
                    to="/signup"
                    onClick={closeMenu}
                    className="rounded-full bg-[#8b5e3c] px-4 py-3 text-center text-sm font-semibold text-white transition hover:bg-[#70472c]"
                  >
                    Join Us
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};

export default Navbar;
