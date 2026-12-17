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
    // Button-only columns (action, profile link) are not exported.
    const skip = ["الإجراء", "إجراء", "الملف"];
    // Preferred order for volunteer tables: name, status, rank, team, email, phone. Other columns keep their place after these.
    const ORDER = { "الاسم": 1, "المتطوع": 1, "الحالة": 2, "الرتبة": 3, "الدور": 3, "الفريق": 4, "البريد": 5, "البريد الإلكتروني": 5, "الرقم": 6, "رقم الجوال": 6, "الجوال": 6 };
    const rank = (label) => ORDER[label] ?? 99;
    const columns = headings
      .map((label, index) => ({ label, index }))
      .filter((column) => !skip.includes(column.label))
      .sort((a, b) => rank(a.label) - rank(b.label) || a.index - b.index);
    const rows = [...table.querySelectorAll("tbody tr")].filter((row) => !row.hidden);
    if (!rows.length) {
      if (typeof showToast === "function") showToast("لا توجد بيانات لتصديرها.");
      return;
    }
    // Excel reads an HTML table saved as .xls with every cell in its own column,
    // whatever the computer's list separator is (the CSV version put a whole row in one cell).
    const escape = (value) => String(value).replace(/\s+/g, " ").trim()
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const cellText = (cell) => {
      if (!cell) return "";
      const control = cell.querySelector("select");
      return control ? control.options[control.selectedIndex]?.text || "" : cell.textContent;
    };
    const headerCells = columns.map((column) => `<th>${escape(column.label)}</th>`).join("");
    const bodyRows = rows.map((row) => `<tr>${columns
      .map((column) => `<td>${escape(cellText(row.cells[column.index]))}</td>`).join("")}</tr>`).join("");
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"></head><body dir="rtl"><table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></body></html>`;
    const blob = new Blob(["\ufeff" + html], { type: "application/vnd.ms-excel;charset=utf-8" });
    const link = document.createElement("a");
    const date = new Date().toISOString().slice(0, 10);
    link.href = URL.createObjectURL(blob);
    link.download = `${panelTitle(wrap)} ${date}.xls`.replace(/[\\/:*?"<>|]/g, "-");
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
  // "What needs you now": one card listing every section with pending items.
  function renderTodo() {
    const dashboard = document.getElementById("adminDashboard");
    let card = document.getElementById("adminTodoCard");
    if (!card) {
      card = document.createElement("section");
      card.id = "adminTodoCard";
      card.className = "admin-todo-card";
      card.setAttribute("aria-live", "polite");
      const anchor = document.getElementById("accountTypeCard");
      if (!anchor) return;
      anchor.before(card);
    }
    if (!dashboard || dashboard.hidden) {
      card.hidden = true;
      return;
    }
    const items = [...document.querySelectorAll("#adminQuickMenu [data-admin-section]")]
      .map((button) => {
        const badge = button.querySelector(".admin-nav-badge");
        const label = [...button.childNodes]
          .filter((node) => !(node.classList && node.classList.contains("admin-nav-badge")))
          .map((node) => node.textContent).join("").trim();
        const roleLabel = typeof adminNavigationLabels === "object"
          ? adminNavigationLabels[currentRole]?.[button.dataset.adminSection] : "";
        return { button, label: roleLabel || label, count: badge ? parseInt(badge.textContent, 10) || 0 : 0 };
      })
      .filter((item) => item.count > 0);
    // Panels that hold pending work but have no menu button of their own.
    const extraPanels = {
      admin: [["staffInitiativeRequestsPanel", "طلبات المبادرات"], ["founderJoinRequestsPanel", "طلبات الانضمام للفرق"], ["contactInboxPanel", "رسائل التواصل"], ["certDesignPanel", "شهادات بانتظار المراجعة"]],
      staff: [["staffParticipationPanel", "طلبات المشاركة"], ["contactInboxPanel", "رسائل التواصل"]],
      executive: [["contactInboxPanel", "رسائل التواصل"], ["certDesignPanel", "شهادات بانتظار المراجعة"]]
    }[typeof currentRole === "string" ? currentRole : ""] || [];
    extraPanels.forEach(([id, label]) => {
      const panel = document.getElementById(id);
      if (!panel || panel.closest("[hidden]")) return;
      const count = panel.querySelectorAll("tbody .status-pill.status-pending").length;
      if (!count) return;
      items.push({
        label,
        count,
        button: { click: () => panel.scrollIntoView({ behavior: "smooth", block: "start" }) }
      });
    });
    card.hidden = false;
    card.replaceChildren();
    const title = document.createElement("h2");
    title.textContent = items.length ? "المطلوب منك الآن" : "ما فيه شي ينتظرك الحين";
    card.append(title);
    if (!items.length) {
      card.classList.add("is-clear");
      const note = document.createElement("p");
      note.textContent = "كل الطلبات تمت مراجعتها. أي طلب جديد بيظهر هنا.";
      card.append(note);
      return;
    }
    card.classList.remove("is-clear");
    const list = document.createElement("div");
    list.className = "admin-todo-list";
    items.forEach((item) => {
      const action = document.createElement("button");
      action.type = "button";
      action.className = "admin-todo-item";
      const count = document.createElement("strong");
      count.textContent = item.count > 99 ? "99+" : String(item.count);
      const label = document.createElement("span");
      label.textContent = item.label;
      const go = document.createElement("em");
      go.textContent = "راجعها ←";
      action.append(count, label, go);
      action.addEventListener("click", () => item.button.click());
      list.append(action);
    });
    card.append(list);
  }

  function scheduleBadges() {
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(updateBadges, 150);
  }
  window.NabdRefreshBadges = scheduleBadges;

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
    renderTodo();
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


  const ACCOUNT_TYPES = {
    admin: {
      name: "المؤسس",
      icon: '<svg viewBox="0 0 24 24"><path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg>',
      perms: ["كل الصلاحيات", "نشر المبادرات", "إدارة الحسابات والرتب", "الفرق والتقارير والشهادات", "الخطابات والأرشيف"]
    },
    executive: {
      name: "الإدارة التنفيذية",
      icon: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
      perms: ["قبول طلبات المشاركة", "ملخص الأداء العام", "ساعات الشهادات", "إدارة رتب المستخدمين", "خطابات الإدارة التنفيذية", "الاطلاع على الأرشيف"]
    },
    staff: {
      name: "إدارة العمل التطوعي",
      icon: '<svg viewBox="0 0 24 24"><path d="M9 4h6l1 2h3v15H5V6h3z"/><path d="m9 13 2 2 4-4"/></svg>',
      perms: ["إضافة الفرق", "قبول طلبات المشاركة", "مراجعة المبادرات والتقارير", "الساعات والشهادات", "الخطابات والأرشيف"]
    },
    leader: {
      name: "قائد الفريق",
      icon: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M18 20a6 6 0 0 0-3-5"/></svg>',
      perms: ["إدارة أعضاء فريقك", "طلبات الانضمام والمشاركة", "طلب مبادرات لفريقك", "تقارير الإغلاق", "طلب الشهادات"]
    }
  };

  function renderAccountType() {
    const card = document.getElementById("accountTypeCard");
    const dashboard = document.getElementById("adminDashboard");
    const chip = document.getElementById("adminTopbarChip");
    const sessionRole = document.getElementById("adminSessionRole");
    const role = typeof currentRole === "string" ? currentRole : "";
    const type = ACCOUNT_TYPES[role];
    const signedIn = dashboard && !dashboard.hidden && type;
    document.body.dataset.accountRole = signedIn ? role : "";
    if (!card) return;
    card.hidden = !signedIn;
    sessionRole.hidden = !signedIn;
    if (!signedIn) {
      if (chip) chip.textContent = "بوابة الإدارة";
      return;
    }
    card.dataset.role = role;
    document.getElementById("accountTypeIcon").innerHTML = type.icon;
    document.getElementById("accountTypeName").textContent = type.name;
    const perms = document.getElementById("accountTypePerms");
    perms.replaceChildren(...type.perms.map((text) => {
      const item = document.createElement("li");
      item.textContent = text;
      return item;
    }));
    const scope = document.getElementById("accountTypeScope");
    const teamName = role === "leader" ? document.getElementById("leaderTeamName")?.textContent.trim() : "";
    scope.hidden = !teamName;
    scope.textContent = teamName ? `فريق: ${teamName}` : "";
    sessionRole.textContent = type.name;
    sessionRole.dataset.role = role;
    if (chip) chip.textContent = `بوابة الإدارة · ${type.name}`;
  }


  const STATS_ROLES = ["admin", "staff", "executive"];
  const MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  const PERIODS = {
    month: { label: "هذا الشهر", months: 1 },
    quarter: { label: "آخر ٣ أشهر", months: 3 },
    half: { label: "آخر ٦ أشهر", months: 6 },
    year: { label: "آخر ١٢ شهر", months: 12 },
    all: { label: "كل الفترات", months: 0 }
  };
  let statsLoadedFor = "";
  let statsData = null;

  function statsPanel() {
    let panel = document.getElementById("hoursStatsPanel");
    if (panel) return panel;
    panel = document.createElement("article");
    panel.className = "admin-panel hours-stats-panel";
    panel.id = "hoursStatsPanel";
    panel.hidden = true;
    const periodOptions = Object.entries(PERIODS)
      .map(([key, period]) => `<option value="${key}"${key === "half" ? " selected" : ""}>${period.label}</option>`).join("");
    panel.innerHTML = `
      <div class="admin-panel-heading"><div><h2>إحصائيات الأداء</h2><p>الساعات المعتمدة في الشهادات الصادرة، ومقارنة الفرق.</p></div>
        <div class="hours-stats-controls">
          <label class="hours-period"><span>الفترة</span><select class="dialog-input hours-period-select">${periodOptions}</select></label>
          <button type="button" class="secondary-button hours-stats-refresh">تحديث</button>
          <button type="button" class="secondary-button hours-stats-print">طباعة التقرير</button>
        </div></div>
      <div class="hours-stats-kpis">
        <div><span>إجمالي الساعات</span><strong data-stat="hours">0</strong></div>
        <div><span>الشهادات الصادرة</span><strong data-stat="certs">0</strong></div>
        <div><span>متطوعون موثّقة ساعاتهم</span><strong data-stat="volunteers">0</strong></div>
        <div><span>متوسط الساعات للمتطوع</span><strong data-stat="avg">0</strong></div>
      </div>
      <div class="hours-stats-body">
        <section><h3 data-stat="chart-title">الساعات حسب الشهر</h3><div class="hours-chart" data-stat="chart"></div></section>
        <section><h3>أكثر المتطوعين ساعات</h3><ol class="hours-top" data-stat="top"></ol></section>
      </div>
      <p class="admin-empty hours-stats-empty" hidden>لا توجد شهادات صادرة في هذه الفترة.</p>
      <section class="team-compare">
        <h3>مقارنة الفرق</h3>
        <div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>الفريق</th><th>الأعضاء</th><th>المبادرات</th><th>الساعات</th><th>نسبة الحضور</th></tr></thead><tbody data-stat="teams"></tbody></table>
        <p class="admin-empty" data-stat="teams-empty" hidden>لا توجد فرق بعد.</p></div>
      </section>`;
    const anchor = document.getElementById("accountTypeCard");
    anchor?.after(panel);
    panel.querySelector(".hours-stats-refresh").addEventListener("click", () => loadHoursStats(true));
    panel.querySelector(".hours-stats-print").addEventListener("click", printStatsReport);
    panel.querySelector(".hours-period-select").addEventListener("change", () => {
      if (statsData) renderHoursStats();
    });
    return panel;
  }

  function printStatsReport() {
    const panel = statsPanel();
    const select = panel.querySelector(".hours-period-select");
    const period = select.options[select.selectedIndex]?.text || "";
    let header = panel.querySelector(".print-report-header");
    if (!header) {
      header = document.createElement("div");
      header.className = "print-report-header";
      panel.prepend(header);
    }
    const today = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { dateStyle: "long" }).format(new Date());
    header.innerHTML = "<strong>وحدة التطوع</strong><span></span>";
    header.querySelector("span").textContent = `تقرير الأداء · ${period} · ${today}`;
    document.body.classList.add("printing-stats");
    const done = () => {
      document.body.classList.remove("printing-stats");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1500);
  }

  function toDate(value) {
    if (value?.toDate) return value.toDate();
    if (typeof value === "string" && value) {
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
    return null;
  }

  function certificateDate(certificate) {
    return toDate(certificate.issuedAt) || toDate(certificate.updatedAt)
      || toDate(certificate.createdAt) || toDate(certificate.initiativeDate);
  }

  async function loadHoursStats(force = false) {
    const role = typeof currentRole === "string" ? currentRole : "";
    const dashboard = document.getElementById("adminDashboard");
    const panel = statsPanel();
    const allowed = STATS_ROLES.includes(role) && dashboard && !dashboard.hidden
      && typeof db !== "undefined" && typeof signedInAdmin !== "undefined" && signedInAdmin;
    panel.hidden = !allowed;
    if (!allowed) {
      statsLoadedFor = "";
      return;
    }
    const key = `${signedInAdmin.uid}:${role}`;
    if (!force && statsLoadedFor === key) return;
    statsLoadedFor = key;
    try {
      const [certificates, teams, volunteers, initiatives, reports] = await Promise.all(
        ["certificates", "teams", "volunteers", "initiatives", "reports"].map((name) => db.collection(name).get())
      );
      const data = (snapshot) => snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      statsData = {
        certificates: data(certificates).filter((item) => (item.status || "issued") === "issued"),
        teams: data(teams),
        volunteers: data(volunteers),
        initiatives: data(initiatives),
        reports: data(reports)
      };
      renderHoursStats();
      publishImpactNumbers();
    } catch (error) {
      console.warn("Statistics could not be loaded.", error);
      panel.hidden = true;
      statsLoadedFor = "";
    }
  }

  // Keeps the visitor-facing impact numbers on the public site current.
  async function publishImpactNumbers() {
    if (!statsData || typeof firebase === "undefined") return;
    const hours = statsData.certificates.reduce((sum, item) => sum + (Number(item.hours) || 0), 0);
    const summary = {
      hours: Math.round(hours * 10) / 10,
      volunteers: statsData.volunteers.length,
      initiatives: statsData.initiatives.filter((item) => ["open", "closed"].includes(item.status)).length,
      teams: statsData.teams.length,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    try {
      await db.collection("publicStats").doc("summary").set(summary);
    } catch (error) {
      console.warn("Public impact numbers could not be updated.", error);
    }
  }

  function periodStart(periodKey) {
    const months = PERIODS[periodKey]?.months || 0;
    if (!months) return null;
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);
  }

  function renderHoursStats() {
    const panel = statsPanel();
    const periodKey = panel.querySelector(".hours-period-select").value;
    const from = periodStart(periodKey);
    const inPeriod = (date) => !from || (date && date >= from);
    const certificates = statsData.certificates.filter((item) => inPeriod(certificateDate(item)));
    const set = (name, value) => { panel.querySelector(`[data-stat="${name}"]`).textContent = value; };
    const format = (value) => Number(value.toFixed(1)).toLocaleString("ar-SA");
    const totalHours = certificates.reduce((sum, item) => sum + (Number(item.hours) || 0), 0);
    const byVolunteer = new Map();
    certificates.forEach((item) => {
      const id = item.volunteerUid || item.volunteerName || "?";
      const entry = byVolunteer.get(id) || { name: item.volunteerName || "متطوع", hours: 0 };
      entry.hours += Number(item.hours) || 0;
      byVolunteer.set(id, entry);
    });
    set("hours", format(totalHours));
    set("certs", certificates.length.toLocaleString("ar-SA"));
    set("volunteers", byVolunteer.size.toLocaleString("ar-SA"));
    set("avg", byVolunteer.size ? format(totalHours / byVolunteer.size) : "0");
    panel.querySelector(".hours-stats-empty").hidden = certificates.length > 0;
    panel.querySelector(".hours-stats-body").hidden = certificates.length === 0;

    const now = new Date();
    const monthCount = Math.min(PERIODS[periodKey]?.months || 12, 12);
    const months = [];
    for (let back = monthCount - 1; back >= 0; back -= 1) {
      const date = new Date(now.getFullYear(), now.getMonth() - back, 1);
      months.push({ key: `${date.getFullYear()}-${date.getMonth()}`, label: MONTHS_AR[date.getMonth()], hours: 0 });
    }
    set("chart-title", periodKey === "all" ? "الساعات في آخر ١٢ شهر" : "الساعات حسب الشهر");
    certificates.forEach((item) => {
      const date = certificateDate(item);
      if (!date) return;
      const month = months.find((entry) => entry.key === `${date.getFullYear()}-${date.getMonth()}`);
      if (month) month.hours += Number(item.hours) || 0;
    });
    const max = Math.max(1, ...months.map((month) => month.hours));
    const chart = panel.querySelector('[data-stat="chart"]');
    chart.style.gridTemplateColumns = `repeat(${months.length}, 1fr)`;
    chart.replaceChildren(...months.map((month) => {
      const column = document.createElement("div");
      column.className = "hours-chart-col";
      column.title = `${month.label}: ${format(month.hours)} ساعة`;
      const value = document.createElement("span");
      value.className = "hours-chart-value";
      value.textContent = month.hours ? format(month.hours) : "";
      const bar = document.createElement("span");
      bar.className = "hours-chart-bar";
      bar.style.height = `${Math.max(month.hours ? 6 : 2, (month.hours / max) * 100)}%`;
      const label = document.createElement("span");
      label.className = "hours-chart-label";
      label.textContent = month.label;
      column.append(value, bar, label);
      return column;
    }));

    const top = panel.querySelector('[data-stat="top"]');
    const leaders = [...byVolunteer.values()].sort((a, b) => b.hours - a.hours).slice(0, 5);
    top.replaceChildren(...leaders.map((entry) => {
      const item = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = entry.name;
      const hours = document.createElement("strong");
      hours.textContent = `${format(entry.hours)} ساعة`;
      item.append(name, hours);
      return item;
    }));

    // Team comparison for the same period.
    const teamRows = statsData.teams.map((team) => {
      const members = statsData.volunteers.filter((volunteer) => volunteer.teamId === team.id).length;
      const initiatives = statsData.initiatives
        .filter((initiative) => initiative.teamId === team.id && inPeriod(toDate(initiative.date))).length;
      const hours = certificates
        .filter((certificate) => certificate.teamId === team.id)
        .reduce((sum, certificate) => sum + (Number(certificate.hours) || 0), 0);
      const attendance = statsData.reports
        .filter((report) => report.teamId === team.id && inPeriod(toDate(report.createdAt)))
        .reduce((totals, report) => {
          const summary = report.attendanceSummary || {};
          totals.present += Number(summary.present) || 0;
          totals.registered += Number(summary.registered) || 0;
          return totals;
        }, { present: 0, registered: 0 });
      const rate = attendance.registered ? Math.round((attendance.present / attendance.registered) * 100) : null;
      return { name: team.name || "فريق", members, initiatives, hours, rate };
    }).sort((a, b) => b.hours - a.hours || b.initiatives - a.initiatives);
    const body = panel.querySelector('[data-stat="teams"]');
    panel.querySelector('[data-stat="teams-empty"]').hidden = teamRows.length > 0;
    body.replaceChildren(...teamRows.map((team) => {
      const row = document.createElement("tr");
      [team.name, team.members.toLocaleString("ar-SA"), team.initiatives.toLocaleString("ar-SA"),
        format(team.hours), team.rate === null ? "—" : `${team.rate.toLocaleString("ar-SA")}٪`]
        .forEach((value) => {
          const cell = document.createElement("td");
          cell.textContent = value;
          row.append(cell);
        });
      return row;
    }));
    if (typeof labelAdminTableCells === "function") labelAdminTableCells();
  }

  function init() {
    document.querySelectorAll(".admin-dashboard .admin-table-wrap").forEach(addTableTools);
    const dashboard = document.getElementById("adminDashboard");
    if (dashboard) {
      new MutationObserver(() => {
        scheduleBadges();
        renderAccountType();
        loadHoursStats();
      }).observe(dashboard, { attributes: true, attributeFilter: ["hidden"] });
    }
    ["dashboardRoleLabel", "leaderTeamName"].forEach((id) => {
      const node = document.getElementById(id);
      if (node) new MutationObserver(renderAccountType).observe(node, { childList: true, characterData: true, subtree: true });
    });
    renderAccountType();
    scheduleBadges();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
