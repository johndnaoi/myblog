+++
title = "唤醒不等于有效：读懂三张位表与验证窗口"
date = "2026-12-25T21:01:00+08:00"
draft = false
description = "沿着 SetWakeupEvent、ValidateWakeupEvent 和 MainFunction，理解 pending、validated、expired，以及 CAN00 验证空桩带来的影响。"
tags = ["EcuM", "唤醒验证", "CAN"]
categories = ["ECU 状态管理"]
topic = "wakeup"
icon = "activity"
eyebrow = "04 / WAKEUP VALIDATION"
shortTitle = "掌握唤醒与验证"
pathHint = "三张位表与验证超时闭环"
guide = true
modules = ["ecum"]
collection = "ecum"
directions = ["autosar"]
chapter = "advanced"
lab = "ecum"
weight = 40
sourceNote = "专题导读，整理自个人 EcuM 状态管理学习文档第 8、13 节。CAN00 验证时间、唤醒源掩码和空桩结论仅适用于笔记中的工程。"
+++

## 检测到事件，只是验证的开始

一次中断、收发器状态变化或轮询结果，可以说明「可能发生了唤醒」。但系统还要回答另一个问题：这个唤醒是否足以恢复运行？

EcuM 使用以下位表维护不同状态：

| 位表 | 含义 |
| --- | --- |
| `EcuM_PendingWakeups` | 已上报，等待进一步确认 |
| `EcuM_ValidatedWakeups` | 已确认的有效唤醒 |
| `EcuM_ExpiredWakeups` | 验证窗口结束仍未确认 |
| `EcuM_EnabledWakeups` | 睡眠期间已使能的唤醒源，属于另一类记录 |

常说的「三张位表」指前三者。不要把 enabled 理解成「已经唤醒」。

## SetWakeupEvent 的两条分支

调用 `EcuM_SetWakeupEvent(src)` 后的行为取决于源的配置：

```text
ValidationTime > 0
  → PendingWakeups |= src
  → 向 BswM 上报 PENDING
  → 等待 MainFunction 推进验证

ValidationTime == 0
  → 直接 EcuM_ValidateWakeupEvent(src)
  → 进入 validated 路径
```

原始笔记中，只有 CAN00 配置了 **200 个 EcuM_MainFunction 周期**的验证窗口，其余源的 ValidationTime 为 0。

## 验证成功如何通知其他模块？

`EcuM_ValidateWakeupEvent(src)` 的关键动作是：

1. 把源加入 validated 位表。
2. 向 BswM 上报 VALIDATED。
3. 如果配置了 ComM 通道映射，且 ComM 已初始化，调用 `ComM_EcuM_WakeUpIndication(channel)`。
4. 清除对应 pending 位与验证计数。

因此 EcuM 与 BswM / ComM 之间不是靠「某个函数已经返回」来推断结果，而是靠位表和通知形成明确的数据流。

## 200 周期内，没有人确认会怎样？

周期验证逻辑会启动验证源、检查验证条件，并递减超时计数。窗口结束时，如果事件仍然 pending：

```text
ExpiredWakeups |= src
PendingWakeups &= ~src
BswM_EcuM_CurrentWakeup(src, EXPIRED)
EcuM_StopWakeupSources(src)
```

笔记中特别指出：`EcuM_CheckValidation`、`EcuM_StartWakeupSources`、`EcuM_StopWakeupSources` 是空桩。

**就笔记描述的 CAN00 验证路径而言，窗口内没有确认动作，会进入 expired。** 这说明配置一个 ValidationTime 并不会自动得到完整的总线唤醒验证能力，配置与驱动 / callout 必须配套。

## 三个容易混淆的条件

### 配置了唤醒源，不等于当前睡眠模式使能它

先确认睡眠模式的唤醒源掩码，再确认硬件和驱动路径。Halt 与 Polling 的掩码在该工程里并不相同。

### 源进入 pending，不等于 BswM 一定返回 RUN

具体跳转取决于 BswM 规则，还可能涉及 validated、ComM pending、NvM 等待和模式通知。

### 验证时间为 200，不等于 200 ms

原始笔记中的数值以 MainFunction 周期计。换算成物理时间前，必须确认任务调度周期以及计数实现。

## 一个可执行的排查清单

1. 驱动 / CanSM / callout 是否真的调用了事件上报入口？
2. 上报的源位是否与生成配置一致？
3. 该源当前是否被睡眠模式使能？
4. 事件进入 pending 还是直接 validated？
5. 周期验证函数是否被调度？验证 callout 是否有实现？
6. BswM 与 ComM 是否收到通知？BswM 下一周期是否重新评估？

## 对照阅读与演示

- [完整笔记：唤醒管理与 CAN 标准时序图](../ecum-handbook/#ecu-wakeup)
- [完整笔记：工程空桩清单](../ecum-handbook/#checklist)
- [交互实验室：观察事件、条件与状态跳转](../../lab/)
