import { NavLink, Outlet } from "react-router-dom";
import ChatPanel from "./components/ChatPanel";

const links = [
  ["/", "Dashboard", "📊"],
  ["/teams", "Team", "👥"],
  ["/operators", "Operatori", "🧑‍💼"],
  ["/absences", "Assenze", "🗓️"],
  ["/coverage", "Coperture", "🛡️"],
  ["/settings", "Impostazioni", "⚙️"],
] as const;

export default function App() {
  return (
    <div className="flex h-screen flex-col bg-neutral-50 text-sm text-neutral-900">
      <nav className="flex h-14 shrink-0 items-center gap-6 bg-brand-900 px-5">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-white text-sm font-bold text-brand-900">
            W
          </span>
          <h1 className="text-base font-semibold text-white">Workforce</h1>
        </div>
        <div className="flex items-center gap-1">
          {links.map(([to, label, icon]) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                `flex items-center gap-2 rounded-md px-3 py-1.5 font-medium transition-colors ${
                  isActive
                    ? "bg-white/15 text-white"
                    : "text-brand-200 hover:bg-white/5 hover:text-white"
                }`
              }
            >
              <span aria-hidden="true">{icon}</span>
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
      <main className="flex-1 overflow-auto p-6">
        <Outlet />
      </main>
      <ChatPanel />
    </div>
  );
}
