+++
title = "ComM 与 CanSM：通信请求、硬件切换与 BusOff 联动手册"
date = "2026-12-26T09:00:00+08:00"
draft = false
description = "一条请求链，两级状态机：从通信意愿到硬件启停与 BusOff 恢复。"
tags = ["ComM", "CanSM", "通信管理", "BusOff"]
categories = ["ComM 与 CanSM"]
modules = ["comm", "cansm"]
collection = "communication"
directions = ["can", "autosar"]
chapter = "reference"
lab = "comm-cansm"
topic = "reference"
icon = "code"
eyebrow = "COMM / CANSM / COMPLETE HANDBOOK"
shortTitle = "ComM / CanSM 完整手册"
weight = 120
sourceNote = "根据个人学习文档整理，保留原文结构、工程配置、代码位置与 26 张配图。本次未重新核验工程源码；文中的标准概括与工程结论请结合原始规范、编译路径和配置复核。"
editorialNote = "联动教学模型，硬件确认与定时器均已简化，不是逐周期工程仿真。演示中的 SILENT 按钮用于教学，不表示真实工程允许 SWC 直接请求任意模式；接口约束以规范与配置为准。"
+++

> [阅读模块导读](/posts/comm-request-chain/) · [打开配套动态演示](/lab/comm-cansm/)

> 结合工程代码与 AUTOSAR 标准文档整理，供学习使用。与《EcuM》《BswM》《NM》三份学习文档配套阅读。
> ComM 与 CanSM 是上下游关系，本文合并讲解，配套一张联动动态图。
>
> - **工程**：`S32K144_Start_new_IAR`
>   （Vector MICROSAR ComM / CanSM，DaVinci Configurator 5.18.37 生成，IAR 编译，单核 S32K14x）
> - **标准**：
>   `AUTOSAR_SWS_COMManager.pdf`（134 页）
>   `AUTOSAR_SWS_CANStateManager.pdf`（148 页）
> - **动态图**：同目录 [ComM与CanSM动态状态图.html](/lab/comm-cansm/)
> - `文件:行号` 相对工程根目录；截图页码为 PDF 页码。

---

## 0. 先建立心智模型：一条请求链，两级状态机 {#overview}

```
SWC / Dcm ──ComM_RequestComMode──▶ ComM（通道状态机：谁要通信、要哪种通信）
                                      │ ComM_RequestBusSMMode → CanSM_RequestComMode
                                      ▼
                                  CanSM（总线状态机：怎么把 CAN 硬件切到那个模式）
                                      │ CanIf/CanTrcv 操作控制器与收发器
                                      ▼
                                  Can 控制器 / 收发器（真正上总线）
                                      │ 完成后逐级上报
              ComM_BusSM_ModeIndication ◀── CanSM（实际达成的模式）
              BswM_CanSM_CurrentState   ◀── CanSM（总线状态，供 BswM 规则）
              RTE 模式通知 ──▶ SWC
```

**一句话分工**：ComM 决定 **"要不要通信、要 FULL 还是 SILENT 还是 NO"**（面向用户与整车）；CanSM 决定 **"CAN 控制器和收发器怎么一步步切过去、总线出错了怎么恢复"**（面向硬件）。两者都是状态机，但抽象层次不同。

标准上下文图（ComM SWS Figure 1，p17）与 CanSM 分层图（Figure 1-1，p8）：

![ComM Figure 1 上下文（PDF p17）](images/p017_comm_fig1_上下文.png)

![CanSM Figure 1-1 分层架构（PDF p8）](images/p008_cansm_fig1_1_分层架构.png)

![CanSM Figure 5-1 模块依赖（PDF p14）](images/p014_cansm_fig5_1_模块依赖.png)

---

## 1. ComM 通道状态机（标准 §7.2） {#comm}

### 1.1 五个内部状态 {#comm-states}

工程定义（`BSW\ComM\ComM_Types.h:55-60`）：

