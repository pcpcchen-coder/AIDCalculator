# CHANGELOG

## v2.2 — 2026-12-17（Sim 整合《電網×資料中心協同模擬完整報告》）

### 整合（方法與數值對齊報告六輪實驗）

- **const-optimal 三件套**為內建操作點：`CONST_OPTIMAL = { pcap 0.75, BESS 充電 bias −0.55 MW, ramp 0.79 }`（報告輪次 6 RL 發現後固定成常數）
- **GPU 功率模型**改為 P ∝ 0.35＋0.65·speed（報告 DVFS 模型）
- **token 分級**依 job 規模：≤128 GPU→8B 6,000 tok/s/GPU、≤512→70B 2,200、>512→405B 700；dip 期間功率與進度同步縮放（2026-12-17 修正對齊）
- **checkpoint 錯峰**：none/random/greedy 相位指派（greedy 最小功率加權重疊；報告 ramp10 p99 −24% 機制）
- **排程**改嚴格 WFQ 准入＋水位填充；EMS power cap 硬截斷
- **電壓越限定義**對齊報告：低於 UV2 跳脫門檻（0.90 pu）累計秒數；**UV 保護**（UV1 <0.95/5s 告警、UV2 <0.90/1s 跳 SST 可重複）
- **BESS 機制**對齊 const-optimal：需量目標削峰＋充電 bias（SOC 維持高檔，尖峰持續放電）
- **SST N+1 台數**（預設 3 台，可用 =(count−1)×額定）；η=0.98、輕載跌落 0.07
- **KPI 擴充**：jobs、Jain 公平性、slowdown、kWh/job、ramp10 p99、UV1/UV2、minVoltagePu
- **工作負載對齊**：job U(600,3600)s、到達間隔 200s、SST 3 台 N+1

### 結論（對齊報告）

動態 PPO 未超越常數最佳版（PPO 1.15M vs 常數 1.39M tok/kWh）——RL 是操作點發現器，常數版已接近最適。

## v2.1 — 2026-12-17（Sim 模擬：DSX Air 對接＋時序共模擬）

### 新增

- **Sim 模擬（`/sim`）**：供電（SST 800V→電網→BESS）× 冷卻（一階熱）× 工作負載（WFQ＋checkpoint dip）× 電網（TOU/需量/電壓帶）× λ 多目標最佳化的時序共模擬
  - **DSX Air 對接**：匯入 topology JSON（format/content.nodes/links/oob）→ 自動推導 fabric（GPU/機架/leaf/spine/rail）
  - **BGP clos 檢查**：驗證 leaf–spine full-mesh（結構）；結果顯示於 KPI
  - **控制策略**：常數操作點掃描（pcap×bias 網格、硬閘門可行性）＋ PPO 策略（平台內建訓練，state/action 維度對齊）
  - **AC 潮流**：單匯流排 Thevenin 等效弱饋線（牛頓迭代＋線性外插）
  - **參數分級標示**：公開規格/假設/設計選擇（26 項）
  - 結果：KPI 卡、時間序列圖（功率/電壓/SOC/吞吐）、常數 vs PPO 對照、操作點掃描、結論
- 引擎 `api/engine/sim.ts`、路由 `api/routers/sim.ts`、表 `sim_runs`、文件 `docs/SIM.md`

### 驗證

- 範例一（24h、4096 GPU、20 MVA 弱饋線）：常數 2.21M tok/kWh、PPO unmet=0；動態 PPO 未超越常數最佳版（結論一致）；BGP clos 檢查通過

## v2.0 — 2026-12-17（NVIDIA DSX 架構改版）

### 新增

- **DSX 產生器（`/dsx`）**：以 NVIDIA DSX 架構為主軸的 AI 工廠配置產生
  - IT 平台世代：GB300 NVL72（132/142 kW Max-Q/P）、Vera Rubin NVL72（190/230 kW）
  - 規模目標：GPU 數／IT MW／POD 數；DSX POD 模式以 504 GPU/pod 整數化
  - DSX MaxLPS：Max-Q／Max-P 功率模式、0–40% 動態功率餘裕、tokens/MW 指標
  - 供電鏈：415 VAC vs NVIDIA 800 VDC（級聯效率、端到端損耗、45% 銅節省、併網容量）
  - DSX 冷卻：100% 液冷、45°C 供液、閉環乾冷卻器（近零水耗）、環境溫度判定 trim 補冷、每日節水量與 WUE
  - DSX Flex：BESS 容量（DoD/效率）、可削減負載、電網事件模擬（降載→BESS 續航→token 損失）
  - 12 項 DSX 合規檢查清單（pass/warn/fail/info）
  - 情境儲存／載入／刪除（`dsx_designs` 表）、JSON 匯出
- **DSX Ready 設備**（10 筆，`equipment.dsx_ready` 旗標）：Vertiv CoolChip 2300、LG 2.6 MW CDU、LiquidStack GigaModular 14 MW、Hitachi Energy/LGES/Tesla BESS、800 VDC 整流櫃與母線槽、Trane Giga 乾冷卻器
- **DSX 參數**（10 個 `dsx_*`，參數管理頁可調）：供液溫度、趨近溫度、WUE 基準、BESS DoD/效率等
- **文件**：`docs/DSX.md`（架構對應＋公式＋來源）、README 重寫、Docs 頁新增「NVIDIA DSX（v2）」章節
- 首頁新增 DSX v2 入口卡；品牌更新為 AIDCalculator；三語字典新增 dsx 群組

### 保留

- DCGen 傳統模式（`/generator`，arXiv:2604.09616 式 1–19）、型錄/參數/算法管理、Layout Studio

### 技術

- 新增 `contracts/dsx.ts`、`api/engine/dsx.ts`、`api/routers/dsx.ts`、`db/seed-dsx.ts`
- ensureDb：欄位漂移防護新增 `dsx_ready`；增量種子含 DSX 設備與參數
- tRPC 新增 `dsx.*` 六個端點（詳 docs/API.md）

## v1.5.3 — 2026-08-18

- DB 初始化重試＋錯誤鏈＋`/api/health` TCP 探測；配置圖工作室；三語介面；型錄擴充（台達全系列）
