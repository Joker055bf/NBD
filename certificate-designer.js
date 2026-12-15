// Draws a designed certificate: the uploaded picture with the volunteer's name written on it.
// Shared by the admin page (designer, review) and the volunteer page (download).
(function () {
  const FONTS = [
    { family: "IBM Plex Sans Arabic", label: "بلكس (عصري)" },
    { family: "Amiri", label: "أميري (نسخ كلاسيكي)" },
    { family: "Aref Ruqaa", label: "عارف رقعة (رقعة)" },
    { family: "Reem Kufi", label: "ريم كوفي (كوفي)" },
    { family: "Cairo", label: "القاهرة (واضح)" },
    { family: "Tajawal", label: "تجوّل (خفيف)" },
    { family: "Noto Naskh Arabic", label: "نوتو نسخ" },
    { family: "Lateef", label: "لطيف (خط يد)" }
  ];
  const DEFAULT_STYLE = { nameX: 50, nameY: 50, fontSize: 60, fontFamily: "Amiri", fontWeight: 700, color: "#17482f" };
  let fontsLinked = false;
  const imageCache = new Map();

  function linkFonts() {
    if (fontsLinked) return;
    fontsLinked = true;
    const families = FONTS.map((font) => `family=${font.family.replace(/ /g, "+")}:wght@400;700`).join("&");
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?${families}&display=swap`;
    document.head.append(link);
  }

  async function ensureFont(style) {
    linkFonts();
    try {
      await document.fonts.load(`${style.fontWeight || 700} 40px "${style.fontFamily}"`, "اسم");
    } catch (error) {
      // The canvas falls back to a system font.
    }
  }

  function loadImage(src) {
    if (imageCache.has(src)) return imageCache.get(src);
    const promise = new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("ما قدرنا نفتح صورة الشهادة."));
      image.src = src;
    });
    imageCache.set(src, promise);
    return promise;
  }

  function normalizeStyle(style) {
    const merged = { ...DEFAULT_STYLE, ...(style || {}) };
    return {
      nameX: Math.min(100, Math.max(0, Number(merged.nameX))),
      nameY: Math.min(100, Math.max(0, Number(merged.nameY))),
      fontSize: Math.min(200, Math.max(10, Math.round(Number(merged.fontSize)))),
      fontFamily: FONTS.some((font) => font.family === merged.fontFamily) ? merged.fontFamily : DEFAULT_STYLE.fontFamily,
      fontWeight: Number(merged.fontWeight) === 400 ? 400 : 700,
      color: /^#[0-9a-fA-F]{6}$/.test(merged.color) ? merged.color : DEFAULT_STYLE.color
    };
  }

  // fontSize is measured against a 1000px-wide picture, so it looks the same at any size.
  async function render(canvas, imageSrc, styleInput, name) {
    const style = normalizeStyle(styleInput);
    const [image] = await Promise.all([loadImage(imageSrc), ensureFont(style)]);
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0);
    const text = String(name || "").trim();
    if (text) {
      const size = (style.fontSize / 1000) * canvas.width;
      context.font = `${style.fontWeight} ${size}px "${style.fontFamily}", "IBM Plex Sans Arabic", Tahoma, sans-serif`;
      context.fillStyle = style.color;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.direction = "rtl";
      context.fillText(text, (style.nameX / 100) * canvas.width, (style.nameY / 100) * canvas.height, canvas.width * 0.92);
    }
    return canvas;
  }

  async function toBlobUrl(imageSrc, style, name) {
    const canvas = await render(document.createElement("canvas"), imageSrc, style, name);
    return canvas.toDataURL("image/png");
  }

  async function download(imageSrc, style, name) {
    const url = await toBlobUrl(imageSrc, style, name);
    const link = document.createElement("a");
    link.href = url;
    link.download = `شهادة - ${String(name || "متطوع").replace(/[\\/:*?"<>|]/g, "")}.png`;
    document.body.append(link);
    link.click();
    link.remove();
  }

  async function print(imageSrc, style, name) {
    const page = window.open("", "_blank");
    if (!page) throw new Error("اسمح بالنوافذ المنبثقة عشان تطبع الشهادة.");
    const url = await toBlobUrl(imageSrc, style, name);
    page.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>شهادة</title>
      <style>@page{size:auto;margin:0}html,body{margin:0;background:#fff}img{display:block;width:100%;height:auto}</style></head>
      <body><img alt="شهادة" src="${url}"><script>document.querySelector("img").onload=()=>setTimeout(()=>print(),200)<\/script></body></html>`);
    page.document.close();
  }

  // Shrinks an uploaded design to a JPEG that fits in one database record.
  async function compressTemplate(file) {
    if (!file || !/^image\//.test(file.type)) throw new Error("اختر صورة للشهادة (JPG أو PNG).");
    if (file.size > 25 * 1024 * 1024) throw new Error("الصورة كبيرة جدًا. اختر صورة أقل من 25 ميجا.");
    const url = URL.createObjectURL(file);
    try {
      const image = await loadImage(url);
      imageCache.delete(url);
      const sides = [2000, 1800, 1600, 1400, 1200, 1000];
      for (const side of sides) {
        for (const quality of [0.9, 0.82, 0.74]) {
          const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(image.naturalWidth * scale);
          canvas.height = Math.round(image.naturalHeight * scale);
          const context = canvas.getContext("2d");
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          const result = canvas.toDataURL("image/jpeg", quality);
          if (result.length <= 880000) return result;
        }
      }
      throw new Error("ما قدرنا نصغّر الصورة كفاية. جرّب صورة أصغر.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  window.NabdCertDesign = { FONTS, DEFAULT_STYLE, normalizeStyle, render, download, print, compressTemplate, linkFonts };
})();
