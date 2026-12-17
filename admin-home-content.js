// Home page editor for the founder: show or hide sections, edit texts, and add, edit, delete or hide the lists
// (features, steps, questions). The public page reads siteContent/home and applies it.
(function () {
  const ROLES = ["admin"];
  const SECTIONS = [
    ["hero", "البداية (الصفحة الأولى)"], ["features", "المزايا"], ["impact", "أثر المنصة"],
    ["publicTeams", "الفرق للمتطوعين"], ["opportunities", "الفرص التطوعية"], ["steps", "خطوات الرحلة"],
    ["teamJoin", "قسم الفرق والتسجيل"], ["honors", "لوحة الشرف"], ["gallery", "معرض الصور"],
    ["help", "الأسئلة الشائعة"], ["community", "مكانك بيننا"], ["partners", "شركاء النجاح"]
  ];
  const TEXTS = [
    ["heroText", "نص البداية", true], ["heroTrust", "سطر الثقة تحت الأزرار", false],
    ["opportunitiesText", "نص قسم الفرص", true], ["stepsText", "نص قسم الخطوات", true],
    ["faqText", "نص قسم الأسئلة", true], ["faqContactText", "نص تحت الأسئلة", true],
    ["communityText", "نص مكانك بيننا", true], ["communityCaption", "عبارة أسفل مكانك بيننا", false]
  ];
  const ICONS = ["i-sprout", "i-users", "i-clipboard", "i-award", "i-heart", "i-plus", "i-shield", "i-leaf", "i-check", "i-bell"];
  const LISTS = {
    features: { label: "المزايا (البطاقات الأربع)", fields: [["icon", "أيقونة", "icon"], ["title", "العنوان", "input"], ["text", "الوصف", "input"]] },
    steps: { label: "خطوات الرحلة", fields: [["icon", "أيقونة", "icon"], ["title", "العنوان", "input"], ["text", "الوصف", "textarea"], ["footer", "النص أسفل الخطوة", "input"]] },
    faqs: { label: "الأسئلة الشائعة", fields: [["question", "السؤال", "input"], ["answer", "الجواب", "textarea"]] }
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
  let loaded = null;
  let loadedFor = "";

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
      <div class="admin-panel-heading"><div><h2>الصفحة الرئيسية</h2><p>تحكّم في أقسام الموقع الرئيسي ونصوصه وقوائمه: أظهر أو أخفِ، وعدّل، وأضف، واحذف.</p></div></div>
      <h3 class="home-sub">الأقسام</h3>
      <div class="home-sections" data-home-sections></div>
      <h3 class="home-sub">النصوص</h3>
      <div class="home-texts" data-home-texts></div>
      <div data-home-lists></div>
      <div class="home-actions">
        <button type="button" class="primary-button" data-home-save>حفظ التغييرات</button>
        <button type="button" class="secondary-button" data-home-reset>استعادة الافتراضي</button>
      </div>`;
    const anchor = document.getElementById("teamImagesPanel") || document.getElementById("partnersPanel") || document.getElementById("hoursStatsPanel") || document.getElementById("accountTypeCard");
    anchor?.after(element);
    element.querySelector("[data-home-save]").addEventListener("click", save);
    element.querySelector("[data-home-reset]").addEventListener("click", resetToDefaults);
    return element;
  }

  function fillSections(hidden) {
    const box = panel().querySelector("[data-home-sections]");
    box.replaceChildren(...SECTIONS.map(([key, label]) => {
      const row = el("label", "home-check");
      const input = el("input");
      input.type = "checkbox";
      input.dataset.section = key;
      input.checked = hidden[key] !== true;
      row.append(input, document.createTextNode(` ${label}`));
      return row;
    }));
  }

  function fillTexts(texts) {
    const box = panel().querySelector("[data-home-texts]");
    box.replaceChildren(...TEXTS.map(([key, label, multiline]) => {
      const row = el("label", "field-label");
      row.append(document.createTextNode(label));
      const input = el(multiline ? "textarea" : "input", "dialog-input");
      if (multiline) input.rows = 2;
      input.dataset.text = key;
      input.value = typeof texts[key] === "string" ? texts[key] : DEFAULTS[key];
      row.append(input);
      return row;
    }));
  }

  function rowFor(listKey, item) {
    const schema = LISTS[listKey];
    const row = el("div", "home-row");
    schema.fields.forEach(([field, label, type]) => {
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
    hide.append(hideInput, document.createTextNode(" مخفي"));
    const remove = el("button", "role-save-button is-danger", "حذف");
    remove.type = "button";
    remove.addEventListener("click", () => row.remove());
    row.append(hide, remove);
    return row;
  }

  function fillLists(content) {
    const box = panel().querySelector("[data-home-lists]");
    box.replaceChildren(...Object.keys(LISTS).map((listKey) => {
      const block = el("div", "home-list");
      block.dataset.list = listKey;
      block.append(el("h3", "home-sub", LISTS[listKey].label));
      const rows = el("div", "home-rows");
      const items = Array.isArray(content[listKey]) ? content[listKey] : DEFAULTS[listKey];
      items.forEach((item) => rows.append(rowFor(listKey, item)));
      const add = el("button", "secondary-button", "إضافة");
      add.type = "button";
      add.addEventListener("click", () => rows.append(rowFor(listKey, {})));
      block.append(rows, add);
      return block;
    }));
  }

  function readList(listKey) {
    const block = panel().querySelector(`[data-list="${listKey}"]`);
    const items = [];
    block.querySelectorAll(".home-row").forEach((row) => {
      const item = {};
      row.querySelectorAll("[data-field]").forEach((input) => { item[input.dataset.field] = input.value.trim(); });
      item.hidden = row.querySelector("[data-hidden]").checked;
      const main = LISTS[listKey].fields[listKey === "faqs" ? 0 : 1][0];
      if (item[main]) items.push(item);
    });
    return items;
  }

  function fill(content) {
    const current = content || {};
    fillSections(current.hidden || {});
    fillTexts(current.texts || {});
    fillLists(current);
    loaded = current;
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
    const hidden = {};
    element.querySelectorAll("[data-section]").forEach((input) => { if (!input.checked) hidden[input.dataset.section] = true; });
    const texts = {};
    element.querySelectorAll("[data-text]").forEach((input) => { const value = input.value.trim(); if (value) texts[input.dataset.text] = value; });
    const payload = {
      hidden,
      texts,
      features: readList("features"),
      steps: readList("steps"),
      faqs: readList("faqs"),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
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
