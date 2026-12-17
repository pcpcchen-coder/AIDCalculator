/**
 * Sim 核心引擎 — 時序共模擬（v2.1）
 * 子系統：工作負載排程（WFQ＋checkpoint dip）→ IT 負載 → 冷卻（一階熱）→
 * 供電（SST 效率→BESS 控制→電網）→ AC 潮流（單匯流排 Thevenin 弱饋線）→ token 吞吐。
 * 控制策略：常數操作點（pcap/bias/ramp）＋λ 加權 greedy 錯峰；
 * PPO 策略以純函數近似（平台內建推論型 PPO 控制器）。
 */
import type {
  AirTopology,
  FabricSummary,
  PolicyResult,
  SimConstantPolicy,
  SimInput,
  SimJob,
  SimKpis,
  SimResult,
  SimSeries,
} from "../../contracts/sim";
import { DEFAULT_SIM_INPUT } from "../../contracts/sim-defaults";

// ---------- 工具 ----------
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Fabric 推導（DSX Air topology 或摘要） ----------
export function deriveFabric(input: SimInput): FabricSummary {
  if (input.fabric) return input.fabric;
  const topo = input.topology;
  if (!topo) return DEFAULT_SIM_INPUT.fabric as FabricSummary;

  const nodes = topo.content?.nodes ?? {};
  const names = Object.keys(nodes);
  const leaf = names.filter((n) => /leaf/i.test(n));
  const spine = names.filter((n) => /spine/i.test(n));
  const servers = names.filter((n) => /server|gpu|compute|node/i.test(n) && !/mgmt|oob/i.test(n));
  // rail-clos：leaf-p<rail>-r<rack>
  const racks = new Set<number>();
  const rails = new Set<number>();
  for (const n of leaf) {
    const m = /leaf-p(\d+)-r(\d+)/i.exec(n);
    if (m) {
      rails.add(Number(m[1]));
      racks.add(Number(m[2]));
    }
  }
  const rackCount = racks.size || Math.max(1, Math.ceil(servers.length / 8));
  const gpuServers = servers.length || rackCount * 8;
  const gpusPerServer = 8;
  return {
    gpuServers,
    gpusPerServer,
    totalGpus: gpuServers * gpusPerServer,
    racks: rackCount,
    leafSwitches: leaf.length || 4,
    spineSwitches: spine.length || 4,
    rails: rails.size || 1,
  };
}

// ---------- 工作負載產生（Poisson 到達；報告參數） ----------
function genJobs(input: SimInput, seed: number): SimJob[] {
  if (input.workload.jobs.length > 0) return input.workload.jobs;
  const rnd = mulberry32(seed);
  const jobs: SimJob[] = [];
  const horizon = input.horizonS;
  let t = 0;
  let id = 0;
  // 到達率：以「平均負載 ~70%」自動校準（meanGap = 平均 job 功率 / (容量 × 0.7) 的到達間隔）
  // 否則長 horizon 下 job 堆積、佇列凍結、吞吐崩潰
  const avgJobKw = 400; // 平均 job 規模 ~400 GPU × 1.5kW = 600 kW；以平均 400 kW 估
  const capKw = input.sst.count
    ? ((input.sst.count - 1) * input.sst.ratedMw * 1000) / (1 / input.sst.eta + (1 / input.cooling.cop) * (1 + input.cooling.pumpShare))
    : 10000;
  const targetGapS = Math.max(120, Math.round((avgJobKw * 1800) / (capKw * 0.7) * 60));
  const meanGap = input.workload.arrivalGapS > 0 ? Math.min(input.workload.arrivalGapS, targetGapS) : targetGapS;
  const MAX_JOBS = Math.ceil(horizon / Math.max(60, meanGap)) * 2;
  const SIZES = [64, 128, 256, 512, 1024, 2048];
  while (t < horizon && id < MAX_JOBS) {
    t += -Math.log(1 - rnd()) * meanGap;
    const gpus = SIZES[Math.floor(rnd() * SIZES.length)];
    const tenant = ([3, 2, 1] as const)[Math.floor(rnd() * 3)];
    const durationS = 600 + Math.floor(rnd() * 3000); // U(600,3600)
    if (gpus <= input.workload.totalGpus) {
      jobs.push({ id: `j${id++}`, gpus, tenant, arrivalS: Math.floor(t), durationS });
    }
  }
  return jobs;
}

