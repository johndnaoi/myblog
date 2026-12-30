+++
title = "EcuM 状态管理：从启动到休眠的完整链路"
date = "2026-12-25T21:00:00+08:00"
draft = false
description = "结合 S32K144 工程笔记与 AUTOSAR CP 4.4.0，完整梳理 EcuM Flex、BswM ESH、启动、休眠、关机与唤醒验证。"
tags = ["EcuM", "AUTOSAR", "BswM", "状态管理"]
categories = ["ECU 状态管理"]
topic = "reference"
icon = "book"
eyebrow = "THE COMPLETE HANDBOOK"
shortTitle = "EcuM 完整手册"
weight = 50
modules = ["ecum"]
collection = "ecum"
directions = ["autosar"]
chapter = "reference"
lab = "ecum"
sourceNote = "根据个人 EcuM 学习文档整理，保留工程配置、调用链与 19 张标准配图。工程结论来自原始笔记，本次未重新核验工程源码；配置与空桩行为仅适用于文中工程。"
+++

> 结合工程代码与 AUTOSAR 标准文档整理，供学习使用。
>
> - **工程**：`S32K144_Start_new_IAR`（下文路径均相对该工程根目录）
>   （Vector MICROSAR EcuM，SW 9.2.0 / AR 4.0.3，DaVinci Configurator 5.18.37 生成，IAR 编译，单核 S32K14x）
> - **标准**：`AUTOSAR_SWS_ECUStateManager.pdf`
>   （AUTOSAR CP Release 4.4.0，Document ID 078，共 195 页；下文截图均出自该 PDF，页码为 PDF 页码）
> - 文中 `文件:行号` 均相对工程根目录；标准章节号以 PDF 目录为准。

---

## 0. 先说结论：本工程的状态机长什么样 {#architecture}

读这套代码最容易踩的坑是：**EcuM.c 里那个巨大的 `EcuM_Statemachine()` switch（STARTUP_TWO→APP_RUN→APP_POST_RUN→PREP_SHUTDOWN→GO_SLEEP→SLEEP→WAKEUP_*→GO_OFF_ONE）在本工程里根本不参与编译**。

证据在 `Appl\GenData\EcuM_Cfg.h:65`：

```c
# define ECUM_FIXED_BEHAVIOR   (STD_OFF)   /* EcuM Fixed 机制关闭 */
# define ECUM_MODE_HANDLING    (STD_OFF)
```

即本工程启用的是 **EcuM Flex** 机制。Flex 机制下：

- **EcuM 只负责"执行"**：启动/关闭/睡眠序列、唤醒源管理（pending/validated/expired 三张位表）、向 BswM/ComM 上报事件；
- **"状态跳转的决策"在 BswM**：DaVinci 生成的 ESH（ECU State Handling）规则状态机 `INIT → WAKEUP → RUN → POST_RUN → PREP_SHUTDOWN → WAIT_FOR_NVM →（SLEEP / OFF / RESET）`，见 `Appl\GenData\BswM_Lcfg.c`；
- **应用 SWC（CtLedTask）负责"表达意愿"**：写 RUN/POST_RUN 请求、选择 shutdown target。

这正对应标准 §7.10 *EcuM Mode Handling* 的架构分工（截图见 §3.1）。所以本文按"标准阶段 → 工程实际链路"的顺序讲，最后附 Fixed 机制对照，避免把两套机制读混。

---

## 1. 标准视角：EcuM 的五个阶段 {#ecu-phase}

标准 §7.1（PDF p27–31）把 ECU 生命周期分为 **STARTUP、UP、SHUTDOWN、SLEEP、OFF** 五个阶段，Figure 1 给出总览：

![Figure 1 – Phases of the ECU Manager（PDF p29）](images/p029_fig01_EcuM阶段总览.png)

读图要点：

| 阶段 | 子序列 | 含义 |
|---|---|---|
| STARTUP | StartPreOS → StartPostOS | OS 启动前初始化最小 BSW；OS 启动后初始化 SchM/BswM/其余 BSW |
| UP | （运行期） | 正常执行应用与通信；睡眠结束后如需验证唤醒源，进入 WakeupValidation |
| SLEEP | GoSleep → Halt / Poll → WakeUpRestart | 进入低功耗、等待唤醒、唤醒后恢复 |
| SHUTDOWN | OffPreOS → OffPostOS | OS 关闭前去初始化 BswM/SchM；OS 关闭后执行 Reset/SwitchOff |
| OFF | — | 断电终点；若 ShutdownTarget=RESET 则从 OffPostOS 回到 STARTUP |

模块间关系见 Figure 2（§7.2，p32）：EcuM 向下驱动 Mcu/OS，向上与 BswM、ComM、NvM、Dem 及 SWC 交互。

![Figure 2 – ECU Manager Module Relationships（PDF p32）](images/p032_fig02_模块关系.png)

---

## 2. 工程配置事实（一切分析的锚点） {#configuration}

以下全部来自生成代码，非推测：

