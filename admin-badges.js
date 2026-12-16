// Manual badges: the founder creates a badge and gives it to a volunteer. It shows in the volunteer's badge list.
(function () {
  const BADGE_ROLES = ["admin"];
  const ICON_CHOICES = ["🎖️", "⭐", "💎", "🎯", "🙌", "💡", "🌟", "❤️"];
  let loadedFor = "";
  let badges = [];
  let volunteers = [];
  let awards = [];

  const role = () => (typeof currentRole === "string" ? currentRole : "");
  const toast = (message) => (typeof showToast === "function" ? showToast(message) : alert(message));
  const failure = (error) => (typeof errorMessage === "function" ? errorMessage(error) : String(error?.message || error));
  const stamp = () => firebase.firestore.FieldValue.serverTimestamp();
  const dateText = (value) => (value?.toDate ? value.toDate().toLocaleDateString("ar-SA") : "");

  const isImageIcon = (icon) => typeof icon === "string" && icon.startsWith("data:image/jpeg;base64,");

  // Puts an emoji or an uploaded picture into an icon slot.
  function fillIcon(slot, icon) {
    slot.replaceChildren();
    if (isImageIcon(icon)) {
      const image = document.createElement("img");
      image.alt = "";
      image.src = icon;
      slot.append(image);
    } else {
      slot.textContent = icon || "🎖️";
    }
  }

  // Crops a picture to a small square JPEG so it stays well under the database size limit.
  async function shrinkIcon(file) {
    if (!file || !/^image\//.test(file.type)) throw new Error("اختر ملف صورة للرمز.");
    if (file.size > 20 * 1024 * 1024) throw new Error("الصورة كبيرة جدًا. اختر صورة أقل من 20 ميجا.");
    const url = URL.createObjectURL(file);
    try {
      const image = await new Promise((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error("ما قدرنا نقرأ الصورة. جرّب صورة ثانية."));
        element.src = url;
      });
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      const sx = (image.naturalWidth - side) / 2;
      const sy = (image.naturalHeight - side) / 2;
      for (const size of [128, 96, 64]) {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        canvas.getContext("2d").drawImage(image, sx, sy, side, side, 0, 0, size, size);
        const result = canvas.toDataURL("image/jpeg", 0.85);
        if (result.length <= 40000) return result;
      }
      throw new Error("ما قدرنا نصغّر الصورة كفاية. جرّب صورة ثانية.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function panel() {
    let element = document.getElementById("manualBadgesPanel");
    if (element) return element;
    element = document.createElement("article");
    element.className = "admin-panel manual-badges-panel";
    element.id = "manualBadgesPanel";
    element.hidden = true;
    element.innerHTML = `
      <div class="admin-panel-heading"><div><h2>الأوسمة اليدوية</h2><p>أنشئ وسامًا من عندك، وامنحه للمتطوع اللي تبيه. يظهر له في قائمة أوسمته.</p></div></div>
      <form class="manual-badge-form" data-badge-form>
        <label class="field-label" for="badgeName">اسم الوسام</label>
        <input class="dialog-input" id="badgeName" maxlength="40" placeholder="مثلًا: سفير الخير" />
        <label class="field-label" for="badgeIcon">الرمز</label>
        <div class="badge-icon-picker">
          <input class="dialog-input" id="badgeIcon" maxlength="8" placeholder="🎖️" />
          <div class="badge-icon-choices" data-badge-icons></div>
          <label class="field-label" for="badgeIconImage">أو صورة بدل الرمز (اختياري)</label>
          <input class="dialog-input" id="badgeIconImage" type="file" accept="image/*" />
        </div>
        <label class="field-label" for="badgeRuleType">متى يحصل المتطوع عليه؟</label>
        <select class="dialog-input" id="badgeRuleType">
          <option value="manual">يدوي (أمنحه بنفسي)</option>
          <option value="hours">تلقائي: عند عدد من الساعات المعتمدة</option>
          <option value="certificates">تلقائي: عند عدد من الشهادات</option>
        </select>
        <input class="dialog-input" id="badgeRuleValue" type="number" min="1" max="1000" step="1" placeholder="العدد المطلوب" hidden />
        <label class="field-label" for="badgeDescription">وصف قصير (اختياري)</label>
        <input class="dialog-input" id="badgeDescription" maxlength="160" placeholder="سبب منح الوسام" />
        <div class="manual-badge-actions"><button type="submit" class="primary-button" data-badge-save>أضف الوسام</button></div>
      </form>
      <h3 class="partners-list-title">الأوسمة الموجودة</h3>
      <div class="manual-badge-list" data-badge-list></div>
      <p class="admin-empty" data-badge-empty hidden>ما أضفت أوسمة بعد.</p>
      <h3 class="partners-list-title">امنح وسامًا لمتطوع</h3>
      <form class="manual-badge-form" data-award-form>
        <label class="field-label" for="awardBadge">الوسام</label>
        <select class="dialog-input" id="awardBadge" data-award-badge></select>
        <label class="field-label" for="awardVolunteer">المتطوع</label>
        <input class="dialog-input" id="awardVolunteer" list="awardVolunteerList" placeholder="ابحث باسم المتطوع" />
        <datalist id="awardVolunteerList" data-award-volunteers></datalist>
        <div class="manual-badge-actions"><button type="submit" class="primary-button" data-award-save>امنح الوسام</button></div>
      </form>
      <h3 class="partners-list-title">آخر الأوسمة الممنوحة</h3>
      <div class="manual-badge-list" data-award-list></div>
      <p class="admin-empty" data-award-empty hidden>ما منحت أي وسام بعد.</p>`;
    const anchor = document.getElementById("partnersPanel") || document.getElementById("hoursStatsPanel") || document.getElementById("accountTypeCard");
    anchor?.after(element);

    const iconChoices = element.querySelector("[data-badge-icons]");
    ICON_CHOICES.forEach((icon) => {
      const choice = document.createElement("button");
      choice.type = "button";
      choice.className = "badge-icon-choice";
      choice.textContent = icon;
      choice.setAttribute("aria-label", `اختيار الرمز ${icon}`);
      choice.addEventListener("click", () => { element.querySelector("#badgeIcon").value = icon; });
      iconChoices.append(choice);
    });

    const ruleType = element.querySelector("#badgeRuleType");
    const ruleValue = element.querySelector("#badgeRuleValue");
    ruleType.addEventListener("change", () => {
      ruleValue.hidden = ruleType.value === "manual";
      if (ruleValue.hidden) ruleValue.value = "";
    });

    element.querySelector("[data-badge-form]").addEventListener("submit", async (event) => {
      event.preventDefault();
      const name = element.querySelector("#badgeName").value.trim();
      const iconFile = element.querySelector("#badgeIconImage").files?.[0];
      const icon = iconFile ? await shrinkIcon(iconFile) : (element.querySelector("#badgeIcon").value.trim() || "🎖️");
      const description = element.querySelector("#badgeDescription").value.trim();
      const ruleType = element.querySelector("#badgeRuleType").value;
      const ruleValue = Math.floor(Number(element.querySelector("#badgeRuleValue").value));
      if (name.length < 2) return toast("اكتب اسم الوسام (حرفين على الأقل).");
      if (ruleType !== "manual" && (!Number.isInteger(ruleValue) || ruleValue < 1 || ruleValue > 1000)) {
        return toast("اكتب العدد المطلوب بين 1 و 1000.");
      }
      const rule = ruleType === "manual" ? { type: "manual", value: 0 } : { type: ruleType, value: ruleValue };
      const button = element.querySelector("[data-badge-save]");
      button.disabled = true;
      try {
        await db.collection("customBadges").add({
          name,
          icon,
          description,
          rule,
          createdBy: signedInAdmin.uid,
          createdAt: stamp()
        });
        event.target.reset();
        toast("تمت إضافة الوسام.");
        await load(true);
      } catch (error) {
        toast(failure(error));
      } finally {
        button.disabled = false;
      }
    });

    element.querySelector("[data-award-form]").addEventListener("submit", async (event) => {
      event.preventDefault();
      const badgeId = element.querySelector("[data-award-badge]").value;
      const typed = element.querySelector("#awardVolunteer").value.trim();
      const volunteer = volunteers.find((item) => item.label === typed);
      if (!badgeId) return toast("أضف وسامًا أولًا، وبعدين امنحه.");
      if (!volunteer) return toast("اختر المتطوع من القائمة.");
      const button = element.querySelector("[data-award-save]");
      button.disabled = true;
      try {
        const awardId = `${volunteer.uid}_${badgeId}`;
        const existing = await db.collection("badgeAwards").doc(awardId).get();
        if (existing.exists) return toast("هذا المتطوع عنده هذا الوسام من قبل.");
        await db.collection("badgeAwards").doc(awardId).set({
          volunteerUid: volunteer.uid,
          badgeId,
          awardedBy: signedInAdmin.uid,
          awardedAt: stamp()
        });
        event.target.reset();
        toast(`تم منح الوسام لـ ${volunteer.name}.`);
        await load(true);
      } catch (error) {
        toast(failure(error));
      } finally {
        button.disabled = false;
      }
    });

    element.querySelector("[data-badge-list]").addEventListener("click", (event) => {
      const button = event.target.closest("[data-badge-remove]");
      const badge = button && badges.find((item) => item.id === button.dataset.badgeRemove);
      if (badge) removeBadge(badge);
    });
    element.querySelector("[data-award-list]").addEventListener("click", (event) => {
      const button = event.target.closest("[data-award-remove]");
      const award = button && awards.find((item) => item.id === button.dataset.awardRemove);
      if (award) removeAward(award);
    });
    return element;
  }

  function badgeRuleText(badge) {
    const rule = badge.rule || { type: "manual" };
    if (rule.type === "hours") return `يفتح تلقائيًا عند ${rule.value} ساعة معتمدة`;
    if (rule.type === "certificates") return `يفتح تلقائيًا عند ${rule.value} شهادة معتمدة`;
    return badge.description || "يدوي: تمنحه بنفسك";
  }

  function renderBadges() {
    const element = panel();
    const list = element.querySelector("[data-badge-list]");
    const select = element.querySelector("[data-award-badge]");
    list.replaceChildren();
    select.replaceChildren();
    element.querySelector("[data-badge-empty]").hidden = badges.length > 0;
    badges.forEach((badge) => {
      const row = document.createElement("article");
      row.className = "partner-row";
      const icon = document.createElement("span");
      icon.className = "manual-badge-icon";
      fillIcon(icon, badge.icon);
      const copy = document.createElement("div");
      copy.className = "partner-row-copy";
      const name = document.createElement("strong");
      name.textContent = badge.name;
      const note = document.createElement("small");
      note.textContent = badgeRuleText(badge);
      copy.append(name, note);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "secondary-button is-danger-text";
      remove.dataset.badgeRemove = badge.id;
      remove.textContent = "حذف";
      row.append(icon, copy, remove);
      list.append(row);
      if (!badge.rule || badge.rule.type === "manual") {
        const option = document.createElement("option");
        option.value = badge.id;
        option.textContent = `${isImageIcon(badge.icon) ? "" : `${badge.icon} `}${badge.name}`;
        select.append(option);
      }
    });
  }

  function renderVolunteers() {
    const element = panel();
    const options = element.querySelector("[data-award-volunteers]");
    options.replaceChildren(...volunteers.map((item) => {
      const option = document.createElement("option");
      option.value = item.label;
      return option;
    }));
  }

  function renderAwards() {
    const element = panel();
    const list = element.querySelector("[data-award-list]");
    list.replaceChildren();
    element.querySelector("[data-award-empty]").hidden = awards.length > 0;
    awards.forEach((award) => {
      const badge = badges.find((item) => item.id === award.badgeId);
      const row = document.createElement("article");
      row.className = "partner-row";
      const icon = document.createElement("span");
      icon.className = "manual-badge-icon";
      fillIcon(icon, badge?.icon);
      const copy = document.createElement("div");
      copy.className = "partner-row-copy";
      const name = document.createElement("strong");
      name.textContent = award.volunteerName;
      const note = document.createElement("small");
      note.textContent = `${badge?.name || "وسام محذوف"}${award.date ? ` · ${award.date}` : ""}`;
      copy.append(name, note);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "secondary-button is-danger-text";
      remove.dataset.awardRemove = award.id;
      remove.textContent = "سحب";
      row.append(icon, copy, remove);
      list.append(row);
    });
  }

  async function removeBadge(badge) {
    if (!window.confirm(`حذف الوسام «${badge.name}»؟ المتطوعين اللي حصلوا عليه بيفقدونه.`)) return;
    try {
      const linked = await db.collection("badgeAwards").where("badgeId", "==", badge.id).get();
      const batch = db.batch();
      linked.docs.forEach((item) => batch.delete(item.ref));
      batch.delete(db.collection("customBadges").doc(badge.id));
      await batch.commit();
      toast("تم حذف الوسام.");
      await load(true);
    } catch (error) {
      toast(failure(error));
    }
  }

  async function removeAward(award) {
    if (!window.confirm(`سحب الوسام من ${award.volunteerName}؟`)) return;
    try {
      await db.collection("badgeAwards").doc(award.id).delete();
      toast("تم سحب الوسام.");
      await load(true);
    } catch (error) {
      toast(failure(error));
    }
  }

  async function load(force = false) {
    const element = panel();
    const dashboard = document.getElementById("adminDashboard");
    const allowed = dashboard && !dashboard.hidden && BADGE_ROLES.includes(role())
      && typeof signedInAdmin !== "undefined" && signedInAdmin && typeof db !== "undefined" && db;
    if (element.hidden !== !allowed) element.hidden = !allowed;
    if (!allowed) {
      loadedFor = "";
      return;
    }
    const key = `${signedInAdmin.uid}:${role()}`;
    if (!force && loadedFor === key) return;
    loadedFor = key;
    try {
      const [badgeSnap, volunteerSnap, awardSnap] = await Promise.all([
        db.collection("customBadges").orderBy("createdAt", "desc").get(),
        db.collection("volunteers").orderBy("displayName").get().catch(() => ({ docs: [] })),
        db.collection("badgeAwards").orderBy("awardedAt", "desc").limit(50).get().catch(() => ({ docs: [] }))
      ]);
      badges = badgeSnap.docs.map((item) => ({ ...item.data(), id: item.id }));
      volunteers = volunteerSnap.docs
        .map((item) => {
          const data = item.data();
          const name = data.displayName || data.email || "";
          return { uid: item.id, name, label: data.email ? `${name} (${data.email})` : name };
        })
        .filter((item) => item.name);
      const names = new Map(volunteers.map((item) => [item.uid, item.name]));
      awards = awardSnap.docs.map((item) => {
        const data = item.data();
        return {
          ...data,
          id: item.id,
          volunteerName: names.get(data.volunteerUid) || "متطوع",
          date: dateText(data.awardedAt)
        };
      });
      renderBadges();
      renderVolunteers();
      renderAwards();
    } catch (error) {
      console.warn("Manual badges could not be loaded.", error);
      loadedFor = "";
    }
  }

  function init() {
    const dashboard = document.getElementById("adminDashboard");
    if (!dashboard) return;
    const refresh = () => setTimeout(() => load(), 300);
    new MutationObserver(refresh).observe(dashboard, { attributes: true, attributeFilter: ["hidden"] });
    const label = document.getElementById("dashboardRoleLabel");
    if (label) new MutationObserver(refresh).observe(label, { childList: true, characterData: true, subtree: true });
    refresh();
  }

  window.NabdManualBadges = { reload: () => load(true) };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
