+++
title = "BswM 模式管理：规则仲裁、动作列表与 ESH 完整手册"
date = "2026-12-26T09:00:00+08:00"
draft = false
description = "以规则、表达式与动作列表为线索，读懂数据驱动的模式管理。"
tags = ["BswM", "模式仲裁", "AUTOSAR"]
categories = ["BswM 模式管理"]
modules = ["bswm"]
collection = "bswm"
directions = ["autosar"]
chapter = "reference"
lab = "bswm"
topic = "reference"
icon = "layers"
eyebrow = "BSWM / COMPLETE HANDBOOK"
shortTitle = "BswM 完整手册"
weight = 70
sourceNote = "根据个人学习文档整理，保留原文结构、工程配置、代码位置与 6 张配图。本次未重新核验工程源码；文中的标准概括与工程结论请结合原始规范、编译路径和配置复核。"
editorialNote = "示例 ESH 规则与加速定时器仅用于理解仲裁。原图将 SWC 请求简化为立即事件；实际 RTE 请求端口更新与 Generic 立即映射需按工程配置区分。"
+++

> [阅读模块导读](/posts/bswm-arbitration/) · [打开配套动态演示](/lab/bswm/)

> 结合工程代码与 AUTOSAR 标准文档整理，供学习使用。与《EcuM状态管理学习文档》配套阅读。
>
> - **工程**：`S32K144_Start_new_IAR`
>   （Vector MICROSAR BswM，DaVinci Configurator 5.18.37 生成，IAR 编译，单核 S32K14x）
> - **标准**：`AUTOSAR_SWS_BSWModeManager.pdf`
>   （AUTOSAR CP Release 4.4.0，共 147 页；截图页码为 PDF 页码）
> - `文件:行号` 相对工程根目录。

---

## 0. 先建立心智模型：BswM 的"状态机"不是写死的 switch {#overview}

读 EcuM 时你见过 `EcuM_Statemachine()` 那种硬编码 switch。**BswM 没有这样的 switch**。标准 §7 把 BswM 定义为一个**数据驱动的仲裁引擎**：

```
模式请求(Mode Request) ──▶ 模式仲裁(Mode Arbitration, 规则+逻辑表达式)
        ──▶ 模式控制(Mode Control, 动作列表) ──▶ 各 BSW/SWC 的模式切换与动作
```

- **规则（Rule）**= 一个逻辑表达式（Mode Condition 的 AND/OR/NOT 组合）+ TRUE 动作列表 + FALSE 动作列表；
- **状态**保存在"各模块当前模式/状态值"的变量里（如 `BswM_EcuMModeState`、`BswM_ComMChannelState`、以及生成代码里自定义的 `BswM_ESH_State`）；
- **状态跳转** = 某条规则表达式由 FALSE 变 TRUE（或反之）时执行对应动作列表，动作列表里改状态变量、调 BSW API、切 RTE 模式。

所以"本工程 BswM 状态机"= **DaVinci 生成的 ESH/CC 规则集**（`Appl\GenData\BswM_Lcfg.c`）+ **Vector 仲裁引擎**（`BSW\BswM\BswM.c`）。EcuM 文档第 10 节那张 ESH 跳转总图，就是这套引擎跑出来的结果。

标准 Figure 1 给出规则的伪代码表示（§7.1.2，p26）：

![Figure 1 规则伪代码（PDF p26）](images/p026_fig1_规则伪代码.png)

Figure 2 给出动作列表示例（§7.2，p31）：

![Figure 2 动作列表示例（PDF p31）](images/p031_fig2_动作列表示例.png)

---

## 1. 标准视角：仲裁、控制、处理周期 {#processing}

### 1.1 模式处理周期（Figure 3，§7.2.1，p32）

![Figure 3 Mode Processing Cycle（PDF p32）](images/p032_fig3_模式处理周期.png)

读图要点：请求先被**接收/缓存**（立即或延迟），然后**仲裁**（评估规则表达式），最后**执行**动作列表。标准 §9 用两张时序图区分两种操作方式：

![9.1 Deferred operation（PDF p72）](images/p072_seq1_延迟操作.png)

![9.2 Immediate operation（PDF p73）](images/p073_seq2_立即操作.png)

- **Deferred（延迟）**：回调只更新状态变量，规则在 `BswM_MainFunction` 周期里统一评估；
- **Immediate（立即）**：回调更新状态变量后**当场**评估关联规则并执行动作列表（不等主函数）。

