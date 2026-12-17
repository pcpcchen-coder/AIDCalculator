# Sim — DSX Air 系統模擬（v2.1）

> 版本：v2.1（2026-12-17）｜對應程式：`contracts/sim.ts`、`contracts/sim-defaults.ts`、`api/engine/sim.ts`、`api/routers/sim.ts`、`src/pages/Sim.tsx`、`src/components/sim/*`

把平台從「規劃」推到「可執行模擬」。`/sim` 頁面執行**時序共模擬**：供電（SST 800V→電網→BESS）× 冷卻（一階熱）× 工作負載（WFQ＋checkpoint dip）× 電網（TOU/需量/電壓帶）× λ 多目標最佳化。可直接**匯入 DSX Air topology JSON**（`format/content.nodes/content.links/content.oob`），自動推導 fabric 規模並做 **BGP clos full-mesh 檢查**。

## 1. 系統邊界與對接

```
DSX Air topology.json ──→ deriveFabric（GPU/機架/leaf/spine/rail）──┐
                                                              ├─→ 時序共模擬（dt=5s）
參數表（分級：公開規格/假設/設計選擇）─────────────────────────┘   ├─→ 常數操作點掃描
                                                              ├─→ PPO 策略（內建訓練）
                                                              └─→ BGP clos 檢查
```

- **DSX Air 匯出格式**：`{format:"JSON", title, content:{nodes, links, oob}}`（docs.nvidia.com/dsx-air/custom-topology）。`deriveFabric` 依節點命名（`leaf-p<rail>-r<rack>`、`spine-*`、server）推導 GPU 數、機架、leaf/spine、rail；未提供 topology 時使用內建 fabric 摘要（4096 GPU／16 rack）。
- **BGP 檢查**：靜態驗證每個 leaf 是否 full-mesh 連到所有 spine（clos 必要條件）。實際 BGP 協定收斂由 DSX Air 端驗證，本平台對映其 topology 做結構檢查，結果顯示於 KPI（`bgpConverged`／`bgpViolations`）。

## 2. 子系統模型

### 2.1 工作負載與排程（WFQ＋checkpoint dip）

- Job：64–2048 GPU、泊松到達（間隔 ~300s）、持續 300–1800s、租戶權重 3:2:1。
- 排程（`scheduleAt`，功率為貨幣）：全部 active job 先給 `minSpeed`，加總超過容量時**等比例縮放**（嚴格不超 cap）；job 功耗 = `gpus × gpuPowerW × (0.05 + 0.95·speed)`。
- checkpoint dip：每 `ckptPeriodS`（600s）發生、持續 `ckptDurationS`（10s）、速度乘 `ckptSpeedFactor`（0.55）。
- greedy 錯峰：`staggerS` 到達延遲，降低同時啟動的功率衝擊。

### 2.2 供電（SST→BESS→電網）

- **SST**：5 MW、800 V、η=0.98（OCP 公開規格）；輕載跌落、droop、ride-through 為假設。`pcap` 為 SST 額定的操作上限比例。
- **可用 IT 功率**：`availItMw = pcap·rated / (1/η + coolFrac)`，再換算 GPU 上限（排程容量）。
- **BESS**：4 MWh/4 MW、η_rt=0.96、SOC 0.10–0.95、ramp 500 kW/s。控制：削峰（demand>cap 放電）＋ bias（負=尖峰額外放電／正=離峰充電上限）＋離峰自動回充（SOC<0.55）。`bessDispatch` 實現 ramp 與 SOC 硬限制。
- **電網**：20 MVA、R 0.09 / X 0.12 pu 弱饋線、電壓帶 0.95–1.05、TOU 電價＋需量電費。併網上限 `min(SST cap, 0.95·MVA)`；超出者計為**不滿足能量**。

### 2.3 AC 潮流（單匯流排 Thevenin 等效）

`solveBusVoltagePu`：Thevenin 源 E=1 pu 經 Z=R+jX 供負載 P，牛頓迭代解 `R·V² − E·R·V + P·Z² = 0`；不收斂時以線性近似 `ΔV ≈ P·Z` 外插（短路容量近似），輸出母線電壓 pu 並判定電壓帶違規秒數。

### 2.4 冷卻（一階熱）

- 供液溫一階追蹤熱負載：滿載 ~42°C，時間常數 τ=900s。
- 冷卻功耗 = `heatLoad / COP × (1 + pumpShare)`（COP 5.5、泵浦 1.5%）。
- GPU/液冷負載平滑：一階低通 τ≈30s，避免階梯功率造成不切實際的瞬時壓降。

### 2.5 Token 模型