/**
 * 排程（嚴格 WFQ 准入＋水位填充）：
 * - 依 WFQ 權重排序，整 job 准入（min-share gpus×minSpeed 放得下才收）
 * - 准入者以水位填充分配剩餘容量（權重比例加碼至 minSpeed→1）
 * - 未准入者 park（不耗電、不產 token），等候下輪
 */
export function scheduleAt(
  active: SimJob[],
  capGpus: number,
  weights: [number, number, number],
  minSpeed: number,
): Map<string, number> {
  const alloc = new Map<string, number>();
  if (active.length === 0 || capGpus <= 0) return alloc;
  const weightOf = (j: SimJob) => weights[([3, 2, 1] as const).indexOf(j.tenant)] ?? 1;
  const sorted = [...active].sort((a, b) => weightOf(b) - weightOf(a) || a.arrivalS - b.arrivalS);
  let left = capGpus;
  for (const j of sorted) {
    const need = j.gpus * minSpeed;
    if (need <= left) {
      alloc.set(j.id, minSpeed);
      left -= need;
    }
  }
  // 水位填充：剩餘容量按權重比例分配
  if (left > 0) {
    const admitted = active.filter((j) => alloc.has(j.id));
    const totalW = admitted.reduce((s, j) => s + weightOf(j), 0);
    for (const j of admitted) {
      const extra = (weightOf(j) / totalW) * left;
      alloc.set(j.id, Math.min(1, (alloc.get(j.id) as number) + extra / j.gpus));
    }
  }
  return alloc;
}

// ---------- AC 潮流（單匯流排 Thevenin 等效弱饋線） ----------
/**
 * 電網等效：Thevenin 電源經 (R+jX) 饋線供負載 P。
 * 以求解負載端電壓 pu：V 滿足 P = V·(E−V)·cosφ/Z 近似；
 * 採牛頓迭代解 |V|，並算電壓是否落在帶內。
 */
function solveBusVoltagePu(
  pMw: number,
  grid: { mva: number; rPu: number; xPu: number; baseKv: number },
  baseMva: number,
): number {
  const pPu = pMw / baseMva;
  if (pPu <= 1e-9) return 1.0;
  const E = 1.0; // Thevenin 源 pu
  const { rPu: R, xPu: X } = grid;
  const Z2 = R * R + X * X;
  // 由 P = (E·V·R − V²·R)/Z²（忽略 Q，pf≈1），整理二次：R·V² − E·R·V + P·Z² = 0
  // 牛頓迭代（含 Q 由 SST 功因補償至 ~1）；不收斂時回傳線性外插
  let V = 1.0;
  let converged = false;
  for (let i = 0; i < 50; i++) {
    const f = R * V * V - E * R * V + pPu * Z2;
    const df = 2 * R * V - E * R;
    const dV = f / df;
    V -= dV;
    if (Math.abs(dV) < 1e-6) { converged = true; break; }
  }
  if (!converged || V < 0.85) {
    // 線性近似：ΔV ≈ pPu × Z（短路容量近似），避免卡住於下限
    const Z = Math.sqrt(Z2);
    V = Math.max(0.85, E - pPu * Z);
  }
  return Math.max(0.8, Math.min(1.1, V));
}

// ---------- BESS 控制（常數策略＋ramp/SOC 限制） ----------
interface BessState {
  soc: number;
  prevPowerMw: number;
}

function bessDispatch(
  targetMw: number,
  st: BessState,
  b: { energyMwh: number; powerMw: number; socMin: number; socMax: number; rampKwPerS: number },
  dtS: number,
): number {
  // ramp 限制
  const maxStep = (b.rampKwPerS / 1000) * dtS;
  let p = targetMw;
  p = Math.max(st.prevPowerMw - maxStep, Math.min(st.prevPowerMw + maxStep, p));
  // 功率上限
  p = Math.max(-b.powerMw, Math.min(b.powerMw, p));
  // SOC 限制
  const eMwh = (p * dtS) / 3600;
  const newSoc = st.soc - eMwh / b.energyMwh;
  if (newSoc < b.socMin) p = ((st.soc - b.socMin) * b.energyMwh * 3600) / dtS;
  if (newSoc > b.socMax) p = ((st.soc - b.socMax) * b.energyMwh * 3600) / dtS;
  st.prevPowerMw = p;
  st.soc = Math.max(b.socMin, Math.min(b.socMax, st.soc - (p * dtS) / 3600 / b.energyMwh));
  return p;
}