### 1.2 端口架构（Figure 4/5，§7.6，p41）

![Figure 4 端口连接（PDF p41）](images/p041_fig4_端口连接.png)

BswM 对外有三类端口：**Mode Request Port**（接收请求，如 SWC 的 RunRequest）、**Mode Switch Port**（发出模式切换，如 RTE 的 ESH_Mode）、**Notification**（接收 BSW 状态通知，如 `BswM_EcuM_CurrentState`）。Figure 5 进一步说明 SW-C 型 Application Mode Manager 的接法（同页）。

---

## 2. 工程配置事实 {#configuration}

| 配置项 | 值 | 出处 |
|---|---|---|
| 规则/动作表 | 函数指针表驱动（`BSWM_FUNCTION_BASED`，见引擎 `BswM_GetFctPtrOfRules` 调用） | `BswM.c:521,1074,1129` |
| 动作列表队列 | `BSWM_ACTIONLISTQUEUE=STD_ON`；优先级队列 `BSWM_ACTIONLISTPRIORITYQUEUE=STD_OFF`（按索引顺序执行） | `Appl\GenData\BswM_Cfg.h:216,215` |
| 延迟规则 | `BSWM_DEFERREDRULES=STD_ON` | `BswM_Cfg.h:266` |
| 立即用户 | `BSWM_IMMEDIATEUSER=STD_ON` | `BswM_Cfg.h:325` |
| **立即处理的请求源** | CanSM 通道状态、Dcm 通信模式、Generic（SWC 的 BswM_RequestMode，含 ESH Run/PostRun 请求） | `BswM_Cfg.h:224,262,321`（`IMMEDIATEUSERUSEDOF...=STD_ON`） |
| **延迟处理的请求源** | ComM 通道模式、EcuM CurrentState、EcuM CurrentWakeup、EcuM RUN 请求、NvM 等 | `BswM_Cfg.h:232,271,287`（`=STD_OFF`） |
| 定时器 | SelfRunRequestTimer=10、NvM_WriteAllTimer=6000、NvM_CancelWriteAllTimer=6000 | `BswM_Lcfg.c:1278,1340,1260` |
| 多分区 | 单分区（`BSWM_MULTIPARTITION` 关） | `BswM.c` 条件编译 |

> 学习提示：**"谁立即、谁延迟"是配置出来的**，不是代码写死的。调试"为什么状态慢了一拍"时先查这张映射表：EcuM/ComM 通知是延迟的，最多慢一个主函数周期；CanSM/Dcm/SWC 请求是立即的。

---

## 3. 引擎执行链路（BSW\BswM\BswM.c） {#engine}

### 3.1 初始化 `BswM_Init`（:1200） {#engine-init}

```
BswM_Init                                   BswM.c:1200
 ├─ 队列信号量置 LOCKED（初始化期间请求只排队不执行）   :1251
 ├─ ActionListQueue 全部置 IDLE                        :1262-1270
 ├─ RuleStates[i] = 配置初值 BswM_GetInitOfRules(i)     :1283
 ├─ 各状态变量置初值：CanSM/ComM/Dcm/EcuMMode/
 │   EcuMRunRequest/EcuMWakeup/定时器…                  :1288-1379+
 └─ 解锁信号量 → 之后 MainFunction 开始仲裁
```

调用点：`EcuM_StartupTwo`（`EcuM.c:4379`）。**规则初值决定第一拍仲裁结果**——例如 ESH_State 初值 INIT，使 `R_ESH_InitToWakeup` 首拍即真。

### 3.2 请求入口：以 `BswM_EcuM_CurrentState` 为例（:3049） {#engine-input}

```
EcuM_SetModuleState(...) → BswM_EcuM_CurrentState(CurrentState)
 ├─ DET 检查（已初始化、状态值合法）                    :3058-3099
 ├─ BswM_SetEcuMModeState(CurrentState)   /* 只存值 */  :3104
 └─ 若该映射配置了 ImmediateUser → BSWM_CALL_IMMEDIATE(...)
    本工程 EcuMMode 映射 ImmediateUserUsed=OFF → 不立即仲裁，等主函数
```

对比 `BswM_CanSM_CurrentState`（:2310）：同样存值，但 CanSM 映射 ImmediateUserUsed=ON → 走 `BswM_ImmediateModeRequest` 当场仲裁。

