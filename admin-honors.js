// Honor board (best team, best volunteer, best initiatives team) and the public photo gallery.
(function () {
  const HONOR_ROLES = ["admin", "staff", "executive"];
  const GALLERY_ROLES = ["admin", "staff", "executive", "leader"];
  const HONORS = [
    { key: "bestTeam", title: "أفضل فريق تطوعي", hint: "الأكثر تميزًا في الالتزام والأداء", list: "teams" },
    { key: "bestVolunteer", title: "أفضل متطوع", hint: "تقديرًا لجهوده وعطائه", list: "volunteers" },
    { key: "bestInitiativeTeam", title: "أفضل فريق في تنفيذ المبادرات", hint: "عدد المبادرات وجودتها وأثرها", list: "teams" }
  ];
  let loadedFor = "";
  let data = null;
  const pendingImages = {};

  const role = () => (typeof currentRole === "string" ? currentRole : "");
  const ready = () => {
    const dashboard = document.getElementById("adminDashboard");
    return dashboard && !dashboard.hidden && typeof signedInAdmin !== "undefined" && signedInAdmin && typeof db !== "undefined";
  };
  const toast = (message) => (typeof showToast === "function" ? showToast(message) : alert(message));
  const failure = (error) => (typeof errorMessage === "function" ? errorMessage(error) : String(error?.message || error));

  // Resizes a picture in the browser. crop: "square" or null (keep shape). Returns a JPEG data URL.
  async function shrinkImage(file, { maxSide, limit, crop }) {
    if (!file || !/^image\//.test(file.type)) throw new Error("اختر ملف صورة (JPG أو PNG).");
    if (file.size > 20 * 1024 * 1024) throw new Error("الصورة كبيرة جدًا. اختر صورة أقل من 20 ميجا.");
    const url = URL.createObjectURL(file);
    try {
      const image = await new Promise((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error("ما قدرنا نقرأ الصورة. جرّب صورة ثانية."));
        element.src = url;
      });
      let sx = 0;
      let sy = 0;
      let sw = image.naturalWidth;
      let sh = image.naturalHeight;
      if (crop === "logo") {
        // Logos (PNG, SVG, WebP...) are shown whole on a white square so no edge is cut by the circle.
        const side = Math.max(sw, sh);
        const size = Math.min(maxSide, side);
        for (let attempt = 0; attempt < 6; attempt += 1) {
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(size * (1 - attempt * 0.12));
          canvas.height = canvas.width;
          const context = canvas.getContext("2d");
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, canvas.width, canvas.height);
          const inner = canvas.width * 0.72; // the circle shows the middle of the square
          const scale = inner / side;
          const w = sw * scale;
          const h = sh * scale;
          context.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
          const result = canvas.toDataURL("image/jpeg", 0.85 - attempt * 0.05);
          if (result.length <= limit) return result;
        }
        throw new Error("ما قدرنا نصغّر الشعار كفاية. جرّب ملف ثاني.");
      }
      if (crop === "square") {
        const side = Math.min(sw, sh);
        sx = (sw - side) / 2;
        sy = (sh - side) / 2;
        sw = side;
        sh = side;
      }
      let scale = Math.min(1, maxSide / Math.max(sw, sh));
      for (let attempt = 0; attempt < 7; attempt += 1) {
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(sw * scale));
        canvas.height = Math.max(1, Math.round(sh * scale));
        const context = canvas.getContext("2d");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        const result = canvas.toDataURL("image/jpeg", Math.max(0.5, 0.8 - attempt * 0.06));
        if (result.length <= limit) return result;
        if (attempt >= 2) scale *= 0.82;
      }
      throw new Error("ما قدرنا نصغّر الصورة كفاية. جرّب صورة ثانية.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function panel() {
    let element = document.getElementById("honorsPanel");
    if (element) return element;
    element = document.createElement("article");
    element.className = "admin-panel honors-panel";
    element.id = "honorsPanel";
    element.hidden = true;
    element.innerHTML = `
      <div class="admin-panel-heading"><div><h2>لوحة الشرف ومعرض الصور</h2><p>اللي تختاره هنا يظهر للزوار في الموقع العام.</p></div></div>
      <section class="honors-editor" data-honors-editor>
        <div class="honors-period">
          <label class="field-label" for="honorsPeriod">الفترة</label>
          <input class="dialog-input" id="honorsPeriod" maxlength="60" placeholder="مثلًا: ديسمبر 2026" />
        </div>
        <div class="honors-grid" data-honors-grid></div>
        <div class="honors-actions">
          <button type="button" class="secondary-button" data-honors-suggest>اقتراح تلقائي من الإحصائيات</button>
          <button type="button" class="secondary-button is-danger-text" data-honors-clear>إخفاء لوحة الشرف</button>
          <button type="button" class="primary-button" data-honors-save>حفظ ونشر</button>
        </div>
      </section>
      <section class="gallery-editor">
        <h3>معرض صور المبادرات</h3>
        <p class="gallery-editor-hint" data-gallery-hint></p>
        <form class="gallery-form" data-gallery-form>
          <input class="dialog-input" type="file" accept="image/*" multiple data-gallery-files />
          <input class="dialog-input" maxlength="160" aria-label="اسم المبادرة (اختياري)" placeholder="اسم المبادرة (اختياري)" data-gallery-initiative />
          <input class="dialog-input" maxlength="200" aria-label="وصف قصير للصورة (اختياري)" placeholder="وصف قصير للصورة (اختياري)" data-gallery-caption />
          <button type="submit" class="primary-button">إضافة للمعرض</button>
        </form>
        <div class="gallery-admin-grid" data-gallery-grid></div>
        <p class="admin-empty" data-gallery-empty>ما فيه صور في المعرض بعد.</p>
      </section>`;
    const anchor = document.getElementById("hoursStatsPanel") || document.getElementById("accountTypeCard");
    anchor?.after(element);
    element.querySelector("[data-honors-suggest]").addEventListener("click", suggest);
    element.querySelector("[data-honors-save]").addEventListener("click", saveHonors);
    element.querySelector("[data-honors-clear]").addEventListener("click", clearHonors);
    element.querySelector("[data-gallery-form]").addEventListener("submit", addPhotos);
    return element;
  }

  function honorCard(honor) {
    const card = document.createElement("div");
    card.className = "honor-edit-card";
    card.dataset.key = honor.key;
    card.innerHTML = `
      <strong></strong><span class="honor-edit-hint"></span>
      <label class="field-label">الاسم<input class="dialog-input" list="honorList-${honor.key}" maxlength="120" data-honor-name /></label>
      <datalist id="honorList-${honor.key}"></datalist>
      <label class="field-label">سبب التكريم<textarea class="dialog-input" rows="2" maxlength="400" data-honor-reason></textarea></label>
      <p class="honor-suggestion" data-honor-suggestion hidden></p>
      <div class="honor-photo-row">
        <span class="honor-photo" data-honor-photo></span>
        <input type="file" accept="image/*" hidden data-honor-file />
        <button type="button" class="secondary-button" data-honor-pick>صورة أو شعار (اختياري)</button>
        <button type="button" class="secondary-button is-danger-text" data-honor-unpick hidden>إزالة</button>
      </div>`;
    card.querySelector("strong").textContent = honor.title;
    card.querySelector(".honor-edit-hint").textContent = honor.hint;
    const file = card.querySelector("[data-honor-file]");
    card.querySelector("[data-honor-pick]").addEventListener("click", () => file.click());
    file.addEventListener("change", async () => {
      try {
        const picked = file.files[0];
        // Photos fill the circle; logos and transparent images are kept whole.
        const isPhoto = /^image\/(jpeg|jpg|heic|heif)$/i.test(picked?.type || "");
        pendingImages[honor.key] = await shrinkImage(picked, { maxSide: 360, limit: 190000, crop: isPhoto ? "square" : "logo" });
        setPhoto(card, pendingImages[honor.key]);
      } catch (error) {
        toast(error.message);
      }
      file.value = "";
    });
    card.querySelector("[data-honor-unpick]").addEventListener("click", () => {
      pendingImages[honor.key] = "";
      setPhoto(card, "");
    });
    return card;
  }

  function setPhoto(card, image) {
    const photo = card.querySelector("[data-honor-photo]");
    photo.style.backgroundImage = image ? `url("${image}")` : "";
    photo.classList.toggle("has-image", Boolean(image));
    card.querySelector("[data-honor-unpick]").hidden = !image;
  }

  async function load(force = false) {
    const element = panel();
    const current = role();
    const allowed = ready() && GALLERY_ROLES.includes(current);
    element.hidden = !allowed;
    if (!allowed) {
      loadedFor = "";
      return;
    }
    const key = `${signedInAdmin.uid}:${current}`;
    if (!force && loadedFor === key) return;
    loadedFor = key;
    const canHonor = HONOR_ROLES.includes(current);
    element.querySelector("[data-honors-editor]").hidden = !canHonor;
    element.querySelector(".admin-panel-heading h2").textContent = canHonor ? "لوحة الشرف ومعرض الصور" : "معرض صور المبادرات";
    element.querySelector("[data-gallery-hint]").textContent = canHonor
      ? "أضف صورًا مختارة من المبادرات والفعاليات. تظهر في الموقع العام."
      : "أضف صور مبادرات فريقك. تظهر في معرض الموقع العام.";
    try {
      const reads = [
        db.collection("galleryPhotos").orderBy("createdAt", "desc").limit(60).get()
      ];
      if (canHonor) {
        reads.push(
          db.collection("publicHighlights").doc("current").get(),
          ...["teams", "volunteers", "certificates", "initiatives", "reports"].map((name) => db.collection(name).get())
        );
      }
      const [gallery, highlights, teams, volunteers, certificates, initiatives, reports] = await Promise.all(reads);
      const docs = (snapshot) => (snapshot ? snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })) : []);
      data = {
        gallery: gallery.docs,
        highlights: highlights?.exists ? highlights.data() : {},
        teams: docs(teams),
        volunteers: docs(volunteers),
        certificates: docs(certificates).filter((item) => (item.status || "issued") === "issued"),
        initiatives: docs(initiatives),
        reports: docs(reports)
      };
      if (canHonor) renderHonors();
      renderGallery();
    } catch (error) {
      console.warn("Honors and gallery could not be loaded.", error);
      loadedFor = "";
    }
  }

  function renderHonors() {
    const element = panel();
    const grid = element.querySelector("[data-honors-grid]");
    grid.replaceChildren(...HONORS.map(honorCard));
    element.querySelector("#honorsPeriod").value = data.highlights.period || "";
    HONORS.forEach((honor) => {
      const card = grid.querySelector(`[data-key="${honor.key}"]`);
      const saved = data.highlights[honor.key] || {};
      card.querySelector("[data-honor-name]").value = saved.name || "";
      card.querySelector("[data-honor-reason]").value = saved.reason || "";
      delete pendingImages[honor.key];
      setPhoto(card, saved.image || "");
      const options = honor.list === "teams"
        ? data.teams.map((team) => team.name).filter(Boolean)
        : data.volunteers.filter((volunteer) => (volunteer.role || "volunteer") === "volunteer")
          .map((volunteer) => volunteer.displayName).filter(Boolean);
      card.querySelector("datalist").replaceChildren(...[...new Set(options)].map((name) => new Option(name, name)));
    });
  }

  // Suggestions from the same numbers as the statistics panel.
  function suggestions() {
    const hoursByTeam = new Map();
    const hoursByVolunteer = new Map();
    data.certificates.forEach((certificate) => {
      const hours = Number(certificate.hours) || 0;
      if (certificate.teamId) hoursByTeam.set(certificate.teamId, (hoursByTeam.get(certificate.teamId) || 0) + hours);
      const id = certificate.volunteerUid || certificate.volunteerName;
      if (!id) return;
      const entry = hoursByVolunteer.get(id) || { name: certificate.volunteerName, hours: 0 };
      if (!entry.name) entry.name = data.volunteers.find((volunteer) => volunteer.id === id)?.displayName;
      entry.hours += hours;
      hoursByVolunteer.set(id, entry);
    });
    const attendance = (teamId) => {
      const totals = data.reports.filter((report) => report.teamId === teamId).reduce((sum, report) => {
        sum.present += Number(report.attendanceSummary?.present) || 0;
        sum.registered += Number(report.attendanceSummary?.registered) || 0;
        return sum;
      }, { present: 0, registered: 0 });
      return totals.registered ? Math.round((totals.present / totals.registered) * 100) : null;
    };
    const teamName = (id) => data.teams.find((team) => team.id === id)?.name || "";
    const bestTeam = [...hoursByTeam.entries()]
      .map(([id, hours]) => ({ id, hours, rate: attendance(id) ?? 0 }))
      .sort((a, b) => (b.hours * (0.5 + b.rate / 200)) - (a.hours * (0.5 + a.rate / 200)))[0];
    const volunteer = [...hoursByVolunteer.values()].filter((entry) => entry.name).sort((a, b) => b.hours - a.hours)[0];
    const initiativesByTeam = new Map();
    data.initiatives.filter((initiative) => ["open", "closed"].includes(initiative.status) && initiative.teamId)
      .forEach((initiative) => {
        const entry = initiativesByTeam.get(initiative.teamId) || { total: 0, closed: 0 };
        entry.total += 1;
        if (initiative.status === "closed") entry.closed += 1;
        initiativesByTeam.set(initiative.teamId, entry);
      });
    const initiativeTeam = [...initiativesByTeam.entries()]
      .sort((a, b) => b[1].closed - a[1].closed || b[1].total - a[1].total)[0];
    const result = {};
    if (bestTeam && teamName(bestTeam.id)) {
      const rate = attendance(bestTeam.id);
      result.bestTeam = {
        name: teamName(bestTeam.id),
        reason: `${bestTeam.hours} ساعة تطوعية موثقة${rate !== null ? ` ونسبة حضور ${rate}٪` : ""}.`
      };
    }
    if (volunteer) result.bestVolunteer = { name: volunteer.name, reason: `${volunteer.hours} ساعة تطوعية موثقة.` };
    if (initiativeTeam && teamName(initiativeTeam[0])) {
      result.bestInitiativeTeam = {
        name: teamName(initiativeTeam[0]),
        reason: `نفّذ ${initiativeTeam[1].closed} مبادرة مكتملة من أصل ${initiativeTeam[1].total}.`
      };
    }
    return result;
  }

  function suggest() {
    if (!data) return;
    const picks = suggestions();
    let used = 0;
    HONORS.forEach((honor) => {
      const card = panel().querySelector(`[data-key="${honor.key}"]`);
      const note = card.querySelector("[data-honor-suggestion]");
      const pick = picks[honor.key];
      note.hidden = !pick;
      if (!pick) return;
      used += 1;
      card.querySelector("[data-honor-name]").value = pick.name;
      card.querySelector("[data-honor-reason]").value = pick.reason;
      note.textContent = "تمت التعبئة من الإحصائيات. راجعها وعدّل السبب قبل الحفظ.";
    });
    if (!panel().querySelector("#honorsPeriod").value) {
      panel().querySelector("#honorsPeriod").value = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { month: "long", year: "numeric" }).format(new Date());
    }
    toast(used ? "عبّينا الاقتراحات. راجعها ثم اضغط حفظ ونشر." : "ما فيه بيانات كافية للاقتراح بعد (شهادات صادرة أو مبادرات).");
  }

  async function saveHonors(event) {
    const button = event.currentTarget;
    const payload = {
      updatedBy: signedInAdmin.uid,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    const period = panel().querySelector("#honorsPeriod").value.trim();
    if (period) payload.period = period.slice(0, 60);
    let count = 0;
    HONORS.forEach((honor) => {
      const card = panel().querySelector(`[data-key="${honor.key}"]`);
      const name = card.querySelector("[data-honor-name]").value.trim().slice(0, 120);
      if (!name) return;
      count += 1;
      const entry = { name };
      const reason = card.querySelector("[data-honor-reason]").value.trim().slice(0, 400);
      if (reason) entry.reason = reason;
      const image = honor.key in pendingImages ? pendingImages[honor.key] : (data.highlights[honor.key]?.image || "");
      if (image) entry.image = image;
      payload[honor.key] = entry;
    });
    if (!count) {
      toast("اكتب اسم واحد على الأقل، أو استخدم الاقتراح التلقائي.");
      return;
    }
    button.disabled = true;
    try {
      await db.collection("publicHighlights").doc("current").set(payload);
      toast("تم نشر لوحة الشرف في الموقع العام.");
      await load(true);
    } catch (error) {
      toast(failure(error));
    } finally {
      button.disabled = false;
    }
  }

  async function clearHonors(event) {
    if (!window.confirm("إخفاء لوحة الشرف من الموقع العام؟ تقدر تنشرها مرة ثانية متى ما بغيت.")) return;
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await db.collection("publicHighlights").doc("current").set({
        updatedBy: signedInAdmin.uid,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      toast("تم إخفاء لوحة الشرف.");
      await load(true);
    } catch (error) {
      toast(failure(error));
    } finally {
      button.disabled = false;
    }
  }

  function renderGallery() {
    const element = panel();
    const grid = element.querySelector("[data-gallery-grid]");
    const mine = role() === "leader";
    element.querySelector("[data-gallery-empty]").hidden = data.gallery.length > 0;
    grid.replaceChildren(...data.gallery.map((item) => {
      const photo = item.data();
      const figure = document.createElement("figure");
      figure.className = "gallery-admin-item";
      const image = document.createElement("img");
      image.src = photo.image;
      image.alt = photo.caption || photo.initiativeTitle || "صورة من المبادرات";
      image.loading = "lazy";
      const caption = document.createElement("figcaption");
      caption.textContent = [photo.initiativeTitle, photo.caption, photo.teamName].filter(Boolean).join(" · ") || "بدون وصف";
      figure.append(image, caption);
      if (!mine || photo.createdBy === signedInAdmin.uid) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "gallery-remove";
        remove.textContent = "حذف";
        remove.setAttribute("aria-label", `حذف ${image.alt}`);
        remove.addEventListener("click", async () => {
          if (!window.confirm("حذف هذه الصورة من المعرض؟")) return;
          remove.disabled = true;
          try {
            await item.ref.delete();
            figure.remove();
            data.gallery = data.gallery.filter((entry) => entry.id !== item.id);
            element.querySelector("[data-gallery-empty]").hidden = data.gallery.length > 0;
            toast("تم حذف الصورة.");
          } catch (error) {
            remove.disabled = false;
            toast(failure(error));
          }
        });
        figure.append(remove);
      }
      return figure;
    }));
  }

  async function addPhotos(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const files = [...(form.querySelector("[data-gallery-files]").files || [])];
    if (!files.length) {
      toast("اختر صورة أو أكثر.");
      return;
    }
    if (files.length > 10) {
      toast("أقصى شي 10 صور كل مرة.");
      return;
    }
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    const caption = form.querySelector("[data-gallery-caption]").value.trim().slice(0, 200);
    const initiativeTitle = form.querySelector("[data-gallery-initiative]").value.trim().slice(0, 160);
    let added = 0;
    try {
      for (const file of files) {
        button.textContent = `جارٍ الإضافة ${added + 1} من ${files.length}…`;
        const payload = {
          image: await shrinkImage(file, { maxSide: 1280, limit: 440000, crop: null }),
          createdBy: signedInAdmin.uid,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        };
        if (caption) payload.caption = caption;
        if (initiativeTitle) payload.initiativeTitle = initiativeTitle;
        if (role() === "leader" && typeof leaderTeam !== "undefined" && leaderTeam) {
          payload.teamId = leaderTeam.id;
          if (leaderTeam.name) payload.teamName = String(leaderTeam.name).slice(0, 120);
        }
        await db.collection("galleryPhotos").add(payload);
        added += 1;
      }
      form.reset();
      toast(`تمت إضافة ${added} صورة للمعرض.`);
    } catch (error) {
      toast(added ? `انضافت ${added} صورة، وتعذرت البقية: ${failure(error)}` : failure(error));
    } finally {
      button.disabled = false;
      button.textContent = "إضافة للمعرض";
      await load(true);
    }
  }

  function init() {
    const dashboard = document.getElementById("adminDashboard");
    if (!dashboard) return;
    const refresh = () => setTimeout(() => load(), 300);
    new MutationObserver(refresh).observe(dashboard, { attributes: true, attributeFilter: ["hidden"] });
    ["dashboardRoleLabel", "leaderTeamName"].forEach((id) => {
      const node = document.getElementById(id);
      if (node) new MutationObserver(refresh).observe(node, { childList: true, characterData: true, subtree: true });
    });
    refresh();
  }

  window.NabdHonors = { reload: () => load(true) };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
