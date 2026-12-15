// Admin extras: table search, Excel (CSV) export, and pending-count badges on the menu.
(function () {
  "use strict";

  function rowText(row) {
    return row.textContent.replace(/\s+/g, " ").trim().toLowerCase();
  }

  function applyFilter(wrap) {
    const input = wrap.previousElementSibling?.querySelector(".table-tools-search");
    const body = wrap.querySelector("tbody");
    if (!input || !body) return;
    const term = input.value.trim().toLowerCase();
    let shown = 0;
    [...body.rows].forEach((row) => {
      const match = !term || rowText(row).includes(term);
      row.hidden = !match;
      if (match) shown += 1;
    });
    const total = body.rows.length;
    wrap.previousElementSibling.hidden = total === 0;
    const count = wrap.previousElementSibling.querySelector(".table-tools-count");
    count.textContent = term ? `${shown} من ${total}` : `${total}`;
    let noMatch = wrap.querySelector(".table-tools-nomatch");
    if (term && total && !shown) {
      if (!noMatch) {
        noMatch = document.createElement("p");
        noMatch.className = "admin-empty table-tools-nomatch";
        noMatch.textContent = "لا توجد نتائج مطابقة للبحث.";
        wrap.append(noMatch);
      }
    } else if (noMatch) {
      noMatch.remove();
    }
  }

  function csvValue(value) {
    const text = String(value).replace(/\s+/g, " ").trim();
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function panelTitle(wrap) {
    const group = wrap.previousElementSibling?.previousElementSibling;
    const groupTitle = group?.classList?.contains("admin-table-group-title") ? group.textContent.trim() : "";
    const heading = wrap.closest(".admin-panel")?.querySelector("h2")?.textContent.trim() || "جدول";
    return groupTitle ? `${heading} - ${groupTitle}` : heading;
  }

  function exportTable(wrap) {
    const table = wrap.querySelector("table");
    const headings = [...table.querySelectorAll("thead th")].map((th) => th.textContent.trim());
    const keep = headings.map((label) => label !== "الإجراء" && label !== "إجراء");
    const rows = [...table.querySelectorAll("tbody tr")].filter((row) => !row.hidden);
    if (!rows.length) {
      if (typeof showToast === "function") showToast("لا توجد بيانات لتصديرها.");
      return;
    }
    const lines = [headings.filter((_, i) => keep[i]).map(csvValue).join(",")];
    rows.forEach((row) => {
      lines.push([...row.cells].filter((_, i) => keep[i] !== false).map((cell) => {
        const control = cell.querySelector("select");
        return csvValue(control ? control.options[control.selectedIndex]?.text || "" : cell.textContent);
      }).join(","));
    });
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    const date = new Date().toISOString().slice(0, 10);
    link.href = URL.createObjectURL(blob);
    link.download = `${panelTitle(wrap)} ${date}.csv`.replace(/[\\/:*?"<>|]/g, "-");
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function addTableTools(wrap) {
    if (!wrap.querySelector("table tbody") || wrap.dataset.tools) return;
    wrap.dataset.tools = "1";
    const bar = document.createElement("div");
    bar.className = "table-tools";
    bar.innerHTML = `
      <label class="table-tools-field">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input class="table-tools-search" type="search" placeholder="بحث في الجدول" aria-label="بحث في الجدول" />
      </label>
      <span class="table-tools-count" title="عدد الصفوف"></span>
      <button class="table-tools-export" type="button" title="تنزيل الجدول كملف يفتح في Excel">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>
        <span>تصدير Excel</span>
      </button>`;
    wrap.before(bar);
    bar.querySelector(".table-tools-search").addEventListener("input", () => applyFilter(wrap));
    bar.querySelector(".table-tools-export").addEventListener("click", () => exportTable(wrap));
    new MutationObserver(() => {
      applyFilter(wrap);
      scheduleBadges();
    }).observe(wrap.querySelector("tbody"), { childList: true });
    applyFilter(wrap);
  }

  let badgeTimer = 0;
  function scheduleBadges() {
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(updateBadges, 150);
  }

  function updateBadges() {
    const role = typeof currentRole === "string" ? currentRole : "";
    const targets = (typeof adminNavigationTargets === "object" && adminNavigationTargets[role]) || {};
    document.querySelectorAll("#adminQuickMenu [data-admin-section]").forEach((button) => {
      const selector = targets[button.dataset.adminSection];
      const target = selector ? document.querySelector(selector) : null;
      const scope = target?.closest(".admin-panel") || target;
      const count = scope ? scope.querySelectorAll("tbody .status-pill.status-pending").length : 0;
      let badge = button.querySelector(".admin-nav-badge");
      if (count) {
        if (!badge) {
          badge = document.createElement("span");
          badge.className = "admin-nav-badge";
          button.append(badge);
        }
        badge.textContent = count > 99 ? "99+" : String(count);
        badge.title = `${count} قيد المراجعة`;
      } else if (badge) {
        badge.remove();
      }
    });
    const total = [...document.querySelectorAll("#adminQuickMenu .admin-nav-badge")]
      .reduce((sum, badge) => sum + (parseInt(badge.textContent, 10) || 0), 0);
    const toggle = document.querySelector("[aria-controls='adminQuickMenu']");
    if (toggle) {
      let dot = toggle.querySelector(".admin-nav-badge");
      if (total) {
        if (!dot) {
          dot = document.createElement("span");
          dot.className = "admin-nav-badge";
          toggle.append(dot);
        }
        dot.textContent = total > 99 ? "99+" : String(total);
      } else if (dot) {
        dot.remove();
      }
    }
  }

  function init() {
    document.querySelectorAll(".admin-dashboard .admin-table-wrap").forEach(addTableTools);
    const dashboard = document.getElementById("adminDashboard");
    if (dashboard) {
      new MutationObserver(scheduleBadges).observe(dashboard, { attributes: true, attributeFilter: ["hidden"] });
    }
    scheduleBadges();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
