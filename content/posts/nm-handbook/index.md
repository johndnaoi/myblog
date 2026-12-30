+++
title = "NM 网络管理：CanNm 状态机与 LIGHT 变体对照手册"
date = "2026-12-26T09:00:00+08:00"
draft = false
description = "理解 CanNm 的模式、状态与定时器，并与工程中的 LIGHT 变体对照。"
tags = ["NM", "CanNm", "网络管理", "LIGHT"]
categories = ["NM 网络管理"]
modules = ["nm"]
collection = "nm"
directions = ["cannm", "autosar"]
chapter = "reference"
lab = "nm"
topic = "reference"
icon = "activity"
eyebrow = "NM / COMPLETE HANDBOOK"
shortTitle = "NM 完整手册"
weight = 90
sourceNote = "根据个人学习文档整理，保留原文结构、工程配置、代码位置与 17 张配图。本次未重新核验工程源码；文中的标准概括与工程结论请结合原始规范、编译路径和配置复核。"
editorialNote = "CanNm 规范的简化教学模型，不代表该工程实际运行了 NM。原文工程配置为 ComM LIGHT，无 Nm/CanNm 协议栈；PDU 字段位置与完整跳转条件需查具体配置和标准。"
+++

> [阅读模块导读](/posts/nm-coordinated-sleep/) · [打开配套动态演示](/lab/nm/)

> 结合工程现状与 AUTOSAR 标准文档整理，供学习使用。与《EcuM状态管理学习文档》《BswM状态机管理学习文档》配套阅读。
>
> - **工程**：`S32K144_Start_new_IAR`
> - **标准**：`AUTOSAR_SWS_CANNetworkManagement.pdf`
>   （AUTOSAR CP Release 4.4.0，共 96 页；截图页码为 PDF 页码）
> - **动态状态图**：同目录 [NM动态状态图.html](/lab/nm/)，浏览器打开可点击事件、观察状态跳转与定时器动画。

---

## 0. 先说结论：本工程没有运行 NM 协议栈 {#project-boundary}

核查证据（全部可复现）：

| 证据 | 位置 | 结论 |
|---|---|---|
| 编译依赖记录中**没有** Nm/CanNm/NmOsek 的 `.d` 文件（BswM/ComM 都有） | `Appl\dep\` 目录 | 三个模块源码**未参与编译** |
| ComM 通道 NmType = `COMM_LIGHT_NMTYPEOFCHANNEL` | `Appl\GenData\ComM_Cfg.h:319,334,384` | 通信保持用 **NM LIGHT**（ComM 内部定时器），不是总线 NM |
| `COMM_EXISTS_FULL_NMTYPEOFCHANNEL=STD_OFF`、`COMM_NMSUPPORTOFCHANNEL=STD_OFF` | `ComM_Cfg.h:317,172` | ComM 不会调用 `Nm_NetworkRequest/Release`，也收不到 Nm 通知 |
| Nm 生成配置残留 1 个通道，函数表指向 `CanNm_*`，但工程**无 CanNm 源码/配置** | `Appl\GenData\Nm_Cfg.c:144-147`、`BSW\` 目录无 CanNm | 配置模板残留，链接不会包含 |
| `BSW\Nm`、`BSW\NmOsek` 源码存在 | 目录列表 | 交付包自带，未启用 |

因此本文按你的要求：**以 AUTOSAR CanNm 规范为主线讲解状态机**，配标准截图与自绘动态图；工程侧只讲"NM LIGHT 替代实现"和"若要启用真 NM 需要补什么"。

---

## 1. NM 协议栈分层（标准 §4/§5） {#stack}

![Figure 4-1 AUTOSAR NM Stack on CAN（PDF p12）](images/p012_fig4_1_NM协议栈.png)

![Figure 5-1 Dependencies（PDF p13）](images/p013_fig5_1_模块依赖.png)

三层分工：

- **ComM**：面向用户的通信管理（FULL/SILENT/NO_COM 请求仲裁），决定"要不要通信"；
- **Nm（NM Interface）**：与总线无关的协调层（多通道协调、网关同步、状态上报），把 ComM 请求转给具体 BusNm；
- **BusNm（CanNm/UdpNm/FrNm/LinNm/J1939Nm…）**：总线专属协议状态机。CAN 上是 **CanNm**：靠周期 NM PDU 维持"网络清醒"，靠超时进入睡眠。

本工程只有 ComM 一层在跑（LIGHT 变体），Nm/CanNm 缺位——见 §6。

---

## 2. CanNm 状态机规范讲解（§7.2，p23–27） {#states}

CanNm 有 **3 个模式、5 个状态**：

```
Network Mode ──┬─ Repeat Message State
               ├─ Normal Operation State
               └─ Ready Sleep State
