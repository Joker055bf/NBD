// Partners of success: logos and names shown under the call-to-action on the public site.
(function () {
  const PARTNER_ROLES = ["admin", "staff", "executive"];
  const LOGO_LIMIT = 200000; // characters of the stored JPEG data URL
  const SAFE_JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
  let loadedFor = "";
  let partners = [];

  const role = () => (typeof currentRole === "string" ? currentRole : "");
  const toast = (message) => (typeof showToast === "function" ? showToast(message) : alert(message));
  const failure = (error) => (typeof errorMessage === "function" ? errorMessage(error) : String(error?.message || error));
  const stamp = () => firebase.firestore.FieldValue.serverTimestamp();

  // Fits the logo inside a 480x320 box on a white background. The shape is kept (nothing is cropped).
  async function shrinkLogo(file) {
    if (!file || !/^image\//.test(file.type)) throw new Error("اختر ملف صورة للشعار (PNG أو JPG).");
    if (file.size > 20 * 1024 * 1024) throw new Error("الصورة كبيرة جدًا. اختر صورة أقل من 20 ميجا.");
    const url = URL.createObjectURL(file);
    try {
      const image = await new Promise((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error("ما قدرنا نقرأ الصورة. جرّب صورة ثانية."));
        element.src = url;
      });
      const sw = image.naturalWidth;
      const sh = image.naturalHeight;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const scale = Math.min(1, 480 / sw, 320 / sh) * (1 - attempt * 0.15);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(sw * scale));
        canvas.height = Math.max(1, Math.round(sh * scale));
        const context = canvas.getContext("2d");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const result = canvas.toDataURL("image/jpeg", 0.85);
        if (result.length <= LOGO_LIMIT) return result;
      }
      throw new Error("ما قدرنا نصغّر الشعار كفاية. جرّب ملف ثاني.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function panel() {
    let element = document.getElementById("partnersPanel");
    if (element) return element;
    element = document.createElement("article");
    element.className = "admin-panel partners-panel";
    element.id = "partnersPanel";
    element.hidden = true;
    element.innerHTML = `
      <div class="admin-panel-heading"><div><h2>شركاء النجاح</h2><p>الشركاء اللي تضيفهم هنا يظهرون للزوار تحت قسم «العطاء أجمل حين نعيشه معًا».</p></div></div>
      <form class="partners-form" data-partner-form>
        <label class="field-label" for="partnerName">اسم الشريك</label>
        <input class="dialog-input" id="partnerName" maxlength="60" placeholder="مثلًا: شركة نستله" />
        <label class="field-label" for="partnerLink">رابط الموقع (اختياري)</label>
        <input class="dialog-input" id="partnerLink" maxlength="200" placeholder="https://..." />
        <label class="field-label" for="partnerLogo">الشعار</label>
        <input class="dialog-input" id="partnerLogo" type="file" accept="image/*" />
        <figure class="partner-preview" data-partner-preview hidden><img alt="" /></figure>
        <div class="partners-form-actions"><button type="submit" class="primary-button" data-partner-save>أضف الشريك</button></div>
      </form>
      <h3 class="partners-list-title">الشركاء الحاليين</h3>
      <div class="partners-list" data-partner-list></div>
      <p class="admin-empty" data-partner-empty hidden>ما أضفت شركاء بعد.</p>`;
    const anchor = document.getElementById("hoursStatsPanel") || document.getElementById("accountTypeCard");
    anchor?.after(element);

    const form = element.querySelector("[data-partner-form]");
    const logoInput = element.querySelector("#partnerLogo");
    const preview = element.querySelector("[data-partner-preview]");
    logoInput.addEventListener("change", () => {
      const file = logoInput.files?.[0];
      if (!file || !/^image\//.test(file.type)) {
        preview.hidden = true;
        return;
      }
      const url = URL.createObjectURL(file);
      preview.querySelector("img").src = url;
      preview.hidden = false;
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const name = element.querySelector("#partnerName").value.trim();
      const link = element.querySelector("#partnerLink").value.trim();
      const file = logoInput.files?.[0];
      if (name.length < 2) return toast("اكتب اسم الشريك (حرفين على الأقل).");
      if (link && !/^https:\/\/[^\s"<>]+$/.test(link)) return toast("رابط الموقع لازم يبدأ بـ https://");
      if (!file) return toast("اختر شعار الشريك.");
      const button = element.querySelector("[data-partner-save]");
      button.disabled = true;
      try {
        const logo = await shrinkLogo(file);
        await db.collection("partners").add({
          name,
          logo,
          link,
          visible: true,
          createdBy: signedInAdmin.uid,
          createdAt: stamp()
        });
        form.reset();
        preview.hidden = true;
        toast("تمت إضافة الشريك. يظهر في الموقع العام.");
        await load(true);
      } catch (error) {
        toast(failure(error));
      } finally {
        button.disabled = false;
      }
    });
    element.querySelector("[data-partner-list]").addEventListener("click", async (event) => {
      const toggle = event.target.closest("[data-partner-toggle]");
      if (toggle) {
        const partner = partners.find((item) => item.id === toggle.dataset.partnerToggle);
        if (!partner) return;
        const visible = partner.visible === false;
        try {
          await db.collection("partners").doc(partner.id).update({ visible });
          toast(visible ? "الشريك ظاهر الحين في الموقع." : "الشريك مخفي عن الموقع. ما انحذف.");
          await load(true);
        } catch (error) {
          toast(failure(error));
        }
        return;
      }
      const linkButton = event.target.closest("[data-partner-link]");
      if (linkButton) {
        const partner = partners.find((item) => item.id === linkButton.dataset.partnerLink);
        if (!partner) return;
        const entered = window.prompt("اكتب رابط الشريك (يبدأ بـ https://). اتركه فاضي لإزالة الرابط.", partner.link || "");
        if (entered === null) return;
        const link = entered.trim();
        if (link && !/^https:\/\/[^\s"<>]+$/.test(link)) return toast("الرابط لازم يبدأ بـ https:// ولا يحتوي مسافات.");
        try {
          await db.collection("partners").doc(partner.id).update({ link });
          toast(link ? "تم حفظ رابط الشريك." : "تمت إزالة الرابط.");
          await load(true);
        } catch (error) {
          toast(failure(error));
        }
        return;
      }
      const button = event.target.closest("[data-partner-remove]");
      if (!button) return;
      const partner = partners.find((item) => item.id === button.dataset.partnerRemove);
      if (partner) removePartner(partner);
    });
    return element;
  }

  function renderList() {
    const element = panel();
    const list = element.querySelector("[data-partner-list]");
    const empty = element.querySelector("[data-partner-empty]");
    list.replaceChildren();
    empty.hidden = partners.length > 0;
    partners.forEach((partner) => {
      const row = document.createElement("article");
      row.className = "partner-row";
      const image = document.createElement("img");
      image.alt = "";
      if (SAFE_JPEG.test(partner.logo)) image.src = partner.logo;
      const copy = document.createElement("div");
      copy.className = "partner-row-copy";
      const name = document.createElement("strong");
      name.textContent = partner.name;
      const link = document.createElement("small");
      link.textContent = `${partner.visible === false ? "مخفي عن الزوار" : "ظاهر للزوار"}${partner.link ? " · " + partner.link : ""}`;
      copy.append(name, link);
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "secondary-button";
      toggle.dataset.partnerToggle = partner.id;
      toggle.textContent = partner.visible === false ? "إظهار" : "إخفاء";
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "secondary-button is-danger-text";
      remove.dataset.partnerRemove = partner.id;
      remove.textContent = "حذف";
      const linkButton = document.createElement("button");
      linkButton.type = "button";
      linkButton.className = "secondary-button";
      linkButton.dataset.partnerLink = partner.id;
      linkButton.textContent = partner.link ? "تعديل الرابط" : "إضافة رابط";
      row.append(image, copy, linkButton, toggle, remove);
      list.append(row);
    });
  }

  async function removePartner(partner) {
    if (!window.confirm(`حذف الشريك «${partner.name}» من الموقع العام؟`)) return;
    try {
      await db.collection("partners").doc(partner.id).delete();
      toast("تم حذف الشريك.");
      await load(true);
    } catch (error) {
      toast(failure(error));
    }
  }

  async function load(force = false) {
    const element = panel();
    const dashboard = document.getElementById("adminDashboard");
    const allowed = dashboard && !dashboard.hidden && PARTNER_ROLES.includes(role())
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
      const snapshot = await db.collection("partners").orderBy("createdAt", "desc").get();
      partners = snapshot.docs.map((item) => ({ ...item.data(), id: item.id }));
      renderList();
    } catch (error) {
      console.warn("Partners could not be loaded.", error);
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

  window.NabdPartners = { reload: () => load(true) };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
