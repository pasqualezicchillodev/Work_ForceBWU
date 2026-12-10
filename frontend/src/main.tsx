import React from "react";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import App from "./App";
import Plans from "./pages/Plans";
import PlanDetailPage from "./pages/PlanDetail";
import Teams from "./pages/Teams";
import Operators from "./pages/Operators";
import Absences from "./pages/Absences";
import CoveragePage from "./pages/Coverage";
import Settings from "./pages/Settings";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./index.css";
import { initLang } from "./lib/i18n";

initLang();

const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <Plans /> },
      { path: "plans/:id", element: <PlanDetailPage /> },
      { path: "teams", element: <Teams /> },
      { path: "operators", element: <Operators /> },
      { path: "absences", element: <Absences /> },
      { path: "coverage", element: <CoveragePage /> },
      { path: "settings", element: <Settings /> },
    ],
  },
]);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>
);
