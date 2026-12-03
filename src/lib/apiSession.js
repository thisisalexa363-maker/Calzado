const API_SESSION_KEY = "formulario_api_session_v2";
let memoryToken = "";
let memoryOnly = false;

export function apiSessionToken() {
  if (memoryOnly) return memoryToken;
  try {
    return localStorage.getItem(API_SESSION_KEY) || "";
  } catch {
    return memoryToken;
  }
}

export function storeApiSession(token) {
  memoryToken = token || "";
  try {
    if (memoryToken) localStorage.setItem(API_SESSION_KEY, memoryToken);
    else localStorage.removeItem(API_SESSION_KEY);
    memoryOnly = false;
  } catch {
    memoryOnly = true;
    // Keep the current login usable when browser storage is unavailable.
  }
}

export function acceptApiLogin(payload) {
  if (!payload?.user) return null;
  if (!payload.sessionToken) {
    throw new Error("El servidor no creó una sesión válida. Intenta ingresar nuevamente.");
  }
  storeApiSession(payload.sessionToken);
  return payload.user;
}

export function clearApiSession() {
  storeApiSession("");
}