`BswM_EcuM_CurrentWakeup`（:3141）按**位掩码**匹配多个映射条目（:3175），逐条存值——这就是 EcuM 文档里"唤醒位表→BswM"的落地处。

### 3.3 立即路径 `BswM_ImmediateModeRequest`（:585） {#engine-immediate}

```
BswM_ImmediateModeRequest(start,end)                 :585
 ├─ 临界区 + 信号量：若已 LOCKED（主函数正在跑）只排队   :600-606
 ├─ 对每个 immediateUser：
 │   IDLE→QUEUED；PROCESSED→PENDING；已 QUEUED→DET 报错 :618-635
 ├─ 若本次拿到信号量(原 UNLOCKED)：
 │   BswM_ProcessQueuedRequests()  /* 当场仲裁+执行 */  :643
 │   解锁信号量; BswM_ExecuteIpduGroupControl()        :645-647
```

`BswM_ProcessQueuedRequests`（:492）：循环取 QUEUED 请求 → 对其关联规则逐条 `BswM_ArbitrateRule`（:523）→ 命中动作列表入队 PENDING（:528）→ `BswM_ExecuteActionLists(PENDING)`（:550）→ 直到没有新动作产生（**嵌套规则**就是靠这个 while 循环展开的，如 ESH 的 `PostRunNested`）。

### 3.4 仲裁核心 `BswM_ArbitrateRule`（:365） {#engine-arbitration}

```
BswM_ArbitrateRule(ruleId)                           :365
 ├─ 规则被 RuleControl 停用 → 跳过                     :373-375
 ├─ 调表达式函数 BswM_GetExpressions(idx)()            :378
 │   !=0 → state=TRUE,  actionList=TrueIdx            :381-383
 │   ==0 → state=FALSE, actionList=FalseIdx           :387-390
 ├─ 边沿触发：结果与上次 RuleStates 相同 且 动作列表非
 │   Conditional → 不执行（actionList=NO_ACTIONLIST）  :394-402
 └─ 记录新 RuleStates                                  :404
```

**两个关键语义**：
1. **边沿触发**：规则结果不变就不重复执行动作列表（防止每周期重复调 API）；
2. **Conditional 动作列表**（`BSWM_CONDITIONALOFACTIONLISTS`）：配置为 conditional 的列表**每周期结果真都执行**，用于需要持续刷新的动作（本工程 CC 规则里的 IPduGroup 控制即属此类语义，见 §5）。

### 3.5 动作执行 `BswM_ExecuteActionLists`（:1017） {#engine-actions}

```
for 每个 ActionListQueue[i]==executionLevel:          :1028-1032
 ├─ 置 BLOCKED（防重入）                               :1035
 ├─ 出临界区 → 调生成函数 BswM_GetFctPtrOfActionLists(i)()  :1036-1038
 └─ 回临界区 → 置 IDLE                                 :1042-1043
```

执行期间**离开临界区**，允许高优先级中断/任务抢占；动作函数内部若再调 BswM 回调（如 `ComM_CommunicationAllowed` 触发 ComM 通知），新请求会排队等下一轮 while 循环——这就是嵌套仲裁的并发安全设计。

### 3.6 周期路径 `BswM_MainFunction`（:4275） {#engine-main}

```
BswM_MainFunction                                    :4275
 ├─ 拿信号量；若原 UNLOCKED → ProcessQueuedRequests()  :4294-4297  (补处理立即请求)
 ├─ BswM_SwcModeRequestUpdateFct()  /* 读 RTE 请求端口 */ :4301
 ├─ BswM_DecreaseTimer()          /* 全部定时器减1 */   :4308
 ├─ BswM_ExecuteDeferredRules()   /* 延迟规则仲裁+执行 */ :4313
 ├─ 再 ProcessQueuedRequests() + 解锁                  :4322-4325
 ├─ BswM_ModeNotificationFct()    /* RTE 模式切换通知 */ :4328
 └─ BswM_ExecuteIpduGroupControl()/* Com IPduGroup 开关 */ :4332
```

调度点：`Appl\GenData\Rte_SystemApplication_OsCore0.c:456`（周期任务）。**顺序记忆点**：先补立即请求 → 读 SWC 请求 → 减定时器 → 仲裁延迟规则 → 通知 RTE → 刷 IPduGroup。EcuM 文档第 9 节提到"BswM 先评估、EcuM 后推进验证"，指的就是 :456 与 :498 两个调度槽的先后。

