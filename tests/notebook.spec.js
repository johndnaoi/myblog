const { test, expect } = require("@playwright/test");
const { collections } = require("../data/notebook.json");
const { tracks, chapters, groups, articlePath } = require("../data/directions.json");
const publishedCount = collections.reduce((total, item) => total + item.guides.length + 1, 0);

async function labAction(scope, event) {
  const target = scope.locator(`[data-ev="${event}"]`);
  const panel = target.locator("xpath=ancestor::*[@data-control-panel]");
  if (await panel.count()) {
    const id = await panel.getAttribute("id");
    await scope.locator(`[role="tab"][aria-controls="${id}"]`).click();
  }
  await target.click();
}

test("homepage renders the real content and fits the viewport", async ({ page }, testInfo) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("每一行代码");
  await expect(page.locator("[data-note-card]")).toHaveCount(0);
  await expect(page.locator(".knowledge-group")).toHaveCount(groups.length);
  await expect(page.locator("[data-direction]")).toHaveCount(tracks.length);
  await expect(page.locator(".knowledge-group-heading .section-index").first()).toHaveText("01 / THE FOUNDATION");
  await expect(page.locator(".engineering-path li")).toHaveCount(articlePath.length);
  await expect(page.locator(".intro-strip")).toContainText(`${groups.length} 大板块`);
  await expect(page.locator(".intro-strip")).toContainText(`${tracks.length} 个方向`);
  for (const group of groups) {
    const panel = page.locator(`[data-knowledge-group="${group.id}"]`);
    await expect(panel.locator("[data-direction]")).toHaveCount(tracks.filter(track => track.group === group.id).length);
  }
  await expect(page.locator(".featured-card,.home-aside,[data-filter-scope]")).toHaveCount(0);
  await expect(page.locator('main a[href^="/posts/"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("homepage.png"), fullPage: true, animations: "disabled" });
});

test("topic filters show the correct cards and reset", async ({ page }) => {
  await page.goto("/posts/");
  await page.getByRole("button", { name: "低功耗", exact: true }).click();
  await expect(page.locator("[data-note-card]:visible")).toHaveCount(1);
  await expect(page.locator("[data-note-card]:visible")).toContainText("一次有序的休眠");
  await page.getByRole("button", { name: /全部笔记/ }).click();
  await expect(page.locator("[data-note-card]:visible")).toHaveCount(publishedCount);
});

test("theme toggles, persists, and keeps its accessible label", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "切换到浅色主题" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("button", { name: "切换到深色主题" })).toBeVisible();
});

test("ECU panel stays level and centered in both technology themes", async ({ page }, testInfo) => {
  await page.goto("/");
  for (const theme of ["dark", "light"]) {
    if (theme === "light") await page.locator(".theme-toggle").click();
    const geometry = await page.locator(".system-window").evaluate(panel => {
      const chip = panel.querySelector(".ecu-chip").getBoundingClientRect();
      const scene = panel.querySelector(".chip-scene").getBoundingClientRect();
      const styles = getComputedStyle(document.documentElement);
      return {
        transform: getComputedStyle(panel).transform,
        centerOffsetX: Math.abs((chip.left + chip.width / 2) - (scene.left + scene.width / 2)),
        centerOffsetY: Math.abs((chip.top + chip.height / 2) - (scene.top + scene.height / 2)),
        background: styles.getPropertyValue("--bg").trim(),
        accent: styles.getPropertyValue("--accent").trim()
      };
    });
    expect(geometry.transform).toBe("none");
    expect(geometry.centerOffsetX).toBeLessThanOrEqual(1);
    expect(geometry.centerOffsetY).toBeLessThanOrEqual(1);
    expect(geometry.background).toBe(theme === "dark" ? "#060b18" : "#f2f6ff");
    expect(geometry.accent).toBe(theme === "dark" ? "#42d9ff" : "#006db7");
    expect(await page.locator('meta[name="theme-color"]').getAttribute("content")).toBe(geometry.background);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`technology-${theme}.png`), fullPage: true, animations: "disabled" });
  }
});

test("circuit animation respects reduced motion preferences", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator(".circuit-pulses")).toHaveCSS("animation-name", "none");
});

