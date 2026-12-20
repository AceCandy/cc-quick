(function () {
  const root = document.documentElement;

  // 隐私模式或存储空间耗尽时，偏好和计数仍能在当前页面生效。
  function read(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      // 存储不可用时仅更新页面。
    }
  }

  function initToggle(name, values, fallback, apply) {
    const buttons = document.getElementById(name + "Toggle")?.querySelectorAll("." + name + "-btn") ?? [];
    const key = "cc-" + name;
    const saved = name === "os" && !read("cc-os-manual") ? null : read(key);
    const labels = Array.from(buttons, button => button.getAttribute("aria-label"));
    buttons.forEach((button, index) => {
      const label = labels[1 - index];
      if (label) button.setAttribute("aria-label", label);
    });

    function select(value) {
      buttons.forEach(button => {
        const active = button.dataset[name] === value;
        button.classList.toggle("active", active);
        button.setAttribute("tabindex", active ? "0" : "-1");
        button.setAttribute("aria-hidden", String(!active));
      });
      apply(value);
      save(key, value);
    }

    buttons.forEach(button => button.addEventListener("click", () => {
      if (name === "os") save("cc-os-manual", "1");
      const value = button.dataset[name];
      const next = button.classList.contains("active") ? values.find(v => v !== value) : value;
      select(next);
      if (document.activeElement === button) buttons[values.indexOf(next)].focus({ preventScroll: true });
    }));
    select(values.includes(saved) ? saved : fallback);
  }

  function initShortcuts() {
    if (!document.getElementById("osToggle")) return;
    const modifiers = [];
    function remember(element) {
      const text = element.textContent;
      if (!/Alt|Shift|⌥|⇧/.test(text) || element.querySelectorAll(".keycap").length) return;
      const win = text.replaceAll("⌥", "Alt").replaceAll("⇧", "Shift");
      if (!/^(?:Ctrl|Alt|Shift)(?=$|[A-Z+ ])/.test(win)) return;
      modifiers.push({ element, win, mac: win.replaceAll("Alt", "⌥").replaceAll("Shift", "⇧") });
    }
    document.querySelectorAll(".keycap").forEach(remember);
    document.querySelectorAll(".key").forEach(remember);
    const mac = /Mac|iPhone|iPod|iPad/.test(navigator.platform) || /Mac/.test(navigator.userAgent);
    initToggle("os", ["mac", "win"], mac ? "mac" : "win", os => {
      for (const key of modifiers) {
        if (key.element.textContent !== key[os]) key.element.textContent = key[os];
      }
    });
  }

  function initStickyOffsets() {
    const header = document.querySelector(".header");
    if (!header) return;
    function update() {
      const rect = header.getBoundingClientRect();
      const top = Math.round(Math.max(rect.top, 0) + rect.height + 12);
      root.style.setProperty("--sticky-shell-top", top + "px");
      root.style.setProperty("--sticky-scroll-margin", top + 24 + "px");
    }
    update();
    if (typeof ResizeObserver === "function") new ResizeObserver(update).observe(header);
    else window.addEventListener("resize", update);
  }

  function initSections() {
    const panels = new Map();
    const buttons = new Map();
    document.querySelectorAll("[data-section-panel]").forEach(panel => panels.set(panel.dataset.sectionPanel, panel));
    document.querySelectorAll(".section-switcher-btn").forEach(button => buttons.set(button.dataset.sectionTarget, button));
    if (!panels.size || !buttons.size) return;
    const sidebar = document.querySelector(".page-sidebar");
    const content = document.querySelector(".page-content");
    const list = document.querySelector(".section-switcher-list");
    let current;

    function setActive(panel, active) {
      panel.hidden = !active;
      const button = buttons.get(panel.dataset.sectionPanel);
      button?.classList.toggle("active", active);
      button?.setAttribute("aria-pressed", String(active));
    }

    function select(panel) {
      if (panel === current) return;
      if (current) setActive(current, false);
      else panels.forEach(other => { if (other !== panel) setActive(other, false); });
      setActive(panel, true);
      current = panel;
    }

    function fromHash() {
      const hash = window.location.hash.slice(1);
      let id;
      try {
        id = decodeURIComponent(hash);
      } catch {
        id = hash;
      }
      const target = id ? document.getElementById(id) : null;
      const panel = target?.closest("[data-section-panel]");
      if (panel) {
        select(panel);
        const button = buttons.get(panel.dataset.sectionPanel);
        if (button && list && list.scrollWidth > list.clientWidth) {
          list.scrollLeft = button.offsetLeft - (list.clientWidth - button.offsetWidth) / 2;
        }
        target.scrollIntoView?.({ block: "start" });
      } else if (!current || !hash) {
        select(panels.values().next().value);
      }
    }

    buttons.forEach((button, id) => button.addEventListener("click", () => {
      const panel = panels.get(id);
      if (!panel) return;
      const changed = panel !== current;
      select(panel);
      // 换到短面板时文档可能已缩短，按新布局的正文起点对齐，避开入场动画的位移。
      if (changed && sidebar && window.scrollY !== 0) {
        const nav = sidebar.getBoundingClientRect();
        const rect = (content || panel).getBoundingClientRect();
        const stickyTop = parseFloat(window.getComputedStyle(sidebar).top) || 0;
        const offset = rect.top - Math.max(nav.top, stickyTop);
        if ((nav.right <= rect.left || rect.right <= nav.left) && Math.abs(offset) >= 2) {
          window.scrollBy({ top: offset, left: 0, behavior: "auto" });
        }
      }
      const hash = "#" + id;
      if (window.location.hash === hash) return;
      if (window.history?.replaceState) window.history.replaceState(null, "", hash);
      else window.location.hash = hash;
    }));
    window.addEventListener("hashchange", fromHash);
    fromHash();
  }

  function initChangelog() {
    const trigger = document.querySelector(".changelog-trigger");
    const panel = document.getElementById("changelogPanel");
    if (!trigger || !panel) return;
    function setOpen(open) {
      panel.hidden = !open;
      trigger.setAttribute("aria-expanded", String(open));
    }
    trigger.addEventListener("click", event => {
      event.stopPropagation();
      setOpen(panel.hidden);
    });
    document.addEventListener("click", event => {
      if (!panel.hidden && !event.target.closest?.(".changelog-panel")) setOpen(false);
    });
    document.addEventListener("keydown", event => {
      if (!panel.hidden && event.key === "Escape") {
        setOpen(false);
        trigger.focus?.();
      }
    });
  }

  async function initCounter() {
    const element = document.getElementById("siteVisitCount");
    if (!element) return;
    const key = "cc-quick:siteVisitCount";
    const cached = read(key);
    const valid = /^\d+$/.test(cached) && Number.isSafeInteger(Number(cached));
    function display(count) {
      element.textContent = count.toLocaleString("zh-CN");
      element.setAttribute("data-counter-state", "ready");
    }
    if (valid) display(Number(cached));
    try {
      const response = await fetch("/api/site-visits");
      if (!response.ok) throw new Error();
      const count = (await response.json())?.data?.up_count;
      const total = count + 575;
      if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(total)) throw new Error();
      display(total);
      save(key, total);
    } catch {
      if (valid) return;
      element.textContent = "暂不可用";
      element.setAttribute("data-counter-state", "error");
    }
  }

  const dark = typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
  initToggle("theme", ["light", "dark"], dark ? "dark" : "light", theme => { root.dataset.theme = theme; });
  initShortcuts();
  initSections();
  initChangelog();
  initCounter();
  const cutoff = Date.now() - 14 * 86400000;
  document.querySelectorAll(".badge-new[data-added]").forEach(badge => {
    if (Date.parse(badge.getAttribute("data-added")) < cutoff) badge.style.display = "none";
  });
  initStickyOffsets();
})();
