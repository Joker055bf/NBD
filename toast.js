// Shared notification card: icon by kind, close button and a timer bar.
(function () {
  const ERROR = /تعذر|تعذّر|خطأ|فشل|غير صحيح|غير صالح|غير متاح|غير مفعّل|لا يمكن|لا تملك|ليس لديك|ما قدر|ما نقدر|ما تقدر|مرفوض|أدخل|اكتب|اختر|تحقق|سجّل الدخول أولًا|سجل الدخول أولا|انتظر|مطلوب|كبير|يجب|permission|error|denied/i;
  const SUCCESS = /^تم|تمت|تم |شكرًا|شكرا|وصل|حُفظ|حفظنا|نجاح|بنجاح|انضممت|أُرسل|أرسلنا|تم الإرسال|اكتمل|✓/;
  const ICONS = { success: "✓", error: "!", info: "i" };

  function kindOf(message, kind) {
    if (kind) return kind;
    const text = String(message || "");
    if (SUCCESS.test(text) && !/لكن|تعذر/.test(text)) return "success";
    if (ERROR.test(text)) return "error";
    return "info";
  }

  window.NabdToast = function (element, message, duration, kind) {
    if (!element) return null;
    const type = kindOf(message, kind);
    const ms = Math.max(duration || 0, Math.min(9000, 2600 + String(message || "").length * 45));
    element.classList.add("nbd-toast");
    element.dataset.kind = type;
    element.style.setProperty("--toast-ms", `${ms}ms`);
    element.setAttribute("role", type === "error" ? "alert" : "status");
    element.replaceChildren();
    const icon = document.createElement("span");
    icon.className = "nbd-toast-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = ICONS[type];
    const text = document.createElement("span");
    text.className = "nbd-toast-text";
    text.textContent = message;
    const close = document.createElement("button");
    close.type = "button";
    close.className = "nbd-toast-close";
    close.setAttribute("aria-label", "إغلاق");
    close.textContent = "×";
    close.addEventListener("click", () => element.classList.remove("show"));
    const bar = document.createElement("span");
    bar.className = "nbd-toast-bar";
    element.append(icon, text, close, bar);
    element.classList.remove("show");
    void element.offsetWidth; // restart the entrance and the timer bar
    element.classList.add("show");
    return ms;
  };
})();
