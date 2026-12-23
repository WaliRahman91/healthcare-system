import {
  BarChart3,
  Building2,
  CalendarDays,
  ClipboardList,
  FlaskConical,
  LayoutDashboard,
  Pill,
  Receipt,
  Stethoscope,
  Users,
} from "lucide-react";
import { NavLink } from "react-router-dom";

import logo from "../assets/logo.svg";
import { useAuth } from "../context/AuthContext.jsx";

const SECTIONS = [
  {
    title: "Front desk",
    links: [
      { to: "/", label: "Dashboard", icon: LayoutDashboard },
      { to: "/patients", label: "Patients", icon: Users },
      { to: "/appointments", label: "Appointments", icon: CalendarDays },
    ],
  },
  {
    title: "Clinical",
    links: [
      { to: "/medical-records", label: "Medical records", icon: ClipboardList },
      { to: "/prescriptions", label: "Prescriptions", icon: Pill },
      { to: "/laboratory-reports", label: "Laboratory reports", icon: FlaskConical },
    ],
  },
  {
    title: "Administration",
    adminOnly: true,
    links: [
      { to: "/doctors", label: "Doctors", icon: Stethoscope },
      { to: "/departments", label: "Departments", icon: Building2 },
      { to: "/billing", label: "Billing", icon: Receipt },
      { to: "/analytics", label: "Analytics", icon: BarChart3 },
    ],
  },
];

export default function Sidebar({ open, onClose }) {
  const { isAdmin } = useAuth();
  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Close menu"
          className="fixed inset-0 z-20 bg-ink/40 lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-30 w-56 shrink-0 overflow-y-auto border-r border-line bg-surface lg:sticky lg:top-0 lg:block lg:h-screen ${
          open ? "block" : "hidden"
        }`}
      >
        <div className="flex h-14 items-center gap-2.5 border-b border-line px-4">
          <img src={logo} alt="" className="size-7" />
          <span className="font-semibold">Smart Healthcare</span>
        </div>
        <nav aria-label="Main" className="px-2 py-3">
          {SECTIONS.filter((section) => isAdmin || !section.adminOnly).map((section) => (
            <div key={section.title} className="mb-4">
              <h2 className="px-2 pb-1 text-xs text-muted">{section.title}</h2>
              {section.links.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === "/"}
                  className={({ isActive }) =>
                    `flex h-9 items-center gap-2.5 rounded px-2 ${
                      isActive ? "bg-brand-soft font-semibold text-brand-dark" : "hover:bg-page"
                    }`
                  }
                >
                  <Icon size={17} aria-hidden="true" />
                  {label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
