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
  const [adminSection, setAdminSection] = useState("Dashboard");
  const handleLogout = () => {
    clearApiSession();
    clearApplicationSessionState();
    setUser(null);
  };

  useEffect(() => {
    if (user) localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    else localStorage.removeItem(SESSION_KEY);
  }, [user]);

  const sections = sectionsFor(user);
  useEffect(() => {
    if (!sections.some((item) => item.key === adminSection)) setAdminSection(sections[0]?.key || "");
  }, [user, adminSection]);

  if (!user) return <Login onLogin={(next) => setUser({ ...next, access: next.access || effectiveAccess(next.rol) })} />;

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
