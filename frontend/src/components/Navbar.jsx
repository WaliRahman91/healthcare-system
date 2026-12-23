import { LogOut, Menu } from "lucide-react";

import { useAuth } from "../context/AuthContext.jsx";

export default function Navbar({ onOpenMenu }) {
  const { user, logout, isAdmin } = useAuth();
  const today = new Intl.DateTimeFormat("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  }).format(new Date());

  return (
    <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-line bg-surface px-4 sm:px-6">
      <button type="button" className="icon-button lg:hidden" aria-label="Open menu" onClick={onOpenMenu}>
        <Menu size={20} />
      </button>
      <span className="hidden text-muted sm:block">{today}</span>
      <div className="ml-auto text-right leading-tight">
        <div className="font-medium">{user.full_name}</div>
        <div className="text-xs text-muted">{isAdmin ? "Administrator" : "Doctor"}</div>
      </div>
      <button type="button" className="button" onClick={logout}>
        <LogOut size={15} aria-hidden="true" />
        Log out
      </button>
    </header>
  );
}