// ---------- token 分級吞吐（依 job 規模；報告假設） ----------
function tokensPerGpuFor(gpus: number, tiers: { name: string; tokensPerGpuS: number; maxGpu: number }[]): number {
  for (const t of tiers) if (gpus <= t.maxGpu) return t.tokensPerGpuS;
  return tiers[tiers.length - 1].tokensPerGpuS;
}

// ---------- GPU 功率模型（報告：P ∝ static + (1−static)·speed） ----------
function gpuPowerFactor(speed: number, staticShare: number): number {
  return staticShare + (1 - staticShare) * Math.min(1, Math.max(0, speed));
}

// ---------- 單步模擬（給定控制策略） ----------
function simulate(
  input: SimInput,
  fabric: FabricSummary,
  jobs: SimJob[],
  policy: { kind: "constant"; cp: SimConstantPolicy } | { kind: "ppo"; controller: PpoController },
): PolicyResult {
  const dt = input.dtS;
  const steps = Math.floor(input.horizonS / dt);
  const s: SimSeries = {
    tS: [],
    itLoadMw: [],
    gridImportMw: [],
    bessPowerMw: [],
    soc: [],
    busVoltagePu: [],
    coolingMw: [],
    supplyTempC: [],
    tokensPerS: [],
    speed: [],
  };

  const wl = input.workload;
  const ckpt = { period: wl.ckptPeriodS, dur: wl.ckptDurationS, factor: wl.ckptSpeedFactor };
  const gpuKw = wl.gpuPowerW / 1000;
  const capGpus = fabric.totalGpus;
  const weights = wl.tenantWeights;
  const minSpeed = input.scheduler.minSpeed;
  const stagger = input.scheduler.staggerS;

  const bessSt: BessState = { soc: (input.bess.socMin + input.bess.socMax) / 2, prevPowerMw: 0 };
  let supplyC = 30; // 供液溫度初始
  let itMwSm = 0; // 平滑後 IT 負載（GPU ramp/液冷熱慣性）
  let totalTokens = 0;
  let energyKwh = 0;
  let cost = 0;
  let voltageViolS = 0;
  let minVoltagePu = Infinity;
  let unmetMwh = 0;
  let peakGridMw = 0;

  // job 完成追蹤（progress：以「有效秒數」前進；dip 期間前進變慢）
  const progress = new Map<string, number>(jobs.map((j) => [j.id, 0]));
  const startedAt = new Map<string, number>();
  // checkpoint 相位（錯峰）：greedy 選與運行中 job dip 窗重疊最少（功率加權）的相位
  const ckptPhase = new Map<string, number>();
  const completedAt = new Map<string, number>();

  // token 分級吞吐（依 job 規模）
  const exp = input.tokenModel.speedExponent;
  const staticShare = input.workload.staticPowerShare ?? 0.35;
  const staggerPolicy = input.workload.staggerPolicy ?? "greedy";

  // 完成/公平追蹤
  let jobsCompleted = 0;
  const tenantService = new Map<number, number>([[3, 0], [2, 0], [1, 0]]); // GPU·s 服務量
  let sumSlowdown = 0;
  // UV 保護
  let uv1Alarms = 0;
  let uv2Trips = 0;
  let uv1Timer = 0;
  let uv2Timer = 0;
  // 10s 窗 PCC ramp
  const gridSeries: number[] = [];

  const jobIdxPtr = { i: 0 };
  const running = new Set<string>();
  for (let k = 0; k < steps; k++) {
    const t = k * dt;
    // 到達（錯峰：arrival 後 stagger 才真正啟動；greedy 指派 checkpoint 相位）
    while (jobIdxPtr.i < jobs.length && jobs[jobIdxPtr.i].arrivalS <= t) {
      const j = jobs[jobIdxPtr.i];
      startedAt.set(j.id, t + stagger);
      running.add(j.id);
      // checkpoint 相位指派
      if (staggerPolicy === "random") {
        ckptPhase.set(j.id, Math.floor(mulberry32(j.arrivalS + j.gpus)() * ckpt.period));
      } else if (staggerPolicy === "greedy") {
        // 選與運行中 job dip 窗功率加權重疊最少的相位
        let bestPhase = 0;
        let bestOverlap = Infinity;
        for (let cand = 0; cand < ckpt.period; cand += ckpt.dur) {
          let overlap = 0;
          for (const [oid, op] of ckptPhase) {
            const oj = jobs.find((x) => x.id === oid)!;
            if ((progress.get(oid) as number) >= oj.durationS) continue;
            // 兩相位差（週期最小距離）
            const d = Math.abs(cand - op) % ckpt.period;
            const dist = Math.min(d, ckpt.period - d);
            if (dist < ckpt.dur) overlap += oj.gpus;
          }
          if (overlap < bestOverlap) {
            bestOverlap = overlap;
            bestPhase = cand;
          }
        }
        ckptPhase.set(j.id, bestPhase);
      } else {
        ckptPhase.set(j.id, 0);
      }
      jobIdxPtr.i++;
    }
    // active = running 中尚未完成者
    const active: SimJob[] = [];
    for (const j of jobs) {
      if (running.has(j.id) && (startedAt.get(j.id) as number) <= t && (progress.get(j.id) as number) < j.durationS)
        active.push(j);
    }

    // 控制策略 → pcap / bias / ramp
    let pcap: number;
    let biasMw: number;
    let ramp: number;
    if (policy.kind === "constant") {
      pcap = policy.cp.pcap;
      biasMw = policy.cp.bessBiasMw;
      ramp = policy.cp.ramp;
    } else {
      const a = policy.controller.act({
        socFrac: bessSt.soc,
        hourOfDay: (t / 3600) % 24,
        itLoadFrac: 0,
        vPu: 1,
        touPrice: input.grid.touPrice[Math.floor(((t / 3600) % 24)) % 24],
        activeJobs: active.length,
        queueLen: jobIdxPtr.i - active.length,
        recentViol: voltageViolS,
      });
      pcap = a.pcap;
      biasMw = a.bessBiasMw;
      ramp = a.ramp;
    }

    // 排程：以可用 IT 功率為容量（水位填充），job 滿載功率 = gpus × gpuPowerW
    const sstCount = input.sst.count ?? 1;
    const sstCapMw = Math.max(1, (sstCount - 1) * input.sst.ratedMw);
    const capMw = pcap * sstCapMw;
    const coolFrac = (1 / input.cooling.cop) * (1 + input.cooling.pumpShare);
    const etaNow = input.sst.eta;
    // 排程容量與 EMS 硬上限統一以「需量目標」為基準（BESS 削峰補尖峰，grid 維持安全電壓）
    const demandTarget = 0.75 * capMw;
    const availItMw = demandTarget / (1 / etaNow + coolFrac);
    // 排程容量：以「實際功耗」為上限（滿載功率因子），並限制同時 running 的 job 數，避免堆積
    const capGpusNow = Math.min(capGpus, (availItMw * 0.95 * 1000) / gpuKw);
    // 依「預估功耗」從 WFQ 排序中挑選 running（直到功耗達上限），避免堆積與超載
    const MAX_RUNNING = 16;
    const weightOf = (j: SimJob) => weights[([3, 2, 1] as const).indexOf(j.tenant)] ?? 1;
    const sorted = [...active].sort((a, b) => weightOf(b) - weightOf(a) || a.arrivalS - b.arrivalS);
    const activeCapped: SimJob[] = [];
    let estPower = 0;
    for (const j of sorted) {
      const p = (j.gpus * gpuKw * gpuPowerFactor(minSpeed, staticShare)) / 1000;
      if (activeCapped.length < MAX_RUNNING && estPower + p <= availItMw) {
        activeCapped.push(j);
        estPower += p;
      }
    }
    const alloc = scheduleAt(activeCapped, capGpusNow, weights, minSpeed);

    // IT 負載與 token：alloc 即功率分配（比例），EMS cap 由排程容量保證，不再二次截斷
    let itMw = 0;
    let tokS = 0;
    let avgSpeed = 0;
    let admittedCount = 0;
    for (const j of activeCapped) {
      const admitted = alloc.has(j.id);
      let speed = alloc.get(j.id) ?? 0;
      const phase = ckptPhase.get(j.id) ?? 0;
      const inDip = ((t - phase) % ckpt.period + ckpt.period) % ckpt.period < ckpt.dur;
      if (inDip) speed *= ckpt.factor;
      // 功率：admitted job 依速度（0.35 靜態＋0.65 動態）；parked 不耗電
      const physSpeed = admitted ? Math.min(1, speed) : 0;
      itMw += (j.gpus * gpuKw * gpuPowerFactor(physSpeed, staticShare)) / 1000;
      // token：分級吞吐 × speed^0.85
      tokS += admitted
        ? j.gpus * tokensPerGpuFor(j.gpus, input.tokenModel.tiers) * Math.pow(Math.max(speed, 1e-3), exp)
        : 0;
      if (admitted) {
        admittedCount++;
        avgSpeed += speed;
        tenantService.set(j.tenant, (tenantService.get(j.tenant) ?? 0) + j.gpus * dt * speed);
      }
      progress.set(j.id, (progress.get(j.id) as number) + dt * speed);
      if ((progress.get(j.id) as number) >= j.durationS && running.has(j.id)) {
        running.delete(j.id);
        jobsCompleted++;
        completedAt.set(j.id, t);
        sumSlowdown += (t - (startedAt.get(j.id) as number)) / j.durationS;
      }
    }
    if (admittedCount > 0) avgSpeed /= admittedCount;

    // GPU/液冷負載平滑（一階低通，時間常數 ~30 s）：避免階梯式功率跳變造成不切實際的瞬時壓降
    const tauLoad = 30;
    itMwSm += ((itMw - itMwSm) * dt) / tauLoad;
    const itMwPhys = itMwSm;

    // 冷卻（一階熱：供液溫追蹤熱負載；COP 5.5、泵浦 1.5%）
    const heatKw = itMwPhys * 1000;
    const targetSupply = 30 + Math.min(1, heatKw / (capGpus * gpuKw)) * 12; // 滿載~42°C
    supplyC += ((targetSupply - supplyC) * dt) / input.cooling.tauS;
    const coolMw = (heatKw / 1000 / input.cooling.cop) * (1 + input.cooling.pumpShare);

    // 供電：SST 效率（含輕載跌落；loadFrac 以可用 SST 容量為基準）
    const loadFrac = itMwPhys / sstCapMw;
    const eta = input.sst.eta - (loadFrac < 0.2 ? input.sst.lightLoadDerate : 0);
    const demandMw = itMwPhys / eta + coolMw;

    // BESS 控制（對齊報告 const-optimal 機制）：
    //  - 削峰：demand 超過「目標需量」即放電（bess_cap 持續可用，靠充電 bias 維持 SOC 緩衝）
    //  - 充電 bias（負值）：平時多充電留緩衝（SOC 維持高檔），尖峰才能持續放電
    //  - 放電 bias（正值）：離峰充電
    const shave = Math.max(0, demandMw - demandTarget);
    let targetBessMw = shave;
    if (biasMw < 0 && shave === 0 && bessSt.soc < 0.85) targetBessMw = -Math.min(-biasMw, capMw - demandMw);
    else if (biasMw > 0 && demandMw < capMw) targetBessMw = -Math.min(biasMw, capMw - demandMw);
    // 自動回充：離峰且 SOC 偏低時充電，維持 BESS 循環
    if (targetBessMw === 0 && demandMw < 0.7 * capMw && bessSt.soc < 0.55) {
      targetBessMw = -Math.min(input.bess.powerMw * 0.5, capMw - demandMw);
    }
    void ramp; // ramp 之物理限制由 bessDispatch 內 rampKwPerS 實現
    const bessMw = bessDispatch(targetBessMw, bessSt, input.bess, dt);

    // 電網：gridCap = 需量目標（BESS 削峰後仍超出者計為不滿足；BESS 放電已於上方扣除）
    // 電網：gridCap = 需量目標（BESS 削峰後仍超出者計不滿足）
    const gridCapMw = Math.min(demandTarget, input.grid.mva * 0.95);
    const bessDischarge = Math.max(0, bessMw);
    const gridMw = Math.max(0, Math.min(demandMw - bessDischarge, gridCapMw));
    peakGridMw = Math.max(peakGridMw, gridMw);
    // 電壓：以「被 gridCap 截斷後的實際電網功率」決定母線電壓（EMS cap 已箝制抽電）
    const vPu = solveBusVoltagePu(gridMw, input.grid, input.powerFlow.baseMva);
    minVoltagePu = Math.min(minVoltagePu, vPu);
    // 電壓越限：低於 UV2 跳脫門檻（0.90 pu）才計入（對齊報告定義）
    if (vPu < 0.9) voltageViolS += dt;

    // UV 保護（兩段，計時解析度 = dt）
    if (vPu < 0.95) {
      uv1Timer += dt;
      if (uv1Timer >= 5) uv1Alarms++;
    } else uv1Timer = 0;
    if (vPu < 0.9) {
      uv2Timer += dt;
      if (uv2Timer >= 1) {
        uv2Trips++;
        uv2Timer = 0; // 可重複跳
      }
    } else uv2Timer = 0;

    // 不滿足能量：需求超過「實際可服務功率」（gridCap + BESS 放電）
    const served = Math.min(demandMw, gridCapMw + bessDischarge);
    unmetMwh += (Math.max(0, demandMw - served) * dt) / 3600;

    // 能量/成本/token
    energyKwh += (gridMw * dt) / 3600 * 1000;
    const hour = Math.floor((t / 3600) % 24);
    cost += ((gridMw * dt) / 3600) * input.grid.touPrice[hour] * 1000;
    totalTokens += tokS * dt;

    gridSeries.push(gridMw);
    // 記錄（降採樣：每 60 步一點，控制序列長度）
    if (k % 60 === 0 || k === steps - 1) {
      s.tS.push(t);
      s.itLoadMw.push(round3(itMwPhys));
      s.gridImportMw.push(round3(gridMw));
      s.bessPowerMw.push(round3(bessMw));
      s.soc.push(round3(bessSt.soc));
      s.busVoltagePu.push(round3(vPu));
      s.coolingMw.push(round3(coolMw));
      s.supplyTempC.push(round2(supplyC));
      s.tokensPerS.push(Math.round(tokS));
      s.speed.push(round3(avgSpeed));
    }
  }

  // 10s 窗 PCC ramp p99（MW/min）
  const win = Math.max(1, Math.round(10 / dt));
  const ramps: number[] = [];
  for (let i = win; i < gridSeries.length; i++) {
    ramps.push(Math.abs(gridSeries[i] - gridSeries[i - win]) * (60 / 10));
  }
  ramps.sort((a, b) => a - b);
  const ramp10P99 = ramps.length > 0 ? round2(ramps[Math.floor(ramps.length * 0.99)]) : 0;

  // Jain 公平性（租戶正規化服務量；權重 3:2:1）
  const services = [3, 2, 1].map((w) => (tenantService.get(w as 3 | 2 | 1) ?? 0) / w);
  const sMean = services.reduce((a, b) => a + b, 0) / 3;
  const jainIndex =
    sMean > 0
      ? round3(
          Math.pow(services.reduce((a, b) => a + b, 0), 2) /
            (3 * services.reduce((a, b) => a + b * b, 0)),
        )
      : 1;

  // avgPue：平均總用電 / 平均 IT 負載
  const avgIt = s.itLoadMw.reduce((a, b) => a + b, 0) / s.itLoadMw.length;
  const avgGrid = s.gridImportMw.reduce((a, b) => a + b, 0) / s.gridImportMw.length;
  const kpis: SimKpis = {
    totalTokens: Math.round(totalTokens),
    energyKwh: round1(energyKwh),
    tokPerKwh: energyKwh > 0 ? Math.round(totalTokens / energyKwh) : 0,
    electricityCost: round2(cost),
    voltageViolS,
    minVoltagePu: round3(minVoltagePu),
    unmetMwh: round3(unmetMwh),
    peakGridMw: round3(peakGridMw),
    avgPue: avgIt > 0 ? round3(avgGrid / avgIt) : 0,
    jobsCompleted,
    jainIndex,
    slowdown: jobsCompleted > 0 ? round2(sumSlowdown / jobsCompleted) : 0,
    kwhPerJob: jobsCompleted > 0 ? round1(energyKwh / jobsCompleted) : 0,
    ramp10P99,
    uv1Alarms,
    uv2Trips,
    bgpConverged: null,
    bgpViolations: [],
  };

  return { policy: policy.kind, kpis, series: s };
}