Prepare Bus-Sleep Mode ── (Prepare Bus-Sleep State)
Bus-Sleep Mode ────────── (Bus-Sleep State)
```

### 2.1 Network Mode（§7.2.1，p23–25） {#network-mode}

![7.2.1 Network Mode（PDF p23）](images/p023_sec7_2_1_NetworkMode.png)
![7.2.1 续（PDF p24）](images/p024_sec7_2_1_NetworkMode续.png)
![7.2.1 续2（PDF p25）](images/p025_sec7_2_1_NetworkMode续2.png)

进入 Network Mode 的入口：`CanNm_NetworkRequest`（本地要通信）、`CanNm_PassiveStartUp`（被动启动）、或**收到 NM PDU**（别人还醒着）。内部三状态：

| 状态 | 行为 | 离开条件 |
|---|---|---|
| **Repeat Message** | 以 **Immediate/快速周期**（`CanNmImmediateNmCycleTime`，发 `CanNmImmediateNmTransmissions` 次）广播 NM PDU，让全网尽快知道自己醒了；CBV 的 Repeat Message Request 位可置位 | 快速发送完成 + `CanNmRepeatMessageTime` 到期 → Normal Operation（若网络仍被请求）或 Ready Sleep（若已释放） |
| **Normal Operation** | 按 `CanNmMsgCycleTime` 周期发 NM PDU；**每收到一帧 NM PDU 就重启 NM-Timeout Timer**（`CanNmTimeoutTime`） | `CanNm_NetworkRelease` → Ready Sleep；收到 Repeat Message Request 位 → 回 Repeat Message |
| **Ready Sleep** | **停发** NM PDU，但继续监听；NM-Timeout Timer 仍在跑 | 定时器到期 → Prepare Bus-Sleep；收到 NM PDU/本地 NetworkRequest → 回 Normal Operation/Repeat Message |

**核心思想**：只要总线上还有任何节点在发 NM PDU，所有节点的 NM-Timeout Timer 就被不断重启，谁也无法睡；**最后一个释放网络的节点**停发后，全网定时器同时走完，一起睡。这就是"协调睡眠"。

### 2.2 Prepare Bus-Sleep（§7.2.2，p26） {#prepare-bus-sleep}

![7.2.2 Prepare Bus-Sleep（PDF p26）](images/p026_sec7_2_2_PrepareBusSleep.png)

- 进入：Ready Sleep 下 NM-Timeout Timer 到期；
- 行为：通知上层（`Nm_PrepareBusSleepIndication`→ComM），启动 `CanNmWaitBusSleepTime`；**仍监听总线**；
- 离开：等待期内收到 NM PDU 或本地 NetworkRequest → 回 Network Mode（Repeat Message）；等待期走完 → Bus-Sleep。
- 意义：给上层一段"收尾窗口"（存 NvM、关外设），与 EcuM/BswM 的 WAIT_FOR_NVM 语义呼应。

### 2.3 Bus-Sleep（§7.2.3，p27） {#bus-sleep}

![7.2.3 Bus-Sleep（PDF p27）](images/p027_sec7_2_3_BusSleep.png)

- 进入：Prepare Bus-Sleep 等待期满；通知 `Nm_BusSleepIndication`；
- 行为：停发停收（收发器进 standby/sleep），节点可掉电/休眠；
- 离开：**总线唤醒**（收到 NM PDU 或唤醒帧）或本地 `CanNm_NetworkRequest`/`PassiveStartUp` → Network Mode（Repeat Message）。

### 2.4 标准 UML 状态图（§7.20，Figure 7-5，p50）

![Figure 7-5 CanNm Algorithm（PDF p50）](images/p050_fig7_5_CanNm算法状态图.png)

这张图是上面文字的官方汇总，注意边上的 API 名（`CanNm_NetworkRequest` 等）与定时器名。**动态版**见 [NM动态状态图.html](/lab/nm/)：点击左侧事件按钮即可看到对应跳转高亮、定时器倒计时与 NM PDU 发送动画。

---

## 3. NM PDU 与协调算法细节 {#pdu-timers}

### 3.1 PDU 格式（§7.6，Figure 7-1/7-2，p30–31） {#pdu-format}

![Figure 7-1 NM PDU 格式（PDF p30）](images/p030_fig7_1_NMPDU格式.png)
![Figure 7-2 Control Bit Vector（PDF p31）](images/p031_fig7_2_CBV.png)

- **Byte0 = Source Node Identifier**（配置或 `CanNmNodeDetection` 动态分配）；
- **Byte1 = Control Bit Vector（CBV）**：bit0 Repeat Message Request、bit3 NM Coordinator Sleep Ready、bit4 Active Wakeup、bit6 Partial Network Information 等；
- 其余字节 = UserData（可携带应用数据，`CanNmUserDataEnabled`）。

### 3.2 发送/接收与定时器重启（§7.7，p32–33） {#tx-rx}

![7.7.1 发送（PDF p32）](images/p032_sec7_7_1_发送.png)
![7.7.2 接收（PDF p33）](images/p033_sec7_7_2_接收.png)

- 发送：周期到 → `PduR_CanNmTransmit`；进入 Repeat Message 时用 immediate 周期连发；
- 接收：`CanNm_RxIndication` → **重启 NM-Timeout Timer** + 解析 CBV（Repeat Message Request → 进 Repeat Message；Sleep Ready 位用于协调器同步 §7.9.7）。

### 3.3 总线负载降低（§7.8，p34–35）

`CanNmBusLoadReductionEnabled`：Normal Operation 下若连续收到他人 NM PDU，可**跳过自己的发送**（随机退避 `CanNmBusLoadReductionActive/Passive`），减少总线负载；但 NM-Timeout 仍靠收帧重启。示例见 Figure 11-1/11-2（p94–95）：

![Figure 11 示例（PDF p94）](images/p094_fig11_示例1.png)
![Figure 11 示例续（PDF p95）](images/p095_fig11_示例2.png)

### 3.4 时序参数汇总（§7.19，p49）

![7.19 时序汇总（PDF p49）](images/p049_sec7_19_时序汇总.png)

关键约束（学习必背）：`CanNmMsgCycleTime` < `CanNmTimeoutTime`；`CanNmWaitBusSleepTime` 给上层收尾；`CanNmRepeatMessageTime` ≥ immediate 发送总时长；`CanNmRemoteSleepIndTime` 用于检测"别人都睡了"（§7.9.1）。

### 3.5 发送/接收/协调时序（§9，p68–69）

![9.1/9.2 发送接收（PDF p68）](images/p068_seq_发送接收.png)
![9.3 NM 协调（PDF p69）](images/p069_seq_NM协调.png)

---

## 4. 工程侧现状：NM LIGHT 是怎么"替代"NM 的 {#light}

本工程 ComM 通道配置为 LIGHT（`ComM_Cfg.h:334,384`，`NmLightDuration=50` 个主函数周期）。代码链路（`BSW\ComM\ComM.c`）：

```
用户释放 FULL_COM 请求 → ComM 状态机进入 READY_SLEEP 相关 transition
 └─ ComM_TF_NetReq_ReadyS()                     ComM.c:3176
     └─ LIGHT: ComM_SetNmLightTimer(Channel, NmLightDuration=50)   :3186
        （FULL 变体才会调 Nm_NetworkRelease :3196 —— 本工程不编译）
