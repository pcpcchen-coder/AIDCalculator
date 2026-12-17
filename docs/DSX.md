# NVIDIA DSX 架構與引擎模型（v2 核心文件）

> 版本：v2.0（2026-12-17）｜對應程式：`contracts/dsx.ts`、`api/engine/dsx.ts`、`api/routers/dsx.ts`

本文件說明本平台如何對應 **NVIDIA DSX** 的各項要求，並定義 DSX 引擎的計算模型、參數與資料來源。DSX 是 NVIDIA 於 GTC 2026（Computex 主題演講，2026-06-01）發表的 AI 工廠平台，涵蓋「設計—模擬—部署—營運」全生命週期，目標是 **最大化每瓦 token 產出（tokens per watt）**。

---

## 1. DSX 平台支柱 → 本平台對應

### 1.1 DSX Reference Design

世代化、經驗證的 AI 工廠設計，涵蓋運算／網路／儲存／廠務。

平台實作（`contracts/dsx.ts` → `DSX_PLATFORM_SPECS`）：

| 平台 | GPU/rack | Max-Q | Max-P | 設施 kW/GPU | tokens/MW 指標 | 液冷 | 供液上限 |
|---|---|---|---|---|---|---|---|
| GB300 NVL72（Blackwell Ultra） | 72 | 132 kW | 142 kW | 2.2 | 1.0× | 100% | 45°C |
| Vera Rubin NVL72 | 72 | 190 kW | 230 kW | 2.5 | 2.5× | 100% | 45°C |

- 規模檢核：DSX 參考範圍為 100 MW–數 GW（合規項 `scale`）。
- 機架密度檢核：DSX 機櫃範圍 100–250 kW（合規項 `rack-density`）。

### 1.2 DSX MaxLPS（動態功率分配）

協調 GPU／機架／工作負載層級的功率，在固定電力預算內提高 token 產出。NVIDIA 公布：同電力預算最高 **+40% GPU**；CoreWeave／Google Cloud／Lambda 等均採用。

平台實作：
- 功率模式：Max-Q（能效）／Max-P（效能），直接決定機架功率。
- `maxlpsHeadroom ∈ [0, 0.4]`：同電力可增佈 GPU = `floor(gpuCount × headroom)`（KPI `maxlpsExtraGpus`）。
- tokens/MW 指標：以 GB300 NVL72 = 1.0 為基準的相對產出指標。

### 1.3 DSX Flex（電網互動）

將 AI 工廠從靜態負載轉為彈性電網資源：需量反應、負載削減、價格訊號、再生能源協調。DSX Ready BESS（Hitachi Energy、LG Energy Solution、Tesla）掛於 34.5 kV 中壓匯流排，提供負載緩衝、電壓穿越、黑啟動。

平台實作（`computeDsxFlex`）：

```
BESS 能量 (MWh) = facilityDraw(MW) × (bessMinutes / 60) / (DoD × 往返效率)
BESS 功率 (MW)  = facilityDraw(MW)              # 1C 配置
可削減負載 (MW)  = itLoad(MW) × shedRatio
電網事件：
  要求降載 depth(MW) = facilityDraw × gridEventDepth
  BESS 續航 (h)     = bessEnergy / depth
  未滿足能量 (MWh)  = depth × max(0, eventHours − 續航)
  token 損失比例     = 未滿足能量 / (facilityDraw × eventHours)
```

參數：`dsx_bess_dod`（0.9）、`dsx_bess_eff`（0.95）。

### 1.4 NVIDIA 800 VDC 供電架構

Kyber 世代方向：800 VDC 直流配電，減少轉換級數與銅用量（同功率電流降低）。

平台實作（`DSX_POWER_CHAINS`）：由負載端回推各級損耗 `loss = downstream × (1/η − 1)`。

| 級 | 415 VAC 傳統鏈 | 800 VDC 鏈 |
|---|---|---|
| 1 | 中壓變壓器 η=0.99 | 中壓變壓器 η=0.99 |
| 2 | UPS 雙轉換 η=0.955 | 整流櫃 AC→800VDC η=0.985 |
| 3 | PDU 變壓配電 η=0.985 | 800VDC 母線 η=0.995 |
| 4 | 機架 PSU η=0.94 | 機架內 DC/DC η=0.96 |
| **端到端** | **≈ 88.7%** | **≈ 93.1%** |

800 VDC 時輸出銅用量節省 45%（`DSX_800VDC_COPPER_SAVING`，參考值）。

### 1.5 DSX 冷冷卻（閉環液冷＋乾冷卻器）

DSX Reference Design：100% 液冷、供液溫度最高 45°C、閉環迴路＋室外乾冷卻器（無蒸發），設施冷卻用水近零。NVIDIA：2 GW 規模每日節水 5,400 萬升（≈ 18 萬戶日用水）。

