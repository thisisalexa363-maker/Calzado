import crypto from "node:crypto";
import { ACCESS_KEYS, DEFAULT_PROFILES, effectiveAccess, routePermissions } from "../src/lib/accessPolicy.js";

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `scrypt:${salt}:${crypto.scryptSync(String(password), salt, 64).toString("hex")}`;
}
export function verifyPassword(password, stored) {
  if (!stored || !password) return false;
  if (!String(stored).startsWith("scrypt:")) return String(password) === String(stored);
  const [, salt, hash] = stored.split(":");
  if (!salt || !/^[0-9a-f]{128}$/.test(hash || "")) return false;
  return crypto.timingSafeEqual(crypto.scryptSync(String(password), salt, 64), Buffer.from(hash, "hex"));
}
export async function readAccess(db, user) {
  const [profiles, assignment] = await Promise.all([
    db.from("perfiles_acceso").select("id,name,permissions"),
    db.from("usuarios_acceso").select("profile_id,overrides").eq("user_id", user.id).maybeSingle()
  ]);
  if (profiles.error) throw profiles.error;
  if (assignment.error) throw assignment.error;
  return effectiveAccess(user.rol, assignment.data, profiles.data.filter((profile) => DEFAULT_PROFILES.some((item) => item.id === profile.id)));
}
export function allowedRoute(access, path, method, query) {
  if (access.systems) return true;
  const permissions = routePermissions(path, method, query);
  return permissions !== null && (!permissions.length || permissions.some((key) => access.permissions.includes(key)));
}
function validPermissions(values) {
  if (!Array.isArray(values) || values.some((key) => !ACCESS_KEYS.includes(key))) throw new Error("Permisos inválidos.");
  return [...new Set(values)];
}
export async function handleAccessApi(db, session, method, path, body = {}) {
  if (!session.access.systems) return { status: 403, body: { error: "Solo Sistemas puede configurar permisos." } };
  if (method === "GET" && path === "/api/access") {
    const [profiles, assignments, users] = await Promise.all([
      db.from("perfiles_acceso").select("id,name,permissions").order("name"),
      db.from("usuarios_acceso").select("user_id,profile_id,overrides"),
      db.from("usuarios").select("id,nombre,email,rol,activo").neq("tipo", "Apoyo").order("nombre")
    ]);
    for (const result of [profiles, assignments, users]) if (result.error) throw result.error;
    const systemsIds = new Set(assignments.data.filter((row) => row.profile_id === "sistemas").map((row) => row.user_id));
    return { status: 200, body: { profiles: profiles.data.filter((profile) => DEFAULT_PROFILES.some((item) => item.id === profile.id)), assignments: assignments.data.filter((row) => !systemsIds.has(row.user_id)), users: users.data.filter((row) => !systemsIds.has(row.id)) } };
  }
  if (method !== "PUT") return { status: 405, body: { error: "Método no permitido." } };
  const profileMatch = path.match(/^\/api\/access\/profiles\/([^/]+)$/);
  if (profileMatch) {
    const id = profileMatch[1];
    if (id === "sistemas" || !DEFAULT_PROFILES.some((item) => item.id === id)) throw new Error("Perfil no editable.");
    const result = await db.from("perfiles_acceso").update({ permissions: validPermissions(body.permissions) }).eq("id", id).select("id").single();
    if (result.error) throw result.error;
    return { status: 200, body: { saved: true } };
  }
  const userMatch = path.match(/^\/api\/access\/users\/(\d+)$/);
  if (userMatch) {
    const id = Number(userMatch[1]);
    const existing = await db.from("usuarios_acceso").select("profile_id").eq("user_id", id).maybeSingle();
    if (existing.error) throw existing.error;
    if (existing.data?.profile_id === "sistemas" || id === Number(session.id)) throw new Error("La cuenta Sistemas está protegida.");
    if (body.profile_id && (body.profile_id === "sistemas" || !DEFAULT_PROFILES.some((p) => p.id === body.profile_id))) throw new Error("Perfil inválido.");
    if (!body.overrides || Array.isArray(body.overrides) || typeof body.overrides !== "object" || Object.entries(body.overrides).some(([key, value]) => !ACCESS_KEYS.includes(key) || typeof value !== "boolean")) throw new Error("Excepciones inválidas.");
    const result = await db.from("usuarios_acceso").upsert({ user_id: id, profile_id: body.profile_id || null, overrides: body.overrides, updated_at: new Date().toISOString() });
    if (result.error) throw result.error;
    return { status: 200, body: { saved: true } };
  }
  return { status: 404, body: { error: "Configuración no encontrada." } };
}