ComM_MainFunction → ComM_ChannelHandleTimers()   :5468
 └─ NmLightTimer 每周期减1                        :5514
     减到0 → ComM_BusComModeReq = NO_COM_NO_PENDING_REQUEST        :5518
ComM_ChannelStateTransition()                    :5398
 └─ 定时器>0 且无 FULL 请求 → 保持当前状态（"保持清醒"窗口）        :5411-5417
     定时器==0 → 按 TransitionTable 走向 NO_COM                    :5423-5441
```

**语义对照**：NM LIGHT 的 50 周期定时器 ≈ CanNm 的 `CanNmTimeoutTime` 的"单机简化版"——**没有总线 NM PDU、没有收帧重启、没有多节点协调**，只是"请求释放后再保持通信一段时间再关"。所以：

- 本工程 CAN 睡眠协调靠 **CanSM + BswM ESH 规则 + EcuM 睡眠序列**（见 EcuM 文档 §6），不靠 NM PDU；
- 若整车网络要求"跟随总线 NM 报文睡眠"，当前配置**不满足**，需要启用 CanNm（见 §5）。

---

## 5. 若要启用真 NM：需要补什么（学习/改配置清单） {#enable-nm}

1. **加入 CanNm 模块**源码与配置（`CanNmChannelConfig` 绑定 ComM 通道、Rx/Tx PDU 经 PduR/CanIf 路由、`CanNmTimeoutTime/MsgCycleTime/WaitBusSleepTime/RepeatMessageTime` 等）；
2. ComM 通道 `ComMNmVariant` 改 **FULL**（或者保留 LIGHT 但挂 Nm 协调，视需求），使 `ComM_Nm_NetworkStartIndication/NetworkModeIndication/PrepareBusSleepIndication/BusSleepIndication` 回调链生效（`ComM.c:5534+`，当前 `COMM_NMSUPPORTOFCHANNEL=STD_OFF` 不编译）；
3. **Nm 接口层**启用并正确生成函数表（当前残留表指向不存在的 CanNm，`Nm_Cfg.c:146`）；多通道协调需要时开 `NmCoordinatorSupportEnabled`；
4. BswM 增加 **Nm 状态规则**（`BswM_Nm_StateChangeNotification` 已存在于引擎 `BswM.c:3286`，当前无配置使用），把 NM 状态纳入 ESH 仲裁（例如 WAIT_FOR_NVM 前等 Nm ReadySleep）；
5. CanSM/CanTrcv 的睡眠路径与 NM 协调对齐（`CanSM_ControllerBusOff/唤醒` 与 Nm 指示的先后）。

---

## 6. 动态状态图使用说明 {#demonstration}

打开 [NM动态状态图.html](/lab/nm/)：

- 左侧按钮 = 事件/API（NetworkRequest、NetworkRelease、Rx NM PDU、NM-Timeout 到期、WaitBusSleep 到期、总线唤醒…）；
- 点击后：当前状态高亮、跳转边动画、右侧日志记录"事件→跳转→动作（发帧/停发/通知上层）"；
- 定时器条：NM-Timeout / WaitBusSleep / RepeatMessage 实时倒计时，收帧自动重启 NM-Timeout，直观演示"协调睡眠"；
- 顶部可切换"单节点视角/双节点视角"，双节点视角演示最后一个释放者决定全网睡眠时刻。

该图为**教学简化模型**，边与定时器语义取自标准 §7.2/§7.7/§7.19；完整边条件以 Figure 7-5 与规范条文为准。

---

## 附录 A：标准截图索引 {#reference}

| 图/章节 | 页 | 文件 |
|---|---|---|
| Fig 4-1 NM 协议栈 | 12 | images/p012_fig4_1_NM协议栈.png |
| Fig 5-1 模块依赖 | 13 | images/p013_fig5_1_模块依赖.png |
| §7.2.1 Network Mode | 23–25 | images/p023_…/p024_…/p025_….png |
| §7.2.2 Prepare Bus-Sleep | 26 | images/p026_sec7_2_2_PrepareBusSleep.png |
| §7.2.3 Bus-Sleep | 27 | images/p027_sec7_2_3_BusSleep.png |
| Fig 7-1 PDU 格式 | 30 | images/p030_fig7_1_NMPDU格式.png |
| Fig 7-2 CBV | 31 | images/p031_fig7_2_CBV.png |
| §7.7 发送/接收 | 32–33 | images/p032_…/p033_….png |
| §7.19 时序汇总 | 49 | images/p049_sec7_19_时序汇总.png |
| Fig 7-5 算法状态图 | 50 | images/p050_fig7_5_CanNm算法状态图.png |
| §9 时序图 | 68–69 | images/p068_seq_发送接收.png / p069_seq_NM协调.png |
| §11 示例 | 94–95 | images/p094_fig11_示例1.png / p095_fig11_示例2.png |

（完）


## 配套阅读 {#related}

- [EcuM · ECU 生命周期](/posts/ecum-handbook/)
- [BswM · 模式仲裁](/posts/bswm-handbook/)
- [NM · 网络管理](/posts/nm-handbook/)
- [ComM / CanSM · 通信链路](/posts/comm-cansm-handbook/)
