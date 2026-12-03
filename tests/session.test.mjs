import test from "node:test";
import assert from "node:assert/strict";
import { createSessionMonitor } from "../src/lib/sessionMonitor.js";
import { acceptApiLogin, apiSessionToken, clearApiSession } from "../src/lib/apiSession.js";

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function harness(loadUser) {
  const events = [];
  const monitor = createSessionMonitor({
    loadUser,
    onUser: (user) => events.push(["user", user]),
    onError: (error) => events.push(["temporary", error]),
    onInvalid: (error) => events.push(["invalid", error])
  });
  return { monitor, events };
}

test("polling and focus share one pending session check", async () => {
  const request = deferred();
  let calls = 0;
  const { monitor, events } = harness(() => { calls++; return request.promise; });
  const first = monitor.refresh();
  const second = monitor.refresh();
  assert.equal(first, second);
  request.resolve({ id: 1 });
  await first;
  assert.equal(calls, 1);
  assert.deepEqual(events, [["user", { id: 1 }]]);
});

test("network and server failures do not invalidate an already validated session", async () => {
  let failure = null;
  const { monitor, events } = harness(async () => {
    if (failure) throw failure;
    return { id: 1 };
  });
  await monitor.refresh();
  failure = new TypeError("Failed to fetch");
  await monitor.refresh();
  failure = Object.assign(new Error("Backend unavailable"), { status: 503 });
  await monitor.refresh();
  failure = null;
  await monitor.refresh();
  assert.deepEqual(events.map(([kind]) => kind), ["user", "temporary", "temporary", "user"]);
});

test("an initial outage can be retried without accepting a cached user", async () => {
  let fail = true;
  const { monitor, events } = harness(async () => {
    if (fail) throw new TypeError("offline");
    return { id: 2 };
  });
  await monitor.refresh();
  assert.equal(events[0][0], "temporary");
  fail = false;
  await monitor.refresh();
  assert.deepEqual(events[1], ["user", { id: 2 }]);
});

test("a 401 ends monitoring and requests login exactly once", async () => {
  const error = Object.assign(new Error("Inicia sesión nuevamente."), { status: 401 });
  const { monitor, events } = harness(async () => { throw error; });
  await monitor.refresh();
  await monitor.refresh();
  assert.deepEqual(events, [["invalid", error]]);
});

for (const failure of [false, true]) {
  test(`a late ${failure ? "failure" : "success"} after logout/unmount is ignored`, async () => {
    const request = deferred();
    const { monitor, events } = harness(() => request.promise);
    const pending = monitor.refresh();
    monitor.stop();
    if (failure) request.reject(Object.assign(new Error("expired"), { status: 401 }));
    else request.resolve({ id: 1 });
    await pending;
    assert.deepEqual(events, []);
  });
}

test("login requires a server token and works when browser storage cannot be written", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const data = new Map();
  let blocked = false;
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key) => data.get(key) ?? null,
    setItem(key, value) {
      if (blocked) throw new Error("storage blocked");
      data.set(key, value);
    },
    removeItem(key) { data.delete(key); }
  } });
  try {
    clearApiSession();
    assert.equal(acceptApiLogin(null), null);
    assert.throws(() => acceptApiLogin({ user: { id: 1 } }), /sesión válida/);
    assert.equal(apiSessionToken(), "");
    assert.deepEqual(acceptApiLogin({ user: { id: 1 }, sessionToken: "signed-token" }), { id: 1 });
    assert.equal(apiSessionToken(), "signed-token");
    // A logout in another tab must not revive the in-memory copy.
    data.clear();
    assert.equal(apiSessionToken(), "");
    blocked = true;
    acceptApiLogin({ user: { id: 1 }, sessionToken: "memory-token" });
    assert.equal(apiSessionToken(), "memory-token");
    clearApiSession();
    assert.equal(apiSessionToken(), "");
  } finally {
    clearApiSession();
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  }
});
