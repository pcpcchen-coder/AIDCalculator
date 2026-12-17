# Sim — DSX Air 系統模擬（v2.2）

> 版本：v2.2（2026-12-17）｜整合「電網×資料中心協同模擬完整報告」方法與數值
> 對應程式：`contracts/sim.ts`、`contracts/sim-defaults.ts`、`api/engine/sim.ts`、`api/routers/sim.ts`、`src/pages/Sim.tsx`、`src/components/sim/*`

把平台從「規劃」推到「可執行模擬」。`/sim` 頁面執行**時序共模擬**：供電（SST 800V→電網→BESS）× 冷卻（一階熱）× 工作負載（WFQ＋checkpoint dip）× 電網（TOU/需量/電壓帶）× λ 多目標最佳化。可直接**匯入 DSX Air topology JSON**，自動推導 fabric 規模並做 **BGP clos full-mesh 檢查**。

v2.2 整合《電網×資料中心協同模擬完整報告》的六輪實驗成果：**const-optimal 三件套**（pcap 0.75＋BESS 充電 bias −0.55 MW＋ramp 0.79）為內建操作點，並對齊其參數、KPI 與「動態 RL 未超越常數版」的結論。

## 1. 整合重點（來自報告）

| 面向 | 整合內容 |
|---|---|
| **定案操作點** | `CONST_OPTIMAL = { pcap: 0.75, bessBiasMw: −0.55, ramp: 0.79 }`（報告輪次 6 RL 發現後固定成常數） |
| **GPU 功率模型** | P ∝ 0.35＋0.65·speed（取代舊 0.05＋0.95） |
| **token 分級** | 依 job 規模：≤128 GPU→8B 6,000 tok/s/GPU；≤512→70B 2,200；>512→405B 700；吞吐 ∝ speed^0.85，dip 期間功率與進度同步 |
| **checkpoint 錯峰** | none/random/greedy；greedy 選與運行中 job dip 窗功率加權重疊最少的相位 |
| **排程** | 嚴格 WFQ 准入＋水位填充（min-share 後按權重加碼）；EMS power cap 硬截斷 |
| **電壓越限定義** | 低於 UV2 跳脫門檻（0.90 pu）累計秒數（對齊報告；0.95 為 UV1 告警） |
| **UV 保護** | UV1：<0.95 持 5s 告警；UV2：<0.90 持 1s 跳一台 SST（可重複） |
| **BESS 機制** | 需量目標削峰＋充電 bias（SOC 維持高檔，尖峰才能持續放電）；對齊報告「bess_cap 持續可用」 |
| **SST** | N+1 台數（預設 3 台，可用 =(count−1)×額定）；η=0.98、輕載跌落 0.07 |
| **KPI 擴充** | jobs、Jain、slowdown、kWh/job、ramp10 p99、UV1/UV2、minVoltagePu |

## 2. 系統邊界（對齊報告）

```
DSX Air topology.json ──→ deriveFabric（GPU/機架/leaf/spine/rail）──┐
                                                              ├─→ 時序共模擬（dt=5s）
參數表（分級：公開規格/假設/設計選擇）─────────────────────────┘   ├─→ 常數操作點掃描
                                                              ├─→ PPO 策略（內建訓練）
                                                              └─→ BGP clos 檢查
```

- **DSX Air 只驗證網路 control plane**（topology、BGP/NVUE）；功率模型（SST、電網、BESS、冷卻、排程）在本地模擬，不放入 DSX 節節點。兩邊以 topology（pod/rail 結構）銜接，功率結論不來自 DSX、網路結論不來自本地模型——與報告邊界一致。
- **BGP 檢查**：靜態驗證每個 leaf 是否 full-mesh 連到所有 spine（clos 必要條件）。報告已在真實 DSX Air 驗證 8/8 switch BGP Established、ECMP、ping 3/3。

## 3. 子系統模型

### 3.1 工作負載與排程
- Job：64–2048 GPU、Poisson 到達（主場景 mean 200s）、全速 duration U(600,3600)s、租戶權重 3:2:1。
- 排程（`scheduleAt`）：嚴格 WFQ 准入（min-share gpus×minSpeed 放得下才收）＋水位填充（權重比例加碼 minSpeed→1）。EMS power cap 硬截斷（IT 超可用供電時等比例壓速）。
- checkpoint dip：每 600s、持續 10s、速度×0.55（功率與進度同步）；greedy 錯峰相位指派。
- 放置政策：`split iff E[wait] > duration × (1/0.8 − 1)`（threshold，輪次3定案）；電網壓力 gain3。