平台實作（`computeDsxCooling`）：

```
熱負載 = itLoad
免費冷卻極限 = 供液溫 − 趨近溫度（dsx_dry_approach_c = 8°C）
  ambient ≤ 極限 → 免費冷卻 100%
  ambient > 極限 → 線性遞減（最低 70%），其餘由 trim chiller 負擔
trimChiller(MW) = 熱負載 × (1 − 免費冷卻覆蓋率)
冷卻功耗 = 熱負載 × (CDU 泵浦 1.5% + 乾冷風扇 2% × 免費覆蓋率) + trim / COP(5)
每日用水 (L) = trim 冷卻負載(kW) × trim WUE(1.2 L/kWh) × 24
每日節水 (L) = 熱負載(kW) × 水塔基準 WUE(1.8) × 24 − 每日用水
WUE = 每日用水 / 24 / IT 負載(kWh)
```

CDU 選型優先 DSX Ready（`cdu_giga` 類；門檻 ≥2.3 MW），乾冷卻器亦以 DSX Ready 優先；數量含安全餘裕與冗餘（N+r／xN/y 解析沿用 v1 `parseRedundancy`）。

### 1.6 DSX POD（模組化預製）

504 GPU/pod 的工廠預製模組，現場部署目標約 14 天。

平台實作：部署模式 `dsx_pod` 時，GPU 數以 504 整數化（pods = ⌈gpus/504⌉ → gpus = pods×504）；`hybrid`／`stick_built` 於合規清單標示。

### 1.7 DSX Sim / Air / OS / Exchange

- **DSX Sim**（數位孿生）：本平台之配置演算＋Layout Studio 即為設計前模擬層；合規清單 `sim-os-exchange` 提供指引。
- **DSX Air**：雲端基礎設施映射與部署驗證（文件指引）。
- **DSX OS**：開源基礎設施生命週期管理（文件指引）。
- **DSX Exchange**：IT/OT 安全資料交換（AsyncAPI schema；文件指引，見 docs.nvidia.com/dsx）。

### 1.8 DSX Ready

設備資格計畫（首波類別：CDU、BESS）。本平台於 `equipment.dsx_ready` 標記，型錄與冷卻 BOM 顯示徽章；合規項 `ready` 檢核關鍵冷卻選型是否皆具資格。

**已收錄之 DSX Ready 設備**（`db/seed-dsx.ts`）：

| 設備 | 類別 | 規格 | 資格日期 |
|---|---|---|---|
| Vertiv CoolChip CDU 2300 | cdu_giga | 2.3 MW @ 4°C ATD（datasheet SL-80607） | 2026-09-21（首款） |
| LG Electronics CDU 2.6MW | cdu_giga | 2.6 MW | 2026-09-22 |
| LiquidStack GigaModular（Trane） | cdu_giga | 可擴充至 14 MW @ 4°C approach | 2026-09-28 |
| Hitachi Energy BESS（WD4 PCS） | bess | 5 MW AC / 10 MWh（2hr） | 2026-09-22 |
| LGES Vertech JF2 AC Link | bess | 5 MW AC / 10 MWh（2.5 MW/5.1 MWh 儲能塊） | 2026-09-22 |
| Tesla Megapack 2XL | bess | 1.93 MW AC / 3.85 MWh | 2026-09-22 |
| Trane Continuum Giga Dry Cooler | dry_cooler | 閉環零蒸發（容量為規劃參考值） | — |
| Vertiv PowerDirect 800 VDC 整流櫃 | rectifier_800vdc | 1 MW（規劃參考值） | — |
| Delta 800 VDC Power Shelf | rectifier_800vdc | 550 kW（SC26 展出；規劃參考值） | — |
| 800 VDC 母線槽 5000A | busbar_800vdc | 4 MW（參考 Kyber 公開分析） | — |

---

## 2. 引擎管線（`computeDsxFactory`）

```
input ─→ computeDsxIt      （平台/規模/功率模式/POD 整數化/MaxLPS）
      ─→ computeDsxCooling （CDU/乾冷選型、免費冷卻、trim、水耗）
      ─→ computeDsxPower   （供電鏈級聯、損耗、PUE、併網容量）
      ─→ computeDsxFlex    （BESS、可削載、電網事件模擬）
      ─→ computeKpis       （12 項 KPI）
      ─→ checkDsxCompliance（12 項合規檢查）
```

### IT 規模（`computeDsxIt`）

```
rackKw    = Max-P ? rackKwMaxP : rackKwMaxQ
itLoad(kW) = rackCount × rackKw × (1 + dsx_network_overhead)
gpu_count 模式：racks = ⌈gpus/72⌉
it_power_mw 模式：racks = round(targetMW×1000 / (rackKw×(1+overhead)))
pods 模式：gpus = pods × 504 → racks = gpus/72
dsx_pod 部署：gpus 以 504 整數化
MaxLPS：extraGpus = ⌊gpus × headroom⌋
```

