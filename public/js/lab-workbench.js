/* Presentation adapter. Existing state machines retain their IDs, nodes and listeners. */
(() => {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const root = $("#wrap");
  const controls = $("#left");
  const diagrams = $("#mid");
  const details = $("#right");
  if (!root || !controls || !diagrams || !details) return;
  const embedded = window.parent !== window;
  let ready = false;
  let resizeQueued = false;
  let lastHeight = 0;
  let lastState = "";
  document.body.classList.toggle("embedded", embedded);
  try {
    const theme = localStorage.getItem("notebook-theme");
    document.documentElement.dataset.theme = theme === "light" ? "light" : "dark";
  } catch { /* Keep the CSS default if storage is unavailable. */ }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(text, label, onClick) {
    const node = element("button", "workbench-button", text);
    node.type = "button";
    if (label) node.setAttribute("aria-label", label);
    node.addEventListener("click", onClick);
    return node;
  }
  const message = element("div", "workbench-message");
  message.setAttribute("role", "status");
  root.append(message);
  function announce(text) { message.textContent = text; }

  // A compact native disclosure replaces two long, duplicated introductions.
  const header = $("body > header");
  const info = element("details", "model-info");
  info.append(element("summary", "", "教学模型边界与标准依据"));
  if (header) {
    const paragraph = $("p", header);
    if (paragraph) info.append(paragraph);
    const warning = $(".model-warning");
    if (warning) info.append(warning);
    header.append(info);
  }

  const bar = element("section", "workbench-bar");
  bar.setAttribute("aria-label", "实验控制台");
  const heading = element("div", "workbench-heading");
  heading.append(element("strong", "", "状态机实验工作台"));
  const current = element("span", "workbench-state", "就绪");
  current.id = "workbench-state";
  heading.append(current);
  const counter = element("span", "workbench-counter", "已执行 0 次操作");
  const schedule = element("div", "workbench-schedule");
  schedule.setAttribute("role", "group");
  schedule.setAttribute("aria-label", "启动、单步与周期调度");
  const shortNames = { init: "上电初始化", two: "OS 启动完成", main: "单步执行", reset: "重置" };
  ["init", "two", "main", "reset"].forEach(event => {
    const node = $(`button.ev[data-ev="${event}"]`, controls);
    if (!node) return;
    const originalName = node.textContent.trim();
    node.setAttribute("aria-label", originalName);
    node.title = originalName;
    node.textContent = shortNames[event];
    schedule.append(node);
  });
  let auto = $("#auto");
  if (auto) {
    const label = auto.closest("label");
    if (label) {
      auto.setAttribute("aria-label", "自动周期调度");
      label.replaceChildren(auto, document.createTextNode(" 自动周期"));
      schedule.append(label);
    }
  } else if (typeof window.notebookNmTick === "function") {
    // CanNm originally starts its timer on load. Offer explicit play/pause/step instead.
    clearInterval(window.notebookNmTimer);
    const tick = button("单步计时", "推进 CanNm 教学计时器一个周期", () => window.notebookNmTick());
    tick.classList.add("workbench-tick");
    schedule.prepend(tick);
    const label = element("label", "sw");
    auto = document.createElement("input");
    auto.type = "checkbox";
    auto.id = "auto";
    auto.setAttribute("aria-label", "自动周期调度");
    label.append(auto, document.createTextNode(" 自动周期"));
    schedule.append(label);
    auto.addEventListener("change", () => {
      clearInterval(window.notebookNmTimer);
      if (auto.checked) window.notebookNmTimer = setInterval(window.notebookNmTick, 1000);
    });
  }
  const fullscreen = button("全屏工作台", "全屏显示实验工作台", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (root.requestFullscreen) await root.requestFullscreen();
      else announce("当前浏览器不支持全屏，请在独立窗口打开演示。");
    } catch { announce("浏览器未允许全屏，请使用独立窗口打开演示。"); }
  });
  bar.append(heading, counter, schedule, fullscreen);
  root.prepend(bar);

  // Keep model status next to the event controls instead of below a long document.
  const liveState = $(".card", details);
  if (liveState) liveState.classList.add("live-state");
  const help = element("details", "workbench-help");
  help.append(element("summary", "", "操作提示与颜色说明"));
  $$(":scope > .card", controls).filter(card => !card.querySelector("button.ev,input")).forEach(card => {
    if (card.classList.contains("legend") && card.textContent.trim()) help.append(card);
    else card.remove();
  });

  // Split CanNm's ten-button list into three meaningful event groups.
  if (document.body.classList.contains("model-nm")) {
    const definitions = [
      ["网络请求", ["netReq", "netRel", "passive"]],
      ["报文与唤醒", ["rx", "rxRMR", "wakeup"]],
      ["定时器快进", ["nmTimeout", "waitDone", "repDone"]]
    ];
    definitions.forEach(([title, events]) => {
      const group = element("div", "card");
      group.append(element("h3", "", title));
      events.forEach(event => {
        const control = $(`button.ev[data-ev="${event}"]`, controls);
        if (control) group.append(control);
      });
      controls.append(group);
    });
  }
  const controlCards = $$(":scope > .card", controls).filter(card => card.querySelector("button.ev,input"));
  if (document.body.classList.contains("model-nm")) {
    controlCards.sort((a, b) => Number(!!a.querySelector('input[name="view"]')) - Number(!!b.querySelector('input[name="view"]')));
  }
  $$(":scope > .card", controls).filter(card => !controlCards.includes(card)).forEach(card => card.remove());
  const inspectorHeading = element("div", "inspector-heading");
  inspectorHeading.append(element("h2", "", "事件与条件"), element("span", "", "CONTROL PANEL"));
  controls.prepend(inspectorHeading);

  function createTabs(container, panels, prefix, label) {
    const tabs = element("div", "workbench-tabs");
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-label", label);
    const entries = [];
    function activate(index, focus = false) {
      entries.forEach((entry, i) => {
        const active = index === i;
        entry.panel.hidden = !active;
        entry.tab.setAttribute("aria-selected", String(active));
        entry.tab.tabIndex = active ? 0 : -1;
      });
      if (focus) entries[index].tab.focus();
      requestSize();
    }
    panels.forEach((panel, index) => {
      const title = panel.dataset.workbenchTitle || $("h3,.panel-title", panel)?.textContent.trim() || `面板 ${index + 1}`;
      const shortTitle = title.replace(/（.*$/, "").replace(/ EcuM_.*$/, "").replace(/源$/, "");
      panel.id = `${prefix}-panel-${index}`;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", `${prefix}-tab-${index}`);
      panel.dataset[prefix === "control" ? "controlPanel" : "detailPanel"] = "";
      panel.classList.add(prefix === "control" ? "control-panel" : "detail-panel");
      const tab = button(shortTitle, null, () => activate(index));
      tab.id = `${prefix}-tab-${index}`;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-controls", panel.id);
      if (prefix === "control") {
        const count = $$("button.ev,input", panel).length;
        tab.append(element("small", "", String(count)));
      }
      tab.addEventListener("keydown", event => {
        let next = index;
        if (event.key === "ArrowRight") next = (index + 1) % entries.length;
        else if (event.key === "ArrowLeft") next = (index - 1 + entries.length) % entries.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = entries.length - 1;
        else return;
        event.preventDefault();
        activate(next, true);
      });
      tabs.append(tab);
      container.append(panel);
      entries.push({ panel, tab });
    });
    container.prepend(tabs);
    if (entries.length) activate(0);
    return { activate, entries };
  }
  // Function declarations below are hoisted; size notifications start after setup.
  createTabs(controls, controlCards, "control", "事件分组");
  controls.prepend(inspectorHeading);
  if (liveState) controls.append(liveState);
  if (help.children.length > 1) controls.append(help);

  // The diagrams get their own genuine viewport; zoom does not clip the page.
  const svgs = $$("svg", diagrams);
  svgs.forEach((svg, index) => {
    const existingCard = svg.parentElement.classList.contains("card") ? svg.parentElement : null;
    const card = element("section", "diagram-card");
    const title = (existingCard ? $(".panel-title,h3", existingCard)?.textContent.trim() : null)
      || (document.body.classList.contains("model-bswm") ? "ESH 模式状态图"
        : (svgs.length > 1 ? `状态图 ${index + 1}` : "状态流转总览"));
    const toolbar = element("div", "diagram-toolbar");
    toolbar.append(element("h2", "", title));
    const tools = element("div", "diagram-tools");
    tools.setAttribute("role", "group");
    tools.setAttribute("aria-label", `${title}的视图控制`);
    const viewport = element("div", "diagram-viewport");
    viewport.tabIndex = 0;
    viewport.setAttribute("role", "region");
    viewport.setAttribute("aria-label", `${title}，放大后可拖动或滚动查看`);
    const box = svg.viewBox.baseVal;
    if (box.width && box.height) viewport.style.setProperty("--diagram-ratio", `${box.width} / ${box.height}`);
    let zoom = 100;
    const output = element("output", "", "100%");
    output.setAttribute("aria-label", "当前图形缩放比例");
    function setZoom(value) {
      zoom = Math.max(50, Math.min(300, value));
      svg.style.width = `${zoom}%`;
      viewport.classList.toggle("is-zoomed", zoom > 100);
      output.textContent = `${zoom}%`;
      if (zoom === 100) { viewport.scrollLeft = 0; viewport.scrollTop = 0; }
    }
    tools.append(
      button("−", "缩小状态图", () => setZoom(zoom - 25)),
      output,
      button("+", "放大状态图", () => setZoom(zoom + 25)),
      button("适应宽度", "重置缩放并适应可用宽度", () => setZoom(100))
    );
    toolbar.append(tools);
    if (existingCard) existingCard.before(card);
    else svg.before(card);
    viewport.append(svg);
    const caption = element("div", "diagram-caption");
    caption.append(element("span", "state-key", "高亮为当前状态"), element("span", "", "点击节点看说明 · 放大后可拖动"));
    card.append(toolbar, viewport, caption);
    if (existingCard) existingCard.remove();

    let drag = null;
    viewport.addEventListener("pointerdown", event => {
      if (zoom <= 100 || event.button !== 0 || event.pointerType === "touch" || event.target.closest(".state,.edge,.sub")) return;
      drag = { x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop };
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add("is-dragging");
      event.preventDefault();
    });
    viewport.addEventListener("pointermove", event => {
      if (!drag) return;
      viewport.scrollLeft = drag.left - (event.clientX - drag.x);
      viewport.scrollTop = drag.top - (event.clientY - drag.y);
    });
    function endDrag() { drag = null; viewport.classList.remove("is-dragging"); }
    viewport.addEventListener("pointerup", endDrag);
    viewport.addEventListener("pointercancel", endDrag);
    viewport.addEventListener("lostpointercapture", endDrag);
  });

  // Functions, event log, BswM rules and bus animation share a secondary tab area.
  $$(":scope > .card", diagrams).forEach(card => details.append(card));
  const detailCards = $$(":scope > .card", details);
  detailCards.forEach(card => {
    if ($("#funcs", card)) card.dataset.workbenchTitle = "函数说明";
    if ($("#log", card)) card.dataset.workbenchTitle = "事件日志";
  });
  const detailTabs = createTabs(details, detailCards, "detail", "状态机辅助信息");
  root.addEventListener("click", event => {
    if (!event.target.closest(".state,.edge,#rules tr[id]")) return;
    const index = detailTabs.entries.findIndex(entry => $("#funcs", entry.panel));
    if (index >= 0) detailTabs.activate(index);
  });
  const log = $("#log");
  if (log) {
    const logPanel = log.closest("[data-detail-panel]");
    const logToolbar = element("div", "log-toolbar");
    logToolbar.append(
      element("span", "", "按时间倒序，仅记录当前实验"),
      button("清空日志", "清空当前实验的事件日志", () => { log.replaceChildren(); announce("事件日志已清空"); }),
      button("导出日志", "导出当前实验的事件日志为文本", () => {
        const blob = new Blob([`${document.title}\n\n${log.innerText}`], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `state-lab-${new Date().toISOString().slice(0, 10)}.txt`;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      })
    );
    log.before(logToolbar);
    log.tabIndex = 0;
    log.setAttribute("role", "log");
    log.setAttribute("aria-live", "off");
    log.setAttribute("aria-label", "实验事件日志");
    // Do not force-switch the panel on every event; preserve the user's inspection.
    logPanel?.setAttribute("aria-label", "事件日志与导出");
  }
  root.classList.add("workbench");
  schedule.title = "快捷键：英文句号 . 单步执行（输入框中不触发）";

  // Existing model listeners run before this delegated listener.
  let operations = 0;
  root.addEventListener("click", event => {
    const action = event.target.closest("button.ev,.workbench-tick");
    if (!action || action.disabled) return;
    if (action.dataset.ev === "reset") {
      operations = 0;
      if (auto?.checked) { auto.checked = false; auto.dispatchEvent(new Event("change")); }
    } else operations++;
    counter.textContent = `已执行 ${operations} 次操作`;
    updateState();
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "." || event.ctrlKey || event.metaKey || event.altKey || event.target.closest("input,textarea,select,[contenteditable]")) return;
    const step = $('[data-ev="main"]', schedule) || $(".workbench-tick", schedule);
    if (step && !step.disabled) { event.preventDefault(); step.click(); }
  });
  // Make already-clickable SVG objects and BswM rule rows keyboard-operable.
  if (!document.body.classList.contains("model-nm")) {
    $$(".state,.edge,#rules tr[id]").forEach(node => {
      if (node.hasAttribute("tabindex")) return;
      node.tabIndex = 0;
      node.setAttribute("role", "button");
      node.setAttribute("aria-label", node.textContent.trim() || `查看状态跳转 ${node.id}`);
      node.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          node.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        }
      });
    });
  }

  function stateName() {
    return ($("#cond b") || $("#vars b") || $("#cur"))?.textContent.trim().slice(0, 160) || "就绪";
  }
  function updateState() {
    const name = stateName();
    if (name !== lastState) {
      lastState = name;
      current.textContent = `当前状态：${name}`;
      if (embedded) window.parent.postMessage({ type: "notebook-lab:state", state: name }, window.location.origin);
    }
    requestSize();
  }
  function requestSize() {
    if (!ready || !embedded || resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      if (document.fullscreenElement) return;
      // Measure actual content, not document.scrollHeight (which includes iframe height).
      const height = Math.ceil(document.body.getBoundingClientRect().height) + 2;
      if (height > 0 && Math.abs(height - lastHeight) > 1) {
        lastHeight = height;
        window.parent.postMessage({ type: "notebook-lab:size", height }, window.location.origin);
      }
    });
  }
  window.addEventListener("message", event => {
    if (!embedded || event.source !== window.parent || event.origin !== window.location.origin) return;
    if (event.data?.type === "notebook-lab:configure") {
      if (event.data.theme === "light" || event.data.theme === "dark") document.documentElement.dataset.theme = event.data.theme;
      lastHeight = 0;
      updateState();
      window.parent.postMessage({ type: "notebook-lab:state", state: stateName() }, window.location.origin);
    }
  });
  document.addEventListener("fullscreenchange", () => {
    fullscreen.textContent = document.fullscreenElement ? "退出全屏" : "全屏工作台";
    fullscreen.setAttribute("aria-label", document.fullscreenElement ? "退出全屏工作台" : "全屏显示实验工作台");
    lastHeight = 0;
    requestSize();
  });
  if ("ResizeObserver" in window) new ResizeObserver(requestSize).observe(document.body);
  const observer = new MutationObserver(updateState);
  ["#cond", "#vars", "#cur"].forEach(selector => {
    const node = $(selector);
    if (node) observer.observe(node, { childList: true, subtree: true, characterData: true });
  });
  window.addEventListener("resize", requestSize);
  ready = true;
  root.dataset.workbenchReady = "true";
  updateState();
  if (embedded) window.parent.postMessage({ type: "notebook-lab:ready" }, window.location.origin);
})();
