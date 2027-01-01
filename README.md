# 车载软件工程师笔记

Hugo + 本地 CSS / 原生 JavaScript 构建的个人技术博客，保留 PaperMod 主题依赖，不修改主题源码。线上域名：<https://myblog.356018.xyz/>。

## 本地预览

需要 Hugo **0.158.0 或更高版本**（当前已在 0.173.1 验证）。

```bash
hugo server --bind 127.0.0.1 --port 1313 --disableFastRender --destination .hugo-preview
```

打开 <http://127.0.0.1:1313/>。也可运行 `npm run dev`；开发输出在已忽略的 `.hugo-preview/` 中，不改写正式 `public/`。新文章保存在 `content/posts/`，`draft = false` 才会正式发布；草稿可在预览命令中加 `-D`。

## 构建与部署

```bash
hugo --gc --minify --cleanDestinationDir
```

输出到 `public/`；现有 Cloudflare Workers 的 `wrangler.toml` 继续使用该目录。**请先构建再部署**，避免把陈旧页面发布出去。`--cleanDestinationDir` 会清理 `public/` 中不再使用的生成文件，不要在该目录手工保存源文件。

本仓库原本已经跟踪 `public/`，本次仍保留这个发布流程。构建不需要 Node.js、Tailwind 或远程 CDN。

## 页面与交互

- 首页：四大知识板块、16 个子方向、问题导向阅读路径、生命周期速览与交互实验室入口，不展示文章流。
- `/directions/`：完整知识地图；`/directions/<group>/` 为板块详情；`/directions/<id>/` 为具体方向的基础篇、进阶篇、实践篇、BUG 记录与参考手册。
- `/posts/`：文章归档、模块筛选与主题筛选（组合手册同时归属 ComM / CanSM）。
- `/tags/`、`/categories/`：标签和分类索引。
- `/search/`：中文 / 英文全文检索；任意页面 `Ctrl/Cmd + K` 打开搜索。
- 文章页：方向／篇章面包屑、返回篇章与关联方向，保留目录定位、阅读进度、代码复制、图片放大、移动端表格滚动。
- `/lab/`：EcuM、BswM、CanNm 和 ComM / CanSM 四个教学演示，支持选择模块、URL 深链接与浏览器前进后退，只挂载一个 iframe。
- `/about/`：作者、内容边界与素材授权。
- `/index.xml`：RSS 订阅。

搜索索引由 Hugo 在构建时生成，不向第三方发送查询。主题偏好仅保存在浏览器本地。没有后端评论、登录或统计服务，也没有虚构的访问量。

### 文章归档

板块、方向与篇章定义在 `data/directions.json`，新架构来源及页面映射见 [`docs/architecture-refresh.md`](docs/architecture-refresh.md)，早期归档记录见 [`docs/content-navigation-plan.md`](docs/content-navigation-plan.md)。新文章前置字段示例：

```toml
directions = ["can", "autosar"] # 第一项是主归属，其余为关联方向
chapter = "basics"
```

| 板块 ID | 子方向 ID |
| --- | --- |
| `foundation` 架构与基础 | `autosar`、`mcal`、`embedded`、`os` |
| `modules` 关键业务模块 | `can`、`diagnostics`、`cdd`、`cannm` |
| `advanced` 进阶与前沿 | `functional-safety`、`cybersecurity`、`soa`、`ee-architecture` |
| `engineering` 工具与实践 | `toolchain`、`faults`、`testing`、`project-reviews` |

篇章 ID：`basics`、`advanced`、`practice`、`bugs`、`reference`。文章只登记方向，不重复填写板块；方向的 `group` 字段决定板块归属。板块文章总数按关联文章去重，不把跨方向关联当成新增文章。

原六个方向 URL 保留；`can` 扩为通信协议栈、`diagnostics` 扩为诊断与刷写、`faults` 扩为调试与踩坑，旧标题保留为搜索别名。归档不会改变 `/posts/` 地址，搜索支持新旧方向名、板块名与篇章名。暂无内容的方向保留真实空状态，规划范围不代表已经有对应教程。

CAN 示例文档只用于可选的文章结构模板，不作为真实案例发布：

```bash
hugo new content --kind case-study posts/my-case.md
```

模板按“问题背景 → 核心原理 → 配置与代码 → 排查与验证 → 进阶思考 → 总结与资源”组织，默认草稿。参数需注明芯片、时钟与单位；故障需有日志、波形或测试依据，未完成的验证不得写成结果。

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

## 导入 BswM、NM、ComM / CanSM

