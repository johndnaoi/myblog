+++
title = "ComM 请求已提交，为什么总线还没 FULL？"
date = "2026-12-26T09:02:00+08:00"
draft = false
description = "区分 ComM 的三种对外模式与五个内部状态，沿 CommunicationAllowed、迁移表和 CanSM 实际模式上报追踪一条通信请求。"
tags = ["ComM", "通信管理", "LIGHT"]
categories = ["ComM 与 CanSM"]
modules = ["comm"]
collection = "communication"
directions = ["can", "autosar"]
chapter = "basics"
lab = "comm-cansm"
topic = "communication"
icon = "code"
eyebrow = "COMM / REQUEST & INDICATION"
shortTitle = "追踪 ComM 通信请求"
pathHint = "请求仲裁、门禁与实际模式"
guide = true
weight = 100
sourceNote = "根据 ComM 与 CanSM 合并学习文档整理。通道数量、LIGHT 时长、编译开关和迁移实现仅适用于原笔记中的工程。"
+++

## 请求模式与实际模式是两条信息

```text
SWC / Dcm
  → ComM 汇总通信请求
  → CanSM_RequestComMode
  → 控制器 / 收发器子状态推进
  → ComM_BusSM_ModeIndication
  → 用户模式通知
```

向下的 Request 表示意愿，向上的 Indication 表示实际达成结果。二者之间可能存在正常的等待期，不能看到请求函数返回就宣布总线已经 FULL。

## 三模式，五状态

| 对外模式 | 内部状态 | 关键区别 |
| --- | --- | --- |
| NO_COMMUNICATION | NO_COM_NO_PENDING_REQUEST | 没有待处理请求 |
| NO_COMMUNICATION | NO_COM_REQUEST_PENDING | 已有请求，但尚未放行 |
| FULL_COMMUNICATION | FULL_COM_NETWORK_REQUESTED | 本地仍请求网络 |
| FULL_COMMUNICATION | FULL_COM_READY_SLEEP | 已释放本地请求，但仍处于 FULL 对外模式 |
| SILENT_COMMUNICATION | SILENT_COM | 静默相关状态 |

这是对状态的解释，不是说 SWC 可以通过一个接口直接请求任意内部状态；具体允许的请求值和使用方要按标准接口与工程配置检查。

## CommunicationAllowed 是门禁

笔记中的 PENDING 路径会检查 `ComM_ComAllowed`。即使已有 FULL 请求，如果没有允许通信，仍可能停在 `NO_COM_REQUEST_PENDING`。

因此调试顺序应当是：

1. 哪些用户 / Dcm 仍有请求？
2. 最高请求被仲裁成什么？
3. `CommunicationAllowed` 是否放行？
4. 状态机是否已向 BusSM 发出请求？
5. CanSM 是否完成了对应硬件序列？

## 两张表与一个推进循环

原文实现使用迁移表和迁移动作函数表，索引关联「请求目标」与「当前状态」：

```text
最高请求 + 当前状态
  → 查迁移表
  → 调对应迁移动作函数
  → 更新当前状态
  → 必要时继续推进
```

循环可能在一次调用中处理多步，也可能被门禁、定时器或下层状态阻塞。因此笔记里的「下一拍」更适合作为阅读示意，真实周期边界需要结合源码和调度验证。

## LIGHT 关闭路径的等待

原工程的 `NmLightDuration` 为 **50 个主函数周期**。释放请求后，ComM 并不立刻关闭硬件，而是经过 READY_SLEEP 相关保持与后续 SILENT / NO_COM 路径，再交给 CanSM 执行。

此外，`MinFullComModeTimer` 与 `NmLightTimer` 的目的不同：前者关注最短 FULL 保持，后者用于 LIGHT 释放后的保持窗口。分析「还没关通信」时要分别观察。

## 与 BswM 的时序关系

笔记中，ComM 模式通知是 BswM 的延迟输入，而 CanSM 状态通知是立即映射。两边日志相差一轮处理不自动意味着错误，要先弄清通知源和规则更新时间。

- [完整手册：ComM 五状态、迁移函数与调度](../comm-cansm-handbook/#comm)
- [完整手册：开通信 / 关通信联动链](../comm-cansm-handbook/#integration)
- [CanSM 导读：硬件子状态与 BusOff 恢复](../cansm-busoff/)
- [实验室：ComM / CanSM 联动](../../lab/?model=comm-cansm)
