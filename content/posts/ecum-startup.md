+++
title = "从上电到 RUN：沿着 EcuM 启动链路读代码"
date = "2026-12-25T21:03:00+08:00"
draft = false
description = "以 EcuM_Init 和 EcuM_StartupTwo 为入口，追踪 OS 前后初始化，以及 BswM 从 WAKEUP 进入 RUN 的实际条件。"
tags = ["EcuM", "启动流程", "BswM"]
categories = ["ECU 状态管理"]
topic = "startup"
icon = "code"
eyebrow = "02 / STARTUP & RUN"
shortTitle = "追踪启动与运行"
pathHint = "从 EcuM_Init 到 BswM RUN"
guide = true
modules = ["ecum"]
collection = "ecum"
directions = ["autosar"]
chapter = "practice"
lab = "ecum"
weight = 20
sourceNote = "专题导读，整理自个人 EcuM 状态管理学习文档第 3、4、9 节。初始化顺序和计数值来自该笔记，不代表所有 AUTOSAR 工程的通用配置。"
+++

## 两个入口，分清 OS 前后

启动过程可以先记住两个关键入口：

- **`EcuM_Init()`**：完成 StartPreOS，包括最小 BSW、MCAL 初始化和 OS 启动。
- **`EcuM_StartupTwo()`**：由 OS 启动后的初始化任务调用，完成 SchM / BswM 初始化，并上报启动期缓存的唤醒信息。

笔记中的调用顺序可简化为：

```text
main()
  ├─ Os_InitMemory()
  ├─ Os_Init()
  └─ EcuM_Init()
      ├─ DriverInitZero
      ├─ 清唤醒事件与验证超时表
      ├─ DriverInitOne
      ├─ 记录 RESET 为 validated 唤醒
      ├─ 设置默认 ShutdownTarget
      └─ StartOS()
          └─ Default_Init_Task
              ├─ EcuM_StartupTwo()
              │   ├─ SchM_Init()
              │   ├─ BswM_Init()
              │   └─ 向 BswM 上报缓存的 validated 唤醒
              └─ 使能中断并结束初始化任务
```

在这个 Flex 工程里，剩余 BSW 和 RTE 启动由 BswM 的 INIT 动作列表衔接。不要把 Fixed 路径的 DriverInitListTwo / Three 机械套进来。

## 为什么上电后能直接进入 RUN？

BswM 先从 INIT 进入 WAKEUP。接下来存在两种方向：

| 条件（简化） | 方向 |
| --- | --- |
| 存在 validated 唤醒或 ComM pending 请求，并满足 NvM 就绪 / 超时与模式通知条件 | WAKEUP → RUN |
| pending 与 validated 均为空，且 ComM 没有请求 | WAKEUP → PREP_SHUTDOWN |

正常上电时，笔记中的 `EcuM_Init()` 已把 RESET 源置为 validated，因此具备进入 RUN 的有效唤醒理由。

> EcuM 内部在 Flex 启动路径中记为 RUN，不等于 BswM 的 ESH 已完成 RUN 仲裁。分析时始终写清楚「谁的状态」。

## RUN 为什么不会立刻退出？

笔记中，RUN → POST_RUN 需要同时满足：

1. ESH 当前状态和模式通知都指向 RUN。
2. 两个 ComM 通道均处于 `COMM_NO_COMMUNICATION`。
3. 两路 RUN 请求都为 RELEASED。
4. 进入 RUN 时启动的自保持定时器到期。
5. 退出动作刷新 ComM pending 后，嵌套规则确认没有待处理请求。

其中自保持定时器的配置是 **10 个周期**。这里不能直接写成「10 ms」：要换算成时间，必须知道相应 MainFunction 的调度周期。

## POST_RUN 也不是单向终点

POST_RUN 是允许做收尾工作的阶段，而不是「已经不可撤销地下电」。

- 如果有新的 RUN 请求、validated 唤醒或 ComM pending，回到 RUN。
- 如果没有新的运行需求，且 POST_RUN 请求全部释放，进入 PREP_SHUTDOWN。
- 如果仍有 POST_RUN 请求，继续等待。

这也解释了一类常见现象：RUN 请求明明释放了，ECU 还是没有睡。问题可能在 POST_RUN 请求或通信条件，而不是 `EcuM_EnterSleep()`。

## 别忽略同一周期里的先后顺序

原始笔记记录的周期任务中，**BswM_MainFunction 先执行，EcuM_MainFunction 后执行**。

这意味着本周期 EcuM 推进唤醒验证后的结果，通常要到下一次 BswM 评估时才能参与仲裁。观察日志或打断点时，不能把这种调度带来的时间差误判成丢失事件。

## 对照阅读

- [完整笔记：启动图与逐行调用链](../ecum-handbook/#ecu-startup)
- [完整笔记：RUN / POST_RUN 条件](../ecum-handbook/#ecu-run)
- [接着阅读：NvM 等待与低功耗序列](../ecum-sleep/)