| 值 | 状态宏 | 归属对外模式 | 含义 |
|---|---|---|---|
| 0 | `COMM_NO_COM_NO_PENDING_REQUEST` | NO_COMMUNICATION | 不通信，也没有待处理请求（真正的"睡" ） |
| 1 | `COMM_NO_COM_REQUEST_PENDING` | NO_COMMUNICATION | 不通信，但已有请求在排队（等 CommunicationAllowed 放行） |
| 2 | `COMM_FULL_COM_NETWORK_REQUESTED` | FULL_COMMUNICATION | 全通信，且**本节点主动请求网络**（发 NM 报文/保持总线清醒） |
| 3 | `COMM_FULL_COM_READY_SLEEP` | FULL_COMMUNICATION | 全通信，但**已释放网络**，只等别人也释放后一起睡 |
| 4 | `COMM_SILENT_COM` | SILENT_COMMUNICATION | 静默：只收不发 |

**关键区分**：对外只有 3 种模式（NO/SILENT/FULL），对内有 5 个状态——FULL 拆成"网络已请求"和"准备睡"，NO 拆成"无请求"和"请求挂起"。这是理解 ComM 的第一道门槛。

标准状态机图（Figure 4，p40）：

![ComM Figure 4 通道状态机（PDF p40）](images/p040_comm_fig4_通道状态机.png)

分状态行为规范：

![§7.2.2 NO_COMMUNICATION 行为（PDF p44）](images/p044_comm_7_2_2_NO_COM.png)
![§7.2.3 SILENT_COMMUNICATION 行为（PDF p47）](images/p047_comm_7_2_3_SILENT.png)
![§7.2.4 FULL_COMMUNICATION 行为（PDF p48）](images/p048_comm_7_2_4_FULL.png)
![§7.2.4 续（PDF p49）](images/p049_comm_7_2_4_FULL续.png)

### 1.2 工程实现：二维迁移表驱动 {#comm-tables}

ComM 不是 switch，而是**两张 5×5 常量表**（`BSW\ComM\ComM.c`）：

- `ComM_TransitionTable[requested][active]`（:334）——查"下一状态"；
- `ComM_TransitionFctTable[requested][active]`（:363）——查"迁移时执行哪个函数"。

推进逻辑 `ComM_ChannelStateTransition`（:5398）：

```c
do {
  /* 定时器未到期且无 FULL 请求 → 保持当前状态（:5411-5417） */
  calculatedComModeReq = ComM_TransitionTable[highestComModeReq][ComM_ActiveComMode[channel]];  // :5423
  /* NO_COM_REQUEST_PENDING 且 ComM_ComAllowed==FALSE → 原地等待（:5426-5435） */
  if (highestComModeReq != ComM_ActiveComMode[channel]) {
      ComM_TransitionFctTable[calculatedComModeReq][ComM_ActiveComMode[channel]](channel);      // :5439
      ComM_ActiveComMode[channel] = calculatedComModeReq;                                     // :5440
  }
} while (ComM_ActiveComMode[channel] != highestComModeReq);   /* 一次可连跳多级 */
```

**读表方法**：行=最高请求模式，列=当前状态，交叉格=目标状态。例如行 FULL_NETWORK_REQUESTED、列 NO_COM_REQUEST_PENDING → 目标 FULL_COM_NETWORK_REQUESTED，动作 `ComM_TF_NoCom_NetReq`。

### 1.3 迁移函数及其作用（工程行号）

