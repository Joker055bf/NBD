// Home page editor for the founder. Each section has its own card (show or hide, texts, lists),
// and a live preview of the public home page on the side updates while editing.
(function () {
  const ROLES = ["admin"];
  const PREVIEW_URL = "https://nbda-1ee36.web.app/index.html?preview=1";
  const SECTIONS = [
    { key: "hero", label: "البداية (الصفحة الأولى)", texts: ["heroText", "heroTrust"] },
    { key: "features", label: "المزايا (البطاقات الأربع)", list: "features" },
    { key: "impact", label: "أثر المنصة" },
    { key: "publicTeams", label: "الفرق للمتطوعين" },
    { key: "opportunities", label: "الفرص التطوعية", texts: ["opportunitiesText"] },
    { key: "steps", label: "خطوات الرحلة", texts: ["stepsText"], list: "steps" },
    { key: "teamJoin", label: "قسم الفرق والتسجيل" },
    { key: "honors", label: "لوحة الشرف" },
    { key: "gallery", label: "معرض الصور" },
    { key: "help", label: "الأسئلة الشائعة", texts: ["faqText", "faqContactText"], list: "faqs" },
    { key: "community", label: "مكانك بيننا", texts: ["communityText", "communityCaption"] },
    { key: "partners", label: "شركاء النجاح" }
  ];
  const TEXT_LABELS = {
    heroText: ["نص البداية", true], heroTrust: ["سطر الثقة تحت الأزرار", false],
    opportunitiesText: ["نص قسم الفرص", true], stepsText: ["نص قسم الخطوات", true],
    faqText: ["نص قسم الأسئلة", true], faqContactText: ["نص تحت الأسئلة", true],
    communityText: ["نص مكانك بيننا", true], communityCaption: ["عبارة أسفل مكانك بيننا", false]
  };
  const ICONS = ["i-sprout", "i-users", "i-clipboard", "i-award", "i-heart", "i-plus", "i-shield", "i-leaf", "i-check", "i-bell"];
  const LISTS = {
    features: { label: "البطاقات", main: "title", fields: [["icon", "أيقونة", "icon"], ["title", "العنوان", "input"], ["text", "الوصف", "input"]] },
    steps: { label: "الخطوات", main: "title", fields: [["icon", "أيقونة", "icon"], ["title", "العنوان", "input"], ["text", "الوصف", "textarea"], ["footer", "النص أسفل الخطوة", "input"]] },
    faqs: { label: "الأسئلة", main: "question", fields: [["question", "السؤال", "input"], ["answer", "الجواب", "textarea"]] }
  };
  const DEFAULTS = {
  "heroText": "مكان واحد يجمع الفرص التطوعية والفرق والمبادرات. اختر ما يناسبك، وساهم بخبرتك ووقتك في خدمة مجتمعك.",
  "heroTrust": "تسجيل آمن، وحساب المتطوع يبدأ بصلاحيات محدودة.",
  "opportunitiesText": "اكتشف المبادرات المعتمدة، واختر الفرصة الأقرب لاهتماماتك.",
  "stepsText": "من اختيار الفرصة حتى توثيق مشاركتك،نرافقك في كل خطوة.",
  "faqText": "إجابات سريعة عن أكثر الأشياء اللي يسأل عنها المتطوعين.",
  "faqContactText": "اكتب سؤالك أو اقتراحك، ونرد عليك على إيميلك.",
  "communityText": "مهما كانت مهارتك، ومهما كان وقتك، هناك مكان لأثرك.انضم إلى مجتمع وحدة التطوع، وابدأ حكايتك معنا.",
  "communityCaption": "كل يدٍ معطاءة، تصنع فرقًا.",
  "features": [
    {
      "icon": "i-sprout",
      "title": "فرص معتمدة",
      "text": "تفاصيل واضحة قبل التسجيل"
    },
    {
      "icon": "i-users",
      "title": "فرق تطوعية",
      "text": "مجتمع يشاركك الاهتمام"
    },
    {
      "icon": "i-clipboard",
      "title": "متابعة منظمة",
      "text": "حالة طلبك في مكان واحد"
    },
    {
      "icon": "i-award",
      "title": "توثيق للأثر",
      "text": "ساعات وشهادات المشاركة"
    }
  ],
  "steps": [
    {
      "icon": "i-plus",
      "title": "أنشئ حسابك",
      "text": "سجّل كمتطوع، وعرّفنا باهتماماتك ومهاراتك. كل رحلة تبدأ بالتعارف.",
      "footer": "البداية منك"
    },
    {
      "icon": "i-sprout",
      "title": "اختر فرصتك",
      "text": "استكشف المبادرات المعتمدة، وقدّم طلب المشاركة في الفرصة التي تشبهك.",
      "footer": "فرصة تناسب شغفك"
    },
    {
      "icon": "i-heart",
      "title": "شارك أثرَك",
      "text": "شارك، تعلّم، واترك بصمتك. تابع ساعاتك وشهاداتك من حسابك الشخصي.",
      "footer": "أثر يبقى معك"
    }
  ],
  "faqs": [
    {
      "question": "كيف أسجّل كمتطوع؟",
      "answer": "اضغط \"انضم كمتطوع\" أعلى الصفحة، واكتب اسمك وإيميلك وكلمة مرور. بعدها تقدر تسجّل في الفرص وتطلب الانضمام للفرق."
    },
    {
      "question": "كيف أشارك في فرصة تطوعية؟",
      "answer": "سجّل دخولك، واختر الفرصة واضغط \"سجّل للمشاركة\". يراجع طلبك قائد الفريق أو الإدارة، وتطلع لك النتيجة في صفحتك تحت \"طلبات المشاركة\". إذا انقبلت، تظهر الفرصة في \"مشاركاتي القادمة\" وتقدر تضيفها لتقويم جوالك."
    },
    {
      "question": "كيف أنضم لفريق تطوعي؟",
      "answer": "من قسم \"الفرق\" اختر الفريق اللي يناسبك وأرسل طلب الانضمام. يوصل الطلب لقائد الفريق، وتتابع حالته من صفحتك."
    },
    {
      "question": "كيف تنحسب ساعاتي وأحصل على شهادة؟",
      "answer": "بعد انتهاء المبادرة يرفع قائد الفريق تقرير الحضور، وتعتمد الإدارة ساعاتك وتصدر الشهادة. تلقاها في صفحتك تحت \"شهاداتك وساعاتك\"، وتقدر تحفظها PDF."
    },
    {
      "question": "نسيت كلمة المرور، وش أسوي؟",
      "answer": "في نافذة تسجيل الدخول اضغط \"نسيت كلمة المرور؟\" واكتب إيميلك، ويوصلك رابط تعيّن فيه كلمة مرور جديدة. إذا ما لقيت الرسالة، شيك على مجلد الرسائل غير المرغوب فيها."
    },
    {
      "question": "عندي فكرة مبادرة، كيف أقترحها؟",
      "answer": "قادة الفرق يرفعون طلبات المبادرات للإدارة. كلّم قائد فريقك، أو أرسل لنا فكرتك من نموذج التواصل هنا."
    }
  ]
};
  let loadedFor = "";
  let previewTimer = null;

  const failure = (error) => (typeof errorMessage === "function" ? errorMessage(error) : String(error?.message || error));
  const db_ = () => (typeof db !== "undefined" ? db : null);
  const isAdmin = () => typeof currentRole !== "undefined" && ROLES.includes(currentRole);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function panel() {
    let element = document.getElementById("homeContentPanel");
    if (element) return element;
    element = el("article", "admin-panel home-content-panel");
    element.id = "homeContentPanel";
    element.hidden = true;
    element.innerHTML = `
      <div class="admin-panel-heading"><div><h2>الصفحة الرئيسية</h2><p>عدّل كل قسم في بطاقته، وشوف النتيجة مباشرة في المعاينة على اليسار. التعديل ما ينحفظ على الموقع إلا لما تضغط «حفظ».</p></div></div>
      <div class="home-editor-layout">
        <div class="home-editor-cards" data-home-cards></div>
        <aside class="home-preview-wrap">
          <p class="home-preview-title">معاينة الصفحة الرئيسية</p>
          <iframe class="home-preview-frame" title="معاينة الصفحة الرئيسية" data-home-preview></iframe>
        </aside>
      </div>
      <div class="home-actions">
        <button type="button" class="primary-button" data-home-save>حفظ التغييرات</button>
        <button type="button" class="secondary-button" data-home-reset>استعادة الافتراضي</button>
      </div>`;
    const anchor = document.getElementById("partnersPanel") || document.getElementById("hoursStatsPanel") || document.getElementById("accountTypeCard");
    anchor?.after(element);
    element.querySelector("[data-home-save]").addEventListener("click", save);
    element.querySelector("[data-home-reset]").addEventListener("click", resetToDefaults);
    element.querySelector("[data-home-preview]").addEventListener("load", sendPreview);
    element.addEventListener("input", schedulePreview);
    element.addEventListener("change", schedulePreview);
    return element;
  }

  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(sendPreview, 150);
  }

  function sendPreview() {
    const frame = panel().querySelector("[data-home-preview]");
    if (!frame.contentWindow) return;
    if (!frame.getAttribute("src")) frame.src = PREVIEW_URL;
    frame.contentWindow.postMessage({ type: "nabd-home-preview", content: collect() }, "*");
  }

  function sectionCard(section, data) {
    const card = el("section", "home-card");
    card.dataset.sectionCard = section.key;
    const head = el("div", "home-card-head");
    const toggle = el("label", "home-check home-eye");
    const input = el("input");
    input.type = "checkbox";
    input.dataset.section = section.key;
    input.checked = (data.hidden || {})[section.key] !== true;
    toggle.append(input, document.createTextNode(" ظاهر"));
    const moves = el("div", "home-moves");
    const up = el("button", "secondary-button home-move", "↑");
    up.type = "button";
    up.title = "تحريك للأعلى";
    up.addEventListener("click", () => { const prev = card.previousElementSibling; if (prev) prev.before(card); schedulePreview(); });
    const down = el("button", "secondary-button home-move", "↓");
    down.type = "button";
    down.title = "تحريك للأسفل";
    down.addEventListener("click", () => { const next = card.nextElementSibling; if (next) next.after(card); schedulePreview(); });
    moves.append(up, down);
    head.append(el("h3", "home-card-title", section.label), toggle, moves);
    card.append(head);
    if (!section.texts && !section.list) {
      card.append(el("p", "field-hint", "هذا القسم يُدار من مكانه (مثل الفرق والشركاء والمعرض)، وتقدر تخفيه أو تظهره من هنا."));
      return card;
    }
    (section.texts || []).forEach((key) => {
      const [label, multiline] = TEXT_LABELS[key];
      const wrap = el("label", "field-label");
      wrap.append(document.createTextNode(label));
      const field = el(multiline ? "textarea" : "input", "dialog-input");
      if (multiline) field.rows = 2;
      field.dataset.text = key;
      field.value = typeof (data.texts || {})[key] === "string" ? data.texts[key] : DEFAULTS[key];
      wrap.append(field);
      card.append(wrap);
    });
    if (section.list) card.append(listBlock(section.list, data[section.list] || DEFAULTS[section.list]));
    return card;
  }

  function listBlock(listKey, items) {
    const schema = LISTS[listKey];
    const block = el("div", "home-list");
    block.dataset.list = listKey;
    block.append(el("h4", "home-sub", schema.label));
    const rows = el("div", "home-rows");
    items.forEach((item) => rows.append(rowFor(listKey, item)));
    const add = el("button", "secondary-button", "إضافة");
    add.type = "button";
    add.addEventListener("click", () => { rows.append(rowFor(listKey, {})); schedulePreview(); });
    block.append(rows, add);
    return block;
  }

  function rowFor(listKey, item) {
    const row = el("div", "home-row");
    LISTS[listKey].fields.forEach(([field, label, type]) => {
      const wrap = el("label", "field-label");
      wrap.append(document.createTextNode(label));
      let input;
      if (type === "icon") {
        input = el("select", "dialog-input");
        ICONS.forEach((icon) => {
          const option = el("option", null, icon.replace("i-", ""));
          option.value = icon;
          input.append(option);
        });
      } else {
        input = el(type === "textarea" ? "textarea" : "input", "dialog-input");
        if (type === "textarea") input.rows = 2;
      }
      input.dataset.field = field;
      input.value = item[field] || "";
      wrap.append(input);
      row.append(wrap);
    });
    const hide = el("label", "home-check");
    const hideInput = el("input");
    hideInput.type = "checkbox";
    hideInput.dataset.hidden = "1";
    hideInput.checked = item.hidden === true;
    hide.append(hideInput, document.createTextNode(" مخفي من الموقع"));
    const remove = el("button", "role-save-button is-danger", "حذف");
    remove.type = "button";
    remove.addEventListener("click", () => { row.remove(); schedulePreview(); });
    row.append(hide, remove);
    return row;
  }

  function fill(content) {
    const cards = panel().querySelector("[data-home-cards]");
    const keys = Array.isArray(content.order) ? content.order.filter((key) => SECTIONS.some((section) => section.key === key)) : [];
    const ordered = [...keys, ...SECTIONS.map((section) => section.key).filter((key) => !keys.includes(key))];
    cards.replaceChildren(...ordered.map((key) => sectionCard(SECTIONS.find((section) => section.key === key), content)));
    schedulePreview();
  }

  function readList(listKey) {
    const block = panel().querySelector(`[data-list="${listKey}"]`);
    const items = [];
    if (!block) return items;
    block.querySelectorAll(".home-row").forEach((row) => {
      const item = {};
      row.querySelectorAll("[data-field]").forEach((input) => { item[input.dataset.field] = input.value.trim(); });
      item.hidden = row.querySelector("[data-hidden]").checked;
      if (item[LISTS[listKey].main]) items.push(item);
    });
    return items;
  }

  // Everything the editor currently shows, in the same shape the public page reads.
  function collect() {
    const element = panel();
    const hidden = {};
    element.querySelectorAll("[data-section]").forEach((input) => { if (!input.checked) hidden[input.dataset.section] = true; });
    const texts = {};
    element.querySelectorAll("[data-text]").forEach((input) => {
      const value = input.value.trim();
      if (value && value !== DEFAULTS[input.dataset.text]) texts[input.dataset.text] = value;
    });
    const order = [...element.querySelectorAll("[data-section-card]")].map((card) => card.dataset.sectionCard);
    return { order, hidden, texts, features: readList("features"), steps: readList("steps"), faqs: readList("faqs") };
  }

  async function load(force = false) {
    const element = panel();
    const dashboard = document.getElementById("adminDashboard");
    const allowed = dashboard && !dashboard.hidden && isAdmin() && typeof signedInAdmin !== "undefined" && signedInAdmin && db_();
    element.hidden = !allowed;
    if (!allowed) { loadedFor = ""; return; }
    const key = `${signedInAdmin.uid}:${currentRole}`;
    if (!force && loadedFor === key) return;
    loadedFor = key;
    try {
      const snapshot = await db_().collection("siteContent").doc("home").get();
      fill(snapshot.exists ? snapshot.data() : {});
    } catch (error) {
      console.warn("Home page content could not be loaded.", error);
      loadedFor = "";
    }
  }

  async function save() {
    const element = panel();
    const button = element.querySelector("[data-home-save]");
    const payload = { ...collect(), updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
    button.disabled = true;
    try {
      await db_().collection("siteContent").doc("home").set(payload);
      showToast("تم حفظ الصفحة الرئيسية.");
      loadedFor = "";
      await load(true);
    } catch (error) {
      showToast(failure(error));
    } finally {
      button.disabled = false;
    }
  }

  async function resetToDefaults() {
    if (!window.confirm("ترجع الصفحة الرئيسية للنص الأصلي؟ التعديلات الحالية تنحذف.")) return;
    try {
      await db_().collection("siteContent").doc("home").delete();
      showToast("رجعت الصفحة الرئيسية للنص الأصلي.");
      loadedFor = "";
      await load(true);
    } catch (error) {
      showToast(failure(error));
    }
  }

  function init() {
    const dashboard = document.getElementById("adminDashboard");
    if (!dashboard) return;
    const refresh = () => setTimeout(() => load(), 400);
    new MutationObserver(refresh).observe(dashboard, { attributes: true, attributeFilter: ["hidden"] });
    refresh();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
