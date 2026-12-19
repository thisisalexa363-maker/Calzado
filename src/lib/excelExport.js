function excelSheetName(value, fallback = "Datos") {
  return String(value || fallback).replace(/[\\/*?:[\]]/g, " ").trim().slice(0, 31) || fallback;
}

function excelTableName(value, index) {
  const normalized = String(value || `Tabla${index + 1}`).replace(/[^a-zA-Z0-9_]/g, "");
  return `Tabla_${normalized || index + 1}_${index + 1}`;
}

function excelCellValue(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "boolean" || value instanceof Date) return value;
  return String(value);
}

export async function buildExcelWorkbook(datasets) {
  const excelModule = await import("exceljs");
  const ExcelJS = excelModule.default || excelModule;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Sistema de Formularios";
  workbook.created = new Date();
  workbook.modified = new Date();

  datasets.forEach((dataset, datasetIndex) => {
    const isUsers = (dataset.key || "").toLowerCase() === "usuarios" || (dataset.sheetName || dataset.label) === "Usuarios";
    const headerRow = isUsers ? 5 : 1;
    const sheet = workbook.addWorksheet(excelSheetName(dataset.sheetName || dataset.label, `Hoja ${datasetIndex + 1}`), {
      views: [{ state: "frozen", ySplit: headerRow, xSplit: isUsers ? 3 : 0, showGridLines: !isUsers }],
      properties: { defaultRowHeight: 21 }
    });
    const columns = dataset.columns || [];
    const rows = dataset.rows || [];
    const dateColumns = new Set([
      ...(dataset.dateColumns || []),
      ...columns.filter((column) => /fecha|marcado en|retirado en/i.test(column))
    ]);
    const dateTimeColumns = new Set();
    const tableRows = rows.map((row) => columns.map((column) => {
      const value = row[column];
      if (dateColumns.has(column) && value) {
        if (value instanceof Date) return value;
        const text = String(value).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return new Date(`${text}T00:00:00.000Z`);
        const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?)?)?$/i.exec(text);
        if (local) {
          const [, day, month, year, hour, minute, second, period] = local;
          let hours = Number(hour || 0);
          if (period) hours = hours % 12 + (/^p/i.test(period) ? 12 : 0);
          if (hour !== undefined) dateTimeColumns.add(column);
          return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), hours, Number(minute || 0), Number(second || 0)));
        }
        if (/^\d{4}-\d{2}-\d{2}[T ]/.test(text)) {
          const instant = new Date(text.replace(" ", "T"));
          if (!Number.isNaN(instant.getTime())) {
            const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(instant);
            const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
            dateTimeColumns.add(column);
            return new Date(Date.UTC(Number(fields.year), Number(fields.month) - 1, Number(fields.day), Number(fields.hour), Number(fields.minute), Number(fields.second)));
          }
        }
      }
      return excelCellValue(value);
    }));

    if (isUsers) {
      sheet.mergeCells(1, 1, 1, 8);
      const title = sheet.getCell("A1");
      title.value = "DIRECTORIO DE USUARIOS";
      title.font = { name: "Calibri", size: 20, bold: true, color: { argb: "FFFFFFFF" } };
      title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF134E4A" } };
      title.alignment = { vertical: "middle" };
      sheet.getRow(1).height = 40;
      sheet.mergeCells(2, 1, 2, 8);
      const active = rows.filter((row) => row.Estado === "Activo").length;
      sheet.getCell("A2").value = `Total: ${rows.length}   |   Activos: ${active}   |   Inactivos: ${rows.length - active}`;
      sheet.getCell("A2").font = { name: "Calibri", size: 12, bold: true, color: { argb: "FF134E4A" } };
      sheet.getRow(2).height = 26;
      sheet.mergeCells(3, 1, 3, 8);
      sheet.getCell("A3").value = "Ficha completa · Los campos vacíos no tienen información registrada · Fechas y horas: Lima";
      sheet.getCell("A3").font = { name: "Calibri", size: 10, color: { argb: "FF64748B" } };
      sheet.getRow(3).height = 24;
      sheet.getRow(4).height = 8;
    }
    sheet.addTable({
      name: excelTableName(dataset.key || dataset.label, datasetIndex),
      ref: `A${headerRow}`,
      headerRow: true,
      totalsRow: false,
      style: { theme: "TableStyleMedium2", showRowStripes: true, showColumnStripes: false },
      columns: columns.map((column) => ({ name: column, filterButton: true })),
      rows: tableRows
    });

    const header = sheet.getRow(headerRow);
    header.height = 30;
    header.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      cell.border = {
        top: { style: "thin", color: { argb: "FF0B5F59" } },
        bottom: { style: "medium", color: { argb: "FF0B5F59" } },
        left: { style: "thin", color: { argb: "FF9CCBC5" } },
        right: { style: "thin", color: { argb: "FF9CCBC5" } }
      };
    });

    columns.forEach((column, columnIndex) => {
      const longest = rows.reduce((max, row) => Math.max(max, String(row[column] ?? "").length), String(column).length);
      const worksheetColumn = sheet.getColumn(columnIndex + 1);
      worksheetColumn.width = Math.min(42, Math.max(12, longest + 2));
      if (isUsers && column === "Nombre") worksheetColumn.width = 26;
      if (isUsers && column === "Nombres y apellidos") worksheetColumn.width = 34;
      if (dateColumns.has(column)) worksheetColumn.numFmt = dateTimeColumns.has(column) ? "dd/mm/yyyy hh:mm" : "dd/mm/yyyy";
      worksheetColumn.alignment = { vertical: "middle", horizontal: "center", wrapText: isUsers || longest > 34 };
    });

    sheet.eachRow((row, rowNumber) => {
      if (rowNumber > headerRow) {
        row.height = isUsers ? 34 : 22;
        if (isUsers) row.eachCell((cell, columnNumber) => {
          const text = String(cell.value ?? "");
          const width = Math.max(8, sheet.getColumn(columnNumber).width - 2);
          const lines = text.split(/\r?\n/).reduce((count, line) => count + Math.max(1, Math.ceil(line.length / width)), 0);
          row.height = Math.min(240, Math.max(row.height, lines * 16 + 8));
          cell.font = { name: "Calibri", size: 11, color: { argb: "FF1E293B" } };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: rowNumber % 2 ? "FFF0FDFA" : "FFFFFFFF" } };
        });
      }
    });
    // The native table owns the filter. A worksheet filter on the same range
    // causes desktop Excel to repair the workbook.
    if (isUsers) {
      const salaryIndex = columns.indexOf("Sueldo (S/)") + 1;
      if (salaryIndex) sheet.getColumn(salaryIndex).numFmt = '"S/" #,##0.00';
      for (const label of ["DNI", "Teléfono", "Teléfono de emergencia"]) {
        const index = columns.indexOf(label) + 1;
        if (index) sheet.getColumn(index).numFmt = "@";
      }
      const stateIndex = columns.indexOf("Estado") + 1;
      if (stateIndex && rows.length) {
        const letter = sheet.getColumn(stateIndex).letter;
        sheet.addConditionalFormatting({ ref: `${letter}${headerRow + 1}:${letter}${headerRow + rows.length}`, rules: [
          { type: "cellIs", operator: "equal", formulae: ['"Activo"'], style: { font: { bold: true, color: { argb: "FF166534" } }, fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFDCFCE7" } } } },
          { type: "cellIs", operator: "equal", formulae: ['"Inactivo"'], style: { font: { bold: true, color: { argb: "FF991B1B" } }, fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFFEE2E2" } } } }
        ] });
      }
      sheet.pageSetup.printTitlesRow = `1:${headerRow}`;
    }
    sheet.pageSetup = { ...sheet.pageSetup,
      orientation: columns.length > 7 ? "landscape" : "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.3, right: 0.3, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
    };
  });

  return workbook;
}