| 函数 | 行 | 触发迁移 | 做什么 |
|---|---|---|---|
| `ComM_TF_NoCom_NetReq` | 2959 | PENDING/SILENT → FULL_NET_REQ | **`ComM_RequestBusSMMode(FULL)`**（:2964，即调 CanSM）；按 NM 变体分支：NONE 直接锁定 BusComModeReq；LIGHT 启动 MinFullComModeTimer（:2983）；FULL 调 `Nm_NetworkRequest`（:2990） |
| `ComM_TF_NoCom_FullReadySleep` | 3017 | → FULL_READY_SLEEP | 请求 BusSM FULL（:3025）；NM FULL 时通知被动启动 |
| `ComM_TF_ReadyS_NetReq` | 3082 | READY_SLEEP → FULL_NET_REQ | 重新请求网络（有人又要通信了） |
| `ComM_TF_NetReq_ReadyS` | 3176 | FULL_NET_REQ → READY_SLEEP | **LIGHT：启动 NmLightTimer=NmLightDuration**（:3186）；FULL：`Nm_NetworkRelease`（:3196，本工程不编译） |
| `ComM_TF_Full_SiCom` | 3047 | FULL → SILENT | `ComM_RequestBusSMMode(SILENT)`（:3066） |
| `ComM_TF_SiCom_NoCom` | 3118 | SILENT → NO_COM | 先置通道 NO_COM 再 `ComM_RequestBusSMMode(NO)`（:3131，保证还能接受总线唤醒） |
| `ComM_TF_No_Action` / `No_Transition` | 3218/3235 | 空迁移 | 无动作 / 该组合不合法 |

### 1.4 周期主函数与定时器 {#comm-timers}

`ComM_MainFunction(Channel)`（:5250）每周期：

```
① ComM_CalculateHighestComMode()  汇总所有用户/Dcm/PNC 请求，取最高（:5283）
② ComM_ChannelStateTransition()   按表推进状态（:5294）
③ 用户模式通知 RTE ModeSwitch（:5303）
④ ComM_ChannelHandleTimers()      MinFullComMode / NmLight 定时器减1（:5318）
⑤ PNC 仲裁与通知（:5328+）
```

定时器语义（`ComM_ChannelHandleTimers` :5468）：

- **MinFullComModeTimer**：进入 FULL 后的最短保持时间，防止刚开就关；LIGHT 变体下若有内部请求则清零（:5483）。
- **NmLightTimer**：LIGHT 变体专用，`NetReq→ReadySleep` 时启动（值=`NmLightDuration`），每周期减 1（:5514），归零后目标模式置 `NO_COM_NO_PENDING_REQUEST`（:5518）→ 真正关通信。

### 1.5 唤醒与上报入口

| 回调 | 行 | 来源 | 作用 |
|---|---|---|---|
| `ComM_BusSM_ModeIndication` | 6385 | CanSM | 总线**实际达成**的模式；ComM 据此更新 BusSM 状态并通知用户 |
| `ComM_EcuM_WakeUpIndication` | §8.4.3 | EcuM | 已验证的通道唤醒 → 触发 FULL 请求 |
| `ComM_Nm_NetworkStartIndication` 等 | 5534+ | Nm | NM 变体 FULL 时使用（本工程 `COMM_NMSUPPORTOFCHANNEL=STD_OFF`，不编译） |
| `ComM_CommunicationAllowed` | — | BswM/EcuM | 允许/禁止通信；FALSE 时通道停在 `NO_COM_REQUEST_PENDING` |

标准交互时序：

![Figure 6 SWC 请求（PDF p62）](images/p062_comm_fig6_SWC请求.png)
![Figure 8 与 BswM 交互（PDF p65）](images/p065_comm_fig8_BswM交互.png)
![Figure 9 CAN 上启动收发（PDF p104）](images/p104_comm_fig9_CAN启动.png)
![Figure 10 EcuM 唤醒后的反应（PDF p105）](images/p105_comm_fig10_唤醒反应.png)
![Figure 11 CAN 网络关闭（PDF p109）](images/p109_comm_fig11_网络关闭.png)
![Figure 12 请求通信（PDF p110）](images/p110_comm_fig12_请求通信.png)

### 1.6 PNC 状态机（选读）

ComM 还有一套部分网络簇（PNC）状态机：`PNC_NO_COMMUNICATION / PREPARE_SLEEP / READY_SLEEP / REQUESTED`（`ComM_Types.h:63-67`）。标准 Figure 2（p31）：

![ComM Figure 2 PNC 状态机（PDF p31）](images/p031_comm_fig2_PNC状态机.png)

本工程 PNC 支持关闭，故动态图未演示；理解通道状态机后再看 PNC 会容易很多（PNC 请求最终也转成通道的 FULL 请求，见 `ComM.c:1853/1871`）。

---

