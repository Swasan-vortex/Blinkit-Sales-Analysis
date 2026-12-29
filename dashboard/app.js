(() => {
  "use strict";

  // Palette matching notebook PNG charts
  const COLORS = {
    teal: "#0f766e",
    tealLight: "#14b8a6",
    navy: "#1e3a5f",
    blue: "#2563eb",
    amber: "#d97706",
    danger: "#dc2626",
    slate: "#64748b",
    grid: "#e2e8f0",
    text: "#0f172a",
    muted: "#475569",
  };

  // App state
  const state = {
    records: [],
    summary: null,
    charts: {},
    itemTypeMetric: "total",
    outletMetric: "total",
    itemsTableMode: "top",
  };

  // Formatting helpers (no currency symbol anywhere)
  const fmtInt = (n) => Math.round(n).toLocaleString("en-US");
  const fmtNum = (n, decimals = 2) =>
    Number(n).toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });

  function calcMedian(arr) {
    if (!arr.length) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];
  }

  function groupStats(rows, keyFn) {
    const map = new Map();
    for (const r of rows) {
      const k = keyFn(r);
      let entry = map.get(k);
      if (!entry) {
        entry = { key: k, total: 0, count: 0, ratingSum: 0, ncCount: 0, type: r.ot || "" };
        map.set(k, entry);
      }
      entry.total += r.s;
      entry.count += 1;
      entry.ratingSum += r.r;
      entry.ncCount += r.nc || 0;
    }
    return Array.from(map.values()).map((e) => ({
      ...e,
      avg: e.count ? e.total / e.count : 0,
      avgRating: e.count ? e.ratingSum / e.count : 0,
    }));
  }

  // DOM references
  const els = {
    loading: document.getElementById("loadingState"),
    error: document.getElementById("errorState"),
    errorMsg: document.getElementById("errorMessage"),
    empty: document.getElementById("emptyState"),
    content: document.getElementById("dashboardContent"),
    scopeBadge: document.getElementById("activeScopeBadge"),
    filterItemType: document.getElementById("filterItemType"),
    filterOutletType: document.getElementById("filterOutletType"),
    filterLocationTier: document.getElementById("filterLocationTier"),
    filterFatContent: document.getElementById("filterFatContent"),
    resetBtn: document.getElementById("resetFiltersBtn"),
    emptyResetBtn: document.getElementById("emptyResetBtn"),
    kpiTotalSales: document.getElementById("kpiTotalSales"),
    kpiTotalSalesSub: document.getElementById("kpiTotalSalesSub"),
    kpiAvgSales: document.getElementById("kpiAvgSales"),
    kpiMedianSalesSub: document.getElementById("kpiMedianSalesSub"),
    kpiRecords: document.getElementById("kpiRecords"),
    kpiRecordsSub: document.getElementById("kpiRecordsSub"),
    kpiUniqueItems: document.getElementById("kpiUniqueItems"),
    kpiUniqueItemsSub: document.getElementById("kpiUniqueItemsSub"),
    kpiAvgRating: document.getElementById("kpiAvgRating"),
    kpiRatingSub: document.getElementById("kpiRatingSub"),
    fatContentNote: document.getElementById("fatContentNote"),
    inconsistentRowCount: document.getElementById("inconsistentRowCount"),
    btnTopItems: document.getElementById("btnTopItems"),
    btnBottomItems: document.getElementById("btnBottomItems"),
    itemsTableBody: document.getElementById("itemsTableBody"),
    findingsList: document.getElementById("findingsList"),
    recommendationsList: document.getElementById("recommendationsList"),
    limitationsList: document.getElementById("limitationsList"),
  };

  function populateSelect(selectEl, values, allLabel) {
    selectEl.innerHTML = "";
    const allOpt = document.createElement("option");
    allOpt.value = "ALL";
    allOpt.textContent = allLabel;
    selectEl.appendChild(allOpt);
    for (const v of values) {
      const opt = document.createElement("option");
      opt.value = v;
      opt.textContent = v;
      selectEl.appendChild(opt);
    }
  }

  function getActiveFilters() {
    return {
      itemType: els.filterItemType.value,
      outletType: els.filterOutletType.value,
      locationTier: els.filterLocationTier.value,
      fatContent: els.filterFatContent.value,
    };
  }

  function countActiveFilters(f) {
    return [f.itemType, f.outletType, f.locationTier, f.fatContent].filter(
      (v) => v !== "ALL"
    ).length;
  }

  function filterRecords() {
    const f = getActiveFilters();
    return state.records.filter(
      (r) =>
        (f.itemType === "ALL" || r.t === f.itemType) &&
        (f.outletType === "ALL" || r.ot === f.outletType) &&
        (f.locationTier === "ALL" || r.l === f.locationTier) &&
        (f.fatContent === "ALL" || r.f === f.fatContent)
    );
  }

  function destroyChart(id) {
    if (state.charts[id]) {
      state.charts[id].destroy();
      state.charts[id] = null;
    }
  }

  function setChartDefaults() {
    if (typeof Chart === "undefined") {
      throw new Error("Chart.js failed to load. Check internet connection for CDN.");
    }
    Chart.defaults.font.family = '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    Chart.defaults.color = COLORS.muted;
    Chart.defaults.plugins.tooltip.backgroundColor = "#0f172a";
    Chart.defaults.plugins.tooltip.padding = 10;
    Chart.defaults.plugins.tooltip.cornerRadius = 8;
    Chart.defaults.plugins.tooltip.titleFont = { weight: "700", size: 12 };
    Chart.defaults.plugins.tooltip.bodyFont = { size: 12 };
  }

  function renderKPIs(rows) {
    const totalSales = rows.reduce((sum, r) => sum + r.s, 0);
    const avgSales = totalSales / rows.length;
    const medianSales = calcMedian(rows.map((r) => r.s));
    const uniqueItems = new Set(rows.map((r) => r.i)).size;
    const avgRating = rows.reduce((sum, r) => sum + r.r, 0) / rows.length;
    const ncCount = rows.reduce((sum, r) => sum + r.nc, 0);
    const totalRecs = state.records.length;
    const sharePct = (rows.length / totalRecs) * 100;

    els.kpiTotalSales.textContent = fmtNum(totalSales, 2);
    els.kpiTotalSalesSub.textContent =
      rows.length === totalRecs
        ? "No currency specified"
        : `${fmtNum((totalSales / state.summary.kpis.total_sales) * 100, 1)}% of full dataset`;

    els.kpiAvgSales.textContent = fmtNum(avgSales, 2);
    els.kpiMedianSalesSub.textContent = `Median: ${fmtNum(medianSales, 2)}`;

    els.kpiRecords.textContent = fmtInt(rows.length);
    els.kpiRecordsSub.textContent =
      rows.length === totalRecs
        ? "All Item–Outlet pairs"
        : `${fmtNum(sharePct, 1)}% of ${fmtInt(totalRecs)} records`;

    els.kpiUniqueItems.textContent = fmtInt(uniqueItems);
    els.kpiUniqueItemsSub.textContent = `Of ${fmtInt(state.summary.kpis.unique_items)} unique items`;

    els.kpiAvgRating.textContent = fmtNum(avgRating, 2);
    els.kpiRatingSub.textContent = `Exact: ${fmtNum(avgRating, 4)} (scale 1.0–5.0)`;

    const activeCount = countActiveFilters(getActiveFilters());
    els.resetBtn.classList.toggle("has-filters", activeCount > 0);
    els.scopeBadge.textContent =
      rows.length === totalRecs
        ? `Showing all ${fmtInt(totalRecs)} records`
        : `Filtered: ${fmtInt(rows.length)} of ${fmtInt(totalRecs)} records (${activeCount} active)`;

    els.fatContentNote.textContent =
      ncCount > 0
        ? `Includes ${fmtInt(ncCount)} non-consumable (NC) rows labelled Low Fat`
        : "Consumable records only in current filter";
  }

  function renderItemTypeChart(rows) {
    const grouped = groupStats(rows, (r) => r.t);
    const metric = state.itemTypeMetric;
    grouped.sort((a, b) => (metric === "total" ? b.total - a.total : b.avg - a.avg));

    destroyChart("itemType");
    const ctx = document.getElementById("itemTypeChart").getContext("2d");
    state.charts.itemType = new Chart(ctx, {
      type: "bar",
      data: {
        labels: grouped.map((g) => g.key),
        datasets: [
          {
            label: metric === "total" ? "Total Sales" : "Average Sales",
            data: grouped.map((g) => (metric === "total" ? g.total : g.avg)),
            backgroundColor: metric === "total" ? COLORS.teal : COLORS.tealLight,
            borderRadius: 5,
            barPercentage: 0.78,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const g = grouped[ctx.dataIndex];
                return [
                  `Total Sales: ${fmtNum(g.total, 2)}`,
                  `Records: ${fmtInt(g.count)}`,
                  `Avg Sales: ${fmtNum(g.avg, 2)}`,
                  `Avg Rating: ${fmtNum(g.avgRating, 2)}`,
                ];
              },
            },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            grid: { color: COLORS.grid },
            title: {
              display: true,
              text: metric === "total" ? "Total Sales (no currency)" : "Average Sales per Record (no currency)",
              font: { size: 11, weight: "600" },
            },
          },
          y: {
            grid: { display: false },
            ticks: { font: { size: 11 } },
          },
        },
      },
    });
  }

  function renderOutletChart(rows) {
    const grouped = groupStats(rows, (r) => r.o);
    const metric = state.outletMetric;
    grouped.sort((a, b) => (metric === "total" ? b.total - a.total : b.avg - a.avg));

    destroyChart("outlet");
    const ctx = document.getElementById("outletChart").getContext("2d");
    state.charts.outlet = new Chart(ctx, {
      type: "bar",
      data: {
        labels: grouped.map((g) => g.key),
        datasets: [
          {
            label: metric === "total" ? "Total Sales" : "Average Sales",
            data: grouped.map((g) => (metric === "total" ? g.total : g.avg)),
            backgroundColor: grouped.map((g) =>
              g.type.includes("Grocery") ? COLORS.danger : COLORS.teal
            ),
            borderRadius: 5,
            barPercentage: 0.72,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => {
                const g = grouped[items[0].dataIndex];
                return `${g.key} (${g.type})`;
              },
              label: (ctx) => {
                const g = grouped[ctx.dataIndex];
                return [
                  `Total Sales: ${fmtNum(g.total, 2)}`,
                  `Records: ${fmtInt(g.count)}`,
                  `Avg Sales: ${fmtNum(g.avg, 2)}`,
                  `Avg Rating: ${fmtNum(g.avgRating, 2)}`,
                ];
              },
            },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            grid: { color: COLORS.grid },
            title: {
              display: true,
              text: metric === "total" ? "Total Sales (no currency)" : "Average Sales per Record (no currency)",
              font: { size: 11, weight: "600" },
            },
          },
          y: {
            grid: { display: false },
            ticks: { font: { size: 11, weight: "600" } },
          },
        },
      },
    });
  }

  function renderOutletTypeChart(rows) {
    const grouped = groupStats(rows, (r) => r.ot).sort((a, b) => b.total - a.total);
    destroyChart("outletType");
    const ctx = document.getElementById("outletTypeChart").getContext("2d");
    state.charts.outletType = new Chart(ctx, {
      type: "bar",
      data: {
        labels: grouped.map((g) => g.key.replace("Supermarket ", "SM ")),
        datasets: [
          {
            label: "Total Sales",
            data: grouped.map((g) => g.total),
            backgroundColor: [COLORS.teal, COLORS.navy, COLORS.tealLight, COLORS.danger],
            borderRadius: 6,
            barPercentage: 0.62,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => grouped[items[0].dataIndex].key,
              label: (ctx) => {
                const g = grouped[ctx.dataIndex];
                return [
                  `Total Sales: ${fmtNum(g.total, 2)}`,
                  `Records: ${fmtInt(g.count)}`,
                  `Avg Sales: ${fmtNum(g.avg, 2)}`,
                ];
              },
            },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: COLORS.grid },
            title: { display: true, text: "Total Sales (no currency)", font: { size: 11, weight: "600" } },
          },
          x: {
            grid: { display: false },
            ticks: { font: { size: 11 } },
          },
        },
      },
    });
  }

  function renderLocationTierChart(rows) {
    const order = ["Tier 1", "Tier 2", "Tier 3"];
    const grouped = groupStats(rows, (r) => r.l).sort(
      (a, b) => order.indexOf(a.key) - order.indexOf(b.key)
    );
    destroyChart("locationTier");
    const ctx = document.getElementById("locationTierChart").getContext("2d");
    state.charts.locationTier = new Chart(ctx, {
      type: "bar",
      data: {
        labels: grouped.map((g) => g.key),
        datasets: [
          {
            label: "Total Sales",
            data: grouped.map((g) => g.total),
            backgroundColor: [COLORS.navy, COLORS.blue, COLORS.teal],
            borderRadius: 6,
            barPercentage: 0.56,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const g = grouped[ctx.dataIndex];
                return [
                  `Total Sales: ${fmtNum(g.total, 2)}`,
                  `Records: ${fmtInt(g.count)}`,
                  `Avg Sales: ${fmtNum(g.avg, 2)}`,
                ];
              },
            },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: COLORS.grid },
            title: { display: true, text: "Total Sales (no currency)", font: { size: 11, weight: "600" } },
          },
          x: {
            grid: { display: false },
            ticks: { font: { size: 11, weight: "600" } },
          },
        },
      },
    });
  }

  function renderFatContentChart(rows) {
    const order = ["Low Fat", "Regular"];
    const grouped = groupStats(rows, (r) => r.f).sort(
      (a, b) => order.indexOf(a.key) - order.indexOf(b.key)
    );
    destroyChart("fatContent");
    const ctx = document.getElementById("fatContentChart").getContext("2d");
    state.charts.fatContent = new Chart(ctx, {
      type: "bar",
      data: {
        labels: grouped.map((g) => g.key),
        datasets: [
          {
            label: "Total Sales",
            data: grouped.map((g) => g.total),
            backgroundColor: [COLORS.teal, COLORS.navy],
            borderRadius: 6,
            barPercentage: 0.5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const g = grouped[ctx.dataIndex];
                const lines = [
                  `Total Sales: ${fmtNum(g.total, 2)}`,
                  `Records: ${fmtInt(g.count)}`,
                  `Avg Sales: ${fmtNum(g.avg, 2)}`,
                ];
                if (g.ncCount > 0) {
                  lines.push(`Non-Consumable (NC) rows: ${fmtInt(g.ncCount)}`);
                }
                return lines;
              },
            },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: COLORS.grid },
            title: { display: true, text: "Total Sales (no currency)", font: { size: 11, weight: "600" } },
          },
          x: {
            grid: { display: false },
            ticks: { font: { size: 12, weight: "600" } },
          },
        },
      },
    });
  }

  function renderOutletSizeChart(rows) {
    const order = ["Small", "Medium", "High"];
    const grouped = groupStats(rows, (r) => r.sz).sort(
      (a, b) => order.indexOf(a.key) - order.indexOf(b.key)
    );
    destroyChart("outletSize");
    const ctx = document.getElementById("outletSizeChart").getContext("2d");
    state.charts.outletSize = new Chart(ctx, {
      type: "bar",
      data: {
        labels: grouped.map((g) => `${g.key} *`),
        datasets: [
          {
            label: "Total Sales (Unreliable label)",
            data: grouped.map((g) => g.total),
            backgroundColor: ["#f59e0b", "#d97706", "#b45309"],
            borderRadius: 6,
            barPercentage: 0.54,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => `${grouped[items[0].dataIndex].key} — Unreliable Outlet Size Label`,
              label: (ctx) => {
                const g = grouped[ctx.dataIndex];
                return [
                  `Total Sales: ${fmtNum(g.total, 2)}`,
                  `Records: ${fmtInt(g.count)}`,
                  `Avg Sales: ${fmtNum(g.avg, 2)}`,
                  "Note: OUT010, OUT017, OUT045 conflict",
                ];
              },
            },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: COLORS.grid },
            title: { display: true, text: "Total Sales (no currency)", font: { size: 11, weight: "600" } },
          },
          x: {
            grid: { display: false },
            ticks: { font: { size: 12, weight: "600" } },
          },
        },
      },
    });
  }

  function renderItemsTable(rows) {
    const map = new Map();
    for (const r of rows) {
      let e = map.get(r.i);
      if (!e) {
        e = { id: r.i, type: r.t, count: 0, total: 0 };
        map.set(r.i, e);
      }
      e.count += 1;
      e.total += r.s;
    }
    const items = Array.from(map.values()).map((e) => ({
      ...e,
      avg: e.total / e.count,
    }));

    items.sort((a, b) =>
      state.itemsTableMode === "top" ? b.total - a.total : a.total - b.total
    );
    const slice = items.slice(0, 8);

    els.itemsTableBody.innerHTML = "";
    for (const item of slice) {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td class="item-id-cell">${escapeHtml(item.id)}</td>
        <td>${escapeHtml(item.type)}</td>
        <td class="num">${fmtInt(item.count)}</td>
        <td class="num">${fmtNum(item.total, 2)}</td>
        <td class="num">${fmtNum(item.avg, 2)}</td>
      `;
      els.itemsTableBody.appendChild(tr);
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function renderNarrativeSections() {
    const s = state.summary;
    els.inconsistentRowCount.textContent = fmtInt(s.data_quality.inconsistent_size_rows);

    els.findingsList.innerHTML = "";
    for (const f of s.findings) {
      const li = document.createElement("li");
      li.className = "insight-item";
      li.innerHTML = `
        <div class="insight-title">
          <span>${escapeHtml(f.title)}</span>
          <span class="insight-metric">${escapeHtml(f.metric)}</span>
        </div>
        <p class="insight-detail">${escapeHtml(f.detail)}</p>
      `;
      els.findingsList.appendChild(li);
    }

    els.recommendationsList.innerHTML = "";
    s.recommendations.forEach((rec, idx) => {
      const div = document.createElement("div");
      div.className = "rec-card";
      div.innerHTML = `
        <h4 class="rec-title">${idx + 1}. ${escapeHtml(rec.title)}</h4>
        <p class="rec-meta"><strong>Finding:</strong> ${escapeHtml(rec.finding)}</p>
        <p class="rec-meta"><strong>Action to test:</strong> ${escapeHtml(rec.action)}</p>
        <p class="rec-meta"><strong>Success metric:</strong> ${escapeHtml(rec.metric)}</p>
      `;
      els.recommendationsList.appendChild(div);
    });

    els.limitationsList.innerHTML = "";
    for (const lim of s.limitations) {
      const li = document.createElement("li");
      li.textContent = lim;
      els.limitationsList.appendChild(li);
    }
  }

  function updateDashboard() {
    const rows = filterRecords();
    const hasRows = rows.length > 0;

    els.empty.classList.toggle("hidden", hasRows);
    els.content.classList.toggle("hidden", !hasRows);

    const activeCount = countActiveFilters(getActiveFilters());
    els.resetBtn.classList.toggle("has-filters", activeCount > 0);

    if (!hasRows) {
      els.scopeBadge.textContent = `Filtered: 0 of ${fmtInt(state.records.length)} records (${activeCount} active)`;
      return;
    }

    renderKPIs(rows);
    renderItemTypeChart(rows);
    renderOutletChart(rows);
    renderOutletTypeChart(rows);
    renderLocationTierChart(rows);
    renderFatContentChart(rows);
    renderOutletSizeChart(rows);
    renderItemsTable(rows);
  }

  function resetFilters() {
    els.filterItemType.value = "ALL";
    els.filterOutletType.value = "ALL";
    els.filterLocationTier.value = "ALL";
    els.filterFatContent.value = "ALL";
    updateDashboard();
  }

  function bindEvents() {
    [
      els.filterItemType,
      els.filterOutletType,
      els.filterLocationTier,
      els.filterFatContent,
    ].forEach((sel) => sel.addEventListener("change", updateDashboard));

    els.resetBtn.addEventListener("click", resetFilters);
    els.emptyResetBtn.addEventListener("click", resetFilters);

    document.querySelectorAll(".metric-toggle .toggle-btn[data-chart]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chartKey = btn.dataset.chart;
        const metric = btn.dataset.metric;
        btn.parentElement.querySelectorAll(".toggle-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const rows = filterRecords();
        if (chartKey === "itemType") {
          state.itemTypeMetric = metric;
          if (rows.length) renderItemTypeChart(rows);
        } else if (chartKey === "outlet") {
          state.outletMetric = metric;
          if (rows.length) renderOutletChart(rows);
        }
      });
    });

    els.btnTopItems.addEventListener("click", () => {
      state.itemsTableMode = "top";
      els.btnTopItems.classList.add("active");
      els.btnBottomItems.classList.remove("active");
      const rows = filterRecords();
      if (rows.length) renderItemsTable(rows);
    });

    els.btnBottomItems.addEventListener("click", () => {
      state.itemsTableMode = "bottom";
      els.btnBottomItems.classList.add("active");
      els.btnTopItems.classList.remove("active");
      const rows = filterRecords();
      if (rows.length) renderItemsTable(rows);
    });
  }

  async function init() {
    try {
      setChartDefaults();

      const [recordsRes, summaryRes] = await Promise.all([
        fetch("./data/records.json"),
        fetch("./data/summary.json"),
      ]);

      if (!recordsRes.ok || !summaryRes.ok) {
        throw new Error(`HTTP error loading JSON data (${recordsRes.status}, ${summaryRes.status}).`);
      }

      const [records, summary] = await Promise.all([
        recordsRes.json(),
        summaryRes.json(),
      ]);

      state.records = records;
      state.summary = summary;

      populateSelect(
        els.filterItemType,
        summary.filters.item_types,
        `All Item Types (${summary.filters.item_types.length})`
      );
      populateSelect(
        els.filterOutletType,
        summary.filters.outlet_types,
        `All Outlet Types (${summary.filters.outlet_types.length})`
      );
      populateSelect(
        els.filterLocationTier,
        summary.filters.location_tiers,
        `All Location Tiers (${summary.filters.location_tiers.length})`
      );
      populateSelect(
        els.filterFatContent,
        summary.filters.fat_contents,
        `All Fat Content (${summary.filters.fat_contents.length})`
      );

      renderNarrativeSections();
      bindEvents();

      els.loading.classList.add("hidden");
      updateDashboard();
    } catch (err) {
      console.error("Dashboard initialization error:", err);
      els.loading.classList.add("hidden");
      els.errorMsg.textContent = err.message || "Unexpected error loading dashboard data.";
      els.error.classList.remove("hidden");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
