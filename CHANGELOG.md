# CHANGELOG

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
