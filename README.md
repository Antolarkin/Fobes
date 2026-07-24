# 📦 Inventory Reorder Alert & Restock System

A backend automation job built in Python for warehouse operations. It processes stock CSV files every morning, evaluates inventory quantities against thresholds, handles missing/malformed row anomalies, classifies priorities, calculates reorder quantities, prints terminal reports, generates simulated email notifications, and exports structured CSV restock reports.

---

## 🚀 Quick Start

### 1. Run the Inventory Alert Job
```bash
python inventory_alert.py --input inventory_data.csv --output restock_report.csv
```

### 2. Run the Unit Test Suite
```bash
python -m unittest test_inventory_alert.py
```

---

## 🛠️ Technical Approach & Logic Summary

1. **CSV Parsing & Dictionary Transformation**:
   Using standard library `csv.DictReader`, the script converts each CSV row into a Python dictionary. Header names are normalized case-insensitively to flexibly handle variations in header names (e.g. `current_quantity`, `qty`, `stock`).

2. **Conditional Threshold & Priority Classification**:
   - **`CRITICAL` Priority**: Stock $\le 25\%$ of `reorder_threshold`, or Stock $\le 0$ (zero/out-of-stock or negative stock discrepancy).
   - **`LOW` Priority**: Stock $\le$ `reorder_threshold` and $> 25\%$ of `reorder_threshold`.
   - **`OK`**: Stock $>$ `reorder_threshold` (healthy inventory level).

3. **Reorder Quantity Calculation**:
   - $\text{Suggested Reorder Qty} = \max(0, \text{target\_stock} - \text{current\_quantity})$
   - If `target_stock` is missing from the input CSV, it defaults to $2 \times \text{reorder\_threshold}$.

4. **Edge-Case Resilience & Logging**:
   - Missing item names or non-numeric strings (e.g. `"N/A"`, `"ten"`) are flagged as anomalies, logged with line numbers and reasons, and safely bypassed without interrupting the batch execution.
   - Negative quantities (damaged/returns) are tracked with dedicated status warnings.

5. **Multi-Output Reporting**:
   - **Console Summary**: Clean ASCII dashboard table.
   - **Simulated Email Alert**: Complete email text payload formatted with Subject, To, From, Date, and structured item tables ready to integrate into SMTP/SendGrid.
   - **CSV Export**: Writes flagged items to `restock_report.csv`.

---

## 🌟 Bonus Objectives Implemented

| Bonus Feature | Implementation Summary |
| :--- | :--- |
| **Simulated Email Alert** | Formats output into a ready-to-send email body with custom urgency subjects based on critical count. |
| **Priority Levels** | Classifies items into `CRITICAL` ($\le 25\%$ threshold or $\le 0$) vs `LOW` (below threshold) tiers. |
| **Reorder Quantity Suggestion** | Calculates exact units to purchase to restore stock to `target_stock` capacity. |
| **Export as CSV Report** | Saves flagged low-stock items into `restock_report.csv` with DictWriter. |
| **Reflection Note** | 3-5 line strategic reflection documented below. |

---

## 💡 Reflection Note

> **What would you improve with more time?**
> 1. **Automated Scheduling & Triggering**: Package as a Dockerized cron job or AWS Lambda triggered daily at 06:00 AM, publishing alerts directly to Slack/Teams webhooks or SendGrid SMTP.
> 2. **ERP & Supplier API Integration**: Auto-draft purchase orders directly in ERP systems (e.g. NetSuite, SAP, Shopify) when items enter `CRITICAL` state.
> 3. **Predictive Lead-Time & Trend Tracking**: Calculate burn rate (sales velocity) from historical sales data to dynamic-adjust reorder thresholds based on seasonal demand and supplier lead times.

---

## 📁 File Structure

- `inventory_alert.py`: Main CLI script and backend job.
- `test_inventory_alert.py`: `unittest` test suite covering parsing, logic, edge cases, and exports.
- `inventory_data.csv`: Sample input dataset containing normal stock, low stock, zero stock, negative stock, and malformed rows.
- `restock_report.csv`: Generated restock output CSV file.
