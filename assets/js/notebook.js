(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const storage = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch { /* Private browsing can disable storage. */ } }
  };
  let toastTimer;
  function toast(message) {
    const box = $("#toast");
    box.textContent = message;
    box.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.classList.remove("visible"), 2600);
  }

  $(".theme-toggle")?.addEventListener("click", () => {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    storage.set("notebook-theme", theme);
    updateThemeLabel();
  });
  function updateThemeLabel() {
    const label = document.documentElement.dataset.theme === "dark" ? "切换到浅色主题" : "切换到深色主题";
    $('meta[name="theme-color"]').content = document.documentElement.dataset.theme === "dark" ? "#060b18" : "#f2f6ff";
    $(".theme-toggle")?.setAttribute("aria-label", label);
    $(".theme-toggle")?.setAttribute("title", label);
    configureLab();
  }
  function configureLab() {
    $(".lab-frame")?.contentWindow?.postMessage({
      type: "notebook-lab:configure",
      theme: document.documentElement.dataset.theme
    }, window.location.origin);
  }
  updateThemeLabel();

  const phases = {
    startup: ["从最小初始化，到启动操作系统。", "StartPreOS：EcuM_Init → StartOS · StartPostOS：EcuM_StartupTwo"],
    run: ["分工清晰，系统才能有序运行。", "Flex 架构：SWC 表达意愿 · BswM 仲裁 · EcuM 执行"],
    sleep: ["保存数据，进入低功耗，等待下一次唤醒。", "BswM 等待 NvM → EcuM_EnterSleep → Halt / Poll"],
    off: ["有序关闭，而不是直接切断电源。", "OffPreOS → ShutdownOS → OffPostOS → Reset / SwitchOff"]
  };
  $$("[data-phase]").forEach(button => {
    button.addEventListener("click", () => {
      $$("[data-phase]").forEach(other => {
        const selected = other === button;
        other.classList.toggle("active", selected);
        other.setAttribute("aria-pressed", String(selected));
      });
      $("#phase-title").textContent = phases[button.dataset.phase][0];
      $("#phase-detail").textContent = phases[button.dataset.phase][1];
    });
  });

  $$("[data-filter-scope]").forEach(scope => {
    const cards = $$("[data-note-card]", scope);
    $$("[data-filter]", scope).forEach(button => {
      button.addEventListener("click", () => {
        const filter = button.dataset.filter;
        let visible = 0;
        cards.forEach(card => {
          const matches = filter.startsWith("module:")
            ? (card.dataset.modules || "").split(" ").includes(filter.slice(7))
            : card.dataset.topic === filter;
          card.hidden = filter !== "all" && !matches;
          if (!card.hidden) visible++;
        });
        $$("[data-filter]", scope).forEach(other => {
          other.classList.toggle("active", other === button);
          other.setAttribute("aria-pressed", String(other === button));
        });
        const empty = $("[data-filter-empty]", scope);
        if (empty) empty.hidden = visible > 0;
        const status = $("[data-filter-status]", scope);
        if (status) status.textContent = `显示 ${visible} 篇${button.textContent.trim()}笔记`;
      });
    });
  });

  // Keep just one simulator mounted. Real links remain usable without JavaScript.
  const labLinks = $$("[data-lab-select]");
  if (labLinks.length) {
    let frame = $(".lab-frame");
    const labStatus = $("[data-lab-status]");
    function connectFrame(node) {
      node.addEventListener("load", configureLab);
    }
    connectFrame(frame);
    window.addEventListener("message", event => {
      if (event.source !== frame.contentWindow || event.origin !== window.location.origin) return;
      const data = event.data;
      if (data?.type === "notebook-lab:ready") {
        frame.dataset.ready = "true";
        configureLab();
        if (labStatus) labStatus.textContent = "工作台就绪";
      } else if (data?.type === "notebook-lab:size" && Number.isFinite(data.height) && data.height >= 200 && data.height <= 16000) {
        if (Math.abs(frame.getBoundingClientRect().height - data.height) > 1) frame.style.height = `${Math.ceil(data.height)}px`;
      } else if (data?.type === "notebook-lab:state" && typeof data.state === "string") {
        if (labStatus) labStatus.textContent = `当前状态：${data.state.slice(0, 160)}`;
      }
    });
    function selectLab(id) {
      const selected = labLinks.find(link => link.dataset.labSelect === id) || labLinks[0];
      const model = selected.dataset.labSelect;
      labLinks.forEach(link => {
        const active = link === selected;
        link.classList.toggle("active", active);
        if (active) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
      });
      $$("[data-lab-panel]").forEach(panel => { panel.hidden = panel.dataset.labPanel !== model; });
      if (frame.getAttribute("src") !== selected.getAttribute("href")) {
        // Mount a fresh frame so child navigations cannot pollute browser history.
        // Removing the old document also stops its timers and animations.
        const next = frame.cloneNode(false);
        next.removeAttribute("style");
        delete next.dataset.ready;
        next.src = selected.getAttribute("href");
        next.title = `${selected.dataset.labTitle}交互教学演示`;
        connectFrame(next);
        frame.replaceWith(next);
        frame = next;
        if (labStatus) labStatus.textContent = "正在切换实验工作台…";
      }
      frame.title = `${selected.dataset.labTitle}交互教学演示`;
      configureLab();
    }
    selectLab(new URLSearchParams(window.location.search).get("model"));
    labLinks.forEach(link => link.addEventListener("click", event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const url = new URL(window.location.href);
      url.searchParams.set("model", link.dataset.labSelect);
      history.pushState(null, "", url);
      selectLab(link.dataset.labSelect);
    }));
    window.addEventListener("popstate", () => selectLab(new URLSearchParams(window.location.search).get("model")));
  }

  // A single shared index request; all text and highlighting use DOM nodes, not HTML.
  let indexPromise;
  async function getIndex() {
    if (!indexPromise) {
      indexPromise = fetch(document.body.dataset.searchIndex)
        .then(response => {
          if (!response.ok) throw new Error("Index unavailable");
          return response.json();
        })
        .then(items => {
          if (!Array.isArray(items)) throw new Error("Invalid index");
          return items.map(item => ({ ...item, haystack: `${item.title} ${item.description} ${item.tags?.join(" ")} ${item.directions?.join(" ")} ${item.aliases?.join(" ")} ${item.groups?.join(" ")} ${item.chapter || ""} ${item.content}`.toLocaleLowerCase() }));
        })
        .catch(error => { indexPromise = null; throw error; });
    }
    return indexPromise;
  }
  function highlighted(text, tokens) {
    const fragment = document.createDocumentFragment();
    const lower = text.toLocaleLowerCase();
    let cursor = 0;
    while (cursor < text.length) {
      let first = -1;
      let length = 0;
      tokens.forEach(token => {
        const position = lower.indexOf(token, cursor);
        if (position !== -1 && (first === -1 || position < first)) {
          first = position;
          length = token.length;
        }
      });
      if (first === -1) {
        fragment.append(document.createTextNode(text.slice(cursor)));
        break;
      }
      fragment.append(document.createTextNode(text.slice(cursor, first)));
      const mark = document.createElement("mark");
      mark.textContent = text.slice(first, first + length);
      fragment.append(mark);
      cursor = first + length;
    }
    return fragment;
  }
  function excerpt(item, tokens) {
    const description = item.description || "";
    if (tokens.some(token => description.toLocaleLowerCase().includes(token))) return description;
    const content = item.content.replace(/\s+/g, " ");
    const position = content.toLocaleLowerCase().indexOf(tokens[0]);
    if (position < 0) return description || content.slice(0, 120);
    const start = Math.max(0, position - 35);
    return `${start ? "…" : ""}${content.slice(start, start + 155)}…`;
  }
  function attachSearch(area) {
    const input = $("[data-search-input]", area);
    const results = $("[data-search-results]", area);
    const status = $("[data-search-status]", area);
    let generation = 0;
    let debounce;
    async function run() {
      const current = ++generation;
      const query = input.value.trim().slice(0, 160);
      const tokens = [...new Set(query.toLocaleLowerCase().split(/\s+/).filter(Boolean))].slice(0, 12);
      results.replaceChildren();
      if (!tokens.length) {
        status.textContent = "输入关键词，查找标题、正文和标签。";
        return;
      }
      status.textContent = "正在检索笔记…";
      try {
        const items = await getIndex();
        if (current !== generation) return;
        const matches = items.filter(item => tokens.every(token => item.haystack.includes(token)))
          .map(item => ({ item, score: tokens.reduce((score, token) => score + (item.title.toLocaleLowerCase().includes(token) ? 5 : 0) + (item.description?.toLocaleLowerCase().includes(token) ? 2 : 0), 0) }))
          .sort((a, b) => b.score - a.score);
        status.textContent = matches.length ? `找到 ${matches.length} 篇相关笔记` : "没有找到相关内容，试试「EcuM」「NvM」或「唤醒」。";
        matches.slice(0, 20).forEach(({ item }) => {
          const url = new URL(item.url, window.location.origin);
          if (url.origin !== window.location.origin) return;
          const link = document.createElement("a");
          link.className = "search-result";
          link.href = url.pathname + url.search + url.hash;
          const heading = document.createElement("h3");
          heading.append(highlighted(item.title, tokens));
          const description = document.createElement("p");
          description.append(highlighted(excerpt(item, tokens), tokens));
          const meta = document.createElement("small");
          meta.textContent = [item.date, item.directions?.[0], item.chapter, (item.tags || []).join(" / ")].filter(Boolean).join(" · ");
          link.append(heading, description, meta);
          results.append(link);
        });
      } catch {
        if (current !== generation) return;
        status.textContent = "搜索索引加载失败，请检查网络后重新输入，或从文章页浏览全部笔记。";
      }
    }
    input.addEventListener("input", () => {
      // Invalidate pending async results immediately, including during debounce.
      generation++;
      clearTimeout(debounce);
      debounce = setTimeout(run, 140);
    });
    input.addEventListener("keydown", event => {
      if (event.key === "ArrowDown" && $(".search-result", results)) {
        event.preventDefault();
        $(".search-result", results).focus();
      }
    });
    return { input, run };
  }
  $$("[data-search-area]").forEach(attachSearch);
  const searchDialog = $("#search-dialog");
  function openSearch() {
    if (typeof searchDialog.showModal !== "function") {
      window.location.href = document.body.dataset.searchIndex.replace(/index\.json$/, "search/");
      return;
    }
    if (!searchDialog.open) searchDialog.showModal();
    $("#dialog-query").focus();
  }
  $$("[data-open-search]").forEach(link => {
    link.addEventListener("click", event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      openSearch();
    });
  });
  document.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      const imageDialog = $("#image-dialog");
      if (imageDialog.open) imageDialog.close();
      openSearch();
    }
  });
  $$("[data-close-dialog]").forEach(button => button.addEventListener("click", () => button.closest("dialog").close()));
  $$("dialog").forEach(dialog => {
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
  });

  // A legacy clipboard fallback keeps copy actions usable on local HTTP previews.
  async function copy(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const temporary = document.createElement("textarea");
    temporary.value = text;
    temporary.setAttribute("readonly", "");
    temporary.style.cssText = "position:fixed;left:-9999px;top:0";
    document.body.append(temporary);
    temporary.select();
    const success = document.execCommand("copy");
    temporary.remove();
    if (!success) throw new Error("Clipboard denied");
  }
  $(".copy-link")?.addEventListener("click", async () => {
    try { await copy(window.location.href); toast("文章链接已复制"); }
    catch { toast("未能访问剪贴板，请复制浏览器地址"); }
  });
  $$(".prose pre").forEach(pre => {
    const code = $("code", pre);
    if (!code) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "copy-code";
    button.textContent = "复制代码";
    button.setAttribute("aria-label", "复制此代码块");
    button.addEventListener("click", async () => {
      try { await copy(code.textContent); toast("代码已复制"); }
      catch { toast("复制失败，请选中代码后手动复制"); }
    });
    // Position outside the scrollable pre so the button never overlaps code text.
    if (pre.parentElement.classList.contains("highlight")) pre.parentElement.append(button);
    else {
      const wrapper = document.createElement("div");
      wrapper.className = "highlight";
      pre.before(wrapper);
      wrapper.append(pre, button);
    }
  });
  $$(".prose table").forEach(table => {
    const wrapper = document.createElement("div");
    wrapper.className = "table-scroll";
    wrapper.tabIndex = 0;
    wrapper.setAttribute("role", "region");
    wrapper.setAttribute("aria-label", "可横向滚动的表格");
    table.before(wrapper);
    wrapper.append(table);
  });
  $$(".prose img").forEach(image => {
    image.tabIndex = 0;
    image.setAttribute("role", "button");
    image.setAttribute("aria-label", `放大查看：${image.alt || "文章配图"}`);
    const caption = document.createElement("p");
    caption.className = "image-caption";
    caption.textContent = `${image.alt || "文章配图"} · 点击放大`;
    const parent = image.parentElement;
    if (parent.tagName === "P") parent.after(caption);
    else image.after(caption);
    function preview() {
      const dialog = $("#image-dialog");
      if (typeof dialog.showModal !== "function") return;
      $("#preview-image").src = image.currentSrc || image.src;
      $("#preview-image").alt = image.alt;
      $("#preview-caption").textContent = image.alt;
      dialog.showModal();
    }
    image.addEventListener("click", preview);
    image.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        preview();
      }
    });
  });

  const progress = $("#reading-progress");
  const body = $("#article-body");
  const topLink = $(".back-top");
  let scheduled = false;
  function updateScroll() {
    topLink.classList.toggle("visible", window.scrollY > 600);
    if (progress && body) {
      const rect = body.getBoundingClientRect();
      const total = body.offsetHeight - window.innerHeight;
      const fraction = total > 0 ? Math.max(0, Math.min(1, -rect.top / total)) : 1;
      progress.style.width = `${fraction * 100}%`;
      $("#reading-percent").textContent = `${Math.round(fraction * 100)}%`;
    }
    scheduled = false;
  }
  window.addEventListener("scroll", () => {
    if (!scheduled) { scheduled = true; requestAnimationFrame(updateScroll); }
  }, { passive: true });
  window.addEventListener("resize", updateScroll);
  window.addEventListener("load", updateScroll);
  updateScroll();
  if ("IntersectionObserver" in window) {
    const headings = $$(".prose h2, .prose h3");
    const links = $$("#TableOfContents a");
    const observer = new IntersectionObserver(entries => {
      const entry = entries.filter(item => item.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (!entry) return;
      links.forEach(link => {
        const active = decodeURIComponent(link.hash.slice(1)) === entry.target.id;
        link.classList.toggle("active", active);
        if (active) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });
    }, { rootMargin: "-5% 0px -65% 0px", threshold: 0 });
    headings.forEach(heading => observer.observe(heading));
  }
})();
