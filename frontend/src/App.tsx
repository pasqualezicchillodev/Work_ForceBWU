import { NavLink, Outlet } from "react-router-dom";
import ChatPanel, { useChatLayout } from "./components/ChatPanel";
import { Icon, IconName } from "./components/ui";

const links: { to: string; label: string; icon: IconName }[] = [
  { to: "/", label: "Piani", icon: "plans" },
  { to: "/teams", label: "Team", icon: "teams" },
  { to: "/operators", label: "Operatori", icon: "operators" },
  { to: "/absences", label: "Assenze", icon: "absences" },
  { to: "/coverage", label: "Coperture", icon: "coverage" },
  { to: "/settings", label: "Impostazioni", icon: "settings" },
];

export default function App() {
  const [chatLayout, setChatLayout] = useChatLayout();
  return (
    <div className="flex h-screen flex-col bg-neutral-50 text-sm text-neutral-900">
      <nav className="flex h-[54px] shrink-0 items-center gap-5 bg-brand-900 px-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-[26px] w-[26px] items-center justify-center rounded-[7px] bg-white text-[13px] font-bold text-brand-900">
            W
          </span>
          <h1 className="text-[15px] font-semibold text-white">Workforce</h1>
        </div>
        <div className="flex items-center gap-0.5">
          {links.map(({ to, label, icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                `flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                  isActive
                    ? "bg-white/15 text-white"
                    : "text-brand-300 hover:bg-white/12 hover:text-white"
                }`
              }
            >
              <Icon name={icon} size={15} />
              {label}
            </NavLink>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setChatLayout((l) => ({ ...l, open: !l.open }))}
          aria-pressed={chatLayout.open}
          className={`ml-auto flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
              chatLayout.open
                ? "bg-white/15 text-white"
                : "text-brand-300 hover:bg-white/12 hover:text-white"
            }`}
        >
          <Icon name="chat" size={15} />
          Frank
        </button>
      </nav>
      {/* The shell itself never scrolls: pages own their scroll containers, so
          PlanDetail can give the schedule grid the full remaining height.
          Ordinary pages wrap their content in <PageScroll>. */}
      <div className="flex min-h-0 flex-1">
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <Outlet />
        </main>
        {/* agganciata occupa una colonna a destra; staccata è una finestra fixed */}
        <ChatPanel layout={chatLayout} setLayout={setChatLayout} />
      </div>
    </div>
  );
}
