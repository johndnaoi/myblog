+++
title = "CanSM 如何把请求变成硬件状态：启停子态与 BusOff 恢复"
date = "2026-12-26T09:01:00+08:00"
draft = false
description = "沿 PRE_FULLCOM、PRE_NOCOM 和 BOR 理解硬件动作与确认，区分稳定态、过渡态，以及 L1 / L2 恢复的目的。"
tags = ["CanSM", "BusOff", "CAN"]
categories = ["ComM 与 CanSM"]
modules = ["cansm"]
collection = "communication"
directions = ["faults", "can", "autosar"]
chapter = "advanced"
lab = "comm-cansm"
topic = "communication"
icon = "activity"
eyebrow = "CANSM / BUS STATE & RECOVERY"
shortTitle = "理解 CanSM 与 BusOff"
pathHint = "硬件子态与 L1 / L2 恢复"
guide = true
weight = 110
sourceNote = "根据 ComM 与 CanSM 合并学习文档整理。本篇不直接操作硬件；子状态编码、硬件序列和恢复阈值需结合实际配置。"
+++

## CanSM 回答的是「怎么切过去」

ComM 决定需要什么通信模式，CanSM 负责把 CAN 控制器和收发器一步步切到目标状态，并把结果向上通知。

稳定态之间通常不是一条原子操作，而是若干硬件动作及其完成确认。看见 PRE_FULLCOM 或 PRE_NOCOM 时，应当继续追踪当前子态与等待条件。

## PRE_FULLCOM：先完成启动序列

笔记中的启动链可以概括为：

```text
请求 FULL
  → 收发器 NORMAL
  → 控制器 STOPPED
  → 控制器 STARTED
  → FULL 稳定态
  → 上报 ComM / BswM
```

卡在中间时，不要只重复发送 FULL 请求。要检查：

- 控制器与收发器映射是否正确。
- 下层模式设置是否成功、确认是否到达。
- MainFunction 是否调度，以及重试 / 超时配置。

## PRE_NOCOM：有序关闭，不是直接切电

原始笔记列出的关闭路径包含控制器停止、睡眠、收发器模式和唤醒标志处理。不同 PN 支持与配置会改变具体子态，不能把示意顺序外推成所有项目的固定清单。

这里要继续区分：

- **CanSM NOCOM**：总线通信层的状态。
- **CanNm Bus-Sleep**：网络管理层的状态。
- **EcuM SLEEP**：ECU 生命周期与低功耗执行。

三个名字都与「睡眠」有关，但对象和负责模块不同。

## BusOff：快恢复与慢恢复为什么要分级？

`CanSM_ControllerBusOff()` 是下层报告故障的入口。笔记描述了两级恢复：

| 级别 | 学习时关注的作用 |
| --- | --- |
| L1 | 用较短延时尝试恢复，处理暂态故障 |
| L2 | 连续失败达到配置条件后使用较长延时，减少反复冲击 |

恢复过程中可能存在控制器重启、发送离线与恢复检查阶段。**控制器重新启动不自动等于恢复判定已经全部完成**，应继续观察相关确认、计时与稳定态条件。

L1 / L2 的时长、计数阈值和成功判据以配置和标准为准，动态演示中的按钮与快进值不能当成标定参数。

## 恢复后，谁让应用报文真正恢复？

CanSM 向上存在两类重要反馈：

```text
ComM_BusSM_ModeIndication
  → 更新实际总线模式

BswM_CanSM_CurrentState
  → 参与 CC 规则
  → 控制 Com IPduGroup 等动作
```

如果控制器已工作但应用报文仍没发，要继续检查 BswM / Com 的通信控制层，而不只看 CanSM 一个状态变量。

## 对照阅读

- [完整手册：CanSM 稳定态与过渡子态](../comm-cansm-handbook/#cansm)
- [完整手册：BusOff 标准图与工程路径](../comm-cansm-handbook/#busoff)
- [BswM 导读：CC 规则与通知时序](../bswm-arbitration/)
- [实验室：通信启动与 BOR](../../lab/?model=comm-cansm)
