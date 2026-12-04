import test from "node:test";
import assert from "node:assert/strict";
import { notifySessionExpired, SESSION_EXPIRED_EVENT } from "../src/lib/sessionExpiry.js";

test("401 en cualquier sección notifica la caducidad global", () => {
  const target = new EventTarget();
  let notifications = 0;
  target.addEventListener(SESSION_EXPIRED_EVENT, () => notifications++);
  for (const path of ["/api/access", "/api/dashboard", "/api/group-leader/records", "/api/activity-logs"]) {
    assert.equal(notifySessionExpired(401, path, target), true);
  }
  assert.equal(notifications, 4);
});

test("credenciales incorrectas, permisos y errores de red no caducan la sesión", () => {
  const target = new EventTarget();
  let notifications = 0;
  target.addEventListener(SESSION_EXPIRED_EVENT, () => notifications++);
  for (const [status, path] of [[401, "/api/login"], [401, "/api/login/"], [403, "/api/access"], [500, "/api/access"], [200, "/api/access"]]) {
    assert.equal(notifySessionExpired(status, path, target), false);
  }
  assert.equal(notifications, 0);
});
