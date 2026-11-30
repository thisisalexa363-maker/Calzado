import test from "node:test";
import assert from "node:assert/strict";
import { filterTaskDetailRows } from "../src/lib/taskDetailFilters.js";

const rows = [
  { id: 1, date: "26/11/2026", worker: "José Pérez", task: "Picking", quantity: "1,500", quantityValue: 1500, guideNumber: "00123", observation: "—" },
  { id: 2, date: "25/11/2026", worker: "José Pérez", task: "Etiquetado", quantity: "50", quantityValue: 50, guideNumber: "00456", observation: "Revisión de guía" },
  { id: 3, date: "26/11/2026", worker: "Ana", task: "Picking", quantity: "0", quantityValue: 0, guideNumber: "—", observation: "—" }
];

test("combina columnas, sin distinguir mayúsculas ni tildes", () => {
  assert.deepEqual(filterTaskDetailRows(rows, { worker: " JOSE ", task: "PICK", date: "26/11" }).map((r) => r.id), [1]);
});
test("cantidad usa valores numéricos y límites inclusivos, incluido cero", () => {
  assert.deepEqual(filterTaskDetailRows(rows, { quantityMin: "50", quantityMax: "1500" }).map((r) => r.id), [1, 2]);
  assert.deepEqual(filterTaskDetailRows(rows, { quantityMax: "0" }).map((r) => r.id), [3]);
});
test("conserva ceros en identificadores y permite buscar observaciones", () => {
  assert.deepEqual(filterTaskDetailRows(rows, { guideNumber: "00123" }).map((r) => r.id), [1]);
  assert.deepEqual(filterTaskDetailRows(rows, { observation: "revision" }).map((r) => r.id), [2]);
});
test("limpiar recupera filas; sin coincidencias y rangos invertidos dan lista vacía", () => {
  assert.deepEqual(filterTaskDetailRows(rows, {}), rows);
  assert.deepEqual(filterTaskDetailRows(rows, { worker: "inexistente" }), []);
  assert.deepEqual(filterTaskDetailRows(rows, { quantityMin: "100", quantityMax: "50" }), []);
});
