+++
title = "BswM 不是另一个 switch：从请求到规则与动作列表"
date = "2026-12-26T09:04:00+08:00"
draft = false
description = "把 BswM 拆成请求输入、规则仲裁和动作执行，区分立即与延迟处理，以及边沿触发、Conditional 和嵌套规则。"
tags = ["BswM", "模式仲裁", "规则引擎"]
categories = ["BswM 模式管理"]
modules = ["bswm"]
collection = "bswm"
directions = ["autosar"]
chapter = "advanced"
lab = "bswm"
topic = "architecture"
icon = "layers"
eyebrow = "BSWM / RULE ENGINE"
shortTitle = "读懂 BswM 仲裁"
pathHint = "引擎、规则表与处理周期"
guide = true
weight = 60
sourceNote = "专题导读，整理自个人 BswM 学习文档。立即映射、定时器和调用位置均有工程上下文，不应视为所有项目的固定行为。"
+++

## 先找到状态机的「数据」

EcuM Fixed 常用内部 `switch` 描述状态，但原始笔记中的 BswM 是一套**仲裁引擎 + 生成数据**：

```text
请求 / 通知
  → 更新模式状态变量
  → 评估规则表达式
  → 选择 TRUE / FALSE 动作列表
  → 调用 BSW API、更新 ESH 状态、切换 RTE 模式
```

引擎在 `BswM.c`，具体规则、表达式和动作列表在生成的 `BswM_Lcfg.c` 中。要解释「为什么没进 POST_RUN」，比起从引擎第一行读起，更有效的是先找 `R_ESH_RunToPostRun` 及其输入。

## 立即与延迟：别把入口混为一谈

| 路径 | 更新后何时仲裁 | 笔记中的例子 |
| --- | --- | --- |
| Immediate | 映射和引擎状态允许时，在回调路径处理；忙时可能排队 | CanSM、Dcm、Generic 请求映射 |
| Deferred | 缓存输入，等待主函数处理 | EcuM 状态 / 唤醒、ComM 通道模式、NvM |

原文也记录了 `BswM_MainFunction` 通过 `BswM_SwcModeRequestUpdateFct()` 周期读取 RTE 请求端口。**「SWC 发出的请求」不自动等于「立即处理」**：必须区分 Generic `BswM_RequestMode` 映射与被周期读取的 RTE 端口，查看真实接线和生成配置。

动态演示为方便对比，把 SWC 按钮简化为立即事件；请不要据此推断工程中每一个 SWC 写端口都能立刻触发仲裁。

## 规则成立，为什么动作不一定重复执行？

笔记中的仲裁核心先计算布尔结果，再与保存的规则状态比较：

- **边沿型动作列表**：结果与上次相同时，不重复执行。
- **Conditional 动作列表**：根据配置，可在相同结果下继续执行对应列表。

这说明「表达式一直为真」与「API 每周期被调用」不是同一件事。排查动作次数时，要同时看规则初值、真假列表、执行类型和调度路径。

## 一次主函数不一定只跳一个状态

动作列表还可能触发嵌套规则。例如退出 RUN 时，先刷新 ComM pending 汇总，再评估嵌套规则，最后决定进入 POST_RUN 还是继续保持。

```text
规则命中
  → 动作列表入队
  → 执行动作
  → 更新输入 / 嵌套仲裁
  → 处理新产生的队列项
```

因此日志里同一轮处理出现多级变化，不一定是重复调度；反过来，「立即」也不意味着没有队列、锁或临界区约束。

## ESH 与 CC：分别回答两个问题

| 规则集 | 关心的问题 | 常见输入 / 动作 |
| --- | --- | --- |
| ESH | ECU 是否继续运行、何时收尾、何时交给 EcuM | RUN 请求、唤醒、NvM、ComM pending |
| CC | 通信数据通道如何开启或关闭 | CanSM 状态、Dcm 通信控制、IPduGroup |

CanSM 进入 FULL，不代表应用 PDU 组一定已经全部开启；还要检查 BswM CC 规则及后续动作。

## 从现象回到证据

1. 找到对应规则表达式及规则初值。
2. 列出表达式读取的输入变量。
3. 追踪每个变量由哪个回调或端口更新。
4. 检查立即 / 延迟映射与主函数周期。
5. 检查动作执行类型、嵌套规则和队列状态。

- [完整手册：引擎调用链与规则表](../bswm-handbook/#engine)
- [配套 EcuM：Flex 中的三层分工](../ecum-architecture/)
- [实验室：BswM 立即与延迟仲裁](../../lab/?model=bswm)
