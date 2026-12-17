/**
 * Sim（模擬）共用型別 — v2.1 DSX Air 對接模擬
 * 對映 DSX Air topology JSON（format/content.nodes/content.links/content.oob）＋
 * 供電/冷卻/工作負載/電網/λ 最佳化/PPO 控制策略。
 * 參數分級標記：public_spec（公開規格）/ assumption（假設）/ design（設計選擇）。
 */

// ---------------- 參數分級 ----------------
export type ParamGrade = "public_spec" | "assumption" | "design";
export interface GradedParam<T = number> {
  value: T;
  grade: ParamGrade;
  unit?: string;
  note?: string;
}
/** paramGrades 為「鍵 → 分級描述」的寬鬆對映（值型別依鍵而定） */
export type ParamGradeMap = Record<string, GradedParam<unknown>>;

// ---------------- SST（中壓固態變壓器） ----------------
export interface SimSst {
  ratedMw: number; // 5 MW（OCP 公開規格）
  voltageV: number; // 800 V
  eta: number; // ≥0.98
  lightLoadDerate: number; // 輕載效率跌落（假設）
  droopPu: number; // droop 係數（假設）
  rideThroughMs: number; // ride-through（假設）
}

// ---------------- 電網 ----------------
export interface SimGrid {
  mva: number; // 20 MVA
  rPu: number; // R 0.09 pu（弱饋線）
  xPu: number; // X 0.12 pu
  vBand: [number, number]; // 0.95–1.05 pu
  /** TOU 電價：每小時 $/kWh（24 值） */
  touPrice: number[];
  demandChargePerKw: number; // 需量電費 $/kW·月
  baseKv: number; // 饋線基準電壓 kV
}

// ---------------- BESS ----------------
export interface SimBess {
  energyMwh: number; // 4
  powerMw: number; // 4
  etaRoundtrip: number; // 0.96
  socMin: number; // 0.10
  socMax: number; // 0.95
  rampKwPerS: number; // 500
}

// ---------------- 冷卻 ----------------
export interface SimCooling {
  tauS: number; // 一階熱時間常數 900 s
  cop: number; // 5.5
  pumpShare: number; // 泵浦功耗佔熱負載 1.5%
}

// ---------------- 工作負載 ----------------
export type TenantWeight = 3 | 2 | 1;
export interface SimJob {
  id: string;
  gpus: number; // 64–2048
  tenant: TenantWeight;
  arrivalS: number;
  durationS: number;
}
export interface SimWorkload {
  gpuPowerW: number; // 1500 W/GPU
  totalGpus: number; // fabric 總 GPU（由 topology 或參數給）
  jobs: SimJob[];
  /** checkpoint dip：每 600 s 發生、持續 10 s、速度掉到 0.55 */
  ckptPeriodS: number;
  ckptDurationS: number;
  ckptSpeedFactor: number;
  /** 租戶 WFQ 權重 3:2:1 */
  tenantWeights: [number, number, number];
}

// ---------------- Token 模型 ----------------
export interface TokenTier {
  name: string; // 8B / 70B / 405B
  /** 單 GPU 全速 tokens/s */
  tokensPerGpuS: number;
}
export interface SimTokenModel {
  tiers: TokenTier[];
  /** 吞吐 ∝ speed^0.85 */
  speedExponent: number; // 0.85
}

// ---------------- 排程與 λ ----------------
export interface SimScheduler {
  policy: "wfq";
  minSpeed: number; // 0.6
  splitPenalty: number; // 0.8（跨機架 split 的吞吐懲罰）
  /** λ 多目標權重：token 產出 / 電費 / 電壓風險 / 不滿足能量 */
  lambda: { token: number; cost: number; voltage: number; unmet: number };
  /** 硬閘門 */
  gates: { maxVoltageViolS: number; minSoc: number; maxUnmetMwh: number };
  /** greedy 錯峰：job 啟動交錯秒數 */
  staggerS: number;
}

