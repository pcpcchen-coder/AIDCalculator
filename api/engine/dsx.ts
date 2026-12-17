/**
 * DSX 演算引擎 — NVIDIA DSX AI Factory 配置產生（v2 核心）
 *
 * 模型依據 NVIDIA DSX 公開資料建構：
 *  - IT：NVL72 機架級系統（72 GPU/rack），Max-Q/Max-P 功率模式
 *  - MaxLPS：固定電力預算下的 GPU 擴充餘裕（上限 +40%）
 *  - 冷卻：100% 液冷、45°C 供液、閉環乾冷卻器（近零水耗）＋依環境溫度判定 trim chiller
 *  - 供電：傳統 415 VAC 鏈 vs NVIDIA 800 VDC 鏈（級聯效率、損耗、銅用量）
 *  - Flex：BESS 容量與電網事件模擬
 *  - POD：504 GPU/模組整數化
 */
import type {
  DsxComplianceItem,
  DsxCoolingResult,
  DsxFlexResult,
  DsxGenerateInput,
  DsxGenerateResult,
  DsxItResult,
  DsxKpis,
  DsxPowerResult,
  DsxPowerStageResult,
} from "../../contracts/dsx";
import {
  DSX_DRY_APPROACH_C,
  DSX_MAXLPS_GPU_HEADROOM_MAX,
  DSX_PLATFORM_SPECS,
  DSX_POD_GPUS,
  DSX_POWER_CHAINS,
  DSX_TOWER_BASELINE_WUE,
  DSX_TRIM_WUE,
  DSX_800VDC_COPPER_SAVING,
} from "../../contracts/dsx";
import { parseRedundancy } from "./dcgen";

// ---------------- 設備（引擎視圖） ----------------
export interface DsxEngineEquipment {
  id: number;
  name: string;
  vendorName: string | null;
  category: string;
  capacityKw: number;
  peakPowerConsumptionKw: number | null;
  efficiency: number | null;
  dsxReady: boolean;
}

export type DsxParams = Record<string, number>;

function round1(x: number) {
  return Math.round(x * 10) / 10;
}
function round2(x: number) {
  return Math.round(x * 100) / 100;
}
function round3(x: number) {
  return Math.round(x * 1000) / 1000;
}

// ---------------- IT 規模（DSX Reference Design） ----------------
export function computeDsxIt(input: DsxGenerateInput, params: DsxParams): DsxItResult {
  const spec = DSX_PLATFORM_SPECS[input.platform];
  const rackKw = input.powerMode === "max_p" ? spec.rackKwMaxP : spec.rackKwMaxQ;
  const headroom = Math.min(Math.max(input.maxlpsHeadroom, 0), DSX_MAXLPS_GPU_HEADROOM_MAX);
  const networkOverhead = params["dsx_network_overhead"] ?? 0.03;

  let gpuCount: number;
  if (input.scale.target === "gpu_count") {
    gpuCount = Math.max(spec.gpusPerRack, Math.round(input.scale.gpus));
  } else if (input.scale.target === "pods") {
    gpuCount = Math.max(1, Math.round(input.scale.pods)) * DSX_POD_GPUS;
  } else {
    // it_power_mw：以整機架功率反推（含網路/儲存 overhead，近似 DSX IT 負載定義）
    const kwPerRack = rackKw * (1 + networkOverhead);
    const racks = Math.max(1, Math.round((input.scale.powerMw * 1e3) / kwPerRack));
    gpuCount = racks * spec.gpusPerRack;
  }

  let rackCount = Math.ceil(gpuCount / spec.gpusPerRack);
  gpuCount = rackCount * spec.gpusPerRack;

  // DSX POD 模式：以 504 GPU（7 rack）模組整數化
  let pods = Math.ceil(gpuCount / DSX_POD_GPUS);
  if (input.deployment === "dsx_pod") {
    gpuCount = pods * DSX_POD_GPUS;
    rackCount = gpuCount / spec.gpusPerRack;
  } else {
    pods = Math.ceil(gpuCount / DSX_POD_GPUS);
  }

  // MaxLPS：同電力預算下可額外佈建的 GPU（動態功率調配餘裕）
  const maxlpsExtraGpus = Math.floor(gpuCount * headroom);

  const itLoadMw = round3((rackCount * rackKw * (1 + networkOverhead)) / 1e3);
  const facilityKwPerGpu = spec.facilityKwPerGpu;

  return {
    platform: spec.id,
    platformName: spec.name,
    powerMode: input.powerMode,
    rackKw,
    gpuCount,
    rackCount,
    pods,
    maxlpsExtraGpus,
    itLoadMw,
    facilityKwPerGpu,
  };
}