### 3.2 供電（SST→BESS→電網）
- **SST**：N+1、單台 5 MW/800V/η=0.98；輕載跌落 0.07；pcap 為可用容量操作上限比例。
- **可用 IT 功率**：`availItMw = pcap × (count−1) × rated / (1/η + coolFrac)`；排程容量以需量目標 `0.75×cap` 為上限（BESS 削峰補尖峰）。
- **BESS**：4 MWh/4 MW、η_rt=0.96、SOC 0.10–0.95、ramp 500 kW/s。削峰（demand>demandTarget 放電）＋充電 bias（SOC<0.85 時充電留緩衝）＋離峰回充。
- **電網**：20 MVA、R 0.09/X 0.12 pu 弱饋線、電壓帶 0.95–1.05、TOU＋需量費。gridCap = min(demandTarget, 0.95·MVA)；超出者計不滿足能量。

### 3.3 AC 潮流（Thevenin 等效）
`solveBusVoltagePu`：牛頓迭代解 `R·V² − E·R·V + P·Z² = 0`，不收斂時線性外插 `ΔV≈P·Z`。輸出母線電壓 pu，計 UV1 告警（<0.95/5s）、UV2 跳脫（<0.90/1s）、電壓越限秒數（<0.90）。

### 3.4 冷卻（一階熱）
供液溫一階追蹤熱負載（τ=900s）；冷卻功耗 = heatLoad/COP×(1+pumpShare)（COP 5.5、泵浦 1.5%）；SST 損耗熱匯入。

### 3.5 Token 模型
分級吞吐（8B/70B/405B）× speed^0.85 ×（dip 因子含於 speed）；tok/kWh = totalTokens / gridEnergyKwh。

## 4. 控制策略與結論

- **常數操作點掃描**：`pcap ∈ {0.7,0.75,0.8} × bias ∈ {−0.55,−0.3,0}`，回傳 tok/kWh、電壓越限、可行性（硬閘門）。
- **PPO**：state 8 維（SOC/時刻/IT/電壓/TOU/active/queue/累計違規）、action 3 維（pcap/bias/ramp）；內建隨機搜索＋策略改進（訓練用前 2h，held-out 完整 horizon）。

**結論（對齊報告）**：動態 PPO 未超越常數最佳版（PPO 1.15M vs 常數 1.39M tok/kWh）——RL 是「找設定的人」，常數操作點已接近最適。最佳可行操作點 pcap 0.75–0.8、bias −0.55 MW、ramp 0.79。

## 5. KPI 定義

| KPI | 定義 |
|---|---|
| totalTokens / tokPerKwh | Σ tok/s×dt / gridEnergyKwh |
| jobsCompleted | 完成 job 數 |
| jainIndex | 租戶正規化服務量公平性（1=完全均等） |
| slowdown | 平均（完成時間/全速時間） |
| kwhPerJob | energyKwh / jobsCompleted |
| voltageViolS | 母線電壓 <0.90 pu 累計秒數（UV2 門檻） |
| minVoltagePu | 最低母線電壓 |
| ramp10P99 | 10s 窗 PCC ramp p99（MW/min） |
| uv1Alarms / uv2Trips | UV1 告警（<0.95/5s）/ UV2 跳脫（<0.90/1s） |
| peakGridMw / avgPue | 最大併網 / 平均 grid÷IT |
| bgpConverged | clos full-mesh 結構檢查（null=未提供 topology） |

## 6. API（`sim.*`）

| Procedure | 型別 | 說明 |
|---|---|---|
| `sim.defaults` | query | 範例一參數（含 paramGrades 分級） |
| `sim.run` | mutation | 執行模擬（SimInput → SimResult：constant/ppo/opSweep/fabric/conclusion） |
| `sim.save` / `sim.list` / `sim.get` / `sim.delete` | — | 模擬情境儲存（`sim_runs` 表） |

## 7. 限制（對齊報告揭露）

- 全部行為級模型（SST 行為模型、Thevenin 電網、RC 熱網路），非 EMT；看系統行為，不能取代實廠保護整定。
- 需量費與電價為假設值；token 分級與 speed^0.85 為假設值；相對比較才是重點。
- PPO 為內建推論型近似（隨機搜索＋策略改進），非完整 PPO（無 value function/GAE）；介面對齊 state/action/reward 維度，可平滑換正式訓練後端。
- BGP 為結構檢查；協定級收斂以 DSX Air 為準。
- EMS power cap 以硬截斷實現（報告為軟上限＋admission，同語意比較不受影響）。