---

## 4. 生成数据结构（Appl\GenData\BswM_Lcfg.c / BswM_Cfg.h） {#tables}

DaVinci 把配置编译成几张函数指针/索引表：

| 表 | 内容 | 示例 |
|---|---|---|
| Rules | 每条规则：表达式函数指针、True/False 动作列表索引、初值 | `R_ESH_RunToPostRun` |
| Expressions | 逻辑表达式函数（读状态变量做比较/与或） | `BswM_Expression_R_ESH_RunToPostRun` |
| ActionLists | 动作列表函数（顺序调 API/改状态/嵌套仲裁） | `AL_RunToPostRun`（:1217） |
| ImmediateUser→RulesInd | 立即请求源到规则索引区间 | CanSM/Dcm/Generic |
| DeferredRules | 延迟规则索引区间 | ESH/CC 大部分规则 |
| TimerState/TimerValue | 定时器当前值与重载值 | SelfRun/NvM 双定时器 |
| 状态变量 | EcuMModeState、EcuMWakeupState[]、ComMChannelState[]、CanSMChannelState[]、DcmComState[]、ESH_State 等 | 规则表达式的"输入" |

**读代码方法**：拿到一个现象（如"为什么不进 POST_RUN"）→ 在 Lcfg 找对应规则表达式函数 → 看它读哪些状态变量 → 回溯这些变量由哪个回调/动作写入。整条因果链就清楚了。

---

## 5. 本工程规则集详解（状态机的"本体"） {#rules}

### 5.1 ESH（ECU State Handling）规则链 {#esh}

状态变量 `BswM_ESH_State`：INIT / WAKEUP / RUN / POST_RUN / PREP_SHUTDOWN / WAIT_FOR_NVM（+SLEEP/OFF 由 EcuM 执行序列体现）。规则与动作（行号为 `BswM_Lcfg.c`）：

| 规则 | 行 | 条件摘要 | 动作列表 | 效果 |
|---|---|---|---|---|
| R_ESH_InitToWakeup | 1621 | ESH==INIT | AL_InitToWakeup :1288 | →WAKEUP，RTE 模式 WAKEUP |
| R_ESH_WakeupToRun | 1605 | validated!=0 或 ComM pending；NvM 就绪/超时 | AL_WakeupToRun :1273 | ComM allowed TRUE、SelfRunTimer=10 →RUN |
| R_ESH_WakeupToPrep | 1573 | pending==0 且 validated==0 且 ComM 无请求 | AL_WakeupToPrep :1246 | →PREP_SHUTDOWN |
| R_ESH_RunToPostRun | 1525 | 两通道 NO_COMM + RunReq 全 RELEASED + SelfRunTimer 到期 | AL_ExitRun :1201 → 嵌套 RunToPostRunNested :1541 → AL_RunToPostRun :1217 | ComM allowed FALSE、清 validated →POST_RUN |
| R_ESH_PostRun | 1673 | ESH==POST_RUN | AL_ExitPostRun :1322 → PostRunNested :1653 | 见下三分支 |
| └ PostRunToRun | — | RunReq 任一 REQUESTED / validated!=0 / ComM pending | AL_PostRunToRun :1308 | →RUN |
| └ PostRunToPrepCheck→Nested | 1299/1637 | PostRunReq 全 RELEASED | AL_PostRunToPrepShutdown | →PREP_SHUTDOWN |
| R_ESH_PrepToWait | 1689 | ESH==PREP_SHUTDOWN 且模式通知==SHUTDOWN | AL_PrepShutdownToWaitForNvM :1338 | NvM_WriteAll+6000 →WAIT_FOR_NVM |
| R_ESH_WaitToShutdown | 1557 | (NvM 完成或超时) 且 validated==0 且 ComM 无请求 | AL_WaitForNvMToShutdown :1233 | EcuM_GoToSelectedShutdownTarget |
| R_ESH_WaitToWakeup | 1589 | validated!=0 或 ComM pending | AL_WaitForNvMWakeup :1257 | NvM_CancelWriteAll →WAKEUP |

