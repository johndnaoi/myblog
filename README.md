# 车载软件工程师笔记

Hugo + 本地 CSS / 原生 JavaScript 构建的个人技术博客，保留 PaperMod 主题依赖，不修改主题源码。线上域名：<https://myblog.356018.xyz/>。

## 本地预览

需要 Hugo **0.158.0 或更高版本**（当前已在 0.173.1 验证）。

```bash
hugo server --bind 127.0.0.1 --port 1313 --disableFastRender
```

打开 <http://127.0.0.1:1313/>。新文章保存在 `content/posts/`，`draft = false` 才会正式发布；草稿可用 `hugo server -D` 预览。

## 构建与部署

```bash
hugo --gc --minify --cleanDestinationDir
```

输出到 `public/`；现有 Cloudflare Workers 的 `wrangler.toml` 继续使用该目录。**请先构建再部署**，避免把陈旧页面发布出去。`--cleanDestinationDir` 会清理 `public/` 中不再使用的生成文件，不要在该目录手工保存源文件。

本仓库原本已经跟踪 `public/`，本次仍保留这个发布流程。构建不需要 Node.js、Tailwind 或远程 CDN。

## 页面与交互

- 首页：专题手册、四篇导读、学习路径、作者介绍、生命周期速览。
- `/posts/`：文章归档与主题筛选。
- `/tags/`、`/categories/`：标签和分类索引。
- `/search/`：中文 / 英文全文检索；任意页面 `Ctrl/Cmd + K` 打开搜索。
- 文章页：目录定位、阅读进度、代码复制、图片放大、移动端表格滚动。
- `/lab/`：来自用户学习文档的经典 EcuM 状态教学演示，明确区分 Flex 实际工程。
- `/about/`：作者、内容边界与素材授权。
- `/index.xml`：RSS 订阅。

搜索索引由 Hugo 在构建时生成，不向第三方发送查询。主题偏好仅保存在浏览器本地。没有后端评论、登录或统计服务，也没有虚构的访问量。

## 导入 EcuM 原始材料

首轮已导入完整 Markdown、19 张配图和动态演示；导读另行维护。原始材料目录不会被修改：

```powershell
python scripts/import-ecum.py --source "E:\AutoSar\Document\EcuM状态管理学习文档"
```

脚本默认拒绝覆盖已有生成文本。需要更新时先检查本地修改，再显式添加 `--force`。它会替换机器本地绝对路径、补充稳定章节锚点，并修正演示中指向本地截图站的链接。

- 完整手册：`content/posts/ecum-handbook/index.md`
- 标准配图：`content/posts/ecum-handbook/images/`
- 教学演示：`static/lab/ecum/index.html`
- 导读：`content/posts/ecum-*.md`

注意：原始笔记中的工程结论未在此次界面工作中重新核验，定时器数值以周期计，不应直接当作毫秒。动态演示不是 Flex 工程仿真。

## 自动化检查

仅测试需要 Node.js 20+、Python 3 和 Chrome：

```bash
npm ci
npm test
```

测试会构建站点，检查内部链接、章节锚点、搜索索引、配图，并使用 Playwright 在桌面 / 手机尺寸验证交互。没有 Chrome 时运行 `npx playwright install chromium`，设置环境变量 `PLAYWRIGHT_CHANNEL=chromium`。

截图和失败追踪在 `test-results/`，不会提交进仓库。只检查静态输出也可运行：

```bash
python scripts/check-site.py
```

## 界面与素材

卡片、标签、筛选、步骤与弹窗参考 daisyUI 的组件思路，界面由项目自身样式实现，并未安装 daisyUI。

背景 `static/images/dimension-bg.jpg` 取自 **Dimension by HTML5 UP / @ajlkn**，依据 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) 使用。页面已保留原作者与许可链接，原始许可位于 `static/licenses/dimension.txt`。布局与交互为重新设计。

EcuM 内容由用户提供；标准配图保留出处，相关标准、供应商名称及商标归各自权利人所有。