| 配置项 | 值 | 出处 |
|---|---|---|
| 机制 | EcuM Flex（`ECUM_FIXED_BEHAVIOR=STD_OFF`） | `Appl\GenData\EcuM_Cfg.h:65` |
| 核数 | 1（`ECUM_NUMBER_OF_CORES=1`） | `EcuM_Cfg.h:126` |
| 睡眠模式列表 | 2 个：**Polling**（McuMode=POLLING，唤醒源掩码 224=CAN00\|CAN01\|KL15）、**Halt**（McuMode=HALT，掩码 128=KL15） | `Appl\GenData\EcuM_Cfg.c:141-145` |
| 唤醒源列表 | 8 个，见下表 | `EcuM_Cfg.c:167-177` |
| 唤醒验证 | 仅 CAN00 配置 ValidationTime=200（MainFunction 周期数）；其余 0=不验证直接 validated | 同上 |
| 轮询唤醒源 | CAN00（Polling=TRUE） | 同上 |
| 默认关机目标 | `ECUM_STATE_OFF` | `Appl\GenData\EcuM_PrivateCfg.h:81` |
| EcuM 内置 NvM/Dem/ComM 支持 | 全 OFF（这些模块的 shutdown 联动改由 BswM 规则完成） | `EcuM_Cfg.h:69-71` |
| 闹钟/多核/分区 | OFF | `EcuM_Cfg.h:49,59,206` |
| BswM 定时器 | SelfRunRequestTimer=10、NvM_WriteAllTimer=6000、NvM_CancelWriteAllTimer=6000 | `BswM_Lcfg.c:1278,1340,1260` |

唤醒源位表（`Appl\Source\EcuM_Callout_Stubs.c:58-68` 注释与 `EcuM_Cfg.c` 一致）：

| 位 | 宏 | 含义 | Polling | ComM 通道 | ValidationTime |
|---|---|---|---|---|---|
| 1 | ECUM_WKSOURCE_POWER | 上电 | F | — | 0 |
| 2 | ECUM_WKSOURCE_RESET | 复位 | F | — | 0 |
| 4 | ECUM_WKSOURCE_INTERNAL_RESET | 内部复位 | F | — | 0 |
| 8 | ECUM_WKSOURCE_INTERNAL_WDG | 内部看门狗 | F | — | 0 |
| 16 | ECUM_WKSOURCE_EXTERNAL_WDG | 外部看门狗 | F | — | 0 |
| 32 | CN_CAN00_5e566ad9 | CAN00 唤醒 | **T** | CN_CAN00 | **200** |
| 64 | CN_CAN01_29515a4f | CAN01 唤醒 | F | CN_CAN01 | 0 |
| 128 | ECUM_WKSOURCE_USER_KL15 | KL15 硬线唤醒 | F | — | 0 |

---

## 3. 启动链路（STARTUP） {#ecu-startup}

### 3.1 标准图

![Figure 3 – STARTUP Phase（PDF p34）](images/p034_fig03_STARTUP阶段.png)

![Figure 4 – StartPreOS Sequence（PDF p36）](images/p036_fig04_StartPreOS序列.png)

![Figure 5 – StartPostOS Sequence（PDF p38）](images/p038_fig05_StartPostOS序列.png)

标准 §7.3 规定：StartPreOS 在 `EcuM_Init` 中完成（DriverInitZero/One、启动 OS）；StartPostOS 在 OS 启动后由 `EcuM_StartupTwo` 完成（SchM/BswM 初始化、其余 BSW、Rte_Start）。

### 3.2 工程实际执行链路

```
main()                                  Appl\BrsAsrMain.c:357
 ├─ Os_InitMemory(); Os_Init();         :365-366
 └─ EcuM_Init();  /* never returns */   :369
     │  BSW\EcuM\EcuM.c:3051
     ├─ EcuM_SetModuleState(ECUM_STATE_STARTUP)          :3093
     ├─ EcuM_AL_SetProgrammableInterrupts()              :3096  (stub 空实现)
     ├─ ECUM_DRIVERINITLIST_ZERO → EcuM_AL_DriverInitZero()
     │     Appl\Source\EcuM_Callout_Stubs.c:244
     │     BswM/CanIf/CanSM/CanTp/Can/ComM/Com/Dcm/PduR/Rte/Dem 的 InitMemory，
     │     Det_Init，Dem_PreInit
     ├─ 清全部唤醒事件、复位验证超时表                    :3112-3136
     ├─ EcuM_SetModuleState(ECUM_STATE_STARTUP_ONE)      :3139
     ├─ ECUM_DRIVERINITLIST_ONE → EcuM_AL_DriverInitOne()
     │     EcuM_Callout_Stubs.c:275
     │     Mcu_Init → Mcu_InitClock → 等 PLL 锁定 → Mcu_DistributePllClock
     │     → Port_Init → Spi_Init → Eep_Init → Icu_Init
     ├─ 复位原因映射：未配置 Reason 列表 →
     │     EcuM_ValidatedWakeups |= ECUM_WKSOURCE_RESET  :3226
     ├─ 默认关机目标/模式 = 配置默认值（OFF）             :3236-3237
     └─ EcuM_StartOS(默认AppMode) → StartOS()            :3261
         │  EcuM_Callout_Stubs.c:319
         └─ OS 调度 Default_Init_Task
             │  BrsAsrMain.c:281
             ├─ EcuM_StartupTwo()                        :297
             │   │  EcuM.c:4337
             │   ├─ SchM_Init(); BswM_Init();            :4376-4379
             │   ├─ Flex 分支：EcuM_SetModuleState(ECUM_STATE_RUN)  :4399
             │   │   （注意：Flex 下 EcuM 内部状态直接记为 RUN，
             │   │     "先验证还是先运行"的决策交给 BswM）
             │   └─ 把启动期缓存的 validated 唤醒上报 BswM：
             │       BswM_EcuM_CurrentWakeup(RESET, VALIDATED)     :4407
             ├─ Os_EnableInterruptSource(全部中断)       :310-316
             └─ TerminateTask()
```

