// Inbox for messages sent from the public "تواصل معنا" form.
(function () {
  const ROLES = ["admin", "staff", "executive"];
  let loadedFor = "";

  const role = () => (typeof currentRole === "string" ? currentRole : "");
  const toast = (message) => (typeof showToast === "function" ? showToast(message) : alert(message));
  const failure = (error) => (typeof errorMessage === "function" ? errorMessage(error) : String(error?.message || error));

  function panel() {
    let element = document.getElementById("contactInboxPanel");
    if (element) return element;
    element = document.createElement("article");
    element.className = "admin-panel inbox-panel";
    element.id = "contactInboxPanel";
    element.hidden = true;
    element.innerHTML = `
      <div class="admin-panel-heading"><div><h2>رسائل التواصل</h2><p>رسائل الزوار من نموذج "تواصل معنا" في الموقع العام. رد عليهم على إيميلهم.</p></div>
        <button type="button" class="secondary-button" data-inbox-refresh>تحديث</button></div>
      <div class="inbox-list" data-inbox-list></div>
      <p class="admin-empty" data-inbox-empty>ما فيه رسائل بعد.</p>
      <table hidden><tbody></tbody></table>`;
    const anchor = document.getElementById("honorsPanel") || document.getElementById("hoursStatsPanel") || document.getElementById("accountTypeCard");
    anchor?.after(element);
    element.querySelector("[data-inbox-refresh]").addEventListener("click", () => load(true));
    return element;
  }

  function formatDate(value) {
    const date = value?.toDate ? value.toDate() : null;
    if (!date) return "";
    return new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { dateStyle: "medium", timeStyle: "short" }).format(date);
  }

  async function load(force = false) {
    const element = panel();
    const dashboard = document.getElementById("adminDashboard");
    const allowed = dashboard && !dashboard.hidden && ROLES.includes(role())
      && typeof signedInAdmin !== "undefined" && signedInAdmin && typeof db !== "undefined";
    element.hidden = !allowed;
    if (!allowed) {
      loadedFor = "";
      return;
    }
    const key = `${signedInAdmin.uid}:${role()}`;
    if (!force && loadedFor === key) return;
    loadedFor = key;
    try {
      const snapshot = await db.collection("contactMessages").orderBy("createdAt", "desc").limit(100).get();
      render(snapshot.docs);
    } catch (error) {
      console.warn("Contact messages could not be loaded.", error);
      loadedFor = "";
    }
  }

  function render(docs) {
    const element = panel();
    const list = element.querySelector("[data-inbox-list]");
    // New messages first, then the rest by date (already sorted).
    const sorted = [...docs].sort((a, b) => (a.data().status === "new" ? 0 : 1) - (b.data().status === "new" ? 0 : 1));
    element.querySelector("[data-inbox-empty]").hidden = sorted.length > 0;
    // A hidden table row per new message lets the "needs you now" card count them.
    element.querySelector("table tbody").replaceChildren(...sorted
      .filter((item) => item.data().status === "new")
      .map(() => {
        const row = document.createElement("tr");
        row.innerHTML = '<td><span class="status-pill status-pending">جديدة</span></td>';
        return row;
      }));
    list.replaceChildren(...sorted.map((item) => {
      const message = item.data();
      const card = document.createElement("article");
      card.className = `inbox-item${message.status === "new" ? " is-new" : ""}`;
      const head = document.createElement("div");
      head.className = "inbox-head";
      const who = document.createElement("strong");
      who.textContent = message.name || "زائر";
      const email = document.createElement("a");
      email.href = `mailto:${encodeURIComponent(message.email || "")}?subject=${encodeURIComponent("رد من وحدة التطوع")}`;
      email.textContent = message.email || "";
      email.dir = "ltr";
      const when = document.createElement("span");
      when.className = "inbox-date";
      when.textContent = formatDate(message.createdAt);
      const pill = document.createElement("span");
      pill.className = `status-pill status-${message.status === "new" ? "pending" : "accepted"}`;
      pill.textContent = message.status === "new" ? "جديدة" : "تم الرد";
      head.append(who, email, when, pill);
      const body = document.createElement("p");
      body.textContent = message.message || "";
      const actions = document.createElement("div");
      actions.className = "inbox-actions";
      const reply = document.createElement("a");
      reply.className = "role-save-button is-positive";
      reply.href = email.href;
      reply.textContent = "رد بالإيميل";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "role-save-button";
      toggle.textContent = message.status === "new" ? "تم الرد" : "إرجاع كجديدة";
      toggle.addEventListener("click", async () => {
        toggle.disabled = true;
        try {
          await item.ref.update({ status: message.status === "new" ? "done" : "new" });
          await load(true);
        } catch (error) {
          toggle.disabled = false;
          toast(failure(error));
        }
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "role-save-button is-danger";
      remove.textContent = "حذف";
      remove.addEventListener("click", async () => {
        if (!window.confirm(`حذف رسالة ${message.name || "الزائر"}؟ ما تقدر ترجعها.`)) return;
        remove.disabled = true;
        try {
          await item.ref.delete();
          await load(true);
        } catch (error) {
          remove.disabled = false;
          toast(failure(error));
        }
      });
      actions.append(reply, toggle, remove);
      card.append(head, body, actions);
      return card;
    }));
    window.NabdRefreshBadges?.();
  }

  function init() {
    const dashboard = document.getElementById("adminDashboard");
    if (!dashboard) return;
    const refresh = () => setTimeout(() => load(), 400);
    new MutationObserver(refresh).observe(dashboard, { attributes: true, attributeFilter: ["hidden"] });
    const label = document.getElementById("dashboardRoleLabel");
    if (label) new MutationObserver(refresh).observe(label, { childList: true, characterData: true, subtree: true });
    refresh();
  }

  window.NabdInbox = { reload: () => load(true) };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
