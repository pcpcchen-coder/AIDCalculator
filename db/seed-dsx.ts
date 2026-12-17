/**
 * DSX v2 種子資料：NVIDIA DSX Ready 合格設備＋DSX 模型參數
 * 規格來源（2026-09/10 公開資料）：
 *  - Vertiv CoolChip CDU 2300kW datasheet SL-80607（2.3 MW @ 4°C ATD，首款 DSX Ready CDU，2026-09-21）
 *  - LG Electronics 2.6 MW CDU（DSX Ready，2026-09-22）
 *  - Trane / LiquidStack GigaModular CDU（最高 14 MW @ 4°C approach，DSX Ready，2026-09-28）
 *  - Hitachi Energy BESS（WD4 PCS＋電池，5 MW AC / 10 MWh，DSX Ready BESS，2026-09-22）
 *  - LG Energy Solution Vertech JF2 2HR/4HR AC Link（5 MW AC / 10 MWh，DSX Ready BESS）
 *  - Tesla Megapack 2XL（1.93 MW AC / 3.85 MWh，DSX Ready BESS）
 */
import type { SeedEquipment, SeedParameter } from "./seed-data";

export const seedDsxEquipment: SeedEquipment[] = [
  // ---- Giga 級 CDU（DSX Ready，液對液；DSX Ready 門檻 ≥2.3 MW）----
  {
    name: "Vertiv CoolChip CDU 2300", vendor: "Vertiv", category: "cdu_giga",
    capacityKw: 2300, peakPowerConsumptionKw: 35, efficiency: null,
    heightM: 2.4, widthM: 1.2, depthM: 1.2, accessAreaShare: 0.2, generation: "2026",
    sourceUrl: "https://www.vertiv.com/4aaa06/globalassets/shared/vertiv-coolchipcdu-2300kw-_datasheet_global-english_sl-80607.pdf",
    notes: "DSX Ready 首款合格 CDU（2026-09-21）。額定 2300 kW @ 4°C ATD，液對液 In-Row，支援洩漏偵測。",
    isCustom: false, engineEligible: true,
  },
  {
    name: "LG Electronics CDU 2.6MW", vendor: "LG Electronics", category: "cdu_giga",
    capacityKw: 2600, peakPowerConsumptionKw: 40, efficiency: null,
    heightM: 2.3, widthM: 1.4, depthM: 1.2, accessAreaShare: 0.2, generation: "2026",
    sourceUrl: "https://www.lg.com",
    notes: "DSX Ready 合格 CDU（2026-09-22）。LG 合格系列 600kW/1MW/2.6MW，僅 2.6MW 達 DSX Ready（≥2.3MW 門檻）。",
    isCustom: false, engineEligible: true,
  },
  {
    name: "LiquidStack GigaModular CDU（Trane）", vendor: "Trane Technologies", category: "cdu_giga",
    capacityKw: 14000, peakPowerConsumptionKw: 210, efficiency: null,
    heightM: 2.4, widthM: 6.0, depthM: 2.4, accessAreaShare: 0.2, generation: "2026",
    sourceUrl: "https://www.trane.com/commercial/north-america/us/en/about-us/newsroom/press-releases/liquidstack-giga-modular-cdu.html",
    notes: "DSX Ready 合格（2026-09-28）。模組化平台，可擴充至 14 MW @ 4°C approach；較列級 CDU 節省最高 20% CapEx；支援 Vera Rubin 及以上世代。",
    isCustom: false, engineEligible: true,
  },
  // ---- BESS（DSX Ready；NVIDIA 參考設計掛 34.5kV 中壓匯流排）----
  {
    name: "Hitachi Energy BESS（WD4 PCS＋電池）", vendor: "Hitachi Energy", category: "bess",
    capacityKw: 5000, peakPowerConsumptionKw: null, efficiency: 0.95,
    heightM: 2.6, widthM: 12.2, depthM: 2.4, accessAreaShare: 0.2, generation: "2026",
    sourceUrl: "https://www.hitachienergy.com/us/en/news-and-events/features/2026/09/hitachi-energy-s-battery-energy-storage-system-qualifies-as-nvidia-dsx-ready-bess",
    notes: "DSX Ready BESS（2026-09-22 首批）。5 MW AC / 10 MWh（2 小時率），grid-forming，支援負載緩衝、需量反應、電壓穿越與黑啟動。",
    isCustom: false, engineEligible: true,
  },
  {
    name: "LG Energy Solution Vertech JF2 AC Link", vendor: "LG Energy Solution", category: "bess",
    capacityKw: 5000, peakPowerConsumptionKw: null, efficiency: 0.95,
    heightM: 2.6, widthM: 12.2, depthM: 2.4, accessAreaShare: 0.2, generation: "2026",
    sourceUrl: "https://www.datacenterfrontier.com/design/article/55410513/nvidias-dsx-ready-brings-power-and-cooling-into-the-ai-factory-blueprint",
    notes: "DSX Ready BESS。5 MW AC / 10 MWh LFP（2HR/4HR AC Link；模組化 2.5 MW / 5.1 MWh 儲能塊），grid-forming、AI 負載平滑。",
    isCustom: false, engineEligible: true,
  },
  {
    name: "Tesla Megapack 2XL", vendor: "Tesla", category: "bess",
    capacityKw: 1930, peakPowerConsumptionKw: null, efficiency: 0.94,
    heightM: 2.6, widthM: 8.6, depthM: 1.7, accessAreaShare: 0.2, generation: "2026",
    sourceUrl: "https://pv-magazine-usa.com/2026/09/24/nvidia-launches-bess-qualification-program-for-ai-data-centers-names-just-tesla-lg-hitachi/",
    notes: "DSX Ready BESS。1.93 MW AC / 3.85 MWh。",
    isCustom: false, engineEligible: true,
  },
  // ---- 800 VDC 供電（NVIDIA Kyber 世代方向）----
  {
    name: "Vertiv PowerDirect 800 VDC 整流櫃", vendor: "Vertiv", category: "rectifier_800vdc",
    capacityKw: 1000, peakPowerConsumptionKw: null, efficiency: 0.985,
    heightM: 2.2, widthM: 1.0, depthM: 1.2, accessAreaShare: 0.2, generation: "2026",
    sourceUrl: "https://www.vertiv.com",
    notes: "800 VDC 直流供電整流級（規劃參考值；依 Vertiv 800 VDC 架構公開指南建模）。AC→800VDC，單櫃 1 MW。",
    isCustom: false, engineEligible: true,
  },
  {
    name: "Delta 800 VDC Power Shelf", vendor: "Delta Electronics", category: "rectifier_800vdc",
    capacityKw: 550, peakPowerConsumptionKw: null, efficiency: 0.98,
    heightM: 2.0, widthM: 0.6, depthM: 1.2, accessAreaShare: 0.2, generation: "2026",
    sourceUrl: "https://www.deltaww.com",
    notes: "台達 800VDC 電源架（SC26 展出 grid-to-chip 系列；規劃參考值），對應 Kyber 世代機架級直流配電。",
    isCustom: false, engineEligible: true,
  },
  {
    name: "800 VDC 母線槽（5000A）", vendor: "Vertiv", category: "busbar_800vdc",
    capacityKw: 4000, peakPowerConsumptionKw: null, efficiency: 0.995,
    heightM: 0.3, widthM: 0.3, depthM: 3.0, accessAreaShare: 0.1, generation: "2026",
    sourceUrl: "https://www.nvidia.com/en-us/data-center/technologies/800-vdc/",
    notes: "Kyber 世代 800 VDC 母線（參考 Vera Rubin 機架母排額定 5,000A+ 之公開分析）。",
    isCustom: false, engineEligible: true,
  },
  // ---- DSX 冷卻：乾冷卻器（近零水耗閉環）----
  {
    name: "Trane Continuum Giga Dry Cooler", vendor: "Trane Technologies", category: "dry_cooler",
    capacityKw: 2500, peakPowerConsumptionKw: 50, efficiency: null,
    heightM: 3.0, widthM: 12.0, depthM: 2.4, accessAreaShare: 0.2, generation: "2026",
    sourceUrl: "https://investors.tranetechnologies.com/news-and-events/news-releases/news-release-details/2025/Trane-Technologies-Unveils-Industrys-First-Comprehensive-Thermal-Management-System-Reference-Design-for-Gigawatt-Scale-NVIDIA-AI-Factories/default.aspx",
    notes: "DSX 乾冷卻器（閉環、零蒸發水耗；對應 Trane Continuum / 250MW 參考設計 #506/#507 之乾冷單元，容量為規劃參考值）。",
    isCustom: false, engineEligible: true,
  },
];