`BswM_Init` 之后，BswM 的 **INIT 动作列表**（`BswM_Lcfg.c:1145 BswM_ActionList_INIT_AL_Initialize`）完成剩余 BSW 初始化：

```
Can_Init → CanIf_Init → Ea_Init → Com_Init → PduR_Init → BswM_NvM_ReadAll
→ CanSM_Init → CanTp_Init → NvM_Init → BswM_INIT_NvMReadAll
→ BswM_AL_SetProgrammableInterrupts → ComM_Init → Dcm_Init
→ Base/Dio/Resource/vSet_Init → Rte_Start()
```

随后 BswM 规则 `R_ESH_InitToWakeup`（`BswM_Lcfg.c:1621`，条件：ESH_State==INIT）执行 `AL_InitToWakeup`（:1288）：把 ESH 状态切到 **WAKEUP**，RTE 模式切 `RTE_MODE_ESH_Mode_WAKEUP`。

**WAKEUP 状态的两种出路**（这就是 Flex 的"启动后先验证唤醒"）：

- `R_ESH_WakeupToRun`（:1605）：`EcuM_GetValidatedWakeupEvents()!=0` 或 ComM 有 pending 请求，且 NvM 就绪/超时、模式通知==WAKEUP → `AL_WakeupToRun`（:1273）：ComM 两通道 CommunicationAllowed(TRUE)、SelfRunRequestTimer=10、ESH→**RUN**。
  上电启动时 RESET 源已在 `EcuM_Init` 被置为 validated，因此**正常上电走这条路直接进 RUN**。
- `R_ESH_WakeupToPrep`（:1573）：pending==0 且 validated==0 且 ComM 无请求 → `AL_WakeupToPrep`（:1246）：ESH→**PREP_SHUTDOWN**（即"启动后发现没有任何唤醒理由，直接走关机/睡眠流程"）。

> 学习提示：标准 Figure 3 中"Startup 后进入 WakeupValidation 或 RUN"的分叉，在 Flex 工程里被实现为 BswM 的 WAKEUP 状态 + 上述两条规则，而不是 EcuM 内部 switch。

---

## 4. 运行与退出运行（UP：RUN / POST_RUN） {#ecu-run}

### 4.1 谁在"请求运行"

应用组件 `Appl\Source\CtLedTask.c` 通过 RTE 写 BswM 的请求端口：

- `Rte_Write_..._ESH_RunRequest0/1_requestedMode(REQUESTED/RELEASED)`
- `Rte_Write_..._PostRunRequest0/1_requestedMode(...)`

BswM 在周期处理中读入（`BswM_Lcfg.c:1048-1049`）。RTE 初值为 REQUESTED（`Appl\GenData\Rte.c:309-310`），即**上电默认请求运行**。

### 4.2 RUN → POST_RUN 的跳转条件

规则 `R_ESH_RunToPostRun`（`BswM_Lcfg.c:1525`），条件全部满足才触发：

```
ESH_State==RUN 且 模式通知==RUN
且 ComM 通道0==COMM_NO_COMMUNICATION 且 通道1==COMM_NO_COMMUNICATION
且 RunRequest0==RELEASED 且 RunRequest1==RELEASED
且 SelfRunRequestTimer==EXPIRED        /* 进入 RUN 时启动的 10 周期自保持 */
```

动作链：`AL_ExitRun`（:1201）→ `ESH_ComM_CheckPendingRequests()`（刷新 ComM pending 汇总）→ 嵌套规则 `RunToPostRunNested`（:1541，条件 ComM 无 pending）→ `AL_RunToPostRun`（:1217）：

```
ComM_CommunicationAllowed(CAN00, FALSE); ComM_CommunicationAllowed(CAN01, FALSE);
EcuM_ClearValidatedWakeupEvent(ALL_SOURCES);   /* 清掉 validated 位表 */
BswM_ESH_OnEnterPostRun();
ESH 模式→POSTRUN，ESH_State→POST_RUN
```

### 4.3 POST_RUN 的三种出路

规则 `R_ESH_PostRun`（:1673，条件 ESH==POST_RUN 且模式通知==POSTRUN）→ `AL_ExitPostRun`（:1322）→ `ESH_ComM_CheckPendingRequests()` → 嵌套规则 `PostRunNested`（:1653）：

| 条件 | 动作 | 结果 |
|---|---|---|
| RunRequest 任一==REQUESTED，或 validated 唤醒!=0，或 ComM pending | `AL_PostRunToRun`（:1308）：ComM allowed TRUE、SelfRunTimer=10 | **回到 RUN** |
| 否则 → `PostRunToPrepCheck`（:1299）→ 嵌套 `PostRunToPrepNested`（:1637）：PostRunRequest0/1 均 RELEASED | `AL_PostRunToPrepShutdown`（宏别名=`AL_WakeupToPrep`，:167） | **进入 PREP_SHUTDOWN** |
| PostRunRequest 仍 REQUESTED | 无动作 | 留在 POST_RUN（做下电前延时任务） |

> 语义对照：RUN=正常通信与应用运行；POST_RUN=已无运行请求但允许"收尾"（NvM 写入准备、延时关断外设等）；任何新的运行请求/唤醒都能把 ECU 拉回 RUN。

---

## 5. 关机准备与 NvM 等待（PREP_SHUTDOWN / WAIT_FOR_NVM） {#prepare-shutdown}

标准 §7.4 的 SHUTDOWN 阶段图：

