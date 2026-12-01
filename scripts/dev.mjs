import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const children = [];
let closing = false;

function portIsOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    socket.setTimeout(500);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => resolve(false));
  });
}

function startNode(args, label, env = process.env) {
  const child = spawn(process.execPath, args, { cwd: root, stdio: "inherit", env });
  children.push(child);
  child.once("exit", (code) => {
    if (!closing && code) {
      console.error(`${label} termino con codigo ${code}.`);
      shutdown(code);
    }
  });
  return child;
}

function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  children.forEach((child) => {
    if (!child.killed) child.kill();
  });
  setTimeout(() => process.exit(code), 100);
}

// An occupied port may belong to a different application. Select a free port
// and pass the same address to the API and the Vite proxy.
let apiPort = 5180;
while (await portIsOpen(apiPort)) {
  apiPort += 1;
  if (apiPort > 5280) throw new Error("No hay un puerto disponible para la API.");
}
const devEnv = { ...process.env, API_PORT: String(apiPort), FORMULARIO_API_URL: `http://127.0.0.1:${apiPort}` };
startNode(["--watch", "server.mjs"], "Backend", devEnv);
startNode(["node_modules/vite/bin/vite.js", "--host", "127.0.0.1"], "Vite", devEnv);

process.once("SIGINT", () => shutdown(0));
process.once("SIGTERM", () => shutdown(0));
