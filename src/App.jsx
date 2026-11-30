import { useEffect, useState } from "react";
import AdminDashboard from "./components/AdminDashboard";
import GroupLeaderDashboard from "./components/GroupLeaderDashboard";
import Layout from "./components/Layout";
import Login from "./components/Login";
import WorkerDashboard from "./components/WorkerDashboard";
import { Alert } from "./components/ui";
import { clearApiSession, loadSessionUser, logoutApiSession } from "./lib/repository";
import { sectionsFor } from "./lib/accessPolicy";
import { normalizeRole } from "./lib/scoring";
import { clearApplicationSessionState } from "./lib/sessionState";

const SESSION_KEY = "formulario_usuario_v2";

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

export default function App() {
  const [user, setUser] = useState(readStoredUser);
  const [adminSection, setAdminSection] = useState("Dashboard");
  const [sessionReady, setSessionReady] = useState(false);
  const [sessionError, setSessionError] = useState("");

  const handleLogout = async () => {
    try { await logoutApiSession(); } catch { /* Local sign-out must remain available during an outage. */ }
    setSessionReady(false);
    clearApiSession();
    clearApplicationSessionState();
    setUser(null);
  };

  useEffect(() => {
    if (user) localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    else localStorage.removeItem(SESSION_KEY);
  }, [user]);

  useEffect(() => {
    if (!user?.id) return undefined;
    let active = true;
    const refresh = () => loadSessionUser().then((next) => {
      if (active) { setUser(next); setSessionReady(true); setSessionError(""); }
    }).catch((error) => {
      if (active) { setSessionReady(false); setSessionError(error.message); }
    });
    refresh();
    const timer = setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => { active = false; clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [user?.id]);

  const sections = sectionsFor(user);
  useEffect(() => {
    if (!sections.some((item) => item.key === adminSection)) setAdminSection(sections[0]?.key || "");
  }, [user, adminSection]);

  if (!user) return <Login onLogin={setUser} />;
  if (!sessionReady) return <div className="stack"><Alert type={sessionError ? "error" : "info"}>{sessionError || "Comprobando permisos…"}</Alert><button onClick={handleLogout}>Volver al inicio de sesión</button></div>;

  const role = normalizeRole(user.rol);

  return (
    <Layout
      key={`${user.id}:${user.access.profile}:${user.access.permissions.join(",")}`}
      user={user}
      adminSection={adminSection}
      onAdminSectionChange={setAdminSection}
      onLogout={handleLogout}
    >
      {adminSection === "Trabajo" ? (role === "operante" ? <WorkerDashboard user={user} /> : <GroupLeaderDashboard user={user} />) :
        sections.some((item) => item.key === adminSection) ? <AdminDashboard section={adminSection} user={user} onLogout={handleLogout} /> : <Alert>No tienes accesos habilitados. Contacta a Sistemas.</Alert>}
    </Layout>
  );
}