![Figure 7 – SHUTDOWN Phase（PDF p43）](images/p043_fig07_SHUTDOWN阶段.png)

工程链路：

```
PREP_SHUTDOWN
  规则 R_ESH_PrepToWait (:1689)  条件: ESH==PREP_SHUTDOWN 且 模式通知==SHUTDOWN
  动作 AL_PrepShutdownToWaitForNvM (:1338):
      BswM_UpdateTimer(NvM_WriteAllTimer, 6000)
      NvM_WriteAll()                 /* 全量写 NvM，掉电前保存数据 */
      ESH_ComM_CheckPendingRequests()
      ESH_State→WAIT_FOR_NVM
WAIT_FOR_NVM 的两条出路:
  R_ESH_WaitToShutdown (:1557):
      (NvM 完成 或 WriteAllTimer 超时) 且 validated==0 且 ComM 无请求
      → AL_WaitForNvMToShutdown (:1233):
          BswM_ESH_OnEnterShutdown();
          EcuM_GoToSelectedShutdownTarget();   /* 进入 EcuM 执行序列，见 §6/§7 */
  R_ESH_WaitToWakeup (:1589):
      validated!=0 或 ComM pending
      → AL_WaitForNvMWakeup (:1257):
          NvM_CancelWriteAll(); CancelWriteAllTimer=6000
          ESH_State→WAKEUP  （随后按 §3.2 的 WAKEUP 规则回 RUN 或再关机）
```

> 学习提示：标准里 EcuM Fixed 机制在 EcuM 内部做 `NvM_WriteAll/CancelWriteAll` 等待（EcuM.c:1874/1937 的 `EcuM_WaitOnNvM*`，本工程不编译）；Flex 工程把同样的语义搬到了 BswM 的 WAIT_FOR_NVM 状态与两个定时器上。对照阅读时不要张冠李戴。

---

## 6. 睡眠链路（SLEEP：GoSleep → Halt/Poll → WakeUpRestart） {#ecu-sleep}

### 6.1 标准图

![Figure 10 – SLEEP Phase（PDF p47）](images/p047_fig10_SLEEP阶段.png)

![Figure 11 – GoSleep Sequence（PDF p48）](images/p048_fig11_GoSleep序列.png)

![Figure 12 – Halt Sequence（PDF p50）](images/p050_fig12_Halt序列.png)

![Figure 13 – Poll Sequence（PDF p52）](images/p052_fig13_Poll序列.png)

![Figure 14 – WakeupRestart Sequence（PDF p54）](images/p054_fig14_WakeupRestart序列.png)

### 6.2 应用如何发起睡眠

`CtLedTask.c:580 EcuSleepRequestHandle()`（Runnable 周期读 `sig_EcuSleepRequest` 信号，:487/:504）：

```c
Rte_Call_..._RequestComMode(COMM_NO_COMMUNICATION);            /* 两路 CAN 请求关通信 */
Rte_Call_EcuM_ShutdownTarget_SelectShutdownTarget(
        ECUM_STATE_SLEEP, EcuMConf_EcuMSleepMode_EcuMSleepModeHalt);  /* :589 选 Halt */
Rte_Write_..._RunRequest0/1_requestedMode(RELEASED);           /* :592-593 */
Rte_Write_..._PostRunRequest0/1_requestedMode(RELEASED);       /* :595-596 */
```

即：**应用只表达"我要睡、睡 Halt 模式"，真正的跳转仍由 BswM 规则逐状态推进**（RUN→POST_RUN→PREP→WAIT_FOR_NVM→`EcuM_GoToSelectedShutdownTarget`）。

### 6.3 EcuM 侧执行序列（Flex 编译路径）

`EcuM_GoToSelectedShutdownTarget`（`EcuM.c:4914`）：target==SLEEP 时按睡眠模式 Polling 标志选 `EcuM_GoPoll`（:4837）或 `EcuM_GoHalt`（:4758），二者都进入 `EcuM_EnterSleep`（:816）：

```
EcuM_EnterSleep(SuspendMode)                       EcuM.c:816
 ├─ 校验 target==SLEEP                              :826
 ├─ EcuM_SetModuleState(GO_SLEEP)                   :829
 ├─ Disable 上次睡眠遗留、本次不用的唤醒源           :839-842
 ├─ EcuM_EnableWakeupSources(本次睡眠模式掩码)       :850   (stub 空实现, Callouts:493)
 ├─ BswM_EcuM_CurrentWakeup(掩码, WKSTATUS_ENABLED) :854
 ├─ GetResource(ECUM_SLEEP_RESOURCE)  /* 锁调度 */  :857
 ├─ EcuM_GlobalSuspend()              /* 关中断 */  :868
 ├─ 若已无唤醒事件:                                  :871
 │   ├─ SetModuleState(SLEEP)                       :875
 │   ├─ 保存 LastShutdownTarget/Mode                :879-880
 │   └─ Halt: EcuM_InternalEnterHaltMode()          :1576
 │   │     EcuM_GenerateRamHash()
 │   │     do { EcuM_McuSetMode(睡眠McuMode);   /* CPU 停在此处 */
 │   │          GlobalRestore(); GlobalSuspend(); }
 │   │     while (COMBINEDWAKEUPS==NONE);       /* 唤醒中断置位后退出 */
 │   │     EcuM_CheckRamHash()==0 → ErrorHook
 │   │   Poll: EcuM_InternalEnterPollingMode()      :1622
 │   │     McuSetMode 后循环: EcuM_SleepActivity() +
 │   │     对每个 polling 唤醒源调 EcuM_CheckWakeup()
 │   └─ 否则(入睡前已有唤醒): GlobalRestore 直接走唤醒恢复 :897
 ├─ SetModuleState(WAKEUP_ONE)                      :900
 ├─ EcuM_McuSetMode(NormalMcuMode)  /* 恢复时钟 */  :906
 ├─ validated!=0 → Disable 全部睡眠唤醒源、
 │   BswM 上报 VALIDATED、SetModuleState(RUN)       :923-943
 │   validated==0 → 仅 disable 已 pending 的源、
 │   SetModuleState(WAKEUP_VALIDATION)              :947-967
 ├─ ECUM_DRIVERRESTART_LIST → EcuM_AL_DriverRestartList()  :972 (stub 空)
 └─ ReleaseResource(ECUM_SLEEP_RESOURCE)            :975
```