test("search dialog performs full-text search and handles empty results", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "搜索文章" }).click();
  const dialog = page.getByRole("dialog", { name: "搜索笔记" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("searchbox").fill("NvM");
  await expect(dialog.locator(".search-result").first()).toBeVisible();
  await dialog.getByRole("searchbox").fill("没有这个关键字XYZ");
  await expect(dialog.locator("[data-search-status]")).toContainText("没有找到");
  await dialog.getByRole("button", { name: "关闭搜索" }).click();
  await expect(dialog).not.toBeVisible();
});

test("search page supports Chinese text, multiple terms and hostile text", async ({ page }) => {
  await page.goto("/search/");
  const area = page.locator(".search-page-area");
  await area.getByRole("searchbox").fill("唤醒 验证");
  await expect(area.locator(".search-result").first()).toBeVisible();
  await area.getByRole("searchbox").fill('<img src=x onerror=alert(1)>');
  await expect(area.locator("[data-search-status]")).toContainText("没有找到");
  await expect(area.locator("img")).toHaveCount(0);
});

test("lifecycle buttons update the explanation", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "SLEEP", exact: true }).click();
  await expect(page.locator("#phase-title")).toContainText("低功耗");
  await expect(page.getByRole("button", { name: "SLEEP", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("handbook has a complete table of contents, code copy and image preview", async ({ page }, testInfo) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/posts/ecum-handbook/");
  await expect(page.locator(".prose h2")).toHaveCount(15);
  await expect(page.locator(".prose img")).toHaveCount(19);
  await expect(page.locator(".copy-code").first()).toBeVisible();
  const image = page.locator(".prose img").first();
  await image.scrollIntoViewIfNeeded();
  await image.click();
  const preview = page.getByRole("dialog", { name: "图片放大预览" });
  await expect(preview).toBeVisible();
  await expect.poll(() => page.locator("#preview-image").evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  await preview.getByRole("button", { name: "关闭图片预览" }).click();
  await page.locator("#ecu-wakeup").scrollIntoViewIfNeeded();
  await expect.poll(async () => Number.parseInt(await page.locator("#reading-percent").textContent(), 10)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
  await page.goto("/posts/ecum-architecture/");
  await page.screenshot({ path: testInfo.outputPath("article.png"), fullPage: true });
});

test("archive and taxonomy pages are populated", async ({ page }) => {
  await page.goto("/posts/");
  await expect(page.locator("[data-note-card]")).toHaveCount(publishedCount);
  await page.goto("/tags/");
  await expect(page.locator(".term-card").first()).toBeVisible();
  await page.locator(".term-card").filter({ hasText: /^#EcuM/ }).click();
  await expect(page.locator("[data-note-card]")).toHaveCount(collections.find(item => item.id === "ecum").guides.length + 1);
});

test("teaching lab starts and advances without script errors", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/lab/");
  const frame = page.frameLocator(".lab-frame");
  await frame.getByRole("button", { name: "EcuM_Init()（上电，StartPreOS）", exact: true }).click();
  await expect(frame.locator("#cond")).toContainText("STARTUP_ONE");
  await frame.getByRole("button", { name: "EcuM_StartupTwo()（OS 已启动）", exact: true }).click();
  await frame.getByRole("button", { name: "EcuM_MainFunction()（状态机走一步）", exact: true }).click();
  await expect(frame.locator("#cond")).toContainText("当前：RUN");
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("keyboard search shortcut opens and Escape dismisses the dialog", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Control+k");
  await expect(page.locator("#search-dialog")).toBeVisible();
  await expect(page.locator("#dialog-query")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#search-dialog")).not.toBeVisible();
});

test("lab completes sleep, validated wakeup and expired wakeup paths", async ({ page }) => {
  await page.goto("/lab/ecum/");
  const main = page.locator("#bMain");
  const cond = page.locator("#cond");
  await page.locator("#bInit").click();
  await page.locator("#bTwo").click();
  await main.click();
  await page.locator('[data-ev="relRun"]').click();
  for (let i = 0; i < 5; i++) await main.click();
  await expect(cond).toContainText("当前：POST_RUN");
  await page.locator('[data-ev="relPost"]').click();
  await main.click();
  await main.click();
  for (let i = 0; i < 4; i++) await main.click();
  await expect(cond).toContainText("当前：SLEEP");
  await labAction(page, "setwk");
  await main.click();
  await labAction(page, "valwk");
  await main.click();
  await main.click();
  await expect(cond).toContainText("当前：RUN");
  for (let i = 0; i < 5; i++) await main.click();
  await main.click();
  await main.click();
  for (let i = 0; i < 4; i++) await main.click();
  await expect(cond).toContainText("当前：SLEEP");
  await labAction(page, "setwk");
  await main.click();
  for (let i = 0; i < 5; i++) await main.click();
  await expect(cond).toContainText("当前：WAKEUP_REACTION");
  await expect(page.locator("#log")).toContainText("验证超时");
  await main.click();
  await main.click();
  for (let i = 0; i < 4; i++) await main.click();
  await expect(cond).toContainText("当前：SLEEP");
});

test("copy code and article link use the real clipboard", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/posts/ecum-architecture/");
  const code = await page.locator(".prose pre code").first().textContent();
  await page.locator(".copy-code").first().click();
  await expect(page.locator("#toast")).toHaveText("代码已复制");
  // The native Windows clipboard normalizes LF into CRLF.
  const copiedCode = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedCode.replace(/\r\n/g, "\n")).toBe(code.replace(/\r\n/g, "\n"));
  await page.getByRole("button", { name: "复制链接", exact: true }).click();
  await expect(page.locator("#toast")).toHaveText("文章链接已复制");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("/posts/ecum-architecture/");
});

test("site remains navigable when JavaScript is disabled", async ({ browser, baseURL, viewport, isMobile, hasTouch }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL, viewport, isMobile, hasTouch });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator("[data-direction]")).toHaveCount(tracks.length);
  await page.locator('[data-direction="autosar"]').click();
  await expect(page.locator("[data-chapter]")).toHaveCount(chapters.length);
  await page.locator('[data-chapter="basics"] [data-chapter-article]').first().click();
  await expect(page.locator(".prose h2").first()).toBeVisible();
  await page.locator("[data-return-chapter]").click();
  await expect(page).toHaveURL(/\/directions\/autosar\/#basics$/);
  await page.goto("/search/");
  const fallback = page.locator("main .empty-state");
  await expect(fallback).toBeVisible();
  // Playwright's text engine intentionally skips noscript; inspect rendered text.
  expect(await fallback.evaluate(element => element.innerText)).toContain("全文搜索需要 JavaScript");
  await context.close();
});

test("direction overview and navigation expose all configured entry points", async ({ page }) => {
  await page.goto("/directions/");
  await expect(page.locator("[data-direction]")).toHaveCount(tracks.length);
  await expect(page.locator(".direction-overview")).toContainText(`${publishedCount} 篇独立笔记`);
  for (const track of tracks) {
    await expect(page.locator(`[data-direction="${track.id}"]`)).toHaveAttribute("href", `/directions/${track.id}/`);
  }
  await page.goto("/");
  await page.locator('[data-direction="can"]').click();
  await expect(page.locator("h1")).toHaveText("通信协议栈");
  await page.getByRole("navigation", { name: "篇章目录", exact: true }).getByRole("link", { name: /^参考手册/ }).click();
  await expect(page).toHaveURL(/\/directions\/can\/#reference$/);
  await expect(page.locator("#reference [data-chapter-article]")).toHaveCount(1);
  await page.locator("#reference [data-chapter-article]").click();
  await expect(page).toHaveURL(/\/posts\/comm-cansm-handbook\/$/);
  await expect(page.locator("[data-return-chapter]")).toHaveAttribute("href", "/directions/can/#reference");
});

test("MCAL direction entry opens its empty chapters without unrelated articles", async ({ page }) => {
  await page.goto("/");
  const entry = page.locator('[data-direction="mcal"]');
  await expect(entry).toContainText("MCAL 开发");
  await expect(entry).toContainText("暂无文章");
  await entry.click();
  await expect(page).toHaveURL(/\/directions\/mcal\/$/);
  await expect(page.locator("h1")).toHaveText("MCAL 开发");
  await expect(page.locator(".direction-boundary")).toContainText("微控制器抽象层");
  await expect(page.locator("[data-chapter-article]")).toHaveCount(0);
  await expect(page.locator(".chapter-empty")).toHaveCount(chapters.length);
  await expect(page.locator(".direction-labs")).toHaveCount(0);
  await page.getByRole("navigation", { name: "篇章目录", exact: true }).getByRole("link", { name: /^BUG 记录/ }).click();
  await expect(page).toHaveURL(/\/directions\/mcal\/#bugs$/);
});

test("primary navigation reaches directions on desktop and through the mobile menu", async ({ page }) => {
  await page.goto("/");
  const mobile = await page.locator(".mobile-menu").isVisible();
  const nav = page.getByRole("navigation", { name: mobile ? "移动端导航" : "主导航", exact: true });
  if (mobile) await page.getByLabel("打开导航菜单").click();
  const entry = nav.getByRole("link", { name: "知识地图", exact: true });
  await entry.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/directions\/$/);
  await expect(page.locator("[data-direction]")).toHaveCount(tracks.length);
});

for (const group of groups) {
  test(`${group.id} knowledge group keeps its directions together and deduplicates article counts`, async ({ page, request }, testInfo) => {
    const expectedTracks = tracks.filter(track => track.group === group.id);
    const index = await (await request.get("/index.json")).json();
    const expectedCount = index.filter(item => item.directionIds.some(id => expectedTracks.some(track => track.id === id))).length;
    await page.goto("/");
    const panel = page.locator(`[data-knowledge-group="${group.id}"]`);
    await expect(panel.locator("footer")).toContainText(`${expectedCount} 篇关联笔记`);
    await page.getByRole("navigation", { name: "知识板块定位", exact: true }).getByRole("link", { name: new RegExp(group.title) }).click();
    await expect(page).toHaveURL(new RegExp(`#group-${group.id}$`));
    await panel.locator("h3 a").click();
    await expect(page).toHaveURL(new RegExp(`/directions/${group.id}/$`));
    await expect(page.locator("h1")).toHaveText(group.title);
    await expect(page.locator(".direction-overview")).toContainText(`${expectedCount} 篇关联笔记（去重）`);
    await expect(page.locator("[data-direction]")).toHaveCount(expectedTracks.length);
    for (const track of expectedTracks) {
      await expect(page.locator(`[data-direction="${track.id}"]`)).toHaveAttribute("href", `/directions/${track.id}/`);
    }
    for (const theme of ["dark", "light"]) {
      if (theme === "light") await page.locator(".theme-toggle").click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`${group.id}-${theme}.png`), fullPage: true, animations: "disabled" });
    }
    await page.locator(`[data-direction="${expectedTracks[0].id}"]`).click();
    const breadcrumb = page.getByRole("navigation", { name: "方向路径", exact: true });
    await expect(breadcrumb.getByRole("link", { name: group.title, exact: true })).toHaveAttribute("href", `/directions/${group.id}/`);
  });
}

test("article direction breadcrumbs include the group without changing the original URL", async ({ page }) => {
  await page.goto("/posts/cansm-busoff/");
  const breadcrumb = page.getByRole("navigation", { name: "文章路径", exact: true });
  await expect(breadcrumb.getByRole("link", { name: "工具与实践", exact: true })).toHaveAttribute("href", "/directions/engineering/");
  await expect(breadcrumb.getByRole("link", { name: "调试与踩坑记录", exact: true })).toHaveAttribute("href", "/directions/faults/");
  await expect(page.locator("[data-return-chapter]")).toHaveAttribute("href", "/directions/faults/#advanced");
  await page.locator("[data-return-chapter]").click();
  await expect(page.locator("#bugs .chapter-empty")).toContainText("暂无文章");
});

for (const track of tracks) {
  test(`${track.id} direction shows its articles in the correct chapters and honest empty states`, async ({ page, request }, testInfo) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const index = await (await request.get("/index.json")).json();
    const expected = index.filter(item => item.directionIds.includes(track.id));
    await page.goto(`/directions/${track.id}/`);
    await expect(page.locator("h1")).toHaveText(track.title);
    await expect(page.locator("[data-chapter]")).toHaveCount(chapters.length);
    await expect(page.locator("[data-chapter-article]")).toHaveCount(expected.length);
    for (const chapter of chapters) {
      const section = page.locator(`[data-chapter="${chapter.id}"]`);
      const articles = expected.filter(item => item.chapterId === chapter.id);
      await expect(section.locator("[data-chapter-article]")).toHaveCount(articles.length);
      for (const article of articles) {
        await expect(section.locator(`[href="${article.url}"]`)).toHaveCount(1);
      }
      if (!articles.length) await expect(section.locator(".chapter-empty")).toContainText("暂无文章");
    }
    await expect(page.locator(".direction-lab-links a")).toHaveCount(track.labs.length);
    for (const theme of ["dark", "light"]) {
      if (theme === "light") await page.locator(".theme-toggle").click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`${track.id}-${theme}.png`), fullPage: true, animations: "disabled" });
    }
    expect(errors).toEqual([]);
  });
}