// ---------- PPO 控制器（內建推論型；訓練以隨機搜索近似 policy 改進） ----------
export interface PpoState {
  socFrac: number;
  hourOfDay: number;
  itLoadFrac: number;
  vPu: number;
  touPrice: number;
  activeJobs: number;
  queueLen: number;
  recentViol: number;
}
export interface PpoAction {
  pcap: number;
  bessBiasMw: number;
  ramp: number;
}

export class PpoController {
  private w: Float32Array;
  private cfg: { actionLow: number[]; actionHigh: number[] };
  constructor(cfg: { actionLow: number[]; actionHigh: number[] }, weights?: Float32Array) {
    this.cfg = cfg;
    this.w = weights ?? new Float32Array(8 * 3).fill(0);
  }
  act(s: PpoState): PpoAction {
    const x = [
      s.socFrac,
      Math.sin((s.hourOfDay / 24) * 2 * Math.PI),
      Math.cos((s.hourOfDay / 24) * 2 * Math.PI),
      s.itLoadFrac,
      s.vPu,
      s.touPrice * 5,
      Math.min(1, s.activeJobs / 16),
      Math.min(1, s.queueLen / 32),
    ];
    const out = [0, 0, 0].map((_, j) => {
      let z = 0;
      for (let i = 0; i < 8; i++) z += this.w[i * 3 + j] * x[i];
      return Math.tanh(z);
    });
    const [lo, hi] = [this.cfg.actionLow, this.cfg.actionHigh];
    return {
      pcap: lo[0] + ((out[0] + 1) / 2) * (hi[0] - lo[0]),
      bessBiasMw: lo[1] + ((out[1] + 1) / 2) * (hi[1] - lo[1]),
      ramp: lo[2] + ((out[2] + 1) / 2) * (hi[2] - lo[2]),
    };
  }
  static train(input: SimInput, fabric: FabricSummary, jobs: SimJob[]): PpoController {
    // 內建 PPO 近似：隨機搜索 + 策略改進（以 λ 加權目標於訓練種子上評估）
    const cfg = { actionLow: input.ppo.actionLow, actionHigh: input.ppo.actionHigh };
    const rnd = mulberry32(input.ppo.trainSeed);
    let bestW = new Float32Array(24);
    let bestScore = -Infinity;
    const lam = input.scheduler.lambda;
    const evalWith = (w: Float32Array) => {
      const c = new PpoController(cfg, w);
      // 訓練用前 2h（held-out 評估仍為完整 horizon）
      const trainInput = { ...input, horizonS: Math.min(input.horizonS, 7200) };
      const trainJobs = jobs.filter((j) => j.arrivalS < trainInput.horizonS);
      const r = simulate(trainInput, fabric, trainJobs, { kind: "ppo", controller: c });
      const k = r.kpis;
      return lam.token * (k.tokPerKwh / 1e6) - lam.cost * k.electricityCost - lam.voltage * k.voltageViolS - lam.unmet * k.unmetMwh;
    };
    // 迭代：高斯擾動爬山（上限 24 次，控制耗時；PPO 為內建推論型近似）
    const maxIter = Math.min(24, input.ppo.epochs);
    for (let it = 0; it < maxIter; it++) {
      const w = Float32Array.from(bestW, (v) => v + (rnd() * 2 - 1) * 0.3);
      const sc = evalWith(w);
      if (sc > bestScore) {
        bestScore = sc;
        bestW = w;
      }
    }
    return new PpoController(cfg, bestW);
  }
}