## 2. CanSM 总线状态机（标准 §7.2） {#cansm}

### 2.1 主状态机

标准 Figure 7-1（p24–25）：

![CanSM Figure 7-1 主状态机（PDF p24）](images/p024_cansm_fig7_1_主状态机.png)
![Figure 7-1 续（PDF p25）](images/p025_cansm_fig7_1_主状态机续.png)

主状态（对外可见的"稳定态"）：

| 标准状态 | 工程编码（`CanSM.c:186-216`） | 含义 |
|---|---|---|
| `CANSM_BSM_S_NOT_INITIALIZED` | 初始化前 | 未初始化 |
| `CANSM_BSM_S_PRE_FULLCOM` | `CANSM_SU_TRCV_NORMAL`(0x01)→`SU_CC_STOPPED`(0x02)→`SU_CC_STARTED`(0x03) | 启动中：收发器 Normal → 控制器 Stop → Start |
| `CANSM_BSM_S_FULLCOM` | `CANSM_S_NO_BUS_OFF`(0x10) | 全通信稳定态 |
| `CANSM_BSM_S_SILENTCOM` | `CANSM_S_SILENTCOM`(0x20) | 静默稳定态 |
| `CANSM_BSM_S_PRE_NOCOM` | `CANSM_SD_*`(0x21–0x28) | 关闭中：停控制器 → 睡眠 → 收发器 Standby |
| `CANSM_BSM_S_NOCOM` | `CANSM_S_NOCOM`(0x40) | 不通信稳定态 |
| `CANSM_BSM_WUVALIDATION` | `CANSM_S_STARTWAKEUPSOURCES_SUCCESSFUL`(0x60) | 唤醒源验证 |

**编码技巧（值得学）**：低 4 位为子状态位，`状态 & 0x0F == 0` 即"稳定态"（:222-239 有编译期断言校验）。所以 `CanSM_CurrentState > CANSM_S_SILENTCOM` 就表示"正在关闭或已关闭"（:201 注释），代码里大量用这种大小比较代替枚举判断。

### 2.2 启动子状态机 PRE_FULLCOM（Figure 7-7，p96） {#pre-fullcom}

![CanSM Figure 7-7 PRE_FULLCOM（PDF p96）](images/p096_cansm_fig7_7_PRE_FULLCOM.png)

顺序：`S_TRCV_NORMAL`（收发器切 Normal）→ `S_CC_STOPPED`（控制器停止态，便于配置）→ `S_CC_STARTED`（控制器启动）→ 进入 `S_FULLCOM`。
工程对应：`CANSM_SU_TRCV_NORMAL / SU_CC_STOPPED / SU_CC_STARTED`，`CanSM.c:1042` 置 `SU_CC_STARTED`，:1209 置 `S_NO_BUS_OFF` 并清 BOR 计数。

### 2.3 关闭子状态机 PRE_NOCOM（Figure 7-3，p34） {#pre-nocom}

![CanSM Figure 7-3 PRE_NOCOM（PDF p34）](images/p034_cansm_fig7_3_PRE_NOCOM.png)

顺序：清唤醒标志（PN 支持时）→ `S_CC_STOPPED` → `S_TRCV_NORMAL` → `S_CC_SLEEP` → `S_TRCV_STANDBY` → 检查唤醒标志 → `S_NOCOM`。
工程对应：`SD_PN_CLEAR_WUF`(0x21) / `SD_CC_STOPPED`(0x22) / `SD_CC_SLEEP`(0x23) / `SD_TRCV_NORMAL`(0x24) / `SD_TRCV_STANDBY`(0x25) / `SD_CHK_WUF_CC_SLEEP`(0x27) 等；状态推进见 `CanSM.c:1073/1081/1331-1359/1396-1429`。

**为什么要"先 Normal 再 Sleep 再 Standby"**：控制器进 Sleep 前收发器必须处于 Normal 才能正确传递睡眠握手；控制器睡下后再把收发器切 Standby 以降低功耗，同时保留唤醒能力。

去初始化子状态机（Figure 7-5，p90，不支持 PN 时）：