```powershell
python scripts/import-state-notes.py --source "E:\AutoSar\Document"
```

可加 `--module bswm`、`--module nm` 或 `--module communication` 单独导入。默认拒绝覆盖已有文件；更新前先 review，再显式添加 `--force`。所有源文件保持不变。

保留 ComM / CanSM 原文的合并结构，不人为拆散跨模块调用链；另写 ComM 和 CanSM 两篇导读便于按模块进入。

| 专题 | 完整手册 | 配图 | 导读 | 独立演示 |
| --- | --- | --- | --- | --- |
| EcuM | `content/posts/ecum-handbook/` | 19 | 4 | `/lab/ecum/` |
| BswM | `content/posts/bswm-handbook/` | 6 | 1 | `/lab/bswm/` |
| NM | `content/posts/nm-handbook/` | 17 | 1 | `/lab/nm/` |
| ComM / CanSM | `content/posts/comm-cansm-handbook/` | 26 | 2 | `/lab/comm-cansm/` |

`data/notebook.json` 统一管理技术模块专题元数据、导入文件名、章节锚点、配图数量与实验步骤。实验室、文章系列导航与自动化检查读取该文件；首页与方向页读取 `data/directions.json` 及文章归档字段。专题合计 12 篇文章、68 张配图。

动态演示里的原本地标准截图库链接改为博客对应章节，完整保留原始教学脚本，并额外标明边界：

- BswM：示例立即 SWC 请求不等同所有 RTE 端口的真实调度。
- NM：该工程配置为 ComM LIGHT，无实际 Nm/CanNm 协议栈；CanNm 演示是规范学习模型。
- ComM / CanSM：硬件确认与计时已简化，教学 SILENT 按钮不代表真实 SWC 接口允许任意模式值。

共享演示样式在 `static/css/ecum-lab.css`，工作台适配器在 `static/js/lab-workbench.js`，延续深空蓝 / 电光青界面。导入不会连带发布标准 PDF、其他工程源码或整个文档目录。

### 交互实验室工作台

- **图为主、控制就近**：桌面端左侧为状态图，右侧为分组事件与实时条件；手机端按图形、事件、辅助信息排列。
- **单层页面滚动**：iframe 根据内容高度自动伸展，不再使用 920 / 1050 像素的固定窗口截断长控件；只有放大后的图形、规则表和事件日志有局部滚动。
- **调度独立**：启动、单步、自动周期与重置始终在顶部；其余事件按标签分组，避免拉出一条超长侧栏。英文句号 `.` 可单步执行。
- **读图工具**：每张图有 50%–300% 缩放、适应宽度和鼠标拖动；触屏可原生滑动，支持全屏工作台。
- **辅助信息**：函数说明、事件日志、BswM 规则、流水线与总线动画以标签切换；点击节点 / 边自动打开说明。日志支持清空与文本导出。
- **主题同步**：内嵌工作台跟随博客明暗主题。父子页面消息严格校验同源与当前 iframe，不接受其他窗口发送的高度或状态。

适配器只移动原节点，不复制控件，不改变模型状态迁移函数。CanNm 原有的自动计时回调暴露为可单步的 tick，初始暂停，开启「自动周期调度」后恢复周期调用；随机双节点教学行为仍沿用原模型，不是确定性的总线仿真。

## 自动化检查

仅测试需要 Node.js 20+、Python 3.11+（使用标准库 `tomllib` 校验文章归档）和 Chrome：

```bash
npm ci
npm test
```

测试会构建站点，检查内部链接、章节锚点、文章归档、搜索索引、配图，并使用 Playwright 在桌面 / 手机尺寸验证交互，另在平板尺寸回归方向导航和布局。没有 Chrome 时运行 `npx playwright install chromium`，设置环境变量 `PLAYWRIGHT_CHANNEL=chromium`。

截图和失败追踪在 `test-results/`，不会提交进仓库。只检查静态输出也可运行：

```bash
python scripts/check-site.py
```

## 界面与素材

卡片、标签、筛选、步骤与弹窗参考 daisyUI 的组件思路，界面由项目自身样式实现，并未安装 daisyUI。

背景 `static/images/dimension-bg.jpg` 取自 **Dimension by HTML5 UP / @ajlkn**，依据 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) 使用。页面已保留原作者与许可链接，原始许可位于 `static/licenses/dimension.txt`。布局与交互为重新设计。

各模块学习内容由用户提供；标准配图保留出处，相关标准、供应商名称及商标归各自权利人所有。
