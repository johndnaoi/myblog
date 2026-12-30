+++
title = "先分清职责：EcuM Flex 与 BswM 如何协作？"
date = "2026-12-25T21:04:00+08:00"
draft = false
description = "别急着读那个巨大的 switch。先确认编译开关，再理解 SWC、BswM 与 EcuM 三层之间的决策与执行边界。"
tags = ["EcuM", "BswM", "架构设计"]
categories = ["ECU 状态管理"]
topic = "architecture"
icon = "layers"
eyebrow = "01 / ARCHITECTURE"
shortTitle = "先理解模块分工"
pathHint = "Flex / Fixed 与三层职责"
guide = true
modules = ["ecum"]
collection = "ecum"
directions = ["autosar"]
chapter = "basics"
lab = "ecum"
weight = 10
sourceNote = "专题导读，整理自个人 EcuM 状态管理学习文档第 0、1、2、10、11 节。本文的配置结论仅适用于笔记中的 S32K144 工程。"
+++

## 读代码之前，先确认哪条路径参与编译

面对 `EcuM.c`，很容易顺着 `EcuM_Statemachine()` 的大段 `switch` 读下去。但在这份工程笔记里，最重要的事实藏在生成配置中：

```c
#define ECUM_FIXED_BEHAVIOR (STD_OFF)
#define ECUM_MODE_HANDLING  (STD_OFF)
```

这意味着笔记中的工程使用 **EcuM Flex**。受 `ECUM_FIXED_BEHAVIOR == STD_ON` 控制的 Fixed 状态机并没有参与编译。它仍有教学价值，却不能直接用来解释这个工程的实际调用链。

> 第一条阅读原则：先确认宏定义和编译路径，再分析状态机。文件里有代码，不代表运行时会执行。

## 把状态管理拆成三层

| 层次 | 模块 | 负责什么 |
| --- | --- | --- |
| 表达意愿 | 应用 SWC | 提交或释放 RUN / POST_RUN 请求，选择 shutdown target |
| 仲裁决策 | BswM 的 ESH 规则 | 结合应用请求、ComM、NvM 和唤醒事件，判断是否允许状态跳转 |
| 执行动作 | EcuM | 执行启动、睡眠、关闭序列，维护唤醒位表，通知相关模块 |

例如「应用想睡眠」不是一句调用之后立刻休眠。应用先释放请求、选择睡眠模式，BswM 检查条件，最后才让 EcuM 执行低功耗序列。

```text
SWC：表达“我要休眠”
  ↓ RUN / POST_RUN 请求、ShutdownTarget
BswM：判断“现在是否允许休眠”
  ↓ 规则评估、NvM 等待、ComM 请求检查
EcuM：执行“如何进入休眠”
  ↓ 唤醒源、调度锁、中断、Mcu_SetMode
MCU：进入低功耗
```

## 五个生命周期阶段，不等于一个模块里的五个状态

AUTOSAR 标准用 STARTUP、UP、SHUTDOWN、SLEEP、OFF 描述 ECU 的生命周期。

在笔记中的 Flex 实现里，BswM 的 ESH 状态则包括：

```text
INIT → WAKEUP → RUN → POST_RUN
  → PREP_SHUTDOWN → WAIT_FOR_NVM → SLEEP / OFF / RESET
```

**生命周期阶段、BswM ESH 状态、EcuM 内部状态是不同维度。** 特别是从睡眠返回时，EcuM 已经恢复为 RUN 或 WAKEUP_VALIDATION，BswM 仍可能停在 WAIT_FOR_NVM，等待规则重新评估。

因此，看到两个模块的「当前状态」不同，并不一定意味着状态不同步或实现错误。

## Fixed 与 Flex 的对照

| 问题 | Fixed | 本笔记中的 Flex |
| --- | --- | --- |
| 谁决定 RUN / POST_RUN 跳转？ | EcuM 内部状态机 | BswM ESH 规则 |
| 谁等待 NvM 写入完成？ | EcuM 内部相关逻辑 | BswM WAIT_FOR_NVM 与定时器 |
| 谁执行 Halt / Poll？ | EcuM | EcuM |
| 唤醒事件由谁维护？ | EcuM | EcuM |

最短的记忆方式是：**Fixed 把更多仲裁放在 EcuM，Flex 把策略交给 BswM。**

## 调试时，沿着三层反向追踪

如果 ECU 一直不休眠，可以按顺序检查：

1. **SWC 层**：RUN 与 POST_RUN 请求是否真的全部释放？ShutdownTarget 是否为预期值？
2. **BswM 层**：ComM 是否仍有请求？自保持定时器是否到期？模式通知与规则条件是否满足？
3. **EcuM 层**：是否进入睡眠执行序列？唤醒位表是否非空？硬件 callout 是否实现？

这比只盯着 `EcuM.c` 中的状态变量更容易发现真正阻塞链路的条件。

## 下一步

- [从启动到运行：追踪第一条调用链](../ecum-startup/)
- [完整笔记：工程配置事实与状态总图](../ecum-handbook/#configuration)
- [完整笔记：Fixed 机制对照](../ecum-handbook/#fixed)
