// Messages between the founder (admin), executive management and team leaders.
// A message goes to a whole group (for example "all leaders") or to one person who replies.
(function () {
  const GROUPS = {
    admin: { label: "المؤسس", targets: [["executive", "الإدارة التنفيذية"], ["leader", "كل القادة"], ["person", "شخص محدد"]] },
    executive: { label: "الإدارة التنفيذية", targets: [["admin", "المؤسس"], ["leader", "كل القادة"], ["person", "شخص محدد"]] },
    leader: { label: "القادة", targets: [["admin", "المؤسس"], ["management", "إدارة العمل التطوعي"]] },
    staff: { label: "إدارة العمل التطوعي", targets: [["admin", "المؤسس"], ["executive", "الإدارة التنفيذية"], ["leader", "كل القادة"], ["person", "شخص محدد"]] }
  };
  let loadedFor = "";
  let myName = "";
  let replyTo = null;
  let people = [];

  const role = () => (typeof currentRole === "string" ? currentRole : "");
  const toast = (message) => (typeof showToast === "function" ? showToast(message) : alert(message));
  const failure = (error) => (typeof errorMessage === "function" ? errorMessage(error) : String(error?.message || error));
  const stamp = () => firebase.firestore.FieldValue.serverTimestamp();
  const dateText = (value) => (value?.toDate ? value.toDate().toLocaleString("ar-SA") : "");
  const sortNewest = (items) => items.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));

  function panel() {
    let element = document.getElementById("staffMessagesPanel");
    if (element) return element;
    element = document.createElement("article");
    element.className = "admin-panel staff-messages-panel";
    element.id = "staffMessagesPanel";
    element.hidden = true;
    element.innerHTML = `
      <div class="admin-panel-heading"><div><h2>الرسائل الداخلية</h2><p>رسائل بين المؤسس والإدارة التنفيذية والقادة. ترسل لمجموعة أو ترد على شخص.</p></div></div>
      <form class="mail-compose" data-message-form>
        <p class="mail-reply-note" data-message-reply hidden></p>
        <label class="field-label" for="messageTo">إلى</label>
        <select class="dialog-input" id="messageTo" data-message-to></select>
        <select class="dialog-input" id="messagePerson" aria-label="الشخص المحدد" data-message-person hidden></select>
        <label class="field-label" for="messageSubject">الموضوع</label>
        <input class="dialog-input" id="messageSubject" maxlength="120" required />
        <label class="field-label" for="messageBody">الرسالة</label>
        <textarea class="dialog-input" id="messageBody" rows="4" maxlength="2000" required></textarea>
        <div class="mail-actions">
          <button type="button" class="secondary-button" data-message-cancel hidden>إلغاء الرد</button>
          <button type="submit" class="primary-button" data-message-send>إرسال</button>
        </div>
      </form>
      <h3 class="partners-list-title">الوارد والمرسل</h3>
      <div class="mail-list" data-message-list></div>
      <p class="admin-empty" data-message-empty hidden>ما فيه رسائل بعد.</p>`;
    const anchor = document.getElementById("partnersPanel") || document.getElementById("hoursStatsPanel") || document.getElementById("accountTypeCard");
    anchor?.after(element);

    element.querySelector("[data-message-cancel]").addEventListener("click", () => setReply(null));
    element.querySelector("[data-message-to]").addEventListener("change", (event) => {
      element.querySelector("[data-message-person]").hidden = event.target.value !== "person";
    });
    element.querySelector("[data-message-form]").addEventListener("submit", async (event) => {
      event.preventDefault();
      const subject = element.querySelector("#messageSubject").value.trim();
      const body = element.querySelector("#messageBody").value.trim();
      if (subject.length < 2) return toast("اكتب موضوع الرسالة (حرفين على الأقل).");
      if (!body) return toast("اكتب نص الرسالة.");
      const select = element.querySelector("[data-message-to]");
      let target = { toRole: select.value, toUid: "" };
      if (replyTo) target = { toRole: replyTo.toRole, toUid: replyTo.toUid };
      if (!replyTo && select.value === "person") {
        const picked = people.find((item) => item.uid === element.querySelector("[data-message-person]").value);
        if (!picked) return toast("اختر الشخص.");
        target = { toRole: picked.role, toUid: picked.uid };
      }
      if (!target.toRole) return toast("اختر المرسل إليه.");
      const button = element.querySelector("[data-message-send]");
      button.disabled = true;
      try {
        // "إدارة العمل التطوعي" means the founder and the executive team: the same message goes to both groups.
        const recipients = target.toRole === "management" ? ["admin", "executive", "staff"] : [target.toRole];
        await Promise.all(recipients.map((toRole) => db.collection("staffMessages").add({
          fromUid: signedInAdmin.uid,
          fromName: myName || "مستخدم",
          fromRole: role(),
          toRole,
          toUid: target.toUid,
          subject,
          body,
          createdAt: stamp()
        })));
        element.querySelector("#messageSubject").value = "";
        element.querySelector("#messageBody").value = "";
        setReply(null);
        toast("تم إرسال الرسالة.");
        await load(true);
      } catch (error) {
        toast(failure(error));
      } finally {
        button.disabled = false;
      }
    });
    return element;
  }

  function setReply(mail) {
    const element = panel();
    replyTo = mail;
    const note = element.querySelector("[data-message-reply]");
    const select = element.querySelector("[data-message-to]");
    const cancel = element.querySelector("[data-message-cancel]");
    if (mail) {
      note.textContent = `رد على: ${mail.fromName}`;
      note.hidden = false;
      select.disabled = true;
      cancel.hidden = false;
    } else {
      note.hidden = true;
      select.disabled = false;
      cancel.hidden = true;
    }
    element.querySelector("#messageSubject").focus();
  }

  function fillTargets() {
    const select = panel().querySelector("[data-message-to]");
    const groups = GROUPS[role()]?.targets || [];
    const person = panel().querySelector("[data-message-person]");
    if (person) {
      person.replaceChildren(...people.map((item) => {
        const option = document.createElement("option");
        option.value = item.uid;
        option.textContent = `${item.name} (${item.role === "executive" ? "تنفيذي" : "قائد"})`;
        return option;
      }));
    }
    select.replaceChildren(...groups.map(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      return option;
    }));
  }

  function renderList(messages) {
    const element = panel();
    const list = element.querySelector("[data-message-list]");
    list.replaceChildren();
    element.querySelector("[data-message-empty]").hidden = messages.length > 0;
    messages.forEach((mail) => {
      const row = document.createElement("article");
      row.className = "partner-row";
      const copy = document.createElement("div");
      copy.className = "partner-row-copy";
      const subject = document.createElement("strong");
      subject.textContent = mail.subject;
      const note = document.createElement("small");
      const mine = mail.fromUid === signedInAdmin.uid;
      const to = mail.toUid ? "شخص محدد" : (GROUPS[mail.toRole]?.label || mail.toRole);
      note.textContent = mine
        ? `إلى: ${to} · ${dateText(mail.createdAt)}`
        : `من: ${mail.fromName} · ${dateText(mail.createdAt)}`;
      copy.append(subject, note);
      const body = document.createElement("p");
      body.className = "mail-body-preview";
      body.textContent = mail.body;
      row.append(copy);
      if (!mine) {
        const reply = document.createElement("button");
        reply.type = "button";
        reply.className = "secondary-button";
        reply.textContent = "رد";
        reply.addEventListener("click", () => setReply(mail));
        row.append(reply);
      }
      list.append(row, body);
    });
  }

  async function load(force = false) {
    const element = panel();
    const dashboard = document.getElementById("adminDashboard");
    const allowed = dashboard && !dashboard.hidden && Boolean(GROUPS[role()])
      && typeof signedInAdmin !== "undefined" && signedInAdmin && typeof db !== "undefined" && db;
    if (element.hidden !== !allowed) element.hidden = !allowed;
    if (!allowed) {
      loadedFor = "";
      return;
    }
    const key = `${signedInAdmin.uid}:${role()}`;
    if (!force && loadedFor === key) return;
    loadedFor = key;
    fillTargets();
    try {
      if (!myName) {
        const own = await db.collection(role() === "admin" ? "adminAccounts" : "volunteers").doc(signedInAdmin.uid).get();
        myName = own.data()?.displayName || own.data()?.email || "";
      }
      // Admin and executive can see leaders and executives to pick one person.
      if (role() === "admin" || role() === "executive" || role() === "staff") {
        const peopleSnap = await db.collection("volunteers").where("role", "in", ["leader", "executive"]).get();
        people = peopleSnap.docs
          .map((item) => ({ uid: item.id, role: item.data().role, name: item.data().displayName || item.data().email || "" }))
          .filter((item) => item.name && item.uid !== signedInAdmin.uid);
      } else {
        people = [];
      }
      fillTargets();
      const group = role();
      const [sent, personal, groupSnap] = await Promise.all([
        db.collection("staffMessages").where("fromUid", "==", signedInAdmin.uid).limit(100).get(),
        db.collection("staffMessages").where("toUid", "==", signedInAdmin.uid).limit(100).get(),
        db.collection("staffMessages").where("toUid", "==", "").where("toRole", "==", group).limit(100).get()
      ]);
      const byId = new Map();
      [...sent.docs, ...personal.docs, ...groupSnap.docs].forEach((item) => byId.set(item.id, { ...item.data(), id: item.id }));
      renderList(sortNewest([...byId.values()]).slice(0, 100));
    } catch (error) {
      console.warn("Staff messages could not be loaded.", error);
      loadedFor = "";
    }
  }

  function init() {
    const dashboard = document.getElementById("adminDashboard");
    if (!dashboard) return;
    const refresh = () => setTimeout(() => load(), 300);
    new MutationObserver(refresh).observe(dashboard, { attributes: true, attributeFilter: ["hidden"] });
    refresh();
  }

  window.NabdStaffMessages = { reload: () => load(true) };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