/** DSX Ready 設備名單（seed 後回寫 dsx_ready 旗標） */
export const DSX_READY_NAMES: string[] = [
  "Vertiv CoolChip CDU 2300",
  "LG Electronics CDU 2.6MW",
  "LiquidStack GigaModular CDU（Trane）",
  "Hitachi Energy BESS（WD4 PCS＋電池）",
  "LG Energy Solution Vertech JF2 AC Link",
  "Tesla Megapack 2XL",
  "Vertiv PowerDirect 800 VDC 整流櫃",
  "Trane Continuum Giga Dry Cooler",
];

export const DSX_VENDOR_META: Record<string, { country?: string; website?: string; featured?: boolean }> = {
  "Hitachi Energy": { country: "瑞士", website: "https://www.hitachienergy.com" },
  "LG Electronics": { country: "韓國", website: "https://www.lg.com" },
  "LG Energy Solution": { country: "韓國", website: "https://www.lgensol.com" },
  Tesla: { country: "美國", website: "https://www.tesla.com" },
  "Trane Technologies": { country: "愛爾蘭", website: "https://www.trane.com" },
};

export const seedDsxParameters: SeedParameter[] = [
  { key: "dsx_network_overhead", value: 0.03, unit: "ratio", category: "DSX IT", description: "網路/儲存/管理對 IT 負載的附加比例（DSX IT 負載 = 機架功率 × (1+此值)）" },
  { key: "dsx_supply_temp_c", value: 45, unit: "°C", category: "DSX 冷卻", description: "冷卻液供液溫度（DSX：Vera Rubin 支援最高 45°C，達成乾冷免費冷卻）" },
  { key: "dsx_dry_approach_c", value: 8, unit: "°C", category: "DSX 冷卻", description: "乾冷卻器趨近溫度；環境溫 ≤ 供液溫−approach 時 100% 免費冷卻" },
  { key: "dsx_tower_baseline_wue", value: 1.8, unit: "L/kWh", category: "DSX 冷卻", description: "傳統冷卻水塔基準 WUE（蒸發式），用於 DSX 節水量對照" },
  { key: "dsx_trim_wue", value: 1.2, unit: "L/kWh", category: "DSX 冷卻", description: "Trim chiller（蒸發輔助）WUE" },
  { key: "dsx_trim_cop", value: 5, unit: "COP", category: "DSX 冷卻", description: "Trim chiller 性能係數" },
  { key: "dsx_cdu_pump_share", value: 0.015, unit: "ratio", category: "DSX 冷卻", description: "CDU 泵浦功耗佔熱負載比例" },
  { key: "dsx_dry_fan_share", value: 0.02, unit: "ratio", category: "DSX 冷卻", description: "乾冷卻器風扇功耗佔免費冷卻負載比例" },
  { key: "dsx_bess_dod", value: 0.9, unit: "ratio", category: "DSX Flex", description: "BESS 放電深度（DoD）" },
  { key: "dsx_bess_eff", value: 0.95, unit: "ratio", category: "DSX Flex", description: "BESS 往返效率" },
];
