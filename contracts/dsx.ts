/**
 * DSX 共用型別與常數（前端與後端共用）
 * 對應 NVIDIA DSX 平台（GTC 2026 發表）之 AI Factory 架構要求：
 *  - DSX Reference Design（Vera Rubin DSX AI Factory / GB300 NVL72）
 *  - DSX POD（模組化預製、504 GPU/pod）
 *  - DSX MaxLPS（動態功率分配，固定電力下最高 +40% GPU）
 *  - DSX Flex（電網互動：BESS、需量反反應、負載削減）
 *  - NVIDIA 800 VDC 供電架構（Kyber 世代）
 *  - 100% 液冷、45°C 供液、閉環＋乾冷卻器（近零水耗）
 *  - DSX Ready 設備資格
 * 資料來源：nvidia.com/en-us/data-center/products/dsx、docs.nvidia.com/dsx、
 * NVIDIA Newsroom（2026-10-21）、合作夥伴公開規格（Vertiv/Trane/Hitachi Energy 等）。
 */

// ---------------- IT 平台世代（DSX Reference Design） ----------------
export const DSX_PLATFORMS = ["gb300_nvl72", "vr_nvl72"] as const;
export type DsxPlatformId = (typeof DSX_PLATFORMS)[number];

export interface DsxPlatformSpec {
  id: DsxPlatformId;
  name: string;
  generation: string;
  gpusPerRack: number;
  /** Max-Q（能效最佳化）與 Max-P（效能最大化）機架功率 kW */
  rackKwMaxQ: number;
  rackKwMaxP: number;
  /** 單 GPU 設施功率（NVIDIA 公布之廠務比率，kW/GPU） */
  facilityKwPerGpu: number;
  /** tokens/MW 相對指標（GB300 NVL72 = 1.0 基準） */
  tokensPerMwIndex: number;
  liquidCooled: boolean;
  /** 最高供液溫度 °C（DSX：45°C） */
  maxSupplyTempC: number;
  sourceUrl: string;
}

export const DSX_PLATFORM_SPECS: Record<DsxPlatformId, DsxPlatformSpec> = {
  gb300_nvl72: {
    id: "gb300_nvl72",
    name: "NVIDIA GB300 NVL72",
    generation: "2025",
    gpusPerRack: 72,
    rackKwMaxQ: 132,
    rackKwMaxP: 142,
    facilityKwPerGpu: 2.2,
    tokensPerMwIndex: 1.0,
    liquidCooled: true,
    maxSupplyTempC: 45,
    sourceUrl: "https://www.nvidia.com/en-us/data-center/products/dsx/",
  },
  vr_nvl72: {
    id: "vr_nvl72",
    name: "NVIDIA Vera Rubin NVL72",
    generation: "2026",
    gpusPerRack: 72,
    rackKwMaxQ: 190,
    rackKwMaxP: 230,
    facilityKwPerGpu: 2.5,
    tokensPerMwIndex: 2.5,
    liquidCooled: true,
    maxSupplyTempC: 45,
    sourceUrl: "https://www.nvidia.com/en-us/data-center/products/dsx/",
  },
};

export const DSX_PLATFORM_LABELS: Record<DsxPlatformId, string> = {
  gb300_nvl72: "GB300 NVL72（Blackwell Ultra）",
  vr_nvl72: "Vera Rubin NVL72",
};

// ---------------- 功率模式（DSX MaxLPS） ----------------
export const DSX_POWER_MODES = ["max_q", "max_p"] as const;
export type DsxPowerMode = (typeof DSX_POWER_MODES)[number];
export const DSX_POWER_MODE_LABELS: Record<DsxPowerMode, string> = {
  max_q: "Max-Q（能效最佳化）",
  max_p: "Max-P（效能最大化）",
};

/** DSX MaxLPS：固定電力預算下可增加 GPU 佈建的上限（NVIDIA 公布最高 +40%） */
export const DSX_MAXLPS_GPU_HEADROOM_MAX = 0.4;

// ---------------- 部署模式（DSX POD） ----------------
export const DSX_DEPLOYMENT_MODES = ["stick_built", "hybrid", "dsx_pod"] as const;
export type DsxDeploymentMode = (typeof DSX_DEPLOYMENT_MODES)[number];
export const DSX_DEPLOYMENT_LABELS: Record<DsxDeploymentMode, string> = {
  stick_built: "傳統自建（Stick-built）",
  hybrid: "混合預製（Hybrid）",
  dsx_pod: "DSX POD 模組化預製",
};

