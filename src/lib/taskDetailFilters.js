const TEXT_COLUMNS = new Set([
  "date", "hora", "worker", "task", "shift", "unit", "guideNumber",
  "lote", "brand", "observation", "source", "createdAt"
]);

function searchText(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es").replace(/\s+/g, " ").trim();
}

// Combine columns with AND; compare quantities before locale formatting.
export function filterTaskDetailRows(rows, filters) {
  return rows.filter((row) => Object.entries(filters).every(([key, value]) => {
    if (value === "" || value == null) return true;
    if (key === "quantityMin" || key === "quantityMax") {
      const limit = Number(value);
      if (!Number.isFinite(limit)) return false;
      return key === "quantityMin" ? row.quantityValue >= limit : row.quantityValue <= limit;
    }
    return !TEXT_COLUMNS.has(key) || searchText(row[key]).includes(searchText(value));
  }));
}
