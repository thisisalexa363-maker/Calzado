import { useEffect, useRef, useState } from "react";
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
import { createSessionMonitor } from "./lib/sessionMonitor.js";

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
  const [loginNotice, setLoginNotice] = useState("");
  const sessionMonitor = useRef(null);

  const endLocalSession = () => {
    sessionMonitor.current?.stop();
    setSessionReady(false);
    setSessionError("");
    clearApiSession();
    clearApplicationSessionState();
    setUser(null);
  };

  const handleLogout = () => {
    // Clear immediately; an unavailable backend must not delay signing out.
    logoutApiSession().catch(() => {});
    setLoginNotice("");
    endLocalSession();
  };

  useEffect(() => {
    try {
      if (user) localStorage.setItem(SESSION_KEY, JSON.stringify(user));
      else localStorage.removeItem(SESSION_KEY);
    } catch {
      // The current session can still run in memory when storage is blocked.
    }
  }, [user]);

  useEffect(() => {
    if (!user?.id) return undefined;
    const monitor = createSessionMonitor({
      loadUser: loadSessionUser,
      onUser: (next) => { setUser(next); setSessionReady(true); setSessionError(""); },
      // Keep a validated panel mounted during temporary network/server errors.
      onError: () => setSessionError("No se pudo comprobar tu sesión. Reintentaremos automáticamente cuando se restablezca la conexión."),
      onInvalid: (error) => {
        setLoginNotice(/inactiva|inexistente/i.test(error.message)
          ? error.message
          : "Tu sesión venció o dejó de ser válida. Inicia sesión nuevamente.");
        endLocalSession();
      }
    });
    sessionMonitor.current = monitor;
    const refresh = () => monitor.refresh();
    refresh();
    const timer = setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      monitor.stop();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      if (sessionMonitor.current === monitor) sessionMonitor.current = null;
    };
  }, [user?.id]);

  const sections = sectionsFor(user);
  useEffect(() => {
    if (!sections.some((item) => item.key === adminSection)) setAdminSection(sections[0]?.key || "");
  }, [user, adminSection]);

  if (!user) return <Login notice={loginNotice} onLogin={(next) => { setLoginNotice(""); setUser(next); }} />;
  if (!sessionReady) return <div className="stack"><Alert type={sessionError ? "error" : "info"}>{sessionError || "Comprobando permisos…"}</Alert>{sessionError ? <button onClick={() => sessionMonitor.current?.refresh()}>Reintentar</button> : null}<button onClick={handleLogout}>Volver al inicio de sesión</button></div>;

  const role = normalizeRole(user.rol);

  return (
    <Layout
      key={`${user.id}:${user.access.profile}:${user.access.permissions.join(",")}`}
      user={user}
      adminSection={adminSection}
      onAdminSectionChange={setAdminSection}
      onLogout={handleLogout}
    >
      {sessionError ? <Alert type="info">{sessionError}</Alert> : null}
      {adminSection === "Trabajo" ? (role === "operante" ? <WorkerDashboard user={user} /> : <GroupLeaderDashboard user={user} />) :
        sections.some((item) => item.key === adminSection) ? <AdminDashboard section={adminSection} user={user} onLogout={handleLogout} /> : <Alert>No tienes accesos habilitados. Contacta a Sistemas.</Alert>}
    </Layout>
  );
}