test("search accepts direction and chapter names without duplicate articles", async ({ page }) => {
  await page.goto("/search/");
  const area = page.locator(".search-page-area");
  await area.getByRole("searchbox").fill("CAN 通信开发 基础篇");
  await expect(area.locator('[href="/posts/comm-request-chain/"]')).toBeVisible();
  await expect(area.locator('[href="/posts/comm-request-chain/"] small')).toContainText("通信协议栈 · 基础篇");
  await area.getByRole("searchbox").fill("AUTOSAR 标准 参考手册");
  await expect(area.locator(".search-result")).toHaveCount(collections.length);
  const urls = await area.locator(".search-result").evaluateAll(items => items.map(item => item.getAttribute("href")));
  expect(new Set(urls).size).toBe(urls.length);
  await area.getByRole("searchbox").fill("关键业务模块 基础篇");
  await expect(area.locator('[href="/posts/comm-request-chain/"]')).toBeVisible();
  await expect(area.locator('[href="/posts/nm-coordinated-sleep/"]')).toBeVisible();
  await area.getByRole("searchbox").fill("通信故障开发");
  await expect(area.locator('[href="/posts/cansm-busoff/"]')).toBeVisible();
});

for (const collection of collections.filter(item => item.id !== "ecum")) {
  test(`${collection.id} handbook includes source sections, all diagrams and its own simulator link`, async ({ page, request }) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`/posts/${collection.handbook}/`);
    await expect(page.locator("h1")).toHaveText(collection.bookTitle);
    await expect(page.locator(".prose img")).toHaveCount(collection.images);
    await expect(page.locator(".prose h2")).toHaveCount(collection.anchors.length + 1);
    await expect(page.locator(".editorial-notice")).toContainText(collection.warning);
    await expect(page.locator(".aside-lab")).toHaveAttribute("href", `/lab/?model=${collection.lab}`);
    await expect(page.locator(".reading-series a")).toHaveCount(collection.guides.length + 1);
    for (const image of await page.locator(".prose img").evaluateAll(images => images.map(img => img.getAttribute("src")))) {
      expect((await request.get(image)).ok()).toBe(true);
    }
    expect(await page.locator(".prose").textContent()).not.toMatch(/[A-Za-z]:\\/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("module filters include combined ComM CanSM handbook without mixing unrelated modules", async ({ page }) => {
  await page.goto("/posts/");
  for (const [module, count] of [["ecum", 5], ["bswm", 2], ["nm", 2], ["comm", 2], ["cansm", 2]]) {
    await page.locator(`[data-filter="module:${module}"]`).click();
    const cards = page.locator("[data-note-card]:visible");
    await expect(cards).toHaveCount(count);
    for (const modules of await cards.evaluateAll(items => items.map(card => card.dataset.modules.split(" ")))) {
      expect(modules).toContain(module);
    }
  }
  await page.locator('[data-filter="reference"]').click();
  await expect(page.locator("[data-note-card]:visible")).toHaveCount(collections.length);
});

test("new module content is searchable from the shared full text index", async ({ page }) => {
  await page.goto("/search/");
  const area = page.locator(".search-page-area");
  for (const [term, slug] of [
    ["BswM_ArbitrateRule", "bswm-handbook"],
    ["CanNmRepeatMessageTime", "nm-handbook"],
    ["CanSMBorTimeL2", "comm-cansm-handbook"]
  ]) {
    await area.getByRole("searchbox").fill(term);
    await expect(area.locator(`.search-result[href="/posts/${slug}/"]`)).toBeVisible();
  }
});

test("lab selector supports deep links, switching, history and invalid-model fallback", async ({ page }, testInfo) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/lab/?model=bswm");
  await expect(page.locator('[data-lab-panel="bswm"]')).toBeVisible();
  await expect(page.locator(".lab-frame")).toHaveAttribute("src", "/lab/bswm/");
  await page.locator('[data-lab-select="nm"]').click();
  await expect(page).toHaveURL(/model=nm/);
  await expect(page.locator(".lab-frame")).toHaveAttribute("src", "/lab/nm/");
  await expect(page.locator('[data-lab-panel="nm"]')).toContainText("无 Nm/CanNm");
  await page.goBack();
  await expect(page.locator('[data-lab-panel="bswm"]')).toBeVisible();
  await page.locator('[data-lab-select="comm-cansm"]').click();
  await expect(page.locator(".lab-frame")).toHaveAttribute("src", "/lab/comm-cansm/");
  await expect(page.locator("iframe")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("expanded-lab.png"), fullPage: true });
  await page.goto("/lab/?model=unknown");
  await expect(page.locator(".lab-frame")).toHaveAttribute("src", "/lab/ecum/");
  expect(errors).toEqual([]);
});

