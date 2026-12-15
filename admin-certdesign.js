// Certificate designer: upload a certificate picture, write the volunteer's name on it,
// send it for review; the founder or the executive office adjusts it and sends it to the volunteer.
(function () {
  const DESIGN_ROLES = ["admin", "staff", "executive", "leader"];
  const REVIEW_ROLES = ["admin", "executive"];
  const STATUS = {
    review: ["بانتظار المراجعة", "pending"],
    returned: ["مُرجعة للتعديل", "rejected"],
    sent: ["أُرسلت للمتطوع", "accepted"]
  };
  let loadedFor = "";
  let templates = [];
  let certificates = [];
  let volunteers = [];

  const D = () => window.NabdCertDesign;
  const role = () => (typeof currentRole === "string" ? currentRole : "");
  const canReview = () => REVIEW_ROLES.includes(role());
  const toast = (message) => (typeof showToast === "function" ? showToast(message) : alert(message));
  const failure = (error) => (typeof errorMessage === "function" ? errorMessage(error) : String(error?.message || error));
  const myName = () => signedInAdmin?.displayName || signedInAdmin?.email || "";

  function panel() {
    let element = document.getElementById("certDesignPanel");
    if (element) return element;
    element = document.createElement("article");
    element.className = "admin-panel certdesign-panel";
    element.id = "certDesignPanel";
    element.hidden = true;
    element.innerHTML = `
      <div class="admin-panel-heading"><div><h2>تصميم الشهادات</h2>
        <p>ارفع صورة الشهادة، واكتب اسم المتطوع عليها وعدّل الخط. بعدها تروح للمؤسس أو الإدارة التنفيذية يراجعونها ويرسلونها للمتطوع.</p></div>
        <button type="button" class="primary-button certdesign-new" data-cd-new>+ شهادة جديدة</button></div>
      <ol class="certdesign-steps"><li><b>١</b> ارفع تصميم الشهادة</li><li><b>٢</b> أضف الاسم وعدّل الخط</li><li><b>٣</b> مراجعة المؤسس أو التنفيذية</li><li><b>٤</b> تنرسل للمتطوع</li></ol>
      <section class="certdesign-block">
        <div class="certdesign-block-head"><h3>تصاميم الشهادات</h3>
          <label class="secondary-button certdesign-upload">رفع صورة شهادة<input type="file" accept="image/*" hidden data-cd-upload></label></div>
        <div class="certdesign-templates" data-cd-templates></div>
        <p class="admin-empty" data-cd-templates-empty>ما فيه تصاميم بعد. ارفع صورة الشهادة الفاضية (بدون اسم) عشان تبدأ.</p>
      </section>
      <section class="certdesign-block">
        <div class="certdesign-block-head"><h3 data-cd-list-title>الشهادات</h3>
          <div class="certdesign-filter" data-cd-filter>
            <button type="button" class="is-active" data-f="review">بانتظار المراجعة</button>
            <button type="button" data-f="returned">مُرجعة</button>
            <button type="button" data-f="sent">المرسلة</button>
          </div></div>
        <div class="certdesign-list" data-cd-list></div>
        <p class="admin-empty" data-cd-list-empty>ما فيه شهادات هنا.</p>
        <table hidden><tbody data-cd-badge></tbody></table>
      </section>`;
    const anchor = document.getElementById("honorsPanel") || document.getElementById("hoursStatsPanel") || document.getElementById("accountTypeCard");
    anchor?.after(element);
    element.querySelector("[data-cd-new]").addEventListener("click", () => openEditor(null));
    element.querySelector("[data-cd-upload]").addEventListener("change", (event) => uploadTemplate(event.target));
    element.querySelectorAll("[data-cd-filter] button").forEach((button) => button.addEventListener("click", () => {
      element.querySelectorAll("[data-cd-filter] button").forEach((item) => item.classList.toggle("is-active", item === button));
      renderList();
    }));
    return element;
  }

  async function load(force = false) {
    const element = panel();
    const dashboard = document.getElementById("adminDashboard");
    const allowed = dashboard && !dashboard.hidden && DESIGN_ROLES.includes(role())
      && typeof signedInAdmin !== "undefined" && signedInAdmin && typeof db !== "undefined" && D();
    element.hidden = !allowed;
    if (!allowed) { loadedFor = ""; return; }
    const key = `${signedInAdmin.uid}:${role()}`;
    if (!force && loadedFor === key) return;
    loadedFor = key;
    D().linkFonts();
    try {
      const certificateQuery = role() === "leader"
        ? db.collection("designedCertificates").where("createdBy", "==", signedInAdmin.uid)
        : db.collection("designedCertificates").orderBy("createdAt", "desc").limit(150);
      const volunteerQuery = role() === "leader"
        ? db.collection("volunteers").where("teamId", "==", (typeof leaderTeam !== "undefined" && leaderTeam?.id) || "-")
        : db.collection("volunteers").orderBy("displayName");
      const [templateSnap, certificateSnap, volunteerSnap] = await Promise.all([
        db.collection("certificateTemplates").orderBy("createdAt", "desc").get(),
        certificateQuery.get(),
        volunteerQuery.get().catch(() => ({ docs: [] }))
      ]);
      templates = templateSnap.docs.map((item) => ({ id: item.id, ...item.data() }));
      certificates = certificateSnap.docs.map((item) => ({ id: item.id, ref: item.ref, ...item.data() }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      volunteers = volunteerSnap.docs.map((item) => ({ uid: item.id, name: item.data().displayName || item.data().email || "" }))
        .filter((item) => item.name);
      renderTemplates();
      renderList();
    } catch (error) {
      console.warn("Certificate designs could not be loaded.", error);
      loadedFor = "";
    }
  }

  function renderTemplates() {
    const element = panel();
    const box = element.querySelector("[data-cd-templates]");
    element.querySelector("[data-cd-templates-empty]").hidden = templates.length > 0;
    element.querySelector("[data-cd-new]").disabled = templates.length === 0;
    box.replaceChildren(...templates.map((template) => {
      const card = document.createElement("figure");
      card.className = "certdesign-template";
      const image = document.createElement("img");
      image.src = template.image;
      image.alt = template.title;
      image.loading = "lazy";
      const caption = document.createElement("figcaption");
      const title = document.createElement("span");
      title.textContent = template.title;
      caption.append(title);
      const use = document.createElement("button");
      use.type = "button";
      use.className = "role-save-button is-positive";
      use.textContent = "استخدم";
      use.addEventListener("click", () => openEditor(null, template.id));
      caption.append(use);
      if (template.createdBy === signedInAdmin.uid || role() === "admin") {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "role-save-button is-danger";
        remove.textContent = "حذف";
        remove.addEventListener("click", async () => {
          if (!window.confirm(`حذف تصميم "${template.title}"؟`)) return;
          try {
            await db.collection("certificateTemplates").doc(template.id).delete();
            toast("تم حذف التصميم.");
            load(true);
          } catch (error) {
            toast(failure(error));
          }
        });
        caption.append(remove);
      }
      card.append(image, caption);
      return card;
    }));
  }

  async function uploadTemplate(input) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    const title = (window.prompt("اسم التصميم (مثل: شهادة شكر، شهادة مشاركة):", file.name.replace(/\.[^.]+$/, "")) || "").trim().slice(0, 80);
    if (!title) return;
    toast("جارٍ رفع التصميم…");
    try {
      const image = await D().compressTemplate(file);
      await db.collection("certificateTemplates").add({
        title, image, ...D().DEFAULT_STYLE,
        createdBy: signedInAdmin.uid,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      toast("تم رفع التصميم. اضغط \"استخدم\" عشان تضيف الاسم.");
      await load(true);
    } catch (error) {
      toast(error?.code ? failure(error) : (error.message || failure(error)));
    }
  }

  function currentFilter() {
    return panel().querySelector("[data-cd-filter] .is-active")?.dataset.f || "review";
  }

  function renderList() {
    const element = panel();
    const filter = currentFilter();
    const list = element.querySelector("[data-cd-list]");
    const items = certificates.filter((item) => item.status === filter);
    element.querySelector("[data-cd-list-empty]").hidden = items.length > 0;
    element.querySelector("[data-cd-list-title]").textContent = role() === "leader" ? "شهاداتي" : "الشهادات";
    element.querySelectorAll("[data-cd-filter] button").forEach((button) => {
      const count = certificates.filter((item) => item.status === button.dataset.f).length;
      button.dataset.count = count ? String(count) : "";
    });
    // Waiting certificates count in the "needs you now" card for reviewers.
    element.querySelector("[data-cd-badge]").replaceChildren(...(canReview()
      ? certificates.filter((item) => item.status === "review").map(() => {
        const row = document.createElement("tr");
        row.innerHTML = '<td><span class="status-pill status-pending">بانتظار</span></td>';
        return row;
      })
      : []));
    window.NabdRefreshBadges?.();
    const templateById = new Map(templates.map((template) => [template.id, template]));
    list.replaceChildren(...items.map((item) => {
      const card = document.createElement("article");
      card.className = "certdesign-item";
      const thumb = document.createElement("canvas");
      thumb.className = "certdesign-thumb";
      const template = templateById.get(item.templateId);
      if (template) D().render(thumb, template.image, item, item.volunteerName).catch(() => {});
      const info = document.createElement("div");
      info.className = "certdesign-info";
      const name = document.createElement("strong");
      name.textContent = item.volunteerName;
      const meta = document.createElement("small");
      meta.textContent = [
        template?.title || "تصميم محذوف",
        item.createdByName ? `من: ${item.createdByName}` : "",
        item.volunteerUid ? "" : "اسم غير مسجّل في الموقع"
      ].filter(Boolean).join(" · ");
      const pill = document.createElement("span");
      const [label, tone] = STATUS[item.status] || [item.status, "pending"];
      pill.className = `status-pill status-${tone}`;
      pill.textContent = label;
      info.append(name, meta, pill);
      if (item.reason) {
        const reason = document.createElement("p");
        reason.textContent = `السبب: ${item.reason}`;
        info.append(reason);
      }
      if (item.reviewNote && item.status === "returned") {
        const note = document.createElement("p");
        note.className = "certdesign-note";
        note.textContent = `ملاحظة المراجع: ${item.reviewNote}`;
        info.append(note);
      }
      const open = document.createElement("button");
      open.type = "button";
      open.className = "role-save-button is-positive";
      open.textContent = item.status === "review" && canReview() ? "مراجعة وإرسال"
        : item.status === "sent" ? "عرض وتنزيل" : "فتح وتعديل";
      open.addEventListener("click", () => openEditor(item));
      card.append(thumb, info, open);
      return card;
    }));
  }

  // ---------- Editor ----------
  function editorDialog() {
    let dialog = document.getElementById("certDesignDialog");
    if (dialog) return dialog;
    dialog = document.createElement("dialog");
    dialog.id = "certDesignDialog";
    dialog.className = "admin-dialog certdesign-dialog";
    const fonts = D().FONTS.map((font) => `<option value="${font.family}" style="font-family:'${font.family}'">${font.label}</option>`).join("");
    dialog.innerHTML = `
      <div class="admin-dialog-form">
        <div class="profile-head"><div><h2 data-cd-title>شهادة جديدة</h2><p data-cd-sub>اسحب الاسم على الشهادة لتغيير مكانه.</p></div>
          <button type="button" class="secondary-button" data-close>إغلاق</button></div>
        <div class="certdesign-editor">
          <div class="certdesign-stage"><canvas data-cd-canvas aria-label="معاينة الشهادة"></canvas>
            <p class="certdesign-hint">↔ اسحب الاسم بالماوس أو بإصبعك لتحريكه</p></div>
          <div class="certdesign-controls">
            <label class="field-label">التصميم<select class="dialog-input" data-cd-template></select></label>
            <label class="field-label">اسم المتطوع
              <input class="dialog-input" data-cd-name list="certDesignVolunteers" maxlength="100" placeholder="اختر من القائمة أو اكتب أي اسم" />
              <datalist id="certDesignVolunteers"></datalist>
              <small class="certdesign-match" data-cd-match></small></label>
            <label class="field-label">سبب الشهادة (اختياري)<input class="dialog-input" data-cd-reason maxlength="300" placeholder="مثل: تميّز في مبادرة وعي يحمي" /></label>
            <div class="certdesign-row">
              <label class="field-label">نوع الخط<select class="dialog-input" data-cd-font>${fonts}</select></label>
              <label class="field-label">السماكة<select class="dialog-input" data-cd-weight><option value="700">عريض</option><option value="400">عادي</option></select></label>
            </div>
            <label class="field-label">حجم الخط <b data-cd-size-value></b>
              <div class="certdesign-size"><button type="button" data-cd-size-step="-4" aria-label="تصغير">−</button>
                <input type="range" min="10" max="200" step="1" data-cd-size />
                <button type="button" data-cd-size-step="4" aria-label="تكبير">+</button></div></label>
            <div class="certdesign-row">
              <label class="field-label">لون الخط<input type="color" class="certdesign-color" data-cd-color /></label>
              <div class="field-label">المكان<div class="certdesign-pos">
                <button type="button" class="secondary-button" data-cd-center>توسيط أفقي</button></div></div>
            </div>
            <div class="certdesign-colors" data-cd-swatches></div>
            <button type="button" class="secondary-button certdesign-default" data-cd-default>احفظ الخط والمكان لهذا التصميم</button>
            <small class="certdesign-default-hint">بعدها كل شهادة جديدة من هذا التصميم تحتاج الاسم بس.</small>
            <label class="field-label" data-cd-note-wrap>ملاحظة للمرسل (عند الإرجاع)<textarea class="dialog-input" rows="2" maxlength="500" data-cd-note></textarea></label>
            <p class="certdesign-note" data-cd-note-view hidden></p>
          </div>
        </div>
        <div class="reason-actions certdesign-actions">
          <button type="button" class="secondary-button" data-cd-download>تنزيل صورة</button>
          <button type="button" class="secondary-button" data-cd-print>طباعة / PDF</button>
          <span class="certdesign-spacer"></span>
          <button type="button" class="secondary-button is-danger-outline" data-cd-return>إرجاع للمرسل</button>
          <button type="button" class="secondary-button" data-cd-save>حفظ التعديلات</button>
          <button type="button" class="primary-button" data-cd-submit>إرسال للمراجعة</button>
          <button type="button" class="primary-button" data-cd-send>إرسال للمتطوع</button>
        </div>
      </div>`;
    document.body.append(dialog);
    dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
    const swatches = dialog.querySelector("[data-cd-swatches]");
    ["#17482f", "#000000", "#1f3b73", "#8a5a00", "#b78a3e", "#7a1f2b", "#ffffff"].forEach((color) => {
      const swatch = document.createElement("button");
      swatch.type = "button";
      swatch.style.background = color;
      swatch.title = color;
      swatch.addEventListener("click", () => {
        dialog.querySelector("[data-cd-color]").value = color;
        dialog.dispatchEvent(new Event("cd-change"));
      });
      swatches.append(swatch);
    });
    return dialog;
  }

  function openEditor(item, templateId) {
    if (!templates.length) {
      toast("ارفع تصميم شهادة أول.");
      return;
    }
    const dialog = editorDialog();
    const $ = (selector) => dialog.querySelector(selector);
    const reviewer = canReview();
    const isNew = !item;
    const mine = item && item.createdBy === signedInAdmin.uid;
    const editable = isNew || reviewer || (mine && item.status !== "sent");
    let lastUsed = "";
    try { lastUsed = localStorage.getItem("nbd-cert-template") || ""; } catch (error) {}
    const template0 = templates.find((template) => template.id === (item?.templateId || templateId || lastUsed)) || templates[0];
    const state = {
      templateId: template0.id,
      ...D().normalizeStyle(item || template0),
      volunteerName: item?.volunteerName || "",
      volunteerUid: item?.volunteerUid || "",
      reason: item?.reason || ""
    };

    $("[data-cd-title]").textContent = isNew ? "شهادة جديدة" : `شهادة ${item.volunteerName}`;
    $("[data-cd-sub]").textContent = editable ? "اسحب الاسم على الشهادة لتغيير مكانه." : "هذي الشهادة أُرسلت للمتطوع.";
    $("[data-cd-template]").replaceChildren(...templates.map((template) => new Option(template.title, template.id)));
    $("[data-cd-template]").value = state.templateId;
    $("#certDesignVolunteers").replaceChildren(...volunteers.map((volunteer) => new Option(volunteer.name)));
    $("[data-cd-name]").value = state.volunteerName;
    $("[data-cd-reason]").value = state.reason;
    $("[data-cd-note]").value = "";
    const noteView = $("[data-cd-note-view]");
    noteView.hidden = !(item?.reviewNote && item.status === "returned");
    noteView.textContent = item?.reviewNote ? `ملاحظة المراجع: ${item.reviewNote}` : "";
    $("[data-cd-note-wrap]").hidden = !(reviewer && item && item.status === "review");
    dialog.querySelectorAll(".certdesign-controls input, .certdesign-controls select, .certdesign-controls button").forEach((control) => {
      control.disabled = !editable;
    });

    // Which buttons apply.
    const show = (selector, visible) => { $(selector).hidden = !visible; };
    show("[data-cd-submit]", editable && !reviewer && (isNew || ["review", "returned"].includes(item?.status)));
    show("[data-cd-save]", editable && !isNew && (reviewer || mine) && item.status !== "returned");
    show("[data-cd-return]", reviewer && item?.status === "review" && item.createdBy !== signedInAdmin.uid);
    show("[data-cd-send]", reviewer);
    $("[data-cd-send]").textContent = item?.status === "sent" ? "حفظ وإعادة الإرسال" : "إرسال للمتطوع";
    $("[data-cd-submit]").textContent = item?.status === "returned" ? "إعادة الإرسال للمراجعة" : "إرسال للمراجعة";

    const canvas = $("[data-cd-canvas]");
    let frame = 0;
    const draw = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(async () => {
        const template = templates.find((entry) => entry.id === state.templateId);
        if (!template) return;
        try {
          await D().render(canvas, template.image, state, state.volunteerName || "اسم المتطوع");
        } catch (error) {
          toast(error.message);
        }
      });
    };
    const syncControls = () => {
      $("[data-cd-font]").value = state.fontFamily;
      $("[data-cd-weight]").value = String(state.fontWeight);
      $("[data-cd-size]").value = String(state.fontSize);
      $("[data-cd-size-value]").textContent = String(state.fontSize);
      $("[data-cd-color]").value = state.color;
      const match = volunteers.find((volunteer) => volunteer.name === state.volunteerName.trim());
      state.volunteerUid = match ? match.uid : "";
      const hint = $("[data-cd-match]");
      hint.textContent = !state.volunteerName.trim() ? ""
        : match ? "✓ متطوع مسجّل: بتوصله الشهادة في حسابه"
          : "اسم غير مسجّل: تقدر تنزّل الشهادة وترسلها له بنفسك";
      hint.dataset.ok = match ? "1" : "";
    };
    const readControls = () => {
      state.templateId = $("[data-cd-template]").value;
      state.volunteerName = $("[data-cd-name]").value;
      state.reason = $("[data-cd-reason]").value;
      state.fontFamily = $("[data-cd-font]").value;
      state.fontWeight = Number($("[data-cd-weight]").value);
      state.fontSize = Number($("[data-cd-size]").value);
      state.color = $("[data-cd-color]").value;
      syncControls();
      draw();
    };
    dialog.oninput = (event) => { if (event.target.closest(".certdesign-controls")) readControls(); };
    dialog.onchange = dialog.oninput;
    dialog.addEventListener("cd-change", readControls);
    $("[data-cd-template]").onchange = () => {
      const template = templates.find((entry) => entry.id === $("[data-cd-template]").value);
      if (template && isNew) Object.assign(state, D().normalizeStyle(template));
      readControls();
      syncControls();
    };
    dialog.querySelectorAll("[data-cd-size-step]").forEach((button) => {
      button.onclick = () => {
        state.fontSize = Math.min(200, Math.max(10, state.fontSize + Number(button.dataset.cdSizeStep)));
        syncControls();
        draw();
      };
    });
    $("[data-cd-center]").onclick = () => { state.nameX = 50; draw(); };
    $("[data-cd-default]").hidden = !editable;
    $("[data-cd-default]").onclick = async () => {
      const template = templates.find((entry) => entry.id === state.templateId);
      if (!template) return;
      const style = D().normalizeStyle(state);
      try {
        await db.collection("certificateTemplates").doc(template.id).update({ ...style, title: template.title });
        Object.assign(template, style);
        toast(`تم حفظ الخط والمكان لتصميم "${template.title}". الجاي تكتب الاسم بس.`);
      } catch (error) {
        toast(failure(error));
      }
    };

    // Drag the name.
    let dragging = false;
    const moveTo = (event) => {
      const box = canvas.getBoundingClientRect();
      state.nameX = Math.round(Math.min(100, Math.max(0, ((event.clientX - box.left) / box.width) * 100)) * 10) / 10;
      state.nameY = Math.round(Math.min(100, Math.max(0, ((event.clientY - box.top) / box.height) * 100)) * 10) / 10;
      draw();
    };
    canvas.onpointerdown = (event) => {
      if (!editable) return;
      dragging = true;
      canvas.setPointerCapture(event.pointerId);
      moveTo(event);
    };
    canvas.onpointermove = (event) => { if (dragging) moveTo(event); };
    canvas.onpointerup = () => { dragging = false; };
    canvas.classList.toggle("is-locked", !editable);

    const payload = () => ({
      templateId: state.templateId,
      volunteerUid: state.volunteerUid,
      volunteerName: state.volunteerName.trim().slice(0, 100),
      reason: state.reason.trim().slice(0, 300),
      nameX: state.nameX,
      nameY: state.nameY,
      fontSize: state.fontSize,
      fontFamily: state.fontFamily,
      fontWeight: state.fontWeight,
      color: state.color
    });
    const valid = () => {
      if (state.volunteerName.trim().length < 2) {
        toast("اكتب اسم المتطوع على الشهادة.");
        $("[data-cd-name]").focus();
        return false;
      }
      return true;
    };
    const run = async (button, work, message) => {
      if (!valid()) return;
      dialog.querySelectorAll(".certdesign-actions button").forEach((entry) => { entry.disabled = true; });
      try {
        await work();
        try { localStorage.setItem("nbd-cert-template", state.templateId); } catch (error) {}
        dialog.close();
        toast(message);
        await load(true);
      } catch (error) {
        toast(failure(error));
      } finally {
        dialog.querySelectorAll(".certdesign-actions button").forEach((entry) => { entry.disabled = false; });
      }
    };
    const stamp = () => firebase.firestore.FieldValue.serverTimestamp();

    $("[data-cd-submit]").onclick = () => run($("[data-cd-submit]"), async () => {
      if (isNew) {
        await db.collection("designedCertificates").add({
          ...payload(), status: "review", createdBy: signedInAdmin.uid,
          createdByName: String(myName()).slice(0, 100), createdAt: stamp()
        });
      } else {
        await item.ref.update({ ...payload(), status: "review", updatedAt: stamp() });
      }
    }, "تم إرسال الشهادة للمراجعة عند المؤسس والإدارة التنفيذية.");

    $("[data-cd-save]").onclick = () => run($("[data-cd-save]"), async () => {
      const extra = reviewer ? { reviewedBy: signedInAdmin.uid, reviewedAt: stamp() } : {};
      await item.ref.update({ ...payload(), ...extra, updatedAt: stamp() });
    }, "تم حفظ التعديلات.");

    $("[data-cd-return]").onclick = () => {
      const note = $("[data-cd-note]").value.trim();
      if (!note) {
        toast("اكتب ملاحظة للمرسل توضح وش المطلوب يتعدّل.");
        $("[data-cd-note]").focus();
        return;
      }
      run($("[data-cd-return]"), () => item.ref.update({
        ...payload(), status: "returned", reviewNote: note.slice(0, 500),
        reviewedBy: signedInAdmin.uid, reviewedAt: stamp(), updatedAt: stamp()
      }), "تم إرجاع الشهادة للمرسل مع ملاحظتك.");
    };

    $("[data-cd-send]").onclick = () => {
      if (!state.volunteerUid && !window.confirm("هذا الاسم غير مسجّل في الموقع، فما بتوصله الشهادة في حسابه. نزّلها وأرسلها له بنفسك. تكمل؟")) return;
      run($("[data-cd-send]"), async () => {
        const review = { status: "sent", reviewedBy: signedInAdmin.uid, reviewedAt: stamp() };
        if (isNew) {
          await db.collection("designedCertificates").add({
            ...payload(), ...review, createdBy: signedInAdmin.uid,
            createdByName: String(myName()).slice(0, 100), createdAt: stamp()
          });
        } else {
          await item.ref.update({ ...payload(), ...review, updatedAt: stamp() });
        }
      }, state.volunteerUid ? "تم إرسال الشهادة للمتطوع، ويشوفها في حسابه." : "تم اعتماد الشهادة. نزّلها وأرسلها للمتطوع.");
    };

    const image = () => templates.find((entry) => entry.id === state.templateId)?.image;
    $("[data-cd-download]").onclick = () => D().download(image(), state, state.volunteerName).catch((error) => toast(error.message));
    $("[data-cd-print]").onclick = () => D().print(image(), state, state.volunteerName).catch((error) => toast(error.message));

    syncControls();
    draw();
    if (!dialog.open) dialog.showModal();
    if (isNew) setTimeout(() => $("[data-cd-name]").focus(), 50);
  }

  function init() {
    const dashboard = document.getElementById("adminDashboard");
    if (!dashboard) return;
    const refresh = () => setTimeout(() => load(), 600);
    new MutationObserver(refresh).observe(dashboard, { attributes: true, attributeFilter: ["hidden"] });
    const label = document.getElementById("dashboardRoleLabel");
    if (label) new MutationObserver(refresh).observe(label, { childList: true, characterData: true, subtree: true });
    refresh();
  }

  window.NabdCertDesigner = { reload: () => load(true), open: openEditor };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