/** DSX POD：每個預製模組的 GPU 數（Vera Rubin 504-GPU pod） */
export const DSX_POD_GPUS = 504;
/** DSX POD 單一模組現場部署目標天數（原廠公開說法：約 14 天） */
export const DSX_POD_DEPLOY_DAYS = 14;

// ---------------- 供電架構（800 VDC） ----------------
export const DSX_POWER_ARCHS = ["legacy_415vac", "hvdc_800vdc"] as const;
export type DsxPowerArch = (typeof DSX_POWER_ARCHS)[number];
export const DSX_POWER_ARCH_LABELS: Record<DsxPowerArch, string> = {
  legacy_415vac: "傳統 415 VAC 交流配電",
  hvdc_800vdc: "NVIDIA 800 VDC 直流架構",
};

/** 供電鏈各級效率（端到端效率為各級乘積） */
export interface PowerChainStage {
  key: string;
  label: string;
  efficiency: number;
}

export const DSX_POWER_CHAINS: Record<DsxPowerArch, PowerChainStage[]> = {
  legacy_415vac: [
    { key: "mv_transformer", label: "中壓變壓器", efficiency: 0.99 },
    { key: "ups", label: "UPS（雙轉換）", efficiency: 0.955 },
    { key: "pdu", label: "PDU 變壓配電", efficiency: 0.985 },
    { key: "psu", label: "機架 PSU（AC/DC）", efficiency: 0.94 },
  ],
  hvdc_800vdc: [
    { key: "mv_transformer", label: "中壓變壓器", efficiency: 0.99 },
    { key: "rectifier", label: "整流櫃（AC→800 VDC）", efficiency: 0.985 },
    { key: "busbar", label: "800 VDC 母線分配", efficiency: 0.995 },
    { key: "rack_dcdc", label: "機架內 DC/DC（800V→負載）", efficiency: 0.96 },
  ],
};

/** 800 VDC 相對傳統交流的銅用量節省比例（同功率下電流降低，參考值 45%） */
export const DSX_800VDC_COPPER_SAVING = 0.45;

// ---------------- 冷卻（DSX：閉環液冷＋乾冷卻器） ----------------
export const DSX_HEAT_REJECTION = ["dry_loop", "dry_plus_trim"] as const;
export type DsxHeatRejection = (typeof DSX_HEAT_REJECTION)[number];
export const DSX_HEAT_REJECTION_LABELS: Record<DsxHeatRejection, string> = {
  dry_loop: "閉環乾冷卻器（近零水耗）",
  dry_plus_trim: "乾冷卻器＋尖峰機械補冷（Trim chiller）",
};

/** 免費冷卻判定：乾冷卻器趨近溫度（approach），供液 45°C − approach = 最高可用環境溫 */
export const DSX_DRY_APPROACH_C = 8;
/** 傳統冷卻水塔基準 WUE（L/kWh，蒸發式），用於計算 DSX 節水量 */
export const DSX_TOWER_BASELINE_WUE = 1.8;
/** Trim chiller（蒸發輔助）WUE */
export const DSX_TRIM_WUE = 1.2;
/** DSX 參考基準：2 GW 規模每日節水 54,000,000 L（NVIDIA Newsroom） */
export const DSX_REFERENCE_WATER_SAVING_L_PER_DAY_AT_2GW = 54_000_000;

// ---------------- DSX Flex（電網互動） ----------------
export interface DsxFlexInput {
  /** BESS 備援時間（分鐘，0 = 不配置） */
  bessMinutes: number;
  /** 可參與電網削載的 IT 負載比例（0–0.5） */
  shedRatio: number;
  /** 電網事件模擬：事件時長（小時） */
  gridEventHours: number;
  /** 電網事件模擬：要求降載深度（0–0.5） */
  gridEventDepth: number;
}

export const DEFAULT_DSX_FLEX: DsxFlexInput = {
  bessMinutes: 10,
  shedRatio: 0.25,
  gridEventHours: 2,
  gridEventDepth: 0.2,
};

// ---------------- DSX 設備類別（擴充既有 8 類） ----------------
export const DSX_EQUIPMENT_CATEGORIES = ["cdu_giga", "bess", "rectifier_800vdc", "busbar_800vdc"] as const;
export type DsxEquipmentCategory = (typeof DSX_EQUIPMENT_CATEGORIES)[number];
export const DSX_EQUIPMENT_CATEGORY_LABELS: Record<DsxEquipmentCategory, string> = {
  cdu_giga: "Giga 級 CDU（DSX Ready）",
  bess: "BESS 儲能系統（DSX Flex）",
  rectifier_800vdc: "800 VDC 整流櫃",
  busbar_800vdc: "800 VDC 母線槽",
};