test("BswM simulator keeps deferred storage distinct from immediate rule processing", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/lab/bswm/");
  await labAction(page, "commMode");
  await expect(page.locator("#vars")).toContainText("ESH_State：INIT");
  await expect(page.locator("#log")).toContainText("延迟源：仅更新状态变量");
  await page.locator('[data-ev="main"]').click();
  await expect(page.locator("#vars")).toContainText("ESH_State：RUN");
  await labAction(page, "cansm");
  await expect(page.locator("#log")).toContainText("立即源");
  await page.locator("#sINIT").click();
  await expect(page.locator("#funcs a").first()).toHaveAttribute("href", "/posts/bswm-handbook/#engine-init");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("CanNm teaching model advances through release, timeout, bus sleep and wakeup", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.clock.install();
  await page.goto("/lab/nm/");
  await labAction(page, "netReq");
  await expect(page.locator("#cur")).toContainText("Repeat Message");
  await labAction(page, "repDone");
  await expect(page.locator("#cur")).toContainText("Normal Operation");
  await labAction(page, "netRel");
  await expect(page.locator("#cur")).toContainText("Ready Sleep");
  await labAction(page, "nmTimeout");
  await expect(page.locator("#cur")).toContainText("Prepare Bus-Sleep");
  await labAction(page, "waitDone");
  await expect(page.locator("#cur")).toHaveText("Bus-Sleep Mode / Bus-Sleep");
  await labAction(page, "wakeup");
  await expect(page.locator("#cur")).toContainText("Repeat Message");
  await expect(page.locator("#refs a").first()).toHaveAttribute("href", "/posts/nm-handbook/#network-mode");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("ComM CanSM model waits for permission, starts hardware and recovers from BusOff", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/lab/comm-cansm/");
  await labAction(page, "deny");
  await labAction(page, "reqFull");
  await page.locator('[data-ev="main"]').click();
  await expect(page.locator("#cond")).toContainText("NO_COM_REQ_PENDING");
  await expect(page.locator("#cond")).toContainText("S_NOCOM");
  await labAction(page, "allow");
  await expect(page.locator("#cond")).toContainText("S_PRE_FULLCOM");
  await page.locator('[data-ev="main"]').click();
  await page.locator('[data-ev="main"]').click();
  await expect(page.locator("#cond")).toContainText("S_FULLCOM");
  await labAction(page, "busoff");
  await expect(page.locator("#cond")).toContainText("BUS_OFF 恢复");
  await labAction(page, "borDone");
  await expect(page.locator("#cond")).toContainText("S_FULLCOM");
  await labAction(page, "reqNo");
  for (let i = 0; i < 10; i++) await page.locator('[data-ev="main"]').click();
  await expect(page.locator("#cond")).toContainText("S_NOCOM");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

for (const collection of collections) {
  test(`${collection.id} workbench expands its iframe and exposes every control group`, async ({ page }, testInfo) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`/lab/?model=${collection.lab}`);
    const host = page.locator(".lab-frame");
    const frame = page.frameLocator(".lab-frame");
    await expect(host).toHaveAttribute("data-ready", "true");
    await expect(frame.locator("#wrap")).toHaveAttribute("data-workbench-ready", "true");
    const tabs = frame.getByRole("tablist", { name: "事件分组", exact: true }).getByRole("tab");
    expect(await tabs.count()).toBeGreaterThan(0);
    for (let i = 0; i < await tabs.count(); i++) {
      await tabs.nth(i).click();
      const target = await tabs.nth(i).getAttribute("aria-controls");
      await expect(frame.locator(`#${target}`)).toBeVisible();
      await expect(frame.locator(`#${target}`).locator("button.ev,input").first()).toBeVisible();
      await expect.poll(async () => host.evaluate(element => {
        const body = element.contentDocument.body.getBoundingClientRect().height;
        return Math.abs(element.clientHeight - body);
      })).toBeLessThanOrEqual(5);
    }
    expect(await host.evaluate(element => element.contentDocument.documentElement.scrollHeight <= element.contentWindow.innerHeight + 3)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button", { name: "切换到浅色主题" }).click();
    await expect(frame.locator("html")).toHaveAttribute("data-theme", "light");
    await page.screenshot({ path: testInfo.outputPath(`${collection.id}-workbench.png`), fullPage: true });
    expect(errors).toEqual([]);
  });
}

test("diagram zoom, fit-to-width and keyboard control tabs are usable", async ({ page }) => {
  await page.goto("/lab/ecum/");
  const viewport = page.locator(".diagram-viewport").first();
  await page.getByRole("button", { name: "放大状态图", exact: true }).first().click();
  await expect(page.locator(".diagram-tools output").first()).toHaveText("125%");
  expect(await viewport.evaluate(element => Math.abs(element.querySelector("svg").getBoundingClientRect().width - element.clientWidth * 1.25))).toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: "重置缩放并适应可用宽度" }).first().click();
  await expect(page.locator(".diagram-tools output").first()).toHaveText("100%");
  const tabs = page.getByRole("tablist", { name: "事件分组", exact: true }).getByRole("tab");
  await tabs.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(tabs.nth(1)).toBeFocused();
});

