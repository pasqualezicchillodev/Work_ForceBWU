import { NavLink, Outlet } from "react-router-dom";
import ChatPanel from "./components/ChatPanel";

const links = [
  ["/", "Dashboard"],
  ["/teams", "Team"],
  ["/operators", "Operatori"],
  ["/absences", "Assenze"],
  ["/coverage", "Coperture"],
  ["/settings", "Impostazioni"],
] as const;

export default function App() {
  return (
    <div className="flex h-screen text-sm">
      <nav className="w-48 shrink-0 border-r bg-gray-50 p-4 space-y-1">
        <h1 className="font-bold mb-4">Workforce</h1>
        {links.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === "/"}
            className={({ isActive }) =>
              `block rounded px-2 py-1 ${isActive ? "bg-blue-600 text-white" : "hover:bg-gray-200"}`}>
            {label}
          </NavLink>
        ))}
      </nav>
      <main className="flex-1 overflow-auto p-6">
        <Outlet />
      </main>
      <aside className="w-80 shrink-0 border-l"><ChatPanel /></aside>
    </div>
  );
}