**本工程定制点**（`EcuM_Callout_Stubs.c`）：

- `EcuM_McuSetMode`（:448）：睡前 `Can_SetControllerMode(CAN00/CAN01, CAN_T_SLEEP)`、`Spi_DeInit()`，再 `Mcu_SetMode(McuMode)` 进入 S32K 低功耗模式；
- `EcuM_CheckWakeup`（:528）：KL15 源被查询时直接 `EcuM_SetWakeupEvent(ECUM_WKSOURCE_USER_KL15)`（:550-553）——**KL15 在 Polling 模式下靠轮询确认**；
- `EcuM_Enable/DisableWakeupSources`、`EcuM_GenerateRamHash`、`EcuM_AL_DriverRestartList` 均为空桩（:493/:510/:422/:301），`EcuM_CheckRamHash` 恒返回 1（:435）——学习时注意这些是"待用户实现"的 callout，标准 §8.6.4 定义了它们的语义。

### 6.4 两种睡眠模式对比（配置事实）

| | EcuMSleepModePoling | EcuMSleepModeHalt |
|---|---|---|
| Polling 标志 | TRUE | FALSE |
| McuMode | POLLING | HALT |
| 唤醒源掩码 | 224（CAN00+CAN01+KL15） | 128（仅 KL15） |
| 唤醒方式 | CPU 不停，循环 `EcuM_CheckWakeup` 轮询 CAN00；KL15 轮询置位 | CPU  halt，靠唤醒中断（KL15/ICU 等硬件路径）退出 `Mcu_SetMode` |

应用当前选择的是 **Halt**（CtLedTask.c:589）。

### 6.5 睡眠中/唤醒后的状态归宿

`EcuM_EnterSleep` 返回后 EcuM 内部状态为 RUN 或 WAKEUP_VALIDATION；**BswM 的 ESH 状态此时仍停在 WAIT_FOR_NVM**，由规则继续仲裁：

- 唤醒了（validated!=0 或 ComM pending）→ `WaitToWakeup` → WAKEUP → `WakeupToRun` → RUN（恢复通信）；
- 唤醒全部 expired/被清除（validated==0、pending==0、ComM 无请求）→ `WaitToShutdown` → 再次 `EcuM_GoToSelectedShutdownTarget` → **重新入睡**（target 仍是 SLEEP）。

这就是"睡下→被干扰唤醒→验证失败→再睡"的闭环，对应标准 Figure 10 中 WakeUpRestart 回 UP 或回 SLEEP 的分叉。

---

## 7. 关闭链路（OFF / RESET：OffPreOS → OffPostOS） {#ecu-shutdown}

### 7.1 标准图

![Figure 8 – OffPreOS Sequence（PDF p45）](images/p045_fig08_OffPreOS序列.png)

![Figure 9 – OffPostOS Sequence（PDF p46）](images/p046_fig09_OffPostOS序列.png)

### 7.2 工程执行链路

当 shutdown target 为 OFF/RESET（默认 OFF，`EcuM_PrivateCfg.h:81`；也可由应用 `SelectShutdownTarget` 改选）时，`EcuM_GoToSelectedShutdownTarget` 走 `EcuM_GoDown(ECUM_MODULE_ID)`（`EcuM.c:4973`，Flex 公开 API）：

```
EcuM_GoDown(caller)                          EcuM.c:4973
 ├─ DET 检查: 模块状态必须==RUN               :5006
 ├─ (FlexUser 白名单本工程未配置, 跳过)
 ├─ SetModuleState(GO_OFF_ONE)               :5056
 ├─ EcuM_OnGoOffOne()                        :5059  (stub 空)
 ├─ BswM_Deinit(); SchM_Deinit();            :5063-5065   ← OffPreOS 核心
 ├─ 若 target==OFF 且仍有唤醒事件:
 │     target 改判为 RESET(+ECUM_RESET_WAKEUP) :5074-5093
 │     /* 标准语义: 关电过程中又来唤醒, 改为复位重启, 不丢事件 */
 └─ EcuM_ShutdownOS(E_OK) → ShutdownOS()     :5096
     │  EcuM_Callout_Stubs.c:173
     └─ OS 关闭钩子中调用 EcuM_Shutdown()     EcuM.c:3283  ← OffPostOS
         ├─ SetModuleState(GO_OFF_TWO)        :3299
         ├─ EcuM_OnGoOffTwo()                 :3302 (stub 空)
         ├─ 保存 LastShutdownTarget/Mode      :3305-3306
         └─ switch(target):
             RESET → EcuM_AL_Reset(mode)      :3319 (stub 空, 需用户实现 Mcu_PerformReset)
             OFF   → EcuM_AL_SwitchOff()      :3324 (stub 空, 需用户实现断电动作)
```