// ---------------- 冗餘數量 ----------------
function applyRedundancy(required: number, redundancyStr: string): number {
  const red = parseRedundancy(redundancyStr);
  if (!red) return required;
  if (red.type === "N+r") return required + red.r;
  // xN/y：以 y/x 容量供電，需 x 倍群組
  const deliverablePerUnit = red.y / red.x;
  const n = Math.ceil(required / deliverablePerUnit);
  return red.x * Math.ceil(n / red.x);
}

// ---------------- 冷卻（DSX：閉環液冷＋乾冷卻器） ----------------
export function computeDsxCooling(
  input: DsxGenerateInput,
  it: DsxItResult,
  equipment: DsxEngineEquipment[],
  params: DsxParams,
): DsxCoolingResult {
  const spec = DSX_PLATFORM_SPECS[input.platform];
  const sm = input.safetyMargin;
  const supplyTempC = params["dsx_supply_temp_c"] ?? spec.maxSupplyTempC;
  const approach = params["dsx_dry_approach_c"] ?? DSX_DRY_APPROACH_C;
  const towerWue = params["dsx_tower_baseline_wue"] ?? DSX_TOWER_BASELINE_WUE;
  const trimWue = params["dsx_trim_wue"] ?? DSX_TRIM_WUE;
  const cduPumpShare = params["dsx_cdu_pump_share"] ?? 0.015;
  const dryFanShare = params["dsx_dry_fan_share"] ?? 0.02;

  const heatLoadMw = round3(it.itLoadMw);

  // CDU（Giga 級，DSX Ready 優先；fallback 至一般 cdu 類）
  const cduPool = equipment.filter((e) => e.category === "cdu_giga");
  const cduFallback = equipment.filter((e) => e.category === "cdu" && e.capacityKw >= 1000);
  const cduHw = (cduPool.length > 0 ? cduPool : cduFallback).sort(
    (a, b) => Number(b.dsxReady) - Number(a.dsxReady) || b.capacityKw - a.capacityKw,
  )[0];
  const cduUnitKw = cduHw?.capacityKw ?? 2300;
  const cduRequired = Math.ceil(((1 + sm) * heatLoadMw * 1e3) / cduUnitKw);
  const cduCount = applyRedundancy(cduRequired, input.redundancy.cdus);

  // 免費冷卻達成率：環境溫度 ≤ 供液溫 − approach → 100% 乾冷；否則線性遞減，最低 0.7
  const freeLimit = supplyTempC - approach;
  let freeCoolingShare: number;
  if (input.ambientC <= freeLimit) freeCoolingShare = 1;
  else freeCoolingShare = Math.max(0.7, round2(1 - (input.ambientC - freeLimit) / 50));
  const trimChillerMw = round3(heatLoadMw * (1 - freeCoolingShare));

  // 乾冷卻器（乾冷全熱負載 + trim 部分由機械補冷）
  const dryPool = equipment.filter((e) => e.category === "dry_cooler");
  const dryHw = dryPool.sort(
    (a, b) => Number(b.dsxReady) - Number(a.dsxReady) || b.capacityKw - a.capacityKw,
  )[0];
  const dryUnitKw = dryHw?.capacityKw ?? 2500;
  const dryRequired = Math.ceil(((1 + sm) * heatLoadMw * 1e3 * freeCoolingShare) / dryUnitKw);
  const dryCount = Math.max(1, applyRedundancy(dryRequired, input.redundancy.dryCoolers));

  // 冷卻功耗：CDU 泵浦 + 乾冷風扇（免費冷卻部分）+ trim chiller（COP≈5）
  const trimCop = params["dsx_trim_cop"] ?? 5;
  const coolingOverheadMw = round3(
    heatLoadMw * (cduPumpShare + dryFanShare * freeCoolingShare) + (trimChillerMw / trimCop),
  );

  // 水耗：閉環乾冷≈0；trim chiller 蒸發輔助部分計 WUE
  const trimCoolingLoadKw = trimChillerMw * 1e3;
  const waterLitersPerDay = Math.round(trimCoolingLoadKw * trimWue * 24);
  // 對照傳統冷卻水塔（全熱負載蒸發）的每日節水量
  const towerBaseline = Math.round(heatLoadMw * 1e3 * towerWue * 24);
  const waterSavedLitersPerDay = Math.max(0, towerBaseline - waterLitersPerDay);
  const wue =
    it.itLoadMw > 0 ? round3(waterLitersPerDay / 24 / (it.itLoadMw * 1e3)) : 0;

  return {
    heatLoadMw,
    cdu: cduHw
      ? { name: cduHw.name, vendor: cduHw.vendorName, count: cduCount, unitCapacityKw: cduUnitKw, dsxReady: cduHw.dsxReady }
      : null,
    dryCooler: dryHw
      ? { name: dryHw.name, vendor: dryHw.vendorName, count: dryCount, unitCapacityKw: dryUnitKw, dsxReady: dryHw.dsxReady }
      : null,
    freeCoolingShare,
    trimChillerMw,
    coolingOverheadMw,
    waterLitersPerDay,
    waterSavedLitersPerDay,
    wue,
    supplyTempC,
  };
}

