const { test, expect } = require("@playwright/test");

test("homepage renders the real content and fits the viewport", async ({ page }, testInfo) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("每一行代码");
  await expect(page.locator("[data-note-card]")).toHaveCount(5);
  await expect(page.locator(".learning-card li")).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("homepage.png"), fullPage: true });
});

test("topic filters show the correct cards and reset", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "低功耗", exact: true }).click();
  await expect(page.locator("[data-note-card]:visible")).toHaveCount(1);
  await expect(page.locator("[data-note-card]:visible")).toContainText("一次有序的休眠");
  await page.getByRole("button", { name: /全部笔记/ }).click();
  await expect(page.locator("[data-note-card]:visible")).toHaveCount(5);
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
    await page.screenshot({ path: testInfo.outputPath(`technology-${theme}.png`), fullPage: true });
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
  await expect(page.locator("[data-note-card]")).toHaveCount(5);
  await page.goto("/tags/");
  await expect(page.locator(".term-card").first()).toBeVisible();
  await page.locator(".term-card").filter({ hasText: /^#EcuM/ }).click();
  await expect(page.locator("[data-note-card]")).toHaveCount(5);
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
  await page.locator('[data-ev="setwk"]').click();
  await main.click();
  await page.locator('[data-ev="valwk"]').click();
  await main.click();
  await main.click();
  await expect(cond).toContainText("当前：RUN");
  for (let i = 0; i < 5; i++) await main.click();
  await main.click();
  await main.click();
  for (let i = 0; i < 4; i++) await main.click();
  await expect(cond).toContainText("当前：SLEEP");
  await page.locator('[data-ev="setwk"]').click();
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
  await expect(page.locator("[data-note-card]")).toHaveCount(5);
  await page.locator(".note-card h3 a").first().click();
  await expect(page.locator(".prose h2").first()).toBeVisible();
  await page.goto("/search/");
  const fallback = page.locator("main .empty-state");
  await expect(fallback).toBeVisible();
  // Playwright's text engine intentionally skips noscript; inspect rendered text.
  expect(await fallback.evaluate(element => element.innerText)).toContain("全文搜索需要 JavaScript");
  await context.close();
});