### PUE

```
PUE = (itLoad + 配電損耗 + 冷卻功耗) / itLoad
```

### 12 項合規檢查（`checkDsxCompliance`）

| # | key | 支柱 | 檢查 | 判定 |
|---|---|---|---|---|
| 1 | liquid | Reference Design | IT 100% 液冷 | 平台屬性 |
| 2 | supply-temp | Reference Design | 供液 ≤45°C | 參數 |
| 3 | water | Reference Design | 閉環乾冷近零水耗 | 免費覆蓋率/WUE |
| 4 | power-arch | 800 VDC | 採 800 VDC | pass/warn |
| 5 | rack-density | Reference Design | 機架 100–250 kW | pass/warn |
| 6 | pod | DSX POD | POD 模組化對齊 | pass/info/warn |
| 7 | maxlps | DSX MaxLPS | 動態功率餘裕 >0 | pass/warn |
| 8 | flex | DSX Flex | BESS＋可削載 | pass/warn/fail |
| 9 | pue | MaxLPS | PUE ≤1.2 | pass/warn/fail |
| 10 | ready | DSX Ready | 冷卻選型具資格 | pass/warn |
| 11 | scale | Reference Design | ≥100 MW 參考規模 | pass/info |
| 12 | sim-os-exchange | Sim/Air/OS/Exchange | 軟體層導入指引 | info |

---

## 3. tRPC API（`dsx.*`）

| 端點 | 型別 | 說明 |
|---|---|---|
| `dsx.platforms` | query | DSX IT 平台定義清單 |
| `dsx.run` | mutation | 產生 DSX 配置（輸入 `DsxGenerateInput`，回傳 `DsxGenerateResult`） |
| `dsx.saveDesign` | mutation | 儲存情境（`dsx_designs` 表） |
| `dsx.listDesigns` | query | 情境清單（最近 50） |
| `dsx.deleteDesign` | mutation | 刪除情境 |
| `dsx.readyEquipment` | query | DSX Ready 設備清單 |

範例（tRPC batch HTTP）：

```bash
curl -X POST 'http://localhost:3000/api/trpc/dsx.run?batch=1' \
  -H 'Content-Type: application/json' \
  -d '{"0":{"json":{"platform":"vr_nvl72","scale":{"target":"gpu_count","gpus":4032},"powerMode":"max_q","maxlpsHeadroom":0.2,"deployment":"dsx_pod","powerArch":"hvdc_800vdc","ambientC":35,"safetyMargin":0.1,"redundancy":{"cdus":"N+1","dryCoolers":"N+1","powerChain":"2N"},"flex":{"bessMinutes":10,"shedRatio":0.25,"gridEventHours":2,"gridEventDepth":0.2}}}}'
```

對應輸出（節錄）：IT 10.96 MW / 56 rack / 8 POD；800 VDC 端到端 93.1%；PUE 1.109；WUE 0；每日節水 47.3 萬升；BESS 2.37 MWh；合規 10 pass / 2 info。

---

## 4. 資料庫變更（v2）

- `equipment` 新增欄位 `dsx_ready TINYINT(1) NOT NULL DEFAULT 0`（ensureDb 欄位漂移防護自動補欄位）。
- 新表 `dsx_designs`（id / name / input JSON / result JSON / created_at）。
- 增量種子：DSX Ready 設備 10 筆、DSX 參數 10 個（`dsx_*`，可於「參數管理」調整）、DSX Ready 旗標回寫。

## 5. 資料來源

- NVIDIA DSX 平台總覽與技術定義 — nvidia.com/en-us/data-center/products/dsx/
- DSX Flex 文件（DPS/Exchange schema）— docs.nvidia.com/dsx
- DSX 生態系與冷卻／水耗數據 — NVIDIA Newsroom（2026-10-21）
- GB300 NVL72 機架功率（132–142 kW）— NVIDIA Enterprise Reference Architecture／OEM（Supermicro、Lenovo）
- Vera Rubin NVL72 機架功率（190 kW Max-Q / 230 kW Max-P）與 2.5 kW/GPU 廠務比率 — NVIDIA 公開簡報與分析師彙整（2026）
- DSX Ready CDU/BESS 規格與日期 — Vertiv（SL-80607）、Trane Technologies（2026-09-28 新聞稿）、Hitachi Energy（2026-09-22）、pv-magazine-usa（2026-09-24）、DataCenterFrontier（2026-10-08）
- DSX POD（504 GPU、14 天）— NVIDIA DSX POD 公開說法（2026）

> 免責：平台數值供研究與前期規劃演示；標示「規劃參考值」之規格以原廠最新公告為準。