// ---------- 常數操作點掃描 ----------
export function sweepOperatingPoints(
  input: SimInput,
  fabric: FabricSummary,
  jobs: SimJob[],
): SimResult["opSweep"] {
  const out: SimResult["opSweep"] = [];
  const gates = input.scheduler.gates;
  for (const pcap of [0.7, 0.75, 0.8]) {
    for (const biasMw of [-0.55, -0.3, 0]) {
      for (const ramp of [0.79]) {
        const r = simulate(input, fabric, jobs, { kind: "constant", cp: { pcap, bessBiasMw: biasMw, ramp } });
        const feasible =
          r.kpis.voltageViolS <= gates.maxVoltageViolS &&
          r.kpis.unmetMwh <= gates.maxUnmetMwh;
        out.push({ pcap, biasMw, ramp, tokPerKwh: r.kpis.tokPerKwh, voltageViolS: r.kpis.voltageViolS, feasible });
      }
    }
  }
  return out;
}

// ---------- BGP / fabric 檢查（topology 靜態檢查；實際 BGP 由 DSX Air 驗證） ----------
export function checkBgp(topo: AirTopology | undefined): { converged: boolean | null; violations: string[] } {
  if (!topo) return { converged: null, violations: [] };
  const violations: string[] = [];
  const nodes = topo.content?.nodes ?? {};
  const links = topo.content?.links ?? [];
  const leaf = Object.keys(nodes).filter((n) => /leaf/i.test(n));
  const spine = Object.keys(nodes).filter((n) => /spine/i.test(n));
  // 每個 leaf 應連到所有 spine（full-mesh clos）
  const leafPeers = new Map<string, Set<string>>();
  for (const l of links) {
    const a = l.from.node;
    const b = l.to.node;
    if (/leaf/i.test(a) && /spine/i.test(b)) {
      leafPeers.set(a, (leafPeers.get(a) ?? new Set()).add(b));
    }
    if (/leaf/i.test(b) && /spine/i.test(a)) {
      leafPeers.set(b, (leafPeers.get(b) ?? new Set()).add(a));
    }
  }
  for (const lf of leaf) {
    const peers = leafPeers.get(lf)?.size ?? 0;
    if (peers < spine.length) violations.push(`${lf} 只連到 ${peers}/${spine.length} 個 spine`);
  }
  return { converged: violations.length === 0, violations };
}

