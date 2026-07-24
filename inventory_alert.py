#!/usr/bin/env python3
"""
Inventory Reorder Alert & Automated Restock Reporting System

Description:
    Reads stock inventory from a CSV file, parses rows into structured dictionaries,
    evaluates current stock against reorder thresholds, classifies low-stock items by priority,
    computes reorder quantities, logs data anomalies, prints a console summary, generates a
    simulated email alert, and exports a restock CSV report.

Author: Antigravity AI Pair Programmer
Date: 2026-07-24
"""

import csv
import sys
import argparse
from datetime import datetime
from typing import List, Dict, Tuple, Any, Optional

# Ensure safe UTF-8 printing on Windows terminals with fallback for charmap encoding errors
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
if hasattr(sys.stderr, "reconfigure"):
    try:
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass


def normalize_header(header: str) -> str:
    """Normalize CSV header strings for flexible column matching."""
    return header.strip().lower().replace(" ", "_").replace("-", "_")


def find_column_key(row: Dict[str, Any], candidates: List[str]) -> Optional[str]:
    """Find matching column key in row dict from candidate names."""
    normalized_row = {normalize_header(k): k for k in row.keys()}
    for candidate in candidates:
        norm_cand = normalize_header(candidate)
        if norm_cand in normalized_row:
            return normalized_row[norm_cand]
    return None


def parse_inventory_csv(file_path: str) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """
    Reads inventory CSV and returns a tuple:
    - List of valid item dictionaries
    - List of anomaly/error dictionaries for malformed rows
    """
    valid_items = []
    anomalies = []

    try:
        with open(file_path, mode="r", encoding="utf-8-sig") as csvfile:
            reader = csv.DictReader(csvfile)
            if not reader.fieldnames:
                print(f"❌ Error: CSV file '{file_path}' is empty or missing headers.", file=sys.stderr)
                return [], [{"line": 1, "error": "Empty file or missing headers"}]

            for line_no, raw_row in enumerate(reader, start=2):
                # Check for completely empty row
                if not any(v.strip() for v in raw_row.values() if isinstance(v, str)):
                    continue

                # Column resolution
                item_name_key = find_column_key(raw_row, ["item_name", "name", "item", "product_name"])
                qty_key = find_column_key(raw_row, ["current_quantity", "quantity", "qty", "stock_level", "stock"])
                thresh_key = find_column_key(raw_row, ["reorder_threshold", "threshold", "min_qty", "reorder_point"])
                target_key = find_column_key(raw_row, ["target_stock", "target_quantity", "max_stock", "capacity"])
                id_key = find_column_key(raw_row, ["item_id", "sku", "id", "product_id"])
                category_key = find_column_key(raw_row, ["category", "dept", "department"])

                # Validate essential fields
                item_name = raw_row.get(item_name_key, "").strip() if item_name_key else ""
                if not item_name:
                    anomalies.append({
                        "line": line_no,
                        "raw_row": raw_row,
                        "reason": "Missing item name"
                    })
                    continue

                raw_qty = raw_row.get(qty_key, "").strip() if qty_key else ""
                raw_thresh = raw_row.get(thresh_key, "").strip() if thresh_key else ""

                try:
                    current_quantity = float(raw_qty) if raw_qty != "" else None
                except ValueError:
                    current_quantity = None

                try:
                    reorder_threshold = float(raw_thresh) if raw_thresh != "" else None
                except ValueError:
                    reorder_threshold = None

                if current_quantity is None or reorder_threshold is None:
                    anomalies.append({
                        "line": line_no,
                        "item_name": item_name,
                        "raw_row": raw_row,
                        "reason": f"Non-numeric or missing quantity/threshold (Qty: '{raw_qty}', Threshold: '{raw_thresh}')"
                    })
                    continue

                # Target stock handling (optional column fallback: default to 2x threshold if omitted)
                raw_target = raw_row.get(target_key, "").strip() if target_key else ""
                try:
                    target_stock = float(raw_target) if raw_target != "" else round(reorder_threshold * 2.0, 2)
                except ValueError:
                    target_stock = round(reorder_threshold * 2.0, 2)

                item_dict = {
                    "item_id": raw_row.get(id_key, f"SKU-{line_no:04d}").strip() if id_key else f"SKU-{line_no:04d}",
                    "item_name": item_name,
                    "category": raw_row.get(category_key, "General").strip() if category_key else "General",
                    "current_quantity": current_quantity,
                    "reorder_threshold": reorder_threshold,
                    "target_stock": max(target_stock, reorder_threshold),
                }
                valid_items.append(item_dict)

    except FileNotFoundError:
        print(f"❌ Error: File not found at path '{file_path}'.", file=sys.stderr)
        sys.exit(1)
    except Exception as e:
        print(f"❌ Unexpected error reading CSV file: {e}", file=sys.stderr)
        sys.exit(1)

    return valid_items, anomalies


