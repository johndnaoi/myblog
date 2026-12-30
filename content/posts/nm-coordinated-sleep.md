+++
title = "释放请求后为什么还不睡？CanNm 协调与 LIGHT 的边界"
date = "2026-12-26T09:03:00+08:00"
draft = false
description = "从 CanNm 的三模式、五状态理解网络释放与超时，再回到工程：ComM LIGHT 定时器并不是总线 NM 协议。"
tags = ["NM", "CanNm", "LIGHT", "网络管理"]
categories = ["NM 网络管理"]
modules = ["nm"]
collection = "nm"
directions = ["cannm", "autosar"]
chapter = "basics"
lab = "nm"
topic = "network"
icon = "activity"
eyebrow = "NM / COORDINATED SLEEP"
shortTitle = "区分 CanNm 与 LIGHT"
pathHint = "网络释放与协调睡眠"
guide = true
weight = 80
sourceNote = "根据个人 NM 学习文档整理。原文工程没有运行 Nm/CanNm 协议栈；规范教学、动态模型与项目 LIGHT 实现需要分开理解。"
+++

## 最重要的工程边界

原始笔记给出的结论是：**该工程使用 ComM LIGHT，而非完整 Nm / CanNm 协议栈。**

证据包括 ComM 通道 NM 变体为 LIGHT、相关 FULL 与 NM 回调编译支持关闭，以及没有 CanNm 源码 / 配置参与工程。仅在目录中看到 Nm 文件或残留生成表，不能证明模块已经运行。

所以本文前半段讨论 CanNm 的学习模型，后半段再对照当前工程，不能把二者拼成同一条实际调用链。

## 三个模式与五个状态

```text
Network Mode
  ├─ Repeat Message
  ├─ Normal Operation
  └─ Ready Sleep
Prepare Bus-Sleep Mode
Bus-Sleep Mode
```

模式与状态的层级不同。最容易混淆的是 Ready Sleep：它还属于 Network Mode，并不等于 CAN 硬件已经关闭，更不等于 ECU 已经进入低功耗。

## NetworkRelease 只是本地不再请求

用教学模型理解一次释放过程：

1. 本地释放网络请求，从正常运行转向 Ready Sleep。
2. 停止主动维持网络的发送，并按配置继续处理网络活动。
3. 满足 NM-Timeout 条件后进入 Prepare Bus-Sleep。
4. 再经过 WaitBusSleep 等条件，进入 Bus-Sleep。

接收到 NM PDU、重新请求网络或 Repeat Message 请求等事件，可能重新影响状态和定时器。**具体边条件要以标准状态图和实际配置为准**，不能简单概括为「任意状态收帧都回某个固定状态」。

## 定时器分别回答什么？

| 参数 | 学习时关注的问题 |
| --- | --- |
| RepeatMessageTime | 进入网络后的 Repeat Message 阶段持续多久 |
| MsgCycleTime | 正常 NM PDU 发送节奏 |
| TimeoutTime | 如何通过超时判断网络活动条件 |
| WaitBusSleepTime | 进入 Bus-Sleep 前等待多久 |

原动态演示的数值是教学加速值；不能拿它来计算工程真实休眠延迟。

NM PDU 的节点标识、CBV 与用户数据布局也受配置影响。原文中的 Byte0 / Byte1 说明应当结合具体字段位置配置阅读，而不是当作所有 CanNm 项目的固定线格式。

## LIGHT 的 50 周期，不是多节点协调

原文工程在 ComM 释放请求后启动 `NmLightTimer`，配置值为 **50 个主函数周期**：

```text
释放 FULL 请求
  → ComM 进入 READY_SLEEP 相关路径
  → 启动 NmLightTimer
  → 周期递减
  → 到期后向 NO_COM 路径推进
```

这提供了一个本地保持窗口，但没有 CanNm PDU 发送、收帧重启超时和多节点协调的完整机制。即便表面现象都是「释放后等一会儿再睡」，也不是同一种网络行为。

此外，Bus-Sleep 模式通知只是分层协调的一部分；真正的控制器 / 收发器操作要继续追踪 CanSM，ECU 低功耗则还要看 BswM 与 EcuM。

## 从哪里继续读

- [完整手册：工程未启用 NM 的证据](../nm-handbook/#project-boundary)
- [完整手册：CanNm 标准状态图与配图](../nm-handbook/#states)
- [ComM 导读：请求、放行与 LIGHT 保持](../comm-request-chain/)
- [实验室：CanNm 教学演示](../../lab/?model=nm)