// ---------------- 供電（800 VDC vs 415 VAC） ----------------
export function computeDsxPower(
  input: DsxGenerateInput,
  it: DsxItResult,
  cooling: DsxCoolingResult,
  params: DsxParams,
): DsxPowerResult {
  const chain = DSX_POWER_CHAINS[input.powerArch];
  const stages: DsxPowerStageResult[] = [];
  let remaining = it.itLoadMw;
  // 由負載端回推：每級損耗 = downstream × (1/η − 1)
  const losses: number[] = new Array(chain.length).fill(0);
  for (let i = chain.length - 1; i >= 0; i--) {
    const η = chain[i].efficiency;
    losses[i] = remaining * (1 / η - 1);
    remaining = remaining / η;
  }
  for (let i = 0; i < chain.length; i++) {
    stages.push({
      key: chain[i].key,
      label: chain[i].label,
      efficiency: chain[i].efficiency,
      lossMw: round3(losses[i]),
    });
  }
  const endToEndEfficiency = round3(chain.reduce((acc, s) => acc * s.efficiency, 1));
  const distributionLossMw = round3(losses.reduce((a, b) => a + b, 0));
  const facilityDrawMw = round3(it.itLoadMw + distributionLossMw + cooling.coolingOverheadMw);
  // 電網併網容量：含安全餘裕
  const gridConnectionMw = round1(facilityDrawMw * (1 + input.safetyMargin));
  const copperSavingShare = input.powerArch === "hvdc_800vdc" ? DSX_800VDC_COPPER_SAVING : 0;
  const pue = it.itLoadMw > 0 ? round3(facilityDrawMw / it.itLoadMw) : 0;
  void params;

  return {
    arch: input.powerArch,
    stages,
    endToEndEfficiency,
    distributionLossMw,
    facilityDrawMw,
    gridConnectionMw,
    copperSavingShare,
    pue,
  };
}

