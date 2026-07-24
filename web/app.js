// StockPulse AI - Enterprise Inventory Command Center App
document.addEventListener("DOMContentLoaded", () => {
    let inventoryData = [];
    let flaggedItems = [];
    let anomalies = [];
    let purchaseOrders = [];
    let currentFilter = "ALL";
    let statusChart = null;
    let reorderChart = null;

    // Elements
    const kpiTotal = document.getElementById("kpi-total");
    const kpiCritical = document.getElementById("kpi-critical");
    const kpiLow = document.getElementById("kpi-low");
    const kpiReorderQty = document.getElementById("kpi-reorder-qty");
    const tableBody = document.getElementById("inventory-table-body");
    const searchInput = document.getElementById("search-input");
    const tabPills = document.querySelectorAll(".tab-pill");

    const cntRestock = document.getElementById("cnt-restock");
    const cntCritical = document.getElementById("cnt-critical");
    const cntLow = document.getElementById("cnt-low");

    // Nav Links
    const navDashboard = document.getElementById("nav-dashboard");
    const navTable = document.getElementById("nav-table");
    const navAnomalies = document.getElementById("nav-anomalies");
    const navEmail = document.getElementById("nav-email");
    const navPo = document.getElementById("nav-po");
    const navLinks = [navDashboard, navTable, navAnomalies, navEmail, navPo];

    // Modals
    const emailModal = document.getElementById("email-modal");
    const closeEmailModal = document.getElementById("close-email-modal");
    const emailSubjectText = document.getElementById("email-subject-text");
    const emailPreviewBody = document.getElementById("email-preview-body");
    const btnCopyEmail = document.getElementById("btn-copy-email");
    const btnSendSimulated = document.getElementById("btn-send-simulated");

    const anomaliesModal = document.getElementById("anomalies-modal");
    const closeAnomaliesModal = document.getElementById("close-anomalies-modal");
    const btnCloseAnomalies = document.getElementById("btn-close-anomalies");
    const anomaliesList = document.getElementById("anomalies-list");

    const poModal = document.getElementById("po-modal");
    const closePoModal = document.getElementById("close-po-modal");
    const btnClosePo = document.getElementById("btn-close-po");
    const btnCopyPoJson = document.getElementById("btn-copy-po-json");
    const poCardsContainer = document.getElementById("po-cards-container");

    const btnRunJob = document.getElementById("btn-run-job");
    const btnExportCsv = document.getElementById("btn-export-csv");

    // Drag & drop upload elements
    const dropZone = document.getElementById("drop-zone");
    const csvFileInput = document.getElementById("csv-file-input");

    function setActiveNav(link) {
        navLinks.forEach(n => n.classList.remove("active"));
        if (link) link.classList.add("active");
    }

    // Fetch data from backend REST API
    async function loadData() {
        try {
            const response = await fetch("/api/inventory");
            if (!response.ok) return loadFallbackDemoData();
            const data = await response.json();
            inventoryData = data.items || [];
            flaggedItems = data.flagged || [];
            anomalies = data.anomalies || [];
            purchaseOrders = data.purchase_orders ? data.purchase_orders.purchase_orders : generateClientPOs(flaggedItems);
            renderDashboard();
        } catch (err) {
            console.warn("API unavailable, loading fallback client dataset", err);
            loadFallbackDemoData();
        }
    }

    function loadFallbackDemoData() {
        inventoryData = [
            { item_id: "SKU-1001", item_name: "Wireless Ergonomic Mouse", category: "Peripherals", current_quantity: 45, reorder_threshold: 15, target_stock: 50, priority: "OK", suggested_reorder_qty: 0, status_note: "Healthy stock level" },
            { item_id: "SKU-1002", item_name: "Mechanical Keyboard", category: "Peripherals", current_quantity: 8, reorder_threshold: 10, target_stock: 25, priority: "LOW", suggested_reorder_qty: 17, status_note: "⚡ Below threshold." },
            { item_id: "SKU-1003", item_name: "USB-C Hub 7-in-1", category: "Accessories", current_quantity: 2, reorder_threshold: 15, target_stock: 30, priority: "CRITICAL", suggested_reorder_qty: 28, status_note: "🔥 Severe low stock (<25% threshold)." },
            { item_id: "SKU-1004", item_name: "Dual Monitor Arm", category: "Furniture", current_quantity: 0, reorder_threshold: 5, target_stock: 15, priority: "CRITICAL", suggested_reorder_qty: 15, status_note: "🚨 OUT OF STOCK!" },
            { item_id: "SKU-1005", item_name: "Noise Cancelling Headphones", category: "Audio", current_quantity: -3, reorder_threshold: 8, target_stock: 20, priority: "CRITICAL", suggested_reorder_qty: 23, status_note: "⚠️ Stock negative (-3). Discrepancy." },
            { item_id: "SKU-1006", item_name: "HDMI Cable 6ft", category: "Cables", current_quantity: 5, reorder_threshold: 20, target_stock: 40, priority: "CRITICAL", suggested_reorder_qty: 35, status_note: "🔥 Severe low stock (<25% threshold)." },
            { item_id: "SKU-1009", item_name: "Standing Desk Converter", category: "Furniture", current_quantity: 12, reorder_threshold: 5, target_stock: 15, priority: "OK", suggested_reorder_qty: 0, status_note: "Healthy stock level" },
            { item_id: "SKU-1010", item_name: "4K Webcam with Mic", category: "Video", current_quantity: 4, reorder_threshold: 12, target_stock: 25, priority: "LOW", suggested_reorder_qty: 21, status_note: "⚡ Below threshold." }
        ];
        flaggedItems = inventoryData.filter(i => i.priority !== "OK");
        anomalies = [
            { line: 8, reason: "Non-numeric or missing quantity/threshold (Qty: 'N/A')" },
            { line: 9, reason: "Missing item name" }
        ];
        purchaseOrders = generateClientPOs(flaggedItems);
        renderDashboard();
    }

    function generateClientPOs(flagged) {
        const pos = {};
        flagged.forEach(item => {
            const cat = item.category || "General";
            if (!pos[cat]) {
                pos[cat] = {
                    po_number: `PO-${cat.toUpperCase().slice(0, 4)}-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}`,
                    vendor_category: cat,
                    status: "DRAFT_PENDING_APPROVAL",
                    items: [],
                    total_units_requested: 0
                };
            }
            pos[cat].items.push(item);
            pos[cat].total_units_requested += item.suggested_reorder_qty;
        });
        return Object.values(pos);
    }

    function parseCsvString(csvText) {
        const lines = csvText.split(/\r?\n/);
        if (lines.length < 2) return;

        const headers = lines[0].split(",").map(h => h.trim().toLowerCase().replace(/["\s-]/g, "_"));
        const items = [];
        const errs = [];

        lines.slice(1).forEach((line, idx) => {
            if (!line.trim()) return;
            const cols = line.split(",").map(c => c.trim().replace(/^"|"$/g, ""));
            const rowObj = {};
            headers.forEach((h, i) => { rowObj[h] = cols[i] || ""; });

            const name = rowObj.item_name || rowObj.name || rowObj.item;
            const qtyStr = rowObj.current_quantity || rowObj.quantity || rowObj.qty;
            const threshStr = rowObj.reorder_threshold || rowObj.threshold || rowObj.min_qty;
            const targetStr = rowObj.target_stock || rowObj.target;
            const id = rowObj.item_id || rowObj.sku || `SKU-${idx + 2}`;
            const cat = rowObj.category || "General";

            if (!name) {
                errs.push({ line: idx + 2, reason: "Missing item name" });
                return;
            }

            const qty = parseFloat(qtyStr);
            const thresh = parseFloat(threshStr);

            if (isNaN(qty) || isNaN(thresh)) {
                errs.push({ line: idx + 2, reason: `Non-numeric values (Qty: '${qtyStr}', Thresh: '${threshStr}')` });
                return;
            }

            let target = parseFloat(targetStr);
            if (isNaN(target)) target = thresh * 2;

            let priority = "OK";
            let suggested_reorder_qty = 0;
            let status_note = "Healthy stock level";

            if (qty <= 0 || qty <= 0.25 * thresh) {
                priority = "CRITICAL";
                suggested_reorder_qty = Math.max(0, target - qty);
                status_note = qty <= 0 ? "🚨 OUT OF STOCK!" : "🔥 Severe low stock (<25% threshold).";
            } else if (qty <= thresh) {
                priority = "LOW";
                suggested_reorder_qty = Math.max(0, target - qty);
                status_note = "⚡ Below threshold.";
            }

            items.push({
                item_id: id,
                item_name: name,
                category: cat,
                current_quantity: qty,
                reorder_threshold: thresh,
                target_stock: target,
                priority: priority,
                suggested_reorder_qty: suggested_reorder_qty,
                status_note: status_note
            });
        });

        inventoryData = items;
        flaggedItems = items.filter(i => i.priority !== "OK");
        anomalies = errs;
        purchaseOrders = generateClientPOs(flaggedItems);
        renderDashboard();
    }

    function renderDashboard() {
        const totalCount = inventoryData.length + anomalies.length;
        const criticalItems = inventoryData.filter(i => i.priority === "CRITICAL");
        const lowItems = inventoryData.filter(i => i.priority === "LOW");
        const totalReorderQty = flaggedItems.reduce((acc, curr) => acc + (curr.suggested_reorder_qty || 0), 0);

        kpiTotal.textContent = totalCount;
        kpiCritical.textContent = criticalItems.length;
        kpiLow.textContent = lowItems.length;
        kpiReorderQty.textContent = totalReorderQty.toLocaleString();

        cntRestock.textContent = flaggedItems.length;
        cntCritical.textContent = criticalItems.length;
        cntLow.textContent = lowItems.length;
        document.getElementById("badge-anomalies").textContent = anomalies.length;

        renderCharts(inventoryData.filter(i => i.priority === "OK").length, lowItems.length, criticalItems.length);
        renderTable();
    }

    function renderCharts(okCount, lowCount, criticalCount) {
        if (typeof Chart === "undefined") return;

        try {
            const ctxStatus = document.getElementById("statusChart").getContext("2d");
            if (statusChart) statusChart.destroy();
            statusChart = new Chart(ctxStatus, {
                type: "doughnut",
                data: {
                    labels: ["Healthy (OK)", "Low Stock", "Critical Stock"],
                    datasets: [{
                        data: [okCount, lowCount, criticalCount],
                        backgroundColor: ["#10B981", "#F59E0B", "#F43F5E"],
                        borderWidth: 0,
                        hoverOffset: 8
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { position: "bottom", labels: { color: "#9CA3AF", font: { family: "Outfit" } } }
                    }
                }
            });

            const topReorderItems = [...flaggedItems]
                .sort((a, b) => b.suggested_reorder_qty - a.suggested_reorder_qty)
                .slice(0, 6);

            const ctxReorder = document.getElementById("reorderChart").getContext("2d");
            if (reorderChart) reorderChart.destroy();
            reorderChart = new Chart(ctxReorder, {
                type: "bar",
                data: {
                    labels: topReorderItems.map(i => i.item_name),
                    datasets: [{
                        label: "Units to Purchase",
                        data: topReorderItems.map(i => i.suggested_reorder_qty),
                        backgroundColor: topReorderItems.map(i => i.priority === "CRITICAL" ? "#F43F5E" : "#F59E0B"),
                        borderRadius: 8
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                        x: { ticks: { color: "#9CA3AF" }, grid: { display: false } },
                        y: { ticks: { color: "#9CA3AF" }, grid: { color: "rgba(255,255,255,0.05)" } }
                    },
                    plugins: {
                        legend: { display: false }
                    }
                }
            });
        } catch (e) {
            console.warn("Chart.js render exception", e);
        }
    }

    function renderTable() {
        const query = searchInput.value.toLowerCase();
        const filtered = inventoryData.filter(item => {
            const matchesQuery = item.item_name.toLowerCase().includes(query) ||
                                 item.item_id.toLowerCase().includes(query) ||
                                 item.category.toLowerCase().includes(query);

            if (!matchesQuery) return false;

            if (currentFilter === "RESTOCK") return item.priority !== "OK";
            if (currentFilter === "CRITICAL") return item.priority === "CRITICAL";
            if (currentFilter === "LOW") return item.priority === "LOW";
            if (currentFilter === "OK") return item.priority === "OK";
            return true;
        });

        tableBody.innerHTML = "";
        if (filtered.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: var(--text-muted); padding: 30px;">No inventory items matched your filter criteria.</td></tr>`;
            return;
        }

        filtered.forEach(item => {
            const tr = document.createElement("tr");
            const icon = item.priority === "CRITICAL" ? "🔴" : item.priority === "LOW" ? "🟡" : "🟢";
            tr.innerHTML = `
                <td><span class="sku-badge">${item.item_id}</span></td>
                <td><strong>${item.item_name}</strong></td>
                <td>${item.category}</td>
                <td><strong style="color: ${item.current_quantity <= 0 ? 'var(--color-red)' : 'inherit'}">${item.current_quantity}</strong></td>
                <td>${item.reorder_threshold}</td>
                <td>${item.target_stock}</td>
                <td><strong style="color: var(--brand-indigo)">+${item.suggested_reorder_qty || 0}</strong></td>
                <td><span class="tier-pill ${item.priority}">${icon} ${item.priority}</span></td>
                <td style="font-size: 12px; color: var(--text-secondary);">${item.status_note || "Normal state"}</td>
            `;
            tableBody.appendChild(tr);
        });
    }

    // Drag & drop file handlers
    dropZone.addEventListener("click", () => csvFileInput.click());
    dropZone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropZone.classList.add("dragover");
    });
    dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"));
    dropZone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropZone.classList.remove("dragover");
        if (e.dataTransfer.files.length > 0) {
            handleSelectedFile(e.dataTransfer.files[0]);
        }
    });

    csvFileInput.addEventListener("change", (e) => {
        if (e.target.files.length > 0) {
            handleSelectedFile(e.target.files[0]);
        }
    });

    function handleSelectedFile(file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            parseCsvString(e.target.result);
            dropZone.querySelector("h4").textContent = `📁 File Loaded: ${file.name}`;
            dropZone.querySelector("p").textContent = `Successfully parsed ${inventoryData.length} items from ${file.name}`;
        };
        reader.readAsText(file);
    }

    // Filter pills
    tabPills.forEach(pill => {
        pill.addEventListener("click", () => {
            tabPills.forEach(p => p.classList.remove("active"));
            pill.classList.add("active");
            currentFilter = pill.dataset.filter;
            renderTable();
        });
    });

    searchInput.addEventListener("input", renderTable);

    // Nav Click Handlers
    navDashboard.addEventListener("click", () => {
        setActiveNav(navDashboard);
        window.scrollTo({ top: 0, behavior: "smooth" });
    });

    navTable.addEventListener("click", () => {
        setActiveNav(navTable);
        tabPills.forEach(p => {
            if (p.dataset.filter === "RESTOCK") p.click();
        });
        document.getElementById("section-table").scrollIntoView({ behavior: "smooth" });
    });

    navAnomalies.addEventListener("click", () => {
        setActiveNav(navAnomalies);
        openAnomaliesModal();
    });

    navEmail.addEventListener("click", () => {
        setActiveNav(navEmail);
        openEmailModal();
    });

    navPo.addEventListener("click", () => {
        setActiveNav(navPo);
        openPoModal();
    });

    // Modals logic
    function openEmailModal() {
        const crit = inventoryData.filter(i => i.priority === "CRITICAL").length;
        const low = inventoryData.filter(i => i.priority === "LOW").length;
        emailSubjectText.textContent = `🚨 URGENT: Restock Needed (${crit} Critical, ${low} Low)`;

        let bodyText = `Hi Purchasing Team,\n\nThe automated stock scan completed. Out of ${inventoryData.length + anomalies.length} inventory items, we found ${flaggedItems.length} items requiring replenishment (${crit} Critical, ${low} Low):\n\n`;
        flaggedItems.forEach((item, idx) => {
            const icon = item.priority === "CRITICAL" ? "🔴" : "🟡";
            bodyText += `${idx + 1}. ${icon} [${item.priority}] ${item.item_name} (SKU: ${item.item_id})\n`;
            bodyText += `   Current Stock: ${item.current_quantity} | Threshold: ${item.reorder_threshold} | Target Stock: ${item.target_stock}\n`;
            bodyText += `   👉 SUGGESTED REORDER QUANTITY: ${item.suggested_reorder_qty} units\n\n`;
        });
        bodyText += "Please approve purchase orders at your earliest convenience.\n\nBest regards,\nAutomated Inventory Manager";

        emailPreviewBody.textContent = bodyText;
        emailModal.classList.add("active");
    }

    closeEmailModal.addEventListener("click", () => emailModal.classList.remove("active"));
    btnCopyEmail.addEventListener("click", () => {
        navigator.clipboard.writeText(emailPreviewBody.textContent);
        btnCopyEmail.textContent = "✅ Copied to Clipboard!";
        setTimeout(() => { btnCopyEmail.textContent = "📋 Copy Email Body"; }, 2000);
    });

    btnSendSimulated.addEventListener("click", () => {
        btnSendSimulated.textContent = "🚀 Sent to Purchasing!";
        setTimeout(() => {
            emailModal.classList.remove("active");
            btnSendSimulated.textContent = "🚀 Send Simulated Alert";
        }, 1200);
    });

    function openAnomaliesModal() {
        anomaliesList.innerHTML = "";
        if (anomalies.length === 0) {
            anomaliesList.innerHTML = `<div style="padding: 20px; text-align: center; color: var(--color-green);">✅ CSV data was 100% clean! No anomalies detected.</div>`;
        } else {
            anomalies.forEach(a => {
                const itemDiv = document.createElement("div");
                itemDiv.style.cssText = "background: rgba(244, 63, 94, 0.1); border: 1px solid rgba(244, 63, 94, 0.3); padding: 12px 16px; border-radius: 8px; font-size: 13px;";
                itemDiv.innerHTML = `<strong>⚠️ Line ${a.line || '?'}:</strong> ${a.reason || 'Unknown parsing anomaly'}`;
                anomaliesList.appendChild(itemDiv);
            });
        }
        anomaliesModal.classList.add("active");
    }

    closeAnomaliesModal.addEventListener("click", () => anomaliesModal.classList.remove("active"));
    btnCloseAnomalies.addEventListener("click", () => anomaliesModal.classList.remove("active"));

    function openPoModal() {
        poCardsContainer.innerHTML = "";
        if (purchaseOrders.length === 0) {
            poCardsContainer.innerHTML = `<div style="padding: 20px; text-align: center; color: var(--text-muted);">No active purchase orders needed. All stock is healthy.</div>`;
        } else {
            purchaseOrders.forEach(po => {
                const card = document.createElement("div");
                card.style.cssText = "background: rgba(255,255,255,0.03); border: 1px solid var(--border-glass); padding: 18px; border-radius: 14px;";
                let itemsHtml = po.items.map(i => `
                    <div style="display: flex; justify-content: space-between; font-size: 13px; margin-top: 8px; padding: 6px 0; border-bottom: 1px solid rgba(255,255,255,0.03);">
                        <span>${i.item_name || i.name} (SKU: ${i.sku || i.item_id})</span>
                        <strong style="color: var(--brand-indigo);">+${i.suggested_reorder_qty || i.reorder_quantity} units</strong>
                    </div>
                `).join("");

                card.innerHTML = `
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <h4 style="color: var(--text-primary); font-size: 15px;">🧾 ${po.po_number} (${po.vendor_category})</h4>
                        <span class="tier-pill LOW">${po.status || 'DRAFT'}</span>
                    </div>
                    <div style="margin-top: 10px;">${itemsHtml}</div>
                    <div style="margin-top: 12px; text-align: right; font-size: 13px; font-weight: 700; color: var(--color-green);">
                        Total Category Reorder: ${po.total_units_requested} units
                    </div>
                `;
                poCardsContainer.appendChild(card);
            });
        }
        poModal.classList.add("active");
    }

    closePoModal.addEventListener("click", () => poModal.classList.remove("active"));
    btnClosePo.addEventListener("click", () => poModal.classList.remove("active"));

    btnCopyPoJson.addEventListener("click", () => {
        navigator.clipboard.writeText(JSON.stringify(purchaseOrders, null, 2));
        btnCopyPoJson.textContent = "✅ PO JSON Copied!";
        setTimeout(() => { btnCopyPoJson.textContent = "📋 Copy PO JSON"; }, 2000);
    });

    [emailModal, anomaliesModal, poModal].forEach(m => {
        m.addEventListener("click", (e) => {
            if (e.target === m) m.classList.remove("active");
        });
    });

    btnRunJob.addEventListener("click", () => {
        btnRunJob.innerHTML = '<span class="icon">⌛</span> Scanning...';
        setTimeout(async () => {
            await loadData();
            btnRunJob.innerHTML = '<span class="icon">🔄</span> Re-scan CSV';
        }, 400);
    });

    btnExportCsv.addEventListener("click", () => {
        const csvRows = [
            ["item_id", "item_name", "category", "current_quantity", "reorder_threshold", "target_stock", "priority", "suggested_reorder_qty", "status_note"]
        ];

        flaggedItems.forEach(i => {
            csvRows.push([
                `"${i.item_id}"`, `"${i.item_name}"`, `"${i.category}"`,
                i.current_quantity, i.reorder_threshold, i.target_stock,
                `"${i.priority}"`, i.suggested_reorder_qty, `"${i.status_note || ''}"`
            ]);
        });

        const csvString = csvRows.map(e => e.join(",")).join("\n");
        const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", "restock_report.csv");
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    });

    loadData();
});
