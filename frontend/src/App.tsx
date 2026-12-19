import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import ChatPanel, { useChatLayout } from "./components/ChatPanel";
import { Icon, IconName } from "./components/ui";
import { Key, LANGS, useLang, useT } from "./lib/i18n";

const links: { to: string; label: Key; icon: IconName }[] = [
  { to: "/", label: "nav.plans", icon: "plans" },
  { to: "/teams", label: "nav.teams", icon: "teams" },
  { to: "/operators", label: "nav.operators", icon: "operators" },
  { to: "/absences", label: "nav.absences", icon: "absences" },
  { to: "/coverage", label: "nav.coverage", icon: "coverage" },
  { to: "/settings", label: "nav.settings", icon: "settings" },
];

const LANG_NAMES = { it: "Italiano", en: "English" } as const;

export default function App() {
  const t = useT();
  const [lang, setLang] = useLang();
  const [chatLayout, setChatLayout] = useChatLayout();
  // index.html sets the initial class before paint; this only flips it.
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const toggleTheme = () => {
    const root = document.documentElement;
    root.classList.add("theme-switching");
    const next = root.classList.toggle("dark");
    localStorage.setItem("theme", next ? "dark" : "light");
    setDark(next);
    // two frames: let the new colors paint before transitions come back
    requestAnimationFrame(() =>
      requestAnimationFrame(() => root.classList.remove("theme-switching")),
    );
  };
  return (
    <div className="flex h-screen flex-col bg-neutral-50 text-sm text-neutral-900">
      <nav className="flex h-[54px] shrink-0 items-center gap-5 bg-brand-900 px-4">
        <div className="flex items-center gap-2.5">
          <img
            src="/favicon.svg"
            alt=""
            aria-hidden="true"
            width={26}
            height={26}
            className="h-[26px] w-[26px] shrink-0"
          />
          <h1 className="text-[15px] font-semibold text-white">Work_ForceBWU</h1>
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
              {t(label)}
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
          {t("chat.name")}
        </button>
        <div role="group" aria-label={t("lang.label")} className="flex items-center gap-0.5">
          {LANGS.map((l) => (
            <button
              key={l}
              type="button"
              lang={l}
              onClick={() => setLang(l)}
              aria-pressed={lang === l}
              aria-label={LANG_NAMES[l]}
              title={LANG_NAMES[l]}
              className={`rounded-md px-2 py-1.5 text-[12px] font-semibold uppercase transition-colors
                focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  lang === l
                    ? "bg-white/15 text-white"
                    : "text-brand-300 hover:bg-white/12 hover:text-white"
                }`}
            >
              {l}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={dark ? t("theme.toLight") : t("theme.toDark")}
          title={dark ? t("theme.light") : t("theme.dark")}
          className="flex items-center rounded-md p-1.5 text-brand-300 transition-colors hover:bg-white/12 hover:text-white
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <Icon name={dark ? "sun" : "moon"} size={15} />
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