> ⚠️ 本工程 `EcuM_AL_Reset` / `EcuM_AL_SwitchOff` 是空桩（Callouts:204/:217）。若真走到 OFF/RESET 目标，函数返回后 EcuM 会落入 `ECUM_STATE_ERROR` 并调 `EcuM_ErrorHook`（EcuM.c:2392 的 Fixed 路径不适用；Flex 下 GoDown 返回即异常）。**当前应用只选 SLEEP，所以正常流程不会走到这里**——但学习/改配置时要记得补实现。

---

## 8. 唤醒源管理与验证（UP 阶段的核心数据流） {#ecu-wakeup}

### 8.1 标准图

![Figure 15 – Wakeup Source States（PDF p55）](images/p055_fig15_唤醒源状态.png)

![Figure 16 – The WakeupValidation Sequence（PDF p59）](images/p059_fig16_WakeupValidation序列.png)

标准 §7.6.2–7.6.4：唤醒源有 **NONE→ENABLED→PENDING→VALIDATED / EXPIRED** 的状态流转；ValidationTimeout 内未被驱动确认则 expired。

### 8.2 工程数据流（位表 + 回调）

EcuM 内部用三张位表：`EcuM_PendingWakeups` / `EcuM_ValidatedWakeups` / `EcuM_ExpiredWakeups`（另有 `EcuM_EnabledWakeups` 记录睡眠期使能的源）。

**上报入口**：

| 调用方 | 位置 | 场景 |
|---|---|---|
| CanSM | `BSW\CanSM\CanSM.c:4190` | 请求 NO_COMMUNICATION 过程中控制器进入 SLEEP 失败/检测到总线唤醒 → `EcuM_SetWakeupEvent(WakeupSource)` |
| CanTrcv_30_Tja1043 | `CanTrcv_30_Tja1043.c:1554/:1596` | 收发器唤醒：轮询检查 `EcuM_CheckWakeup` / 中断确认 `EcuM_SetWakeupEvent` |
| Polling 睡眠循环 | `EcuM.c:1648` | 对 polling 源周期调 `EcuM_CheckWakeup` |
| KL15 callout | `EcuM_Callout_Stubs.c:552` | `EcuM_CheckWakeup` 内直接置 KL15 事件 |

**`EcuM_SetWakeupEvent`**（EcuM.c:4492）：

```
ValidationTime!=0 (仅 CAN00=200):
    PendingWakeups |= src;  BswM_EcuM_CurrentWakeup(src, PENDING)   :4542-4550
    超时表清零, 等 MainFunction 启动验证
ValidationTime==0 (其余源):
    直接 EcuM_ValidateWakeupEvent(src)                              :4570
```

**`EcuM_ValidateWakeupEvent`**（:4616）：

```
ValidatedWakeups |= src;  BswM_EcuM_CurrentWakeup(src, VALIDATED)   :4661-4671
若源映射 ComM 通道且 ComM 已初始化:
    ComM_EcuM_WakeUpIndication(channel)                             :4702
PendingWakeups &= ~src;  超时表清零                                  :4723-4726
```

**验证超时机制** `EcuM_InternalWakeupValidation`（:1409，由 `EcuM_MainFunction` :2935 周期调用）：

```
对每个 pending 源:
  首次: 装入 ValidationTime(200) → EcuM_StartWakeupSources(src) → EcuM_CheckValidation(src)
  之后每周期: 超时减1 → EcuM_CheckValidation(src)   /* 用户在此确认总线是否真有唤醒帧 */
  减到0仍 pending: ExpiredWakeups |= src; Pending &= ~src;
        BswM_EcuM_CurrentWakeup(src, EXPIRED); EcuM_StopWakeupSources(src)   :1446-1457
```

本工程 `EcuM_CheckValidation/Start/StopWakeupSources` 均为空桩（Callouts:603/:620/:637），意味着 **CAN00 的 200 周期验证窗口内无人确认 → 必然 expired**；真正能把 ECU 拉回 RUN 的是 CanSM/ComM 路径产生的 validated 事件或 ComM pending 请求。学习时这是一个很好的"配置与 callout 必须配套"的反例。

### 8.3 CAN 唤醒标准时序图（对照阅读）

![Figure 40 – CAN transceiver wake up by interrupt（PDF p162）](images/p162_fig40_CAN收发器中断唤醒.png)

![Figure 43 – CAN wake up validation（PDF p166）](images/p166_fig43_CAN唤醒验证.png)

---

## 9. 周期执行链路：谁在驱动这一切 {#scheduling}

```
OS 周期任务 (Rte_SystemApplication_OsCore0.c)
 ├─ :456  BswM_MainFunction()   → 逐条评估 ESH/CC 规则 → 执行动作列表（状态跳转决策）
 └─ :498  EcuM_MainFunction()   → EcuM.c:2880
     ├─ ComM 缓冲唤醒通知            :2921-2924
     ├─ EcuM_InternalWakeupValidation()  :2935  (验证超时推进)
     ├─ BswM 缓冲通知                :2943-2947
     └─ Flex 快捷路径: 状态==WAKEUP_VALIDATION 且 validated!=0
         → Disable 睡眠源 + SetModuleState(RUN)   :2955-2968
```

