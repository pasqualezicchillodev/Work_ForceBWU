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
    <div className="flex h-screen bg-neutral-50 text-sm text-neutral-900">
      <nav className="w-56 shrink-0 border-r border-neutral-200 bg-white p-4">
        <div className="mb-6 flex items-center gap-2 px-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-600 text-sm font-bold text-white">
            W
          </span>
          <h1 className="text-base font-semibold text-neutral-900">Workforce</h1>
        </div>
        <div className="space-y-1">
          {links.map(([to, label, icon]) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                  isActive
                    ? "bg-brand-50 text-brand-700"
                    : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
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
      <aside className="w-80 shrink-0 border-l border-neutral-200 bg-white">
        <ChatPanel />
      </aside>
    </div>
  );
}
