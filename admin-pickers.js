// Date and time pickers in the admin pages, drawn in the site's style instead of the browser's.
// The field keeps the same value format (yyyy-mm-dd and HH:mm), so the existing code reads it unchanged.
(function () {
  const WEEKDAYS = ["أحد", "إثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];
  const MONTH_FORMAT = new Intl.DateTimeFormat("ar", { month: "long", year: "numeric", numberingSystem: "latn" });
  const pad = (value) => String(value).padStart(2, "0");
  const isoDate = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const parseDate = (value) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
    return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
  };

  let popover = null;
  let activeInput = null;
  let viewMonth = new Date();

  function enhance(input) {
    if (input.dataset.sitePicker) return;
    const kind = input.type === "date" ? "date" : "time";
    input.dataset.sitePicker = kind;
    input.type = "text";
    input.readOnly = true;
    input.autocomplete = "off";
    input.placeholder = kind === "date" ? "yyyy-mm-dd" : "--:--";
    input.classList.add("site-picker-input");
    input.addEventListener("click", () => open(input));
    input.addEventListener("focus", () => open(input));
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") {
        event.preventDefault();
        open(input);
      }
    });
  }

  function ensurePopover() {
    if (popover) return popover;
    popover = document.createElement("div");
    popover.className = "site-picker";
    popover.hidden = true;
    document.body.append(popover);
    document.addEventListener("mousedown", (event) => {
      if (popover.hidden) return;
      if (popover.contains(event.target) || event.target === activeInput) return;
      close();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") close();
    });
    window.addEventListener("resize", close);
    window.addEventListener("scroll", () => { if (!popover.hidden) place(); }, true);
    return popover;
  }

  function place() {
    if (!activeInput || !popover) return;
    const rect = activeInput.getBoundingClientRect();
    const height = popover.offsetHeight;
    const below = rect.bottom + 6;
    const top = below + height > window.innerHeight && rect.top - height - 6 > 0 ? rect.top - height - 6 : below;
    popover.style.top = `${window.scrollY + top}px`;
    popover.style.left = `${window.scrollX + Math.max(8, Math.min(rect.left, window.innerWidth - popover.offsetWidth - 8))}px`;
  }

  function setValue(value) {
    if (!activeInput) return;
    activeInput.value = value;
    activeInput.dispatchEvent(new Event("input", { bubbles: true }));
    activeInput.dispatchEvent(new Event("change", { bubbles: true }));
    close();
    activeInput.focus();
  }

  function open(input) {
    ensurePopover();
    activeInput = input;
    if (input.dataset.sitePicker === "date") {
      viewMonth = parseDate(input.value) || new Date();
      viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1);
      drawDate();
    } else {
      drawTime();
    }
    popover.hidden = false;
    place();
  }

  function close() {
    if (popover) popover.hidden = true;
    activeInput = null;
  }

  function button(label, className, onClick) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = className;
    item.textContent = label;
    item.addEventListener("click", onClick);
    return item;
  }

  function drawDate() {
    const selected = activeInput?.value || "";
    const today = new Date();
    popover.replaceChildren();
    const head = document.createElement("div");
    head.className = "site-picker-head";
    const title = document.createElement("strong");
    title.textContent = MONTH_FORMAT.format(viewMonth);
    head.append(
      button("›", "site-picker-nav", () => { viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1); drawDate(); }),
      title,
      button("‹", "site-picker-nav", () => { viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1); drawDate(); })
    );
    const grid = document.createElement("div");
    grid.className = "site-picker-grid";
    WEEKDAYS.forEach((name) => {
      const cell = document.createElement("span");
      cell.className = "site-picker-weekday";
      cell.textContent = name;
      grid.append(cell);
    });
    const firstDay = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1).getDay();
    const daysInMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 0).getDate();
    for (let i = 0; i < firstDay; i += 1) grid.append(document.createElement("span"));
    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), day);
      const iso = isoDate(date);
      const cell = button(String(day), "site-picker-day", () => setValue(iso));
      if (iso === selected) cell.classList.add("is-selected");
      if (iso === isoDate(today)) cell.classList.add("is-today");
      grid.append(cell);
    }
    const foot = document.createElement("div");
    foot.className = "site-picker-foot";
    foot.append(
      button("اليوم", "site-picker-link", () => setValue(isoDate(today))),
      button("مسح", "site-picker-link", () => setValue(""))
    );
    popover.append(head, grid, foot);
  }

  function drawTime() {
    const selected = activeInput?.value || "";
    popover.replaceChildren();
    const list = document.createElement("div");
    list.className = "site-picker-times";
    for (let minutes = 0; minutes < 24 * 60; minutes += 30) {
      const value = `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
      const item = button(value, "site-picker-time", () => setValue(value));
      if (value === selected) item.classList.add("is-selected");
      list.append(item);
    }
    const foot = document.createElement("div");
    foot.className = "site-picker-foot";
    foot.append(button("مسح", "site-picker-link", () => setValue("")));
    popover.append(list, foot);
    requestAnimationFrame(() => {
      const chosen = list.querySelector(".is-selected");
      if (chosen) chosen.scrollIntoView({ block: "center" });
    });
  }

  function convertAll(root = document) {
    root.querySelectorAll?.('input[type="date"], input[type="time"]').forEach(enhance);
  }

  convertAll();
  new MutationObserver((records) => {
    records.forEach((record) => record.addedNodes.forEach((node) => {
      if (node.nodeType === 1) {
        if (node.matches?.('input[type="date"], input[type="time"]')) enhance(node);
        convertAll(node);
      }
    }));
  }).observe(document.body, { childList: true, subtree: true });
})();
