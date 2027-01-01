+++
title = "你好，我是 YuSheng"
date = "2026-12-25"
description = "一名车载软件工程师的学习空间。把复杂系统拆开，把理解整理成文字，再回到工程里验证。"
shortTitle = "关于我与这个博客"
hiddenInRss = true
+++

## 关于我

我是 YuSheng Song，一名关注汽车电子与嵌入式系统的车载软件工程师。

这个博客是我的公开学习笔记：不仅记录「怎么做」，也尽量追问「为什么」。目前围绕 **EcuM、BswM、NM 与 ComM / CanSM**，沿着标准、配置与调用链，把生命周期、模式仲裁和车载通信串联起来。

## 在这里读到什么

- **原理与分工**：先明确模块边界，再分析复杂行为。
- **工程调用链**：从配置宏、规则条件和实际入口追踪执行路径。
- **问题与边界**：标明空桩、工程特定配置和仍需验证的结论。
- **交互式学习**：通过状态演示，把抽象概念变成可观察的变化。

后续希望继续积累车载通信、CAN 诊断与 ECU OTA 相关笔记；尚未整理的内容不会用占位文章充数。

## 如何使用这些笔记

建议先从首页的 [知识地图](../#directions) 进入：按“架构与基础、关键业务模块、进阶与前沿、工具与实践”选择板块，再进入具体方向。每个方向按基础篇、进阶篇、实践篇与 BUG 记录组织；完整长文收在参考手册中，可随时查阅配置、代码位置与标准配图：

- [EcuM：生命周期与唤醒](../posts/ecum-handbook/)
- [BswM：模式仲裁与动作列表](../posts/bswm-handbook/)
- [NM：CanNm 教学与 LIGHT 工程边界](../posts/nm-handbook/)
- [ComM / CanSM：通信请求与硬件执行](../posts/comm-cansm-handbook/)

文章中的行号、宏值、定时器周期与 callout 行为，均有对应的工程上下文，不能直接外推到所有 AUTOSAR 实现。本站内容用于学习交流，不替代标准原文、供应商文档或生产项目评审。

## 找到我

- [GitHub · johndnaoi](https://github.com/johndnaoi)
- [博客源码与问题反馈](https://github.com/johndnaoi/myblog)
- [RSS 订阅](../index.xml)

如果发现笔记中的问题，欢迎通过仓库 Issues 提供对应章节和复现背景。

## 网站与素材说明

网站由 Hugo 构建，在现有 PaperMod 项目上增加独立的笔记界面；卡片、标签、筛选和弹窗交互参考 [daisyUI](https://daisyui.com/components/) 的组件思路，使用本地 CSS 与原生 JavaScript 实现，不依赖运行时 CDN。

背景图片来自 [Dimension by HTML5 UP](https://html5up.net/dimension)，以 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) 授权使用；页面布局、配色与交互已重新设计。[素材原始许可](../licenses/dimension.txt) 随站点保留。

上述手册及动态演示来自本人的学习文档。标准配图的原始出处与 PDF 页码保留在手册中，AUTOSAR 标准原文与相关标识的权利归各自权利人所有。