注意顺序：**同一周期内 BswM 先评估、EcuM 后推进验证**；BswM 读到的 `EcuM_GetValidatedWakeupEvents()/GetPendingWakeupEvents()` 是上一周期末的位表快照，这是分析时序问题时要注意的一点。

CC 规则（`BswM_Lcfg.c:1441-1784`）另按 CanSM 通道状态 + Dcm 通信控制开关 Com IPduGroup 的 Rx/Tx/DM，与 ESH 状态机解耦，属于通信管理范畴，本文不展开。

---

## 10. 工程实际状态跳转总图（BswM ESH + EcuM 执行） {#flow}

```
                 main→EcuM_Init→StartOS→Default_Init_Task→EcuM_StartupTwo
                 (SchM/BswM Init, BswM INIT 动作列表初始化其余 BSW, Rte_Start)
                                   │
                                   ▼
                              [ESH INIT] ──InitToWakeup──▶ [ESH WAKEUP]
                                                          │  validated!=0 或 ComM pending
                                        ┌─────────────────┤  (上电: RESET 源 validated)
                                        │                 │ 且 NvM 就绪/超时
                                        │                 ▼
                                        │            [ESH RUN] ◀──────────────┐
                                        │              │  两通道 NO_COMM       │
                                        │              │  + RunReq 全 RELEASED │ PostRunToRun
                                        │              │  + SelfRunTimer 到期  │ (新请求/唤醒/ComM pending)
                                        │              ▼                      │
                                        │         [ESH POST_RUN] ─────────────┤
                                        │              │  PostRunReq 全 RELEASED
                                        │              ▼                      │
                                        │      [ESH PREP_SHUTDOWN]            │
                                        │              │  模式通知==SHUTDOWN   │
                                        │              ▼                      │
                                        │      [ESH WAIT_FOR_NVM]             │
                                        │        NvM_WriteAll+6000 超时        │
                                        │         │            │              │
                                        │   完成/超时且      validated!=0      │
                                        │   无唤醒无请求     或 ComM pending   │
                                        │         │            └──WaitToWakeup─┘
                                        │         ▼              (NvM_CancelWriteAll)
                                        │  EcuM_GoToSelectedShutdownTarget
                                        │         │ target==SLEEP        │ target==OFF/RESET
                                        │         ▼                      ▼
                                        │   EcuM_EnterSleep          EcuM_GoDown
                                        │   (Halt/Poll, 见§6)        (BswM/SchM Deinit→ShutdownOS
                                        │         │ 唤醒后            →EcuM_Shutdown→AL_Reset/SwitchOff)
                                        │         ▼
                                        │   EcuM 内部 RUN / WAKEUP_VALIDATION
                                        │   BswM 仍处 WAIT_FOR_NVM:
                                        │     有 validated → WaitToWakeup → WAKEUP → RUN
                                        │     全 expired  → WaitToShutdown → 再次 EnterSleep
                                        └──(WakeupToPrep: 启动即无唤醒理由)──▶ PREP_SHUTDOWN
```

---

## 11. 对照阅读：EcuM Fixed 机制（本工程不编译） {#fixed}

EcuM.c 中 `#if (ECUM_FIXED_BEHAVIOR == STD_ON)` 包裹的部分是另一套"状态机在 EcuM 内部"的实现，标准 §7.3–7.6 的序列图与它逐条对应，适合用来理解标准原文：

| Fixed 状态（EcuM_Generated_Types.h:77-96） | 跳转条件（EcuM_Statemachine, EcuM.c:2042） | 对应标准 |
|---|---|---|
| STARTUP_TWO | validated!=0 → ActEnterRun；否则 → WAKEUP_VALIDATION | Fig 3/5 |
| APP_RUN | RunReq==0 且 ComM 无请求 且 pending==0 且 timer==0 → APP_POST_RUN | §7.6 |
| APP_POST_RUN | validated/ComM/RunReq 任一 → RUN；PostReq==0 → PREP_SHUTDOWN | §7.6 |
| PREP_SHUTDOWN | target==SLEEP → GO_SLEEP；否则 GO_OFF_ONE | Fig 7/10 |
| GO_SLEEP | 有唤醒 → WAKEUP_VALIDATION；NvM_WriteAll 完成 → SLEEP | Fig 11 |
| SLEEP | EnterSleep(Halt/Poll) → WAKEUP_VALIDATION | Fig 12/13 |
| WAKEUP_VALIDATION | validated!=0 或 pending==0 → WAKEUP_REACTION | Fig 16 |
| WAKEUP_REACTION | validated → RUN；否则 WAKEUP_WAKESLEEP | §7.5.5 |
| WAKEUP_WAKESLEEP | 按 target → GO_SLEEP / GO_OFF_ONE | Fig 14 |
| GO_OFF_ONE | NvM 完成 → InternalGoDown → ShutdownOS | Fig 8 |

**两套机制的分工差异一句话总结**：Fixed = EcuM 自己仲裁 RUN/POST_RUN/睡眠/关机；Flex = EcuM 只提供执行序列与唤醒位表，仲裁交给 BswM 规则（本工程）。

---

## 12. 关键 API / Callout 速查表 {#api}

