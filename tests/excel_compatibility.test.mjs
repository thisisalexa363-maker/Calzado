import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { buildExcelWorkbook } from '../src/lib/excelExport.js';

test('Los filtros pertenecen solo a la tabla, sin duplicarlos en la hoja de Excel', async () => {
  const book = await buildExcelWorkbook([
    { label: 'Usuarios', columns: ['Nombre', 'Estado'], rows: [{ Nombre: 'Prueba', Estado: 'Activo' }] },
    { label: 'Asistencias', columns: ['Fecha'], rows: [{ Fecha: '2026-12-04' }] }
  ]);
  const zip = await JSZip.loadAsync(await book.xlsx.writeBuffer());
  for (const index of [1, 2]) {
    const sheet = await zip.file(`xl/worksheets/sheet${index}.xml`).async('string');
    const table = await zip.file(`xl/tables/table${index}.xml`).async('string');
    assert.ok(!sheet.includes('<autoFilter'), 'Excel no debe recibir filtros superpuestos');
    assert.ok(table.includes('<autoFilter'), 'El filtro nativo de la tabla debe mantenerse');
  }
});
