#!/usr/bin/env python3
"""
Unit tests for Inventory Reorder Alert System
"""

import os
import csv
import unittest
import tempfile
from inventory_alert import parse_inventory_csv, evaluate_stock_levels, export_restock_csv, run_inventory_job


class TestInventoryReorderAlert(unittest.TestCase):

    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_evaluate_stock_levels_critical_low_ok(self):
        sample_items = [
            {"item_id": "SKU-1", "item_name": "Item Healthy", "category": "Test", "current_quantity": 50.0, "reorder_threshold": 10.0, "target_stock": 60.0},
            {"item_id": "SKU-2", "item_name": "Item Low", "category": "Test", "current_quantity": 8.0, "reorder_threshold": 10.0, "target_stock": 30.0},
            {"item_id": "SKU-3", "item_name": "Item Critical", "category": "Test", "current_quantity": 2.0, "reorder_threshold": 10.0, "target_stock": 30.0},
            {"item_id": "SKU-4", "item_name": "Item Zero", "category": "Test", "current_quantity": 0.0, "reorder_threshold": 5.0, "target_stock": 20.0},
            {"item_id": "SKU-5", "item_name": "Item Negative", "category": "Test", "current_quantity": -5.0, "reorder_threshold": 10.0, "target_stock": 20.0},
        ]

        flagged = evaluate_stock_levels(sample_items)

        # SKU-1 (Healthy) should NOT be in flagged list
        flagged_ids = [item["item_id"] for item in flagged]
        self.assertNotIn("SKU-1", flagged_ids)

        # Check priorities
        flagged_dict = {item["item_id"]: item for item in flagged}

        self.assertEqual(flagged_dict["SKU-2"]["priority"], "LOW")
        self.assertEqual(flagged_dict["SKU-2"]["suggested_reorder_qty"], 22) # 30 - 8

        self.assertEqual(flagged_dict["SKU-3"]["priority"], "CRITICAL")
        self.assertEqual(flagged_dict["SKU-3"]["suggested_reorder_qty"], 28) # 30 - 2

        self.assertEqual(flagged_dict["SKU-4"]["priority"], "CRITICAL")
        self.assertEqual(flagged_dict["SKU-4"]["suggested_reorder_qty"], 20) # 20 - 0

        self.assertEqual(flagged_dict["SKU-5"]["priority"], "CRITICAL")
        self.assertEqual(flagged_dict["SKU-5"]["suggested_reorder_qty"], 25) # 20 - (-5) = 25

    def test_parse_csv_edge_cases(self):
        csv_path = os.path.join(self.temp_dir.name, "test_stock.csv")
        with open(csv_path, "w", newline="", encoding="utf-8") as f:
            f.write("item_name,current_quantity,reorder_threshold,target_stock\n")
            f.write("Valid Item,5,10,20\n")
            f.write("Bad Qty Item,N/A,10,20\n")
            f.write(",3,5,10\n")  # Missing item name
            f.write("Missing Target,2,10,\n")

        items, anomalies = parse_inventory_csv(csv_path)

        self.assertEqual(len(items), 2)  # Valid Item & Missing Target
        self.assertEqual(len(anomalies), 2)  # Bad Qty & Missing item name

        # Verify fallback for missing target stock (2 * threshold = 20)
        missing_target_item = [i for i in items if i["item_name"] == "Missing Target"][0]
        self.assertEqual(missing_target_item["target_stock"], 20.0)

    def test_export_csv_report(self):
        csv_out_path = os.path.join(self.temp_dir.name, "restock_report.csv")
        sample_flagged = [
            {
                "item_id": "SKU-99",
                "item_name": "Test Mouse",
                "category": "Peripherals",
                "current_quantity": 2,
                "reorder_threshold": 10,
                "target_stock": 25,
                "priority": "CRITICAL",
                "suggested_reorder_qty": 23,
                "status_note": "Severe low stock"
            }
        ]

        export_restock_csv(sample_flagged, csv_out_path)
        self.assertTrue(os.path.exists(csv_out_path))

        with open(csv_out_path, mode="r", encoding="utf-8") as f:
            reader = list(csv.DictReader(f))
            self.assertEqual(len(reader), 1)
            self.assertEqual(reader[0]["item_name"], "Test Mouse")
            self.assertEqual(reader[0]["suggested_reorder_qty"], "23")
            self.assertEqual(reader[0]["priority"], "CRITICAL")

    def test_generate_purchase_orders(self):
        from inventory_alert import generate_purchase_orders
        sample_flagged = [
            {"item_id": "SKU-1", "item_name": "Keyboard", "category": "Peripherals", "current_quantity": 2, "reorder_threshold": 10, "target_stock": 25, "priority": "CRITICAL", "suggested_reorder_qty": 23},
            {"item_id": "SKU-2", "item_name": "Mouse", "category": "Peripherals", "current_quantity": 5, "reorder_threshold": 10, "target_stock": 20, "priority": "LOW", "suggested_reorder_qty": 15},
            {"item_id": "SKU-3", "item_name": "Chair", "category": "Furniture", "current_quantity": 0, "reorder_threshold": 5, "target_stock": 10, "priority": "CRITICAL", "suggested_reorder_qty": 10},
        ]

        po_data = generate_purchase_orders(sample_flagged)

        self.assertEqual(po_data["total_purchase_orders"], 2)
        pos = {po["vendor_category"]: po for po in po_data["purchase_orders"]}
        self.assertIn("Peripherals", pos)
        self.assertIn("Furniture", pos)

        self.assertEqual(pos["Peripherals"]["total_units_requested"], 38) # 23 + 15
        self.assertEqual(len(pos["Peripherals"]["items"]), 2)
        self.assertEqual(pos["Furniture"]["total_units_requested"], 10)


if __name__ == "__main__":
    unittest.main()