// ---------------- DSX Flex（電網互動＋BESS） ----------------
export function computeDsxFlex(
  input: DsxGenerateInput,
  it: DsxItResult,
  power: DsxPowerResult,
  params: DsxParams,
): DsxFlexResult {
  const bessDod = params["dsx_bess_dod"] ?? 0.9;
  const bessEff = params["dsx_bess_eff"] ?? 0.95;
  const f = input.flex;

  const bessEnergyMwh =
    f.bessMinutes > 0 ? round2((power.facilityDrawMw * (f.bessMinutes / 60)) / (bessDod * bessEff)) : 0;
  const bessPowerMw = f.bessMinutes > 0 ? round2(power.facilityDrawMw) : 0;
  const sheddableMw = round3(it.itLoadMw * f.shedRatio);

  // 電網事件：要求降載 depth，BESS 先支撐，超出部分犧牲 token 產出
  const depthMw = round3(power.facilityDrawMw * f.gridEventDepth);
  const bessRideThroughHours = depthMw > 0 ? round2(bessEnergyMwh / depthMw) : Infinity;
  const unmetMwh =
    bessRideThroughHours >= f.gridEventHours
      ? 0
      : round2(depthMw * (f.gridEventHours - (isFinite(bessRideThroughHours) ? bessRideThroughHours : 0)));
  const tokenLossShare =
    power.facilityDrawMw > 0 ? round3(unmetMwh / (power.facilityDrawMw * f.gridEventHours)) : 0;

  return {
    bessEnergyMwh,
    bessPowerMw,
    sheddableMw,
    gridEvent: {
      depthMw,
      durationHours: f.gridEventHours,
      bessRideThroughHours: isFinite(bessRideThroughHours) ? bessRideThroughHours : -1,
      unmetMwh,
      tokenLossShare,
    },
  };
}

// ---------------- KPI 與合規檢查 ----------------
function computeKpis(
  input: DsxGenerateInput,
  it: DsxItResult,
  cooling: DsxCoolingResult,
  power: DsxPowerResult,
  flex: DsxFlexResult,
): DsxKpis {
  const spec = DSX_PLATFORM_SPECS[input.platform];
  return {
    facilityMw: power.facilityDrawMw,
    pue: power.pue,
    wue: cooling.wue,
    gpuCount: it.gpuCount,
    rackCount: it.rackCount,
    pods: it.pods,
    tokensPerMwIndex: spec.tokensPerMwIndex,
    waterLitersPerDay: cooling.waterLitersPerDay,
    waterSavedLitersPerDay: cooling.waterSavedLitersPerDay,
    gridConnectionMw: power.gridConnectionMw,
    bessEnergyMwh: flex.bessEnergyMwh,
    copperSavingShare: power.copperSavingShare,
    inReferenceScale: power.facilityDrawMw >= 100,
  };
}