- 三級吞吐（8B/70B/405B），代表層級 70B；吞吐 ∝ `speed^0.85`。
- KPI `tokPerKwh = totalTokens / gridEnergyKwh`。

### 2.6 λ 多目標與硬閘門

- 目標：`λ_token·tok/kWh − λ_cost·cost − λ_voltage·violS − λ_unmet·unmetMwh`。
- 硬閘門：`maxVoltageViolS`、`minSoc`、`maxUnmetMwh`（掃描可行性判定）。

## 3. 控制策略

### 3.1 常數操作點常數操作點掃描

掃描 `pcap ∈ {0.7,0.75,0.8} × bias ∈ {−0.55,−0.3,0} MW`（ramp 0.79 固定），回傳每點 tok/kWh、電壓違規秒數與可行性（硬閘門）。範例一結果（24h、4096 GPU、20 MVA 弱饋線）：

| pcap | bias | tok/kWh | 電壓違規 | 觀察 |
|---|---|---|---|---|
| 0.7 | −0.55 | 2.29M | 43,640s | 放電 bias 略升 tok 但惡化電壓 |
| 0.75 | 0 | 2.12M | 26,915s | **bias=0（不放電）電壓違規最低** |
| 0.8 | 0 | 2.07M | 58,070s | pcap 過高 → 弱饋線壓降加劇 |

**關鍵發現**：在 20 MVA 弱饋線下，任何操作點都無法完全避免電壓違規；但「BESS 不放電」明顯降低違規（26.9k vs 58.1k 秒）——BESS 在弱電網的價值主要是**緩衝功率衝擊**而非套利。

### 3.2 PPO 策略（平台內建）

- State（8 維）：SOC、時刻（sin/cos）、IT 負載、電壓、TOU、active job 數、佇列長、累計違規。
- Action（3 維）：pcap、bessBias、ramp（範圍對映 `[actionLow, actionHigh]`）。
- 訓練：內建隨機搜索＋策略改進（於 trainSeed 上以 λ 加權目標評估，高斯擾動爬山，≤60 迭代）；held-out 以 evalSeed 評估。
- Reward：token 項（吞吐/kWh）＋電費＋電壓＋SOC＋平滑，權重見 `ppo.reward`。

## 4. KPI 定義

| KPI | 定義 |
|---|---|
| totalTokens | Σ tok/s × dt |
| energyKwh | Σ gridImport × dt（kWh） |
| tokPerKwh | totalTokens / energyKwh |
| electricityCost | Σ grid × TOU(h)（含需量另計） |
| voltageViolS | 母線電壓出帶累計秒數 |
| unmetMwh | 需求超過 gridCap＋BESS 放電的累計能量 |
| peakGridMw | 最大併網功率 |
| avgPue | 平均 grid / 平均 IT |
| bgpConverged | clos full-mesh 結構檢查（null=未提供 topology） |

## 5. API（`sim.*`）

| Procedure | 型別 | 說明 |
|---|---|---|
| `sim.defaults` | query | 範例一參數（含 paramGrades 分級標示） |
| `sim.run` | mutation | 執行模擬（輸入 SimInput，回傳 SimResult：constant/ppo/opSweep/fabric/conclusion） |
| `sim.save` / `sim.list` / `sim.get` / `sim.delete` | — | 模擬情境儲存（`sim_runs` 表） |

## 6. 範例一結果摘要（內建種子，24h）

| 策略 | tok/kWh | 電壓違規 | 不滿足能量 | PUE | 電費 |
|---|---|---|---|---|---|
| 常數（pcap 0.75 / bias −0.55） | 2.21M | 41,370s | 10.2 MWh | 1.03 | $6,830 |
| PPO（內建訓練） | 1.95M | 46,345s | 0 MWh | 1.18 | $7,680 |

**結論**：動態 PPO 未超越常數最佳版（與你 RL 訓練的發現一致：常數操作點已接近最適）；PPO 以略低 tok/kWh 換取 **0 不滿足能量**，在供電受限場景下較穩健。BGP clos 結構檢查通過（4 leaf × 4 spine full-mesh）。

## 7. 限制與後續

- AC 潮流為單匯流排 Thevenin 等效（適合弱饋線站級評估）；多母線／分散式 BESS 需更完整潮流。
- PPO 訓練為內建近似（隨機搜索＋策略改進），非完整 PPO（無 value function/GAE）；介面已對齊 state/action/reward 維度，可平滑換成正式訓練後端。
- BGP 為結構檢查；協定級收斂請以 DSX Air 為準。
- Token 模型以 70B 為代表；多模型混合可於 `tokenModel.tiers` 擴充權重。
