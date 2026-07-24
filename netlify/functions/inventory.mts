import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

type InventoryItem = {
  item_id: string;
  item_name: string;
  category: string;
  current_quantity: number;
  reorder_threshold: number;
  target_stock: number;
};

type EnhancedInventoryItem = InventoryItem & {
  priority: "CRITICAL" | "LOW" | "OK";
  suggested_reorder_qty: number;
  status_note: string;
};

type InventoryAnomaly = {
  line: number;
  error: string;
  row?: Record<string, string>;
};

function parseCsvLine(line: string) {
  const values: string[] = [];
  let current = "";
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];

    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      values.push(current.trim());
      current = "";
    } else {
      current += character;
    }
  }

  values.push(current.trim());
  return values;
}

function normalizeHeader(header: string) {
  return header.trim().toLowerCase().replace(/[ -]+/g, "_");
}

function firstValue(row: Record<string, string>, candidates: string[]) {
  for (const candidate of candidates) {
    const value = row[candidate];
    if (value !== undefined && value !== "") return value;
  }

  return undefined;
}

function parseInventory(csv: string) {
  const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  const items: InventoryItem[] = [];
  const anomalies: InventoryAnomaly[] = [];

  if (lines.length === 0) {
    return { items, anomalies: [{ line: 1, error: "Empty file or missing headers" }] };
  }

  const headers = parseCsvLine(lines[0]).map(normalizeHeader);

  lines.slice(1).forEach((line, rowIndex) => {
    const values = parseCsvLine(line);
    const row = Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""]));
    const lineNumber = rowIndex + 2;

    const itemName = firstValue(row, ["item_name", "name", "item", "product_name"]);
    const itemId = firstValue(row, ["item_id", "sku", "id", "product_id"]) || `ITEM-${lineNumber}`;
    const category = firstValue(row, ["category", "department", "type"]) || "General";
    const quantityValue = firstValue(row, ["current_quantity", "quantity", "qty", "stock"]);
    const thresholdValue = firstValue(row, ["reorder_threshold", "threshold", "min_qty", "minimum_stock"]);
    const targetValue = firstValue(row, ["target_stock", "target", "desired_stock", "max_stock"]);

    if (!itemName) {
      anomalies.push({ line: lineNumber, error: "Missing item name", row });
      return;
    }

    const currentQuantity = Number(quantityValue);
    const reorderThreshold = Number(thresholdValue);

    if (quantityValue === undefined || !Number.isFinite(currentQuantity)) {
      anomalies.push({ line: lineNumber, error: `Invalid current quantity: ${quantityValue || "missing"}`, row });
      return;
    }

    if (thresholdValue === undefined || !Number.isFinite(reorderThreshold) || reorderThreshold < 0) {
      anomalies.push({ line: lineNumber, error: `Invalid reorder threshold: ${thresholdValue || "missing"}`, row });
      return;
    }

    const parsedTarget = targetValue === undefined ? reorderThreshold * 2 : Number(targetValue);

    if (!Number.isFinite(parsedTarget) || parsedTarget < 0) {
      anomalies.push({ line: lineNumber, error: `Invalid target stock: ${targetValue}`, row });
      return;
    }

    items.push({
      item_id: itemId,
      item_name: itemName,
      category,
      current_quantity: currentQuantity,
      reorder_threshold: reorderThreshold,
      target_stock: parsedTarget,
    });
  });

  return { items, anomalies };
}

function evaluateItem(item: InventoryItem): EnhancedInventoryItem {
  const isCritical = item.current_quantity <= 0 || item.current_quantity <= item.reorder_threshold * 0.25;
  const isLow = !isCritical && item.current_quantity <= item.reorder_threshold;
  const priority = isCritical ? "CRITICAL" : isLow ? "LOW" : "OK";
  const suggestedReorder = priority === "OK" ? 0 : Math.max(0, item.target_stock - item.current_quantity);

  let statusNote = "Healthy stock level";
  if (item.current_quantity < 0) statusNote = `⚠️ Stock negative (${item.current_quantity}). Discrepancy or damaged units.`;
  else if (item.current_quantity === 0) statusNote = "🚨 OUT OF STOCK!";
  else if (priority === "CRITICAL") statusNote = "🔥 Severe low stock (<25% threshold).";
  else if (priority === "LOW") statusNote = "⚡ Below threshold.";

  return {
    ...item,
    priority,
    suggested_reorder_qty: suggestedReorder,
    status_note: statusNote,
  };
}

export default async function handler(request: Request) {
  if (request.method !== "GET") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: { Allow: "GET" } });
  }

  try {
    const csv = await readFile(resolve("inventory_data.csv"), "utf8");
    const { items, anomalies } = parseInventory(csv);
    const enhancedItems = items.map(evaluateItem);
    const flaggedItems = enhancedItems.filter((item) => item.priority !== "OK");

    return Response.json({
      total_scanned: items.length + anomalies.length,
      items: enhancedItems,
      flagged: flaggedItems,
      anomalies,
    });
  } catch (error) {
    console.error("Unable to load inventory data", error);
    return Response.json({ error: "Unable to load inventory data" }, { status: 500 });
  }
}

export const config = {
  path: "/api/inventory",
};