// ---------------- 產生器產生器輸入/輸出 ----------------
export type DsxScaleTarget =
  | { target: "gpu_count"; gpus: number }
  | { target: "it_power_mw"; powerMw: number }
  | { target: "pods"; pods: number };

export interface DsxGenerateInput {
  platform: DsxPlatformId;
  scale: DsxScaleTarget;
  powerMode: DsxPowerMode;
  /** MaxLPS 動態功率餘裕（0–0.4），用於固定電力下擴充 GPU */
  maxlpsHeadroom: number;
  deployment: DsxDeploymentMode;
  powerArch: DsxPowerArch;
  /** 設置地點最高環境溫度（判定免費冷卻與 trim chiller） */
  ambientC: number;
  safetyMargin: number;
  redundancy: { cdus: string; dryCoolers: string; powerChain: string };
  flex: DsxFlexInput;
}

export const DEFAULT_DSX_REDUNDANCY = {
  cdus: "N+1",
  dryCoolers: "N+1",
  powerChain: "2N",
} as const;

export interface DsxItResult {
  platform: DsxPlatformId;
  platformName: string;
  powerMode: DsxPowerMode;
  rackKw: number;
  gpuCount: number;
  rackCount: number;
  pods: number;
  /** MaxLPS 固定電力擴充後的額外 GPU 數 */
  maxlpsExtraGpus: number;
  itLoadMw: number;
  /** NVIDIA 廠務比率 sanity 指標（kW/GPU） */
  facilityKwPerGpu: number;
}

export interface DsxCoolingResult {
  heatLoadMw: number;
  cdu: { name: string; vendor: string | null; count: number; unitCapacityKw: number; dsxReady: boolean } | null;
  dryCooler: { name: string; vendor: string | null; count: number; unitCapacityKw: number; dsxReady: boolean } | null;
  /** 免費冷卻達成率（0–1），其餘由 trim chiller 負擔 */
  freeCoolingShare: number;
  trimChillerMw: number;
  coolingOverheadMw: number;
  waterLitersPerDay: number;
  /** 對照傳統冷卻水塔基準的每日節水量 */
  waterSavedLitersPerDay: number;
  wue: number;
  supplyTempC: number;
}

export interface DsxPowerStageResult {
  key: string;
  label: string;
  efficiency: number;
  lossMw: number;
}

export interface DsxPowerResult {
  arch: DsxPowerArch;
  stages: DsxPowerStageResult[];
  endToEndEfficiency: number;
  distributionLossMw: number;
  facilityDrawMw: number;
  gridConnectionMw: number;
  copperSavingShare: number;
  pue: number;
}

export interface DsxFlexResult {
  bessEnergyMwh: number;
  bessPowerMw: number;
  sheddableMw: number;
  /** 電網事件模擬結果 */
  gridEvent: {
    depthMw: number;
    durationHours: number;
    bessRideThroughHours: number;
    unmetMwh: number;
    tokenLossShare: number;
  };
}

export interface DsxKpis {
  facilityMw: number;
  pue: number;
  wue: number;
  gpuCount: number;
  rackCount: number;
  pods: number;
  tokensPerMwIndex: number;
  waterLitersPerDay: number;
  waterSavedLitersPerDay: number;
  gridConnectionMw: number;
  bessEnergyMwh: number;
  copperSavingShare: number;
  /** 規模是否在 DSX 參考範圍（100 MW–數 GW） */
  inReferenceScale: boolean;
}

// ---------------- DSX 合規檢查清單 ----------------
export type DsxComplianceStatus = "pass" | "warn" | "fail" | "info";

export interface DsxComplianceItem {
  key: string;
  pillar: string; // 對應 DSX 支柱
  requirement: string;
  status: DsxComplianceStatus;
  detail: string;
}

export interface DsxGenerateResult {
  input: DsxGenerateInput;
  parameterSnapshot: Record<string, number>;
  it: DsxItResult;
  cooling: DsxCoolingResult;
  power: DsxPowerResult;
  flex: DsxFlexResult;
  kpis: DsxKpis;
  compliance: DsxComplianceItem[];
  createdAt: string;
}