![CanSM Figure 7-5 去初始化（PDF p90）](images/p090_cansm_fig7_5_去初始化.png)

### 2.4 BusOff 恢复（BOR，Figure 7-8，p99） {#busoff}

![CanSM Figure 7-8 FULLCOM 与 BOR（PDF p99）](images/p099_cansm_fig7_8_FULLCOM.png)

CAN 总线关闭（BusOff）是 CanSM 最有特色的部分：

- `CanSM_ControllerBusOff(controllerId)`（`CanSM.c:2780`）由 CanIf 在检测到 BusOff 时调用；
- 进入 `CANSM_BO_BUS_OFF_CHECK`(0x11)，按 **L1/L2 两级恢复**：
  - **L1**：短延时 `CanSMBorTimeL1` 后快速重启控制器，连续快恢复次数上限 `CanSMBorCounterL1ToL2`；
  - **L2**：超过上限转长延时 `CanSMBorTimeL2`，避免故障节点反复冲击总线；
- 恢复期间 `CANSM_BO_TX_OFFLINE`(0x14) 表示发送离线；恢复成功回 `S_NO_BUS_OFF` 并清计数（:1117/1210）。
- 每次状态变化通过 `BswM_CanSM_CurrentState`（:938）通知 BswM，BswM 的 CC 规则据此开关 Com IPduGroup（见 BswM 文档 §5.2）。

静默态下的 BOR（Figure 7-6，p94）与发送超时异常（Figure 7-9，p104）：

![CanSM Figure 7-6 SILENT BOR（PDF p94）](images/p094_cansm_fig7_6_SILENT_BOR.png)
![CanSM Figure 7-9 Tx 超时异常（PDF p104）](images/p104_cansm_fig7_9_Tx超时.png)

### 2.5 唤醒验证子状态机（Figure 7-2，p31）

![CanSM Figure 7-2 唤醒验证（PDF p31）](images/p031_cansm_fig7_2_唤醒验证.png)

`CanSM_StartWakeupSources` / `CanSM_StopWakeupSources` 由 EcuM 在睡眠前后调用；CanSM 负责使能/关闭 CAN 侧唤醒源，并在检测到唤醒时 `EcuM_SetWakeupEvent(WakeupSource)`（`CanSM.c:4190`，EcuM 文档 §8.2 已述）。

### 2.6 请求入口与周期推进

```
CanSM_RequestComMode(network, mode)      CanSM.c:2559
 ├─ DET：已初始化、network 合法、mode 合法（:2566-2605）
 │   注意：当前状态 > S_SILENTCOM（正在关/已关）时拒绝 SILENT 请求（:2599）
 └─ CanSM_HandleComModeRequest(...)     :2609  → 记录请求并驱动状态机

CanSM_MainFunction()                     CanSM.c:2498
 └─ 对每个网络调 CanSM_NetworkStatemachine()（:466 声明）
     按当前子状态执行 CanIf/CanTrcv API，等确认后进入下一子状态
     到达稳定态 → ComM_BusSM_ModeIndication(:945) + BswM_CanSM_CurrentState(:938)
```

标准控制器启停时序（Figure 9-1/9-2，p134–135）：

![CanSM Figure 9-1 启动控制器（PDF p134）](images/p134_cansm_fig9_1_启动控制器.png)
![CanSM Figure 9-2 停止控制器（PDF p135）](images/p135_cansm_fig9_2_停止控制器.png)

---

## 3. 两者联动：一次完整的"开通信"与"关通信" {#integration}

### 3.1 开通信（SWC 请求 FULL） {#request-full}

