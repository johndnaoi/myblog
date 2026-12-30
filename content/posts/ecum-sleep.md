+++
title = "一次有序的休眠：NvM 等待、Halt 与 Poll"
date = "2026-12-25T21:02:00+08:00"
draft = false
description = "从应用释放请求开始，梳理 BswM 的下电准备、NvM 写入等待，以及 EcuM 进入和退出低功耗的执行序列。"
tags = ["EcuM", "低功耗", "NvM"]
categories = ["ECU 状态管理"]
topic = "sleep"
icon = "power"
eyebrow = "03 / SLEEP & SHUTDOWN"
shortTitle = "理解休眠与下电"
pathHint = "NvM 等待、Halt / Poll 与回退"
guide = true
modules = ["ecum"]
collection = "ecum"
directions = ["autosar"]
chapter = "advanced"
lab = "ecum"
weight = 30
sourceNote = "专题导读，整理自个人 EcuM 状态管理学习文档第 5、6、7 节。以下列出的睡眠模式、掩码与空桩行为均是该工程的配置事实。"
+++

## 应用只表达意愿，不直接完成休眠

应用选择 SLEEP / Halt，并不意味着 MCU 立刻进入 Halt。原始工程笔记中的请求可以概括为：

```text
请求两路 CAN 关闭通信
选择 ShutdownTarget = SLEEP，模式 = Halt
释放全部 RUN 请求
释放全部 POST_RUN 请求
```

BswM 之后仍要沿着 RUN → POST_RUN → PREP_SHUTDOWN → WAIT_FOR_NVM 逐步评估条件。

## 为什么需要 WAIT_FOR_NVM？

进入 WAIT_FOR_NVM 之前，BswM 调用 `NvM_WriteAll()` 并启动等待定时器，把需要持久化的数据留出写入机会。

| 等待期间发生的情况 | 行为 |
| --- | --- |
| NvM 完成或定时器超时，且没有 validated 唤醒 / ComM 请求 | 调用 `EcuM_GoToSelectedShutdownTarget()` |
| 出现 validated 唤醒或 ComM pending | `NvM_CancelWriteAll()`，进入 WAKEUP，重新仲裁 |

笔记中的 WriteAll 和 CancelWriteAll 定时器均配置为 **6000 个周期**，不是直接意义上的 6000 ms。

> 等待超时是这个工程规则中的退出条件，不代表 NvM 写入一定成功。分析数据保存问题时，要同时查看 NvM 的结果与工程异常处理策略。

## EcuM_EnterSleep 做了什么？

以 Flex 编译路径为线索，核心步骤可以简化为：

```text
检查睡眠目标
  → 禁用遗留唤醒源，使能本次模式的唤醒源
  → 获取 ECUM_SLEEP_RESOURCE，锁调度
  → 关闭中断并检查是否已有唤醒事件
  → Halt 或 Poll 低功耗等待
  → 唤醒后恢复 MCU 正常模式
  → 按唤醒位表进入 RUN 或 WAKEUP_VALIDATION
  → DriverRestartList
  → 释放调度资源
```

需要特别注意：如果入睡前已经存在唤醒事件，执行链可以跳过真正的低功耗等待，直接转向恢复逻辑。这不是「休眠失效」，而是避免丢失唤醒的必要处理。

## Halt 与 Poll 的配置差别

| 项目 | Polling 模式 | Halt 模式 |
| --- | --- | --- |
| Polling 标志 | TRUE | FALSE |
| MCU 模式 | POLLING | HALT |
| 配置唤醒源掩码 | 224：CAN00、CAN01、KL15 | 128：KL15 |
| 主要等待方式 | 循环执行睡眠活动和 polling 源检查 | 停在低功耗调用中，依赖硬件唤醒路径恢复 |

当前笔记中的应用选择 Halt，因此「CAN00 配置了唤醒源」不能自动推出「当前 Halt 模式下 CAN00 能把 MCU 唤醒」。要看**当前睡眠模式的源掩码**，以及真实硬件和 callout 实现。

## 唤醒恢复后，两个状态机仍要重新衔接

`EcuM_EnterSleep()` 返回时，EcuM 内部可能已经是 RUN 或 WAKEUP_VALIDATION，但 BswM 的 ESH 仍停留在 WAIT_FOR_NVM。

- 有有效唤醒或 ComM pending：BswM 进入 WAKEUP，再回 RUN。
- 所有唤醒均失效，且无通信请求：再次走关断目标，重新进入睡眠。

因此，「被干扰唤醒后又睡回去」可能正是预期路径。

## OFF / RESET 不是 SLEEP 的别名

当选择 OFF / RESET 时，执行的是 `EcuM_GoDown()`，经过 BswM / SchM 去初始化、ShutdownOS、`EcuM_Shutdown()`，最终进入硬件复位或关电 callout。

原始笔记明确指出 `EcuM_AL_Reset` 和 `EcuM_AL_SwitchOff` 是空桩。**更改配置到 OFF / RESET 之前必须补实现，不能把教学工程当作可直接上车的电源管理方案。**

## 对照阅读

- [完整笔记：NvM 等待规则](../ecum-handbook/#prepare-shutdown)
- [完整笔记：睡眠完整调用链与标准时序图](../ecum-handbook/#ecu-sleep)
- [下一篇：唤醒源为什么进入 pending，又为什么 expired？](../ecum-wakeup/)