def evaluate_stock_levels(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Evaluates each item against its threshold and classifies restock requirements:
    - CRITICAL: stock <= 25% of threshold, or stock <= 0
    - LOW: stock <= threshold (and > 25% threshold)
    - OK: stock > threshold
    """
    flagged_items = []

    for item in items:
        qty = item["current_quantity"]
        threshold = item["reorder_threshold"]
        target = item["target_stock"]

        # Classification logic
        if qty <= 0 or qty <= (0.25 * threshold):
            priority = "CRITICAL"
            needs_restock = True
        elif qty <= threshold:
            priority = "LOW"
            needs_restock = True
        else:
            priority = "OK"
            needs_restock = False

        if needs_restock:
            # Reorder calculation: replenish to reach target stock
            # If current quantity is negative, we need to order target - qty (which adds abs(qty) to cover deficit)
            suggested_reorder_qty = max(0.0, target - qty)

            status_note = ""
            if qty < 0:
                status_note = f"⚠️ Stock negative ({int(qty)}). Discrepancy or damaged units."
            elif qty == 0:
                status_note = "🚨 OUT OF STOCK!"
            elif priority == "CRITICAL":
                status_note = f"🔥 Severe low stock (<25% threshold)."
            else:
                status_note = "⚡ Below threshold."

            flagged_item = {
                "item_id": item["item_id"],
                "item_name": item["item_name"],
                "category": item["category"],
                "current_quantity": int(qty) if qty.is_integer() else qty,
                "reorder_threshold": int(threshold) if threshold.is_integer() else threshold,
                "target_stock": int(target) if target.is_integer() else target,
                "priority": priority,
                "suggested_reorder_qty": int(suggested_reorder_qty) if suggested_reorder_qty.is_integer() else suggested_reorder_qty,
                "status_note": status_note
            }
            flagged_items.append(flagged_item)

    return flagged_items


def format_console_report(flagged_items: List[Dict[str, Any]], total_items_scanned: int, anomalies: List[Dict[str, Any]]) -> str:
    """Format human-readable summary for console output."""
    lines = []
    lines.append("=" * 80)
    lines.append(" 📦 DAILY WAREHOUSE INVENTORY RESTOCK REPORT")
    lines.append(f" Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    lines.append("=" * 80)
    lines.append(f" Total Items Scanned : {total_items_scanned}")
    lines.append(f" Flagged for Restock : {len(flagged_items)}")
    lines.append(f" Anomaly/Error Rows  : {len(anomalies)}")
    lines.append("-" * 80)

    if not flagged_items:
        lines.append("  ✅ All items are healthy! No restocking required today.")
    else:
        header_fmt = "{:<10} {:<28} {:<10} {:<10} {:<10} {:<10} {:<12}"
        row_fmt    = "{:<10} {:<28} {:<10} {:<10} {:<10} {:<10} {:<12}"
        lines.append(header_fmt.format("SKU", "ITEM NAME", "QTY", "THRESH", "TARGET", "REORDER", "PRIORITY"))
        lines.append("-" * 80)

        for item in flagged_items:
            priority_str = f"🔴 {item['priority']}" if item['priority'] == "CRITICAL" else f"🟡 {item['priority']}"
            lines.append(row_fmt.format(
                str(item['item_id']),
                item['item_name'][:27],
                str(item['current_quantity']),
                str(item['reorder_threshold']),
                str(item['target_stock']),
                str(item['suggested_reorder_qty']),
                priority_str
            ))

    if anomalies:
        lines.append("\n" + "⚠️ " + "-" * 78)
        lines.append(" DATA ANOMALIES DETECTED (Skipped Rows):")
        for a in anomalies:
            lines.append(f"  • Line {a.get('line', '?')}: {a.get('reason', 'Unknown error')}")

    lines.append("=" * 80)
    return "\n".join(lines)


def generate_email_alert(flagged_items: List[Dict[str, Any]], total_scanned: int, anomalies_count: int) -> str:
    """Generate a simulated email body (Subject + Message Header + Body) for restock alert."""
    critical_count = sum(1 for i in flagged_items if i['priority'] == 'CRITICAL')
    low_count = sum(1 for i in flagged_items if i['priority'] == 'LOW')

    subject_urgency = "🚨 URGENT" if critical_count > 0 else "⚠️ NOTICE"
    subject = f"{subject_urgency}: Inventory Restock Needed - {datetime.now().strftime('%b %d, %Y')} ({critical_count} Critical, {low_count} Low)"

    email_lines = [
        "================================================================================",
        "📧 SIMULATED EMAIL ALERT",
        "================================================================================",
        f"To: warehouse-purchasing@company.com",
        f"From: inventory-bot@company.com",
        f"Date: {datetime.now().strftime('%a, %d %b %Y %H:%M:%S')}",
        f"Subject: {subject}",
        "--------------------------------------------------------------------------------",
        "Hi Purchasing Team,\n",
        f"The automated morning stock scan completed. Out of {total_scanned} inventory items,",
        f"we found {len(flagged_items)} items requiring replenishment ({critical_count} Critical, {low_count} Low).\n",
        "ITEMS REQUIRING IMMEDIATE ACTION:",
    ]

    for idx, item in enumerate(flagged_items, start=1):
        icon = "🔴" if item['priority'] == "CRITICAL" else "🟡"
        email_lines.append(
            f" {idx:2d}. {icon} [{item['priority']}] {item['item_name']} (SKU: {item['item_id']})"
        )
        email_lines.append(
            f"     • Current Stock: {item['current_quantity']} | Threshold: {item['reorder_threshold']} | Target Stock: {item['target_stock']}"
        )
        email_lines.append(
            f"     👉 SUGGESTED REORDER QUANTITY: {item['suggested_reorder_qty']} units"
        )
        if item.get('status_note'):
            email_lines.append(f"     • Note: {item['status_note']}")
        email_lines.append("")

    if anomalies_count > 0:
        email_lines.append(f"⚠️ Note: {anomalies_count} rows contained data errors and were excluded. Please review logs.\n")

    email_lines.append("Please approve purchase orders at your earliest convenience to avoid stockouts.")
    email_lines.append("\nBest regards,")
    email_lines.append("Automated Inventory Manager")
    email_lines.append("================================================================================")

    return "\n".join(email_lines)


def generate_purchase_orders(flagged_items: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Groups flagged items by department/category into automated Purchase Orders (POs).
    """
    pos_by_category = {}
    date_str = datetime.now().strftime("%Y%m%d")

    for item in flagged_items:
        cat = item.get("category", "General")
        if cat not in pos_by_category:
            po_id = f"PO-{cat.upper()[:4]}-{date_str}"
            pos_by_category[cat] = {
                "po_number": po_id,
                "vendor_category": cat,
                "created_at": datetime.now().isoformat(),
                "status": "DRAFT_PENDING_APPROVAL",
                "items": [],
                "total_units_requested": 0
            }

        pos_by_category[cat]["items"].append({
            "sku": item["item_id"],
            "item_name": item["item_name"],
            "current_quantity": item["current_quantity"],
            "reorder_quantity": item["suggested_reorder_qty"],
            "priority": item["priority"]
        })
        pos_by_category[cat]["total_units_requested"] += item["suggested_reorder_qty"]

    return {
        "generated_at": datetime.now().isoformat(),
        "total_purchase_orders": len(pos_by_category),
        "purchase_orders": list(pos_by_category.values())
    }


def export_restock_csv(flagged_items: List[Dict[str, Any]], output_file: str) -> None:
    """Export flagged low-stock items into a clean restock CSV report."""
    fieldnames = [
        "item_id", "item_name", "category", "current_quantity",
        "reorder_threshold", "target_stock", "priority",
        "suggested_reorder_qty", "status_note"
    ]

    try:
        with open(output_file, mode="w", newline="", encoding="utf-8") as csvfile:
            writer = csv.DictWriter(csvfile, fieldnames=fieldnames)
            writer.writeheader()
            for item in flagged_items:
                writer.writerow(item)
        print(f"📄 Restock CSV report successfully exported to '{output_file}'")
    except Exception as e:
        print(f"❌ Error writing CSV export file '{output_file}': {e}", file=sys.stderr)


def export_purchase_orders_json(po_data: Dict[str, Any], output_file: str = "purchase_orders.json") -> None:
    """Export draft purchase orders to JSON file."""
    import json
    try:
        with open(output_file, mode="w", encoding="utf-8") as f:
            json.dump(po_data, f, indent=2)
        print(f"🧾 Purchase Orders successfully exported to '{output_file}'")
    except Exception as e:
        print(f"❌ Error writing PO JSON file '{output_file}': {e}", file=sys.stderr)


def run_inventory_job(input_file: str, output_file: Optional[str] = "restock_report.csv", show_email: bool = True) -> Dict[str, Any]:
    """
    Main orchestration logic for running the backend inventory job.
    Returns dictionary with summary stats and results.
    """
    valid_items, anomalies = parse_inventory_csv(input_file)
    flagged_items = evaluate_stock_levels(valid_items)
    po_data = generate_purchase_orders(flagged_items)

    console_report = format_console_report(flagged_items, len(valid_items) + len(anomalies), anomalies)
    print(console_report)

    if show_email:
        print("\n")
        email_body = generate_email_alert(flagged_items, len(valid_items) + len(anomalies), len(anomalies))
        print(email_body)

    if output_file:
        export_restock_csv(flagged_items, output_file)
        export_purchase_orders_json(po_data, "purchase_orders.json")

    return {
        "total_scanned": len(valid_items) + len(anomalies),
        "valid_items": len(valid_items),
        "flagged_items": flagged_items,
        "anomalies": anomalies,
        "purchase_orders": po_data
    }


def main():
    parser = argparse.ArgumentParser(description="Automated Warehouse Inventory Reorder Alert System")
    parser.add_argument("--input", "-i", default="inventory_data.csv", help="Path to input stock CSV file")
    parser.add_argument("--output", "-o", default="restock_report.csv", help="Path for generated restock report CSV")
    parser.add_argument("--no-email", action="store_true", help="Suppress printing simulated email alert")
    args = parser.parse_args()

    run_inventory_job(input_file=args.input, output_file=args.output, show_email=not args.no_email)


if __name__ == "__main__":
    main()