export function checkDsxCompliance(
  input: DsxGenerateInput,
  it: DsxItResult,
  cooling: DsxCoolingResult,
  power: DsxPowerResult,
  flex: DsxFlexResult,
): DsxComplianceItem[] {
  const spec = DSX_PLATFORM_SPECS[input.platform];
  const items: DsxComplianceItem[] = [];
  const push = (
    key: string,
    pillar: string,
    requirement: string,
    status: DsxComplianceItem["status"],
    detail: string,
  ) => items.push({ key, pillar, requirement, status, detail });

  push("liquid", "Reference Design", "IT 設備 100% 液冷", spec.liquidCooled ? "pass" : "fail",
    spec.liquidCooled ? `${spec.name} 為全液冷機架級系統` : "平台非全液冷");

  push("supply-temp", "Reference Design", "冷卻液供液溫度 ≤ 45°C（支援乾冷卻器免費冷卻）",
    cooling.supplyTempC <= 45 ? "pass" : "fail",
    `設計供液溫度 ${cooling.supplyTempC}°C`);

  push("water", "Reference Design", "閉環液冷＋乾冷卻器，設施冷卻用水近零",
    cooling.freeCoolingShare >= 1 ? "pass" : cooling.wue <= 0.2 ? "warn" : "fail",
    cooling.freeCoolingShare >= 1
      ? `每日節水 ${cooling.waterSavedLitersPerDay.toLocaleString()} L（對照冷卻水塔基準）`
      : `免費冷卻覆蓋 ${(cooling.freeCoolingShare * 100).toFixed(0)}%，WUE ${cooling.wue} L/kWh（環境溫度 ${input.ambientC}°C 需 trim 補冷）`);

  push("power-arch", "800 VDC", "採用 NVIDIA 800 VDC 直流供電架構（Kyber 世代方向）",
    input.powerArch === "hvdc_800vdc" ? "pass" : "warn",
    input.powerArch === "hvdc_800vdc"
      ? `端到端效率 ${(power.endToEndEfficiency * 100).toFixed(1)}%，銅用量節省 ${(power.copperSavingShare * 100).toFixed(0)}%`
      : `傳統 415 VAC 鏈端到端效率 ${(power.endToEndEfficiency * 100).toFixed(1)}%，建議評估 800 VDC`);

  push("rack-density", "Reference Design", "機架功率密度位於 DSX 機櫃範圍（100–250 kW）",
    it.rackKw >= 100 && it.rackKw <= 250 ? "pass" : "warn", `機架功率 ${it.rackKw} kW`);

  push("pod", "DSX POD", "部署模式與 DSX POD 模組化（504 GPU/pod）對齊",
    input.deployment === "dsx_pod" ? "pass" : input.deployment === "hybrid" ? "info" : "warn",
    input.deployment === "dsx_pod"
      ? `${it.pods} 個 POD 模組，單模組現場部署目標約 14 天`
      : input.deployment === "hybrid" ? "混合預製，部分模組化" : "傳統自建，部署週期較長");

  push("maxlps", "DSX MaxLPS", "動態功率分配（固定電力預算最大化 token 產出）",
    input.maxlpsHeadroom > 0 ? "pass" : "warn",
    input.maxlpsHeadroom > 0
      ? `MaxLPS 餘裕 ${(input.maxlpsHeadroom * 100).toFixed(0)}%，同電力可增佈 ${it.maxlpsExtraGpus.toLocaleString()} GPU`
      : "未啟用 MaxLPS 餘裕規劃（建議 ≥10%）");

  push("flex", "DSX Flex", "電網互動：BESS 備援＋可削減負載參與電網服務",
    flex.bessEnergyMwh > 0 && flex.sheddableMw > 0 ? "pass" : flex.sheddableMw > 0 ? "warn" : "fail",
    flex.bessEnergyMwh > 0
      ? `BESS ${flex.bessEnergyMwh} MWh，可削載 ${flex.sheddableMw} MW；模擬事件 token 損失 ${(flex.gridEvent.tokenLossShare * 100).toFixed(1)}%`
      : `無 BESS；可削載 ${flex.sheddableMw} MW，事件期間以降載因應`);

  push("pue", "MaxLPS", "設計 PUE ≤ 1.2（液冷 AI Factory 目標）",
    power.pue <= 1.2 ? "pass" : power.pue <= 1.3 ? "warn" : "fail", `設計 PUE ${power.pue}`);

  const allReady =
    (cooling.cdu == null || cooling.cdu.dsxReady) && (cooling.dryCooler == null || cooling.dryCooler.dsxReady);
  push("ready", "DSX Ready", "關鍵冷卻設備具備 DSX Ready 資格",
    allReady ? "pass" : "warn",
    allReady ? "CDU／乾冷卻器選型皆為 DSX Ready 合格設備" : "部分選型未取得 DSX Ready 資格，建議更換");

  push("scale", "Reference Design", "設施規模符合 DSX 參考範圍（100 MW–數 GW）",
    power.facilityDrawMw >= 100 ? "pass" : "info",
    `設施用電 ${power.facilityDrawMw} MW${power.facilityDrawMw < 100 ? "（低於 100 MW，仍可按 DSX 原則設計）" : ""}`);

  push("sim-os-exchange", "Sim / Air / OS / Exchange",
    "數位孿生（Sim/Air）、營運平台（OS）與 IT/OT 資料交換（Exchange）導入規劃",
    "info", "軟體層面要求：請參考 DSX 文件頁之導入指引與整合邊界說明");

  return items;
}

// ---------------- 完整管線 ----------------
export function computeDsxFactory(
  input: DsxGenerateInput,
  equipment: DsxEngineEquipment[],
  params: DsxParams,
): DsxGenerateResult {
  const it = computeDsxIt(input, params);
  const cooling = computeDsxCooling(input, it, equipment, params);
  const power = computeDsxPower(input, it, cooling, params);
  const flex = computeDsxFlex(input, it, power, params);
  const kpis = computeKpis(input, it, cooling, power, flex);
  const compliance = checkDsxCompliance(input, it, cooling, power, flex);
  return {
    input,
    parameterSnapshot: params,
    it,
    cooling,
    power,
    flex,
    kpis,
    compliance,
    createdAt: new Date().toISOString(),
  };
}
