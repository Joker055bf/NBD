// Founder-only controls: team join requests for every team, and alerts to any volunteer.
(function () {
  "use strict";

  const JOIN_STATUS = { pending: "قيد المراجعة", accepted: "مقبول", rejected: "مرفوض" };
  let loadedFor = "";
  let busy = false;

  function signedInAs(roles) {
    const dashboard = document.getElementById("adminDashboard");
    return typeof currentRole === "string" && roles.includes(currentRole)
      && dashboard && !dashboard.hidden
      && typeof signedInAdmin !== "undefined" && signedInAdmin;
  }

  const isFounder = () => signedInAs(["admin"]);
  const canAlert = () => signedInAs(["admin", "staff"]);

  async function loadFounderControls(force = false) {
    if (!canAlert()) {
      loadedFor = "";
      return;
    }
    const key = `${signedInAdmin.uid}:${currentRole}`;
    if (busy || (!force && loadedFor === key)) return;
    busy = true;
    loadedFor = key;
    try {
      const [joinRequests, volunteers, teams] = await Promise.all([
        isFounder() ? db.collection("teamJoinRequests").get() : Promise.resolve(null),
        db.collection("volunteers").get(),
        db.collection("teams").get()
      ]);
      if (joinRequests) renderJoinRequests(joinRequests.docs, teams.docs);
      renderRecipients(volunteers.docs, teams.docs);
    } catch (error) {
      loadedFor = "";
      if (typeof showToast === "function") showToast(errorMessage(error));
    } finally {
      busy = false;
    }
  }

  function renderJoinRequests(requests, teams) {
    const rows = document.getElementById("founderJoinRequestRows");
    const empty = document.getElementById("founderJoinRequestsEmpty");
    const teamNames = new Map(teams.map((team) => [team.id, team.data().name]));
    const ordered = [...requests].sort((a, b) => {
      const pendingDiff = (b.data().status === "pending") - (a.data().status === "pending");
      if (pendingDiff) return pendingDiff;
      return (b.data().createdAt?.toMillis?.() || 0) - (a.data().createdAt?.toMillis?.() || 0);
    });
    rows.replaceChildren();
    empty.hidden = ordered.length > 0;
    ordered.forEach((item) => {
      const request = item.data();
      const status = request.status || "pending";
      const row = document.createElement("tr");
      rowCell(row, request.volunteerName || "متطوع");
      rowCell(row, teamNames.get(request.teamId) || request.teamName || "فريق");
      statusCell(row, status);
      const action = document.createElement("td");
      if (status === "pending") {
        const accept = document.createElement("button");
        accept.type = "button";
        accept.className = "role-save-button is-positive";
        accept.textContent = "قبول";
        const reject = document.createElement("button");
        reject.type = "button";
        reject.className = "role-save-button is-danger";
        reject.textContent = "رفض";
        accept.addEventListener("click", () => decide(item, "accepted", [accept, reject]));
        reject.addEventListener("click", () => decide(item, "rejected", [accept, reject]));
        action.append(accept, " ", reject);
      } else {
        action.textContent = JOIN_STATUS[status] || status;
      }
      row.append(action);
      rows.append(row);
    });
  }

  async function decide(item, status, buttons) {
    const request = item.data();
    let reviewNote = "";
    if (status === "rejected") {
      reviewNote = await askRejectionReason(`طلب انضمام ${request.volunteerName || "المتطوع"}`);
      if (reviewNote === null) return;
    }
    buttons.forEach((button) => { button.disabled = true; });
    try {
      const batch = db.batch();
      if (status === "accepted") {
        const volunteer = await db.collection("volunteers").doc(request.volunteerUid).get();
        if (!volunteer.exists) throw new Error("حساب المتطوع غير موجود.");
        const current = volunteer.data();
        if (current.teamId && current.teamId !== request.teamId) {
          const move = window.confirm(`${request.volunteerName || "المتطوع"} عضو في فريق آخر. تنقله لهذا الفريق؟`);
          if (!move) {
            buttons.forEach((button) => { button.disabled = false; });
            return;
          }
        }
        batch.update(volunteer.ref, { role: current.role || "volunteer", teamId: request.teamId });
      }
      batch.update(item.ref, status === "rejected" ? { status, reviewNote } : { status });
      await batch.commit();
      showToast(status === "accepted" ? "تم قبول الطلب وإضافة المتطوع للفريق." : "تم رفض طلب الانضمام.");
      await loadFounderControls(true);
    } catch (error) {
      buttons.forEach((button) => { button.disabled = false; });
      showToast(error.code ? errorMessage(error) : error.message);
    }
  }

  function renderRecipients(volunteers, teams) {
    const select = document.getElementById("founderNotificationRecipient");
    const teamNames = new Map(teams.map((team) => [team.id, team.data().name]));
    const options = volunteers
      .filter((item) => (item.data().role || "volunteer") === "volunteer")
      .map((item) => {
        const user = item.data();
        const team = user.teamId ? teamNames.get(user.teamId) : "";
        return {
          id: item.id,
          label: `${user.displayName || user.email || item.id}${team ? ` — ${team}` : ""}`
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label, "ar"));
    setSelectOptions(select, options, options.length ? "اختر متطوعًا" : "لا يوجد متطوعون");
    select.dataset.teams = JSON.stringify(Object.fromEntries(
      volunteers.map((item) => [item.id, item.data().teamId || ""])
    ));
  }

  function bindNotificationForm() {
    const form = document.getElementById("founderNotificationForm");
    if (!form) return;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!canAlert()) return;
      const data = new FormData(form);
      const recipientUid = String(data.get("recipientUid") || "");
      const message = String(data.get("message") || "").trim();
      if (!recipientUid || !message) return;
      const teams = JSON.parse(document.getElementById("founderNotificationRecipient").dataset.teams || "{}");
      const button = form.querySelector("button[type=submit]");
      button.disabled = true;
      try {
        await db.collection("notifications").add({
          teamId: teams[recipientUid] || "platform",
          createdBy: signedInAdmin.uid,
          recipientUid,
          message,
          type: String(data.get("type")),
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        form.reset();
        showToast("تم إرسال التنبيه.");
      } catch (error) {
        showToast(errorMessage(error));
      } finally {
        button.disabled = false;
      }
    });
  }

  function init() {
    bindNotificationForm();
    const dashboard = document.getElementById("adminDashboard");
    if (dashboard) {
      new MutationObserver(() => loadFounderControls()).observe(dashboard, { attributes: true, attributeFilter: ["hidden"] });
    }
    loadFounderControls();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