// ---------------- 電力潮流（完整 AC，pu） ----------------
export interface SimPowerFlow {
  method: "ac_newton";
  baseMva: number;
  maxIter: number;
  tolerance: number;
}

// ---------------- 控制策略 ----------------
export interface SimConstantPolicy {
  pcap: number; // 0.75（尖峰上限，pu of SST rated）
  bessBiasMw: number; // −0.55 MW（放電偏置）
  ramp: number; // 0.79（爬坡限制 pu/s）
}

export interface SimPpoConfig {
  stateDim: number;
  actionDim: number;
  actionLow: number[];
  actionHigh: number[];
  lr: number;
  gamma: number;
  clip: number;
  epochs: number;
  stepsPerEpoch: number;
  hiddenSizes: number[];
  /** reward 各項權重（含 token 項） */
  reward: { token: number; cost: number; voltage: number; soc: number; smooth: number };
  trainSeed: number;
  evalSeed: number;
}

// ---------------- DSX Air topology 對映 ----------------
export interface AirNode {
  name: string;
  os?: string;
  cpu?: number;
  memory?: number;
  storage?: number;
  placement_group?: string;
}
export interface AirLink {
  from: { node: string; interface: string };
  to: { node: string; interface: string };
}
export interface AirTopology {
  format: string;
  title?: string;
  ztp?: unknown;
  content: {
    nodes: Record<string, AirNode>;
    links: AirLink[];
    oob?: { nodes?: Record<string, AirNode>; enable_dhcp?: boolean };
  };
}

/** 從 topology 推導的 fabric 摘要（GPU/機架/leaf/spine） */
export interface FabricSummary {
  gpuServers: number;
  gpusPerServer: number;
  totalGpus: number;
  racks: number;
  leafSwitches: number;
  spineSwitches: number;
  rails: number;
}

// ---------------- 完整輸入 ----------------
export interface SimInput {
  name: string;
  horizonS: number;
  dtS: number;
  topology?: AirTopology; // 可選：DSX Air 匯出
  fabric?: FabricSummary; // 或直接給摘要
  sst: SimSst;
  grid: SimGrid;
  bess: SimBess;
  cooling: SimCooling;
  workload: SimWorkload;
  tokenModel: SimTokenModel;
  scheduler: SimScheduler;
  powerFlow: SimPowerFlow;
  constantPolicy: SimConstantPolicy;
  ppo: SimPpoConfig;
  paramGrades: ParamGradeMap;
}

// ---------------- 模擬輸出 ----------------
export interface SimSeries {
  tS: number[];
  itLoadMw: number[];
  gridImportMw: number[];
  bessPowerMw: number[];
  soc: number[];
  busVoltagePu: number[];
  coolingMw: number[];
  supplyTempC: number[];
  tokensPerS: number[];
  speed: number[];
}

export interface SimKpis {
  totalTokens: number;
  energyKwh: number;
  tokPerKwh: number;
  electricityCost: number;
  voltageViolS: number;
  unmetMwh: number;
  peakGridMw: number;
  avgPue: number;
  /** BGP/fabric 收斂（由 topology BGP 檢查填入；未跑為 null） */
  bgpConverged: boolean | null;
  bgpViolations: string[];
}

export interface PolicyResult {
  policy: "constant" | "ppo";
  kpis: SimKpis;
  series: SimSeries;
  /** 常數版：學到/選定的操作點 */
  operatingPoint?: SimConstantPolicy;
}

export interface SimResult {
  input: SimInput;
  fabric: FabricSummary;
  constant: PolicyResult;
  ppo?: PolicyResult;
  /** 常數操作點掃描（pcap × bias × ramp 網格） */
  opSweep: { pcap: number; biasMw: number; ramp: number; tokPerKwh: number; voltageViolS: number; feasible: boolean }[];
  conclusion: string;
  createdAt: string;
}