```
SWC: ComM_RequestComMode(user, FULL_COMMUNICATION)        ComM.c:4072
 → ComM 记录用户请求
ComM_MainFunction: CalculateHighestComMode = FULL_NET_REQ  :5283
 → TransitionTable[FULL_NET_REQ][NO_COM_NO_PENDING] = NO_COM_REQUEST_PENDING
 → 下一拍 ComM_ComAllowed==TRUE 时
   TransitionTable[FULL_NET_REQ][PENDING] = FULL_COM_NETWORK_REQUESTED
   动作 ComM_TF_NoCom_NetReq(:2959) → ComM_RequestBusSMMode(FULL) → CanSM_RequestComMode(FULL)
CanSM: PRE_FULLCOM 子状态机 TRCV_NORMAL → CC_STOPPED → CC_STARTED
CanSM_MainFunction 逐步推进 → S_FULLCOM
 → ComM_BusSM_ModeIndication(FULL)(:945) → ComM 更新 BusSM 状态 → RTE 通知 SWC
 → BswM_CanSM_CurrentState(FULL)(:938) → BswM CC 规则打开 Com IPduGroup → 真正开始收发
```

### 3.2 关通信（本工程实际路径，NM LIGHT） {#release-network}

```
SWC(CtLedTask): ComM_RequestComMode(NO_COMMUNICATION)     CtLedTask.c:585-586
ComM: 最高请求降为 NO → TransitionTable[NO][FULL_NET_REQ] = FULL_COM_READY_SLEEP
      动作 ComM_TF_NetReq_ReadyS(:3176) → LIGHT: NmLightTimer = 50   :3186
ComM_MainFunction 每周期: NmLightTimer-- (:5514)
      期间 ChannelStateTransition 因定时器>0 且无 FULL 请求而保持当前态（:5411）
      归零 → BusComModeReq = NO_COM_NO_PENDING_REQUEST（:5518）
 → TransitionTable[NO][READY_SLEEP] = SILENT_COM，动作 ComM_TF_Full_SiCom(:3047)
   → CanSM_RequestComMode(SILENT) → CanSM S_SILENTCOM
 → 再下一拍 TransitionTable[NO][SILENT] = NO_COM_NO_PENDING，动作 ComM_TF_SiCom_NoCom(:3118)
   → CanSM_RequestComMode(NO) → CanSM PRE_NOCOM 子状态机 → S_NOCOM
 → ComM_BusSM_ModeIndication(NO) → BswM_CanSM_CurrentState(NO_COMMUNICATION)
BswM ESH 规则 R_ESH_RunToPostRun 条件之一"两通道 NO_COMM"满足 → ECU 走向睡眠
```

> **注意**：本工程 ComM 通道 NM 变体为 **LIGHT**（`ComM_Cfg.h:334/384`，`NmLightDuration=50`），没有 CanNm/Nm 协议栈参与（详见 NM 学习文档 §0/§4）。所以"何时可以睡"由 ComM 的 NmLight 定时器决定，而不是总线 NM 报文。

---

## 4. 工程配置事实 {#configuration}

| 项 | 值 | 出处 |
|---|---|---|
| ComM 通道数 | 2（CN_CAN00、CN_CAN01） | `BswM_Lcfg.c:1219-1220` 等 |
| NM 变体 | LIGHT（无 Nm/CanNm 参与） | `ComM_Cfg.h:319/334/384` |
| NmLightDuration | 50 个主函数周期 | `ComM_Cfg.h:383` |
| NmLightSilentDuration | 0（未启用） | `ComM_Cfg.h:171` |
| PNC 支持 | 关闭 | `ComM_Cfg.h:174` 注释 |
| Nm 回调支持 | `COMM_NMSUPPORTOFCHANNEL=STD_OFF` | `ComM_Cfg.h:172` |
| CanSM 通道 | 与 ComM 通道一一映射 | `CanSM.c` NetworkHandle 映射 |
| BswM 侧 CanSM 通知 | **立即源**（当场仲裁 CC 规则） | `BswM_Cfg.h:224` |
| BswM 侧 ComM 通知 | **延迟源**（等主函数） | `BswM_Cfg.h:232` |

---

## 5. 学习要点 {#checklist}

