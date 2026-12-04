import { SESSION_EXPIRED_EVENT } from "./lib/sessionExpiry";
import { useEffect, useState } from "react";
import AdminDashboard from "./components/AdminDashboard";
import GroupLeaderDashboard from "./components/GroupLeaderDashboard";
import Layout from "./components/Layout";
import Login from "./components/Login";
import WorkerDashboard from "./components/WorkerDashboard";
import { Alert } from "./components/ui";
import { clearApiSession } from "./lib/repository";
import { effectiveAccess, sectionsFor } from "./lib/accessPolicy";
import { normalizeRole } from "./lib/scoring";
import { clearApplicationSessionState } from "./lib/sessionState";

const SESSION_KEY = "formulario_usuario_v2";

function readStoredUser() {
  try {
    const user = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    return user ? { ...user, access: user.access || effectiveAccess(user.rol) } : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [user, setUser] = useState(readStoredUser);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [adminSection, setAdminSection] = useState("Dashboard");
  const handleLogout = () => {
    clearApiSession();
    clearApplicationSessionState();
    setUser(null);
    setSessionExpired(false);
  };

  useEffect(() => {
    if (user) localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    else localStorage.removeItem(SESSION_KEY);
  }, [user]);

  useEffect(() => {
    if (!user) return undefined;
    const expireSession = () => setSessionExpired(true);
    window.addEventListener(SESSION_EXPIRED_EVENT, expireSession);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expireSession);
  }, [user]);

  const sections = sectionsFor(user);
  useEffect(() => {
    if (!sections.some((item) => item.key === adminSection)) setAdminSection(sections[0]?.key || "");
  }, [user, adminSection]);

  if (!user) return <Login onLogin={(next) => setUser({ ...next, access: next.access || effectiveAccess(next.rol) })} />;

  if (sessionExpired) return (
    <div className="session-expired-overlay" role="alertdialog" aria-modal="true" aria-labelledby="session-expired-title" aria-describedby="session-expired-message">
      <div className="session-expired-dialog">
        <div className="session-expired-icon" aria-hidden="true">!</div>
        <h2 id="session-expired-title">Sesión caducada</h2>
        <p id="session-expired-message">Tu sesión ha caducado o ya no es válida. Inicia sesión nuevamente para continuar.</p>
        <button type="button" autoFocus onClick={handleLogout}>Volver al inicio de sesión</button>
      </div>
    </div>
  );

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