test("log can be inspected, downloaded and cleared without resetting the model", async ({ page }) => {
  await page.goto("/lab/ecum/");
  await page.locator("#bInit").click();
  await page.getByRole("tab", { name: "事件日志", exact: true }).click();
  await expect(page.getByRole("log")).toContainText("EcuM_Init");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出当前实验的事件日志为文本" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^state-lab-.*\.txt$/);
  await page.getByRole("button", { name: "清空当前实验的事件日志" }).click();
  await expect(page.locator("#log")).toBeEmpty();
  await expect(page.locator("#cond")).toContainText("STARTUP_ONE");
});

test("CanNm clock is paused initially and can be stepped or played explicitly", async ({ page }) => {
  await page.clock.install();
  await page.goto("/lab/nm/");
  await labAction(page, "netReq");
  await expect(page.locator("#auto")).not.toBeChecked();
  const before = await page.locator("#tRep").textContent();
  await page.clock.runFor(2000);
  await expect(page.locator("#tRep")).toHaveText(before);
  await page.getByRole("button", { name: "推进 CanNm 教学计时器一个周期" }).click();
  expect(Number(await page.locator("#tRep").textContent())).toBe(Number(before) - 1);
  await page.locator("#auto").check();
  await page.clock.runFor(1000);
  expect(Number(await page.locator("#tRep").textContent())).toBeLessThan(Number(before) - 1);
  await page.locator("#auto").uncheck();
});

test("iframe ignores forged resize messages from the host window", async ({ page }) => {
  await page.goto("/lab/");
  const frame = page.locator(".lab-frame");
  await expect(frame).toHaveAttribute("data-ready", "true");
  await expect.poll(() => frame.evaluate(element => Math.abs(element.clientHeight - element.contentDocument.body.getBoundingClientRect().height))).toBeLessThanOrEqual(5);
  const height = await frame.evaluate(element => element.style.height);
  await page.evaluate(() => new Promise(resolve => {
    function received(event) {
      if (event.source !== window || event.data?.type !== "notebook-lab:size") return;
      window.removeEventListener("message", received);
      requestAnimationFrame(resolve);
    }
    window.addEventListener("message", received);
    window.postMessage({ type: "notebook-lab:size", height: 15999 }, location.origin);
  }));
  expect(await frame.evaluate(element => element.style.height)).toBe(height);
});