| 名称 | 方向 | 本工程位置 | 标准章节 |
|---|---|---|---|
| EcuM_Init / EcuM_StartupTwo / EcuM_Shutdown | 序列入口 | EcuM.c:3051/4337/3283 | §8.3.2 |
| EcuM_GoDown / GoHalt / GoPoll / GoToSelectedShutdownTarget | BswM→EcuM 执行 | EcuM.c:4973/4758/4837/4914 | §8.3.2.1 |
| EcuM_SelectShutdownTarget / GetShutdownTarget / GetLastShutdownTarget | SWC/BswM→EcuM | EcuM.c:3357/3447/3505 | §8.3.4 |
| EcuM_SetWakeupEvent / ValidateWakeupEvent / CheckWakeup | 驱动→EcuM | EcuM.c:4492/4616, Callouts:528 | §8.5 |
| EcuM_GetPending/Validated/ExpiredWakeupEvents | BswM 读位表 | EcuM.c:3677/3842/3893 | §8.3.5 |
| EcuM_MainFunction | OS 周期 | EcuM.c:2880 | §8.4 |
| EcuM_AL_DriverInitZero/One、EcuM_StartOS、EcuM_ShutdownOS | callout | Callouts:244/275/319/173 | §8.6.2/8.6.3 |
| EcuM_McuSetMode、Enable/DisableWakeupSources、CheckRamHash、GenerateRamHash、AL_DriverRestartList | 睡眠 callout | Callouts:448/493/510/435/422/301 | §8.6.4 |
| EcuM_AL_Reset / AL_SwitchOff / OnGoOffOne/Two | 关机 callout（**空桩待实现**） | Callouts:217/204/160/191 | §8.6.3 |
| BswM_EcuM_CurrentState / CurrentWakeup | EcuM→BswM 上报 | EcuM.c 多处 | BswM SWS |

---

## 13. 学习要点与本工程待完善项 {#checklist}

1. **先认机制再读代码**：`ECUM_FIXED_BEHAVIOR` 决定你该读 EcuM 内部 switch 还是 BswM ESH 规则；本工程读后者。
2. **状态三层分离**：SWC 表达意愿（RunRequest/ShutdownTarget）→ BswM 仲裁状态 → EcuM 执行序列与唤醒位表。任何"状态不对"的问题按这三层逐层查。
3. **唤醒源三张位表**是 Flex 的通用货币：pending（待验证）、validated（确认唤醒）、expired（验证超时）；BswM 规则全部围绕它们和 ComM pending 做条件。
4. **NvM 等待在 BswM**：WAIT_FOR_NVM + 6000 周期双定时器（WriteAll/CancelWriteAll），对应 Fixed 机制里 EcuM 内部的 WaitOnNvM 逻辑。
5. **本工程空桩清单**（改配置或上实车前必须补）：`EcuM_AL_Reset`、`EcuM_AL_SwitchOff`、`EcuM_Enable/DisableWakeupSources`、`EcuM_CheckValidation`、`EcuM_GenerateRamHash`（CheckRamHash 恒 1）、`EcuM_AL_DriverRestartList`。其中 CheckValidation 空桩导致 CAN00 的 200 周期验证必然 expired。
6. **OffPreOS 中"OFF 改判 RESET"**（EcuM.c:5074-5093）是标准防丢唤醒的设计，面试/评审常问。
7. 中断与调度锁的配对：`EcuM_GlobalSuspend/Restore` 保证 `Mcu_SetMode` 前后不丢唤醒中断；`GetResource(ECUM_SLEEP_RESOURCE)` 保证睡眠序列不被任务打断（EcuM.c:857/975）。

---

## 附录 A：标准截图索引（PDF 页码 → 文件） {#reference}

| 图 | 页 | 文件 |
|---|---|---|
| Fig 1 阶段总览 | 29 | images/p029_fig01_EcuM阶段总览.png |
| Fig 2 模块关系 | 32 | images/p032_fig02_模块关系.png |
| Fig 3 STARTUP | 34 | images/p034_fig03_STARTUP阶段.png |
| Fig 4 StartPreOS | 36 | images/p036_fig04_StartPreOS序列.png |
| Fig 5 StartPostOS | 38 | images/p038_fig05_StartPostOS序列.png |
| Fig 7 SHUTDOWN | 43 | images/p043_fig07_SHUTDOWN阶段.png |
| Fig 8 OffPreOS | 45 | images/p045_fig08_OffPreOS序列.png |
| Fig 9 OffPostOS | 46 | images/p046_fig09_OffPostOS序列.png |
| Fig 10 SLEEP | 47 | images/p047_fig10_SLEEP阶段.png |
| Fig 11 GoSleep | 48 | images/p048_fig11_GoSleep序列.png |
| Fig 12 Halt | 50 | images/p050_fig12_Halt序列.png |
| Fig 13 Poll | 52 | images/p052_fig13_Poll序列.png |
| Fig 14 WakeupRestart | 54 | images/p054_fig14_WakeupRestart序列.png |
| Fig 15 唤醒源状态 | 55 | images/p055_fig15_唤醒源状态.png |
| Fig 16 WakeupValidation | 59 | images/p059_fig16_WakeupValidation序列.png |
| Fig 35 模式处理架构 | 90 | images/p090_fig35_ECU模式处理架构.png |
| Fig 36 BootTarget | 92 | images/p092_fig36_BootTarget选择.png |
| Fig 40 CAN 收发器中断唤醒 | 162 | images/p162_fig40_CAN收发器中断唤醒.png |
| Fig 43 CAN 唤醒验证 | 166 | images/p166_fig43_CAN唤醒验证.png |

![Figure 35 – Architectural Components of ECU Mode Handling（PDF p90）](images/p090_fig35_ECU模式处理架构.png)

![Figure 36 – Selection of Boot Targets（PDF p92）](images/p092_fig36_BootTarget选择.png)

（完）