完整跳转图见《EcuM状态管理学习文档》第 10 节；此处强调**引擎语义**：每条规则都是"边沿触发+嵌套展开"，例如 `AL_ExitRun` 执行中调用 `ESH_ComM_CheckPendingRequests()` 更新 ComM 汇总值，随即在同一轮 while 循环里仲裁 `RunToPostRunNested`——**一个主函数周期内可以连跳多级状态**。

### 5.2 CC（Communication Control）规则链 {#cc}

按 CanSM 通道状态 + Dcm 通信控制请求，开关 Com 的 IPduGroup（Rx/Tx/DM）。规则位于 `BswM_Lcfg.c:1441-1784`，动作最终落到 `BswM_ExecuteIpduGroupControl`（主函数 :4332 统一刷新）。与 ESH 解耦：ESH 管"ECU 睡不睡"，CC 管"通信开不开"。

### 5.3 定时器语义

`BswM_UpdateTimer` 写重载值并启动；`BswM_DecreaseTimer`（主函数 :4308）每周期减 1；表达式里用 `BswM_GetTimerState==BSWM_TIMER_EXPIRED` 判断。SelfRunRequestTimer=10 的作用：进入 RUN 后**自保持 10 个周期**，避免刚进 RUN 就因请求尚未刷新而掉到 POST_RUN（去抖）。

---

## 6. 与 EcuM / ComM / SWC 的闭环 {#integration}

```
CtLedTask(SWC) ─RTE写 RunRequest/PostRunRequest─▶ BswM_SwcModeRequestUpdateFct(周期读)
CtLedTask ─Rte_Call SelectShutdownTarget─▶ EcuM（存 target）
EcuM ─BswM_EcuM_CurrentState/CurrentWakeup(延迟)─▶ BswM 状态变量
CanSM ─BswM_CanSM_CurrentState(立即)─▶ BswM 立即仲裁 CC 规则
ComM ─BswM_ComM_CurrentMode(延迟)─▶ BswM 状态变量
BswM 动作 ─ComM_CommunicationAllowed / NvM_WriteAll / EcuM_GoToSelectedShutdownTarget─▶ 执行
BswM ─RTE ModeSwitch(ESH_Mode)─▶ SWC 模式通知（BswM_ModeNotificationFct）
```

应用层触发点回顾：`CtLedTask.c:580 EcuSleepRequestHandle()` 请求 NO_COMM + 选 SLEEP/Halt + 释放 Run/PostRun 请求 → ESH 规则逐状态推进 → `EcuM_EnterSleep`。

---

## 7. 学习要点 {#checklist}

1. **BswM = 引擎 + 数据**。引擎（BswM.c）全项目通用；状态机形状完全由生成表（BswM_Lcfg.c）决定。改状态机=改配置重新生成，不是改引擎。
2. **立即 vs 延迟**看 `IMMEDIATEUSERUSEDOFxxxMAPPING` 开关；延迟源最多慢一拍。
3. **边沿触发 + Conditional 例外**：解释"为什么动作只执行一次"和"为什么 IPduGroup 每周期都刷"。
4. **嵌套规则靠 while 循环**：一个周期连跳多级；动作执行期间出临界区，注意重入与排队语义（`BSWM_E_ALREADY_QUEUED`）。
5. **规则初值**（`BswM_GetInitOfRules`）决定启动首拍走向，调试启动问题先看它。
6. 与 EcuM Flex 的分工：EcuM 执行序列+唤醒位表，BswM 仲裁状态，SWC 表达意愿——三层不要混读。

---

## 附录 A：标准截图索引 {#reference}

| 图 | 页 | 文件 |
|---|---|---|
| Fig 1 规则伪代码 | 26 | images/p026_fig1_规则伪代码.png |
| Fig 2 动作列表示例 | 31 | images/p031_fig2_动作列表示例.png |
| Fig 3 模式处理周期 | 32 | images/p032_fig3_模式处理周期.png |
| Fig 4 端口连接 | 41 | images/p041_fig4_端口连接.png |
| 9.1 延迟操作时序 | 72 | images/p072_seq1_延迟操作.png |
| 9.2 立即操作时序 | 73 | images/p073_seq2_立即操作.png |

（完）


## 配套阅读 {#related}

- [EcuM · ECU 生命周期](/posts/ecum-handbook/)
- [BswM · 模式仲裁](/posts/bswm-handbook/)
- [NM · 网络管理](/posts/nm-handbook/)
- [ComM / CanSM · 通信链路](/posts/comm-cansm-handbook/)
