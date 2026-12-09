import { useSyncExternalStore } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { AUTH_EVENT, getToken, getUser } from "../utils/auth";

function subscribe(callback) {
  window.addEventListener(AUTH_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(AUTH_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export default function ProtectedRoute({ children, roles }) {
  const token = useSyncExternalStore(subscribe, getToken, () => "");
  const location = useLocation();
  if (!token) {
    return <Navigate to="/login" replace state={{
      from: `${location.pathname}${location.search}${location.hash}`,
    }} />;
  }
  const userRole = getUser()?.role;
  if (Array.isArray(roles) && roles.length > 0 && userRole && !roles.includes(userRole)) {
    return (
      <main className="mx-auto flex min-h-[65vh] max-w-2xl flex-col justify-center px-5 py-16 text-stone-800">
        <section className="rounded-2xl border border-[#eadfd3] bg-[#f4eadb] p-8">
          <h1 className="font-serif text-3xl text-[#70472c]">Access restricted</h1>
          <p className="my-3 text-stone-700">Your current account role does not have permission to view this page.</p>
          <div className="mt-5 flex flex-wrap gap-4">
            <Link to="/" className="rounded-full bg-[#8b5e3c] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#70472c]">
              Back to home
            </Link>
            <Link to="/login" className="self-center text-sm underline">
              Switch account
            </Link>
          </div>
        </section>
      </main>
    );
  }
  return children;
}
