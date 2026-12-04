export const SESSION_EXPIRED_EVENT = "formulario:session-expired";

export function notifySessionExpired(status, path, target = globalThis.window) {
  if (Number(status) !== 401 || path.replace(/\/$/, "") === "/api/login") return false;
  target?.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  return true;
}