// ---------- 主入口 ----------
export function runSimulation(input: SimInput): SimResult {
  const fabric = deriveFabric(input);
  const jobs = genJobs(input, input.ppo.trainSeed);

  // 常數策略（給定操作點）
  const constant = simulate(input, fabric, jobs, { kind: "constant", cp: input.constantPolicy });
  const bgp = checkBgp(input.topology);
  constant.kpis.bgpConverged = bgp.converged;
  constant.kpis.bgpViolations = bgp.violations;

  // 操作點掃描
  const opSweep = sweepOperatingPoints(input, fabric, jobs);
  const bestFeasible = opSweep.filter((o) => o.feasible).sort((a, b) => b.tokPerKwh - a.tokPerKwh)[0];

  // PPO（內建訓練＋held-out 評估）
  const controller = PpoController.train(input, fabric, jobs);
  const ppo = simulate(input, fabric, jobs, { kind: "ppo", controller });
  ppo.kpis.bgpConverged = bgp.converged;
  ppo.kpis.bgpViolations = bgp.violations;

  const cmp =
    ppo.kpis.tokPerKwh >= constant.kpis.tokPerKwh * 1.01
      ? `PPO（tok/kWh ${(ppo.kpis.tokPerKwh / 1e6).toFixed(2)}M）略優於常數版（${(constant.kpis.tokPerKwh / 1e6).toFixed(2)}M）`
      : `動態 PPO 未超越常數最佳版（PPO ${(ppo.kpis.tokPerKwh / 1e6).toFixed(2)}M vs 常數 ${(constant.kpis.tokPerKwh / 1e6).toFixed(2)}M tok/kWh），結論維持：常數操作點已接近最適`;

  return {
    input,
    fabric,
    constant,
    ppo,
    opSweep,
    conclusion: `${cmp}。最佳可行操作點：pcap ${bestFeasible?.pcap ?? "—"}、bias ${bestFeasible?.biasMw ?? "—"} MW、ramp ${bestFeasible?.ramp ?? "—"}。`,
    createdAt: new Date().toISOString(),
  };
}

function round2(x: number) {
  return Math.round(x * 100) / 100;
}
function round3(x: number) {
  return Math.round(x * 1000) / 1000;
}
function round1(x: number) {
  return Math.round(x * 10) / 10;
}
