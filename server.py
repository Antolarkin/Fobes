#!/usr/bin/env python3
"""
Inventory Reorder Alert System - Web Dashboard HTTP Server

Description:
    Zero-dependency Python HTTP server that hosts the Inventory Command Center
    dashboard UI and exposes REST API endpoints for inventory reorder data.

Usage:
    python server.py [--port 8000] [--csv inventory_data.csv]
"""

import os
import sys
import json
import argparse
from http.server import HTTPServer, SimpleHTTPRequestHandler
from inventory_alert import parse_inventory_csv, evaluate_stock_levels, generate_email_alert, export_restock_csv

CSV_FILE = "inventory_data.csv"
WEB_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "web")


class InventoryRequestHandler(SimpleHTTPRequestHandler):

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEB_DIR, **kwargs)

    def do_GET(self):
        if self.path == "/api/inventory":
            self.handle_api_inventory()
        elif self.path == "/api/export_csv":
            self.handle_api_export_csv()
        else:
            super().do_GET()

    def handle_api_inventory(self):
        valid_items, anomalies = parse_inventory_csv(CSV_FILE)
        flagged_items = evaluate_stock_levels(valid_items)

        # Enhance valid_items with priority & suggested_reorder_qty for table display
        flagged_lookup = {item["item_id"]: item for item in flagged_items}
        all_items_enhanced = []

        for item in valid_items:
            if item["item_id"] in flagged_lookup:
                all_items_enhanced.append(flagged_lookup[item["item_id"]])
            else:
                enhanced = dict(item)
                enhanced["priority"] = "OK"
                enhanced["suggested_reorder_qty"] = 0
                enhanced["status_note"] = "Healthy stock level"
                all_items_enhanced.append(enhanced)

        response_payload = {
            "total_scanned": len(valid_items) + len(anomalies),
            "items": all_items_enhanced,
            "flagged": flagged_items,
            "anomalies": anomalies,
            "email_preview": generate_email_alert(flagged_items, len(valid_items) + len(anomalies), len(anomalies))
        }

        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(json.dumps(response_payload, indent=2).encode("utf-8"))

    def handle_api_export_csv(self):
        valid_items, anomalies = parse_inventory_csv(CSV_FILE)
        flagged_items = evaluate_stock_levels(valid_items)

        out_path = "restock_report.csv"
        export_restock_csv(flagged_items, out_path)

        try:
            with open(out_path, "rb") as f:
                content = f.read()

            self.send_response(200)
            self.send_header("Content-Type", "text/csv")
            self.send_header("Content-Disposition", 'attachment; filename="restock_report.csv"')
            self.end_headers()
            self.wfile.write(content)
        except Exception as e:
            self.send_error(500, f"Error reading CSV export: {e}")


def main():
    parser = argparse.ArgumentParser(description="Inventory Reorder Dashboard Server")
    parser.add_argument("--port", type=int, default=8000, help="Port to listen on (default: 8000)")
    parser.add_argument("--csv", default="inventory_data.csv", help="Input inventory CSV file")
    args = parser.parse_args()

    global CSV_FILE
    CSV_FILE = args.csv

    server_address = ("", args.port)
    httpd = HTTPServer(server_address, InventoryRequestHandler)

    print("=" * 70)
    print(" 🚀 INVENTORY COMMAND CENTER DASHBOARD RUNNING")
    print("=" * 70)
    print(f" 🌐 Web Dashboard : http://localhost:{args.port}")
    print(f" 📡 API Endpoint  : http://localhost:{args.port}/api/inventory")
    print(f" 📁 Reading Data  : {CSV_FILE}")
    print(" Press Ctrl+C to stop the server.")
    print("=" * 70)

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping Inventory Command Center Server...")
        httpd.server_close()


if __name__ == "__main__":
    main()
