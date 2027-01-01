# 开发方向与篇章导航改造计划

日期：2026-12-30

> 历史记录：本文保留早期五方向及 MCAL 扩展的决策与验证。2027-01-01 已按 `arcticture/` 新文档升级为四大板块、16 个子方向，当前结构见 [`architecture-refresh.md`](architecture-refresh.md)，不要据此恢复旧版首页。

## 目标与继承决策

- 首页从文章流改为开发方向入口，不展示文章标题列表或单篇精选。
- 保留现有 Hugo、原生 CSS / JavaScript、科技蓝和明暗主题，不重建技术栈。
- 保留所有 `/posts/` 路径、配图路径、章节锚点和 `/lab/` 演示地址。
- 主导航以「开发方向」为入口，「全部文章」仍可通过归档和搜索访问。
- 本次不提交、不推送、不部署，完成生产构建与本地验证后交付。

## 第 1 阶段：建立内容模型

五个方向：

| ID | 名称 | 范围 |
| --- | --- | --- |
| `can` | CAN 通信开发 | 总线基础、通信请求与路由、ComM / CanSM、收发链路 |
| `cannm` | CanNm 网络管理开发 | Nm / CanNm、网络请求释放、NM PDU、协调睡眠、LIGHT 对照 |
| `faults` | 通信故障开发 | BusOff、超时、异常检测、恢复策略；不等同故障诊断协议 |
| `diagnostics` | 诊断开发 | 预留 UDS、Dcm / Dem、DTC、诊断会话等内容的入口 |
| `autosar` | AUTOSAR 标准 | Classic 架构、模块职责、EcuM / BswM、规范与工程实现对照 |

每个方向统一设「基础篇、进阶篇、实践篇、BUG 记录、参考手册」。

- `directions = ["can", "autosar"]`：第一项是主归属，其他项为关联方向。
- `chapter = "basics" | "advanced" | "practice" | "bugs" | "reference"`：文章的主要篇章。
- 同一文章只存一份，各方向可链接同一 URL，搜索与 RSS 不重复。
- 诊断、BUG 等暂无材料时显示真实空状态，不生成占位文章。
- `modules` / `collection` / `lab` 仍描述技术模块和教学资源，与开发方向分离。

## 第 2 阶段：首页与方向页

- 首页保留身份介绍与生命周期交互图，核心内容改为五个开发方向入口。
- 移除文章流、单篇精选、以 EcuM 为唯一主线的侧栏。
- `/directions/`：方向总览。
- `/directions/<id>/`：方向说明、文章总数、篇章目录、分篇文章清单、配套实验室。
- 篇章使用稳定锚点，可分享、键盘导航，并在无 JavaScript 时工作。
- 文章面包屑和「返回篇章」链接指向主归属；关联方向另行显示。

## 第 3 阶段：归档已有 12 篇文章

| 文章 slug | 主要方向 | 篇章 | 关联方向 |
| --- | --- | --- | --- |
| ecum-architecture | autosar | basics | — |
| ecum-startup | autosar | practice | — |
| ecum-sleep | autosar | advanced | — |
| ecum-wakeup | autosar | advanced | — |
| ecum-handbook | autosar | reference | — |
| bswm-arbitration | autosar | advanced | — |
| bswm-handbook | autosar | reference | — |
| nm-coordinated-sleep | cannm | basics | autosar |
| nm-handbook | cannm | reference | autosar |
| comm-request-chain | can | basics | autosar |
| cansm-busoff | faults | advanced | can, autosar |
| comm-cansm-handbook | can | reference | autosar |

实践篇中的启动文章是已有工程的调用链追踪，不声称完成实车或新实验。BusOff 导读是原理分析，不虚标为已复现 BUG。

## 第 4 阶段：验证与维护

- 验证所有已发布文章的方向、篇章和主归属，检查未归档或非法值。
- 检查旧地址、图片、章节链接、新方向与空篇章可达。
- 桌面、平板和手机浏览器检查无横向溢出、目录导航和真实空状态。
- 回归全文搜索、主题切换和交互实验室；已存在的未验证问题如有发现单独记录。
- 更新导入脚本与新文章模板，避免下次导入丢失归档字段。
- 数据数量来自实际已发布内容，禁止将跨方向关联计为新增文章。

## 初版执行结果（2026-12-30，五方向版本）

- 四个阶段已实现：五方向入口、方向详情与五类篇章、12 篇已有文章归档、文章返回篇章／关联方向、搜索兼容，以及导入脚本和新文章模板。
- EcuM / BswM 主归属 AUTOSAR；Nm / CanNm 主归属网络管理；ComM 主归属 CAN；CanSM BusOff 导读主归属通信故障。关联方向共享原 URL。
- `npm test`：生产构建与静态检查通过，**91 项浏览器测试通过**。桌面 40 项、手机 40 项；平板另测 11 项导航与布局。
- 静态检查覆盖 54 个 HTML 页面、内部资源／章节锚点、12 条唯一搜索记录、68 张配图和四个实验室；新增检查可发现归档缺失、非法篇章、方向文章不一致、模板格式错误和 HTML 中的开发 URL。
- RSS 另行解析核对：12 条记录、12 个唯一文章地址，没有因跨方向关联重复订阅。
- 已目视回看桌面／平板首页、桌面／手机 AUTOSAR 方向页，以及平板 AUTOSAR 和手机诊断的浅色截图。回看发现的 JSON 数字格式化问题已修复，并加入回归检查；未发现所查看截图有重叠或截断。
- 截图由 Playwright 保存至已忽略的 `test-results/`，未提交进仓库。正式输出 `public/` 已重新生成，保留仓库既有发布方式；没有提交、推送或部署。

### 验证边界

- 未进行完整 WCAG、屏幕阅读器或性能审计，不以浏览器测试通过替代无障碍认证。
- 技能附带对比度脚本因安装环境缺少 `_shared.visual_qa` 无法运行，未获得对比度通过结论。
- 技能的通用版面检查为 5/7：其余两项依赖项目没有采用的 `data-role` 标注，导航高度规则也与沿用的 98px 页头不同。未为迎合通用检查改动用户选定的布局。
- AI 样式启发式检查在现有 SVG／span 附近报 T6；页面采用 SVG 图标而非 emoji。该检查不作为作者身份或视觉质量的判据。
- 本次只调整内容导航，不重新验证学习文档中的工程结论，也未生成诊断文章或虚构 BUG 案例。

## 后续扩展：MCAL 开发

- 根据用户要求新增第六个独立方向 `mcal`，入口为 `/directions/mcal/`，首页和方向总览自动展示。
- 沿用基础、进阶、实践、BUG 记录、参考手册五类篇章；范围包括 Mcu、Port、Dio、Adc、Pwm、Spi、Gpt 和 Can 等驱动。尚无专题文章，不将仅提及 MCAL 的上层模块文章混入该方向。
- 已同步新文章模板与维护说明，原有文章及实验室不变。
- `npm test`：构建、55 个 HTML 页面的静态检查及 **97 项浏览器测试通过**（桌面 42、手机 42、平板 13）。已回看六方向首页、MCAL 手机浅色页与平板深色页，未发现所查看截图有重叠或截断。
- `public/` 已重新生成，本次未提交、推送或部署；无障碍审计边界同上。