1. **ComM 五状态 vs 三模式**：FULL 拆 NetworkRequested/ReadySleep 是"网络协调"的关键；NO 拆 NoPending/RequestPending 是"CommunicationAllowed 门禁"的关键。
2. **ComM 是表驱动**：读 `ComM_TransitionTable` 比读 switch 快；行=请求、列=当前态。
3. **CanSM 是子状态机驱动**：稳定态之间夹着一串"过渡子态"，每个子态做一件硬件操作并等确认；低 4 位为 0 即稳定态。
4. **请求向下、指示向上**：`RequestComMode` 向下，`BusSM_ModeIndication` 向上。ComM 的"请求模式"和 CanSM 的"实际模式"可能短暂不一致，这是正常的。
5. **BusOff 两级恢复（L1/L2）**是 CanSM 必考点：快恢复次数用尽转慢恢复，保护总线。
6. **本工程睡眠靠 NmLight 定时器**，不是 NM 报文；分析"为什么还不睡"先看 NmLightTimer 与 MinFullComModeTimer。
7. **与 BswM 的耦合**：CanSM 状态是 BswM CC 规则的立即输入，ComM 模式是 ESH 规则的延迟输入——时序差一拍是设计如此。

---

## 附录 A：标准截图索引 {#reference}

| 图/章节 | 页 | 文件 |
|---|---|---|
| ComM Fig 1 上下文 | 17 | images/p017_comm_fig1_上下文.png |
| ComM Fig 2 PNC 状态机 | 31 | images/p031_comm_fig2_PNC状态机.png |
| ComM Fig 4 通道状态机 | 40 | images/p040_comm_fig4_通道状态机.png |
| ComM §7.2.2 NO_COM | 44 | images/p044_comm_7_2_2_NO_COM.png |
| ComM §7.2.3 SILENT | 47 | images/p047_comm_7_2_3_SILENT.png |
| ComM §7.2.4 FULL | 48–49 | images/p048_…png / p049_…png |
| ComM Fig 6 SWC 请求 | 62 | images/p062_comm_fig6_SWC请求.png |
| ComM Fig 8 BswM 交互 | 65 | images/p065_comm_fig8_BswM交互.png |
| ComM Fig 9 CAN 启动 | 104 | images/p104_comm_fig9_CAN启动.png |
| ComM Fig 10 唤醒反应 | 105 | images/p105_comm_fig10_唤醒反应.png |
| ComM Fig 11 网络关闭 | 109 | images/p109_comm_fig11_网络关闭.png |
| ComM Fig 12 请求通信 | 110 | images/p110_comm_fig12_请求通信.png |
| CanSM Fig 1-1 分层 | 8 | images/p008_cansm_fig1_1_分层架构.png |
| CanSM Fig 5-1 依赖 | 14 | images/p014_cansm_fig5_1_模块依赖.png |
| CanSM Fig 7-1 主状态机 | 24–25 | images/p024_…png / p025_…png |
| CanSM Fig 7-2 唤醒验证 | 31 | images/p031_cansm_fig7_2_唤醒验证.png |
| CanSM Fig 7-3 PRE_NOCOM | 34 | images/p034_cansm_fig7_3_PRE_NOCOM.png |
| CanSM Fig 7-5 去初始化 | 90 | images/p090_cansm_fig7_5_去初始化.png |
| CanSM Fig 7-6 SILENT BOR | 94 | images/p094_cansm_fig7_6_SILENT_BOR.png |
| CanSM Fig 7-7 PRE_FULLCOM | 96 | images/p096_cansm_fig7_7_PRE_FULLCOM.png |
| CanSM Fig 7-8 FULLCOM/BOR | 99 | images/p099_cansm_fig7_8_FULLCOM.png |
| CanSM Fig 7-9 Tx 超时 | 104 | images/p104_cansm_fig7_9_Tx超时.png |
| CanSM Fig 9-1 启动控制器 | 134 | images/p134_cansm_fig9_1_启动控制器.png |
| CanSM Fig 9-2 停止控制器 | 135 | images/p135_cansm_fig9_2_停止控制器.png |

（完）


## 配套阅读 {#related}

- [EcuM · ECU 生命周期](/posts/ecum-handbook/)
- [BswM · 模式仲裁](/posts/bswm-handbook/)
- [NM · 网络管理](/posts/nm-handbook/)
- [ComM / CanSM · 通信链路](/posts/comm-cansm-handbook/)
