import type { SimResult } from '@contracts/sim';
import {
  Line,
  LineChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ReferenceLine,
} from 'recharts';
import { CheckCircle2, AlertTriangle, MinusCircle } from 'lucide-react';
import { useI18n } from '@/i18n';

const cardCls = 'rounded-xl border border-line bg-bg-1 p-5';
const kpiCls = 'rounded-xl border border-line bg-bg-2 p-3.5';

function Kpi({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className={kpiCls}>
      <div className="text-[10px] font-medium uppercase tracking-wide text-text-2">{label}</div>
      <div className="mt-0.5 font-mono text-lg font-bold text-text-0">
        {value}
        {unit && <span className="ml-1 text-[11px] font-normal text-text-2">{unit}</span>}
      </div>
    </div>
  );
}

function Chart({
  title,
  data,
  series,
  yDomain,
}: {
  title: string;
  data: Record<string, number | undefined>[];
  series: { key: string; color: string; name: string }[];
  yDomain?: [number | string, number | string];
}) {
  return (
    <div className="rounded-lg border border-line bg-bg-2 p-3">
      <div className="mb-1 text-xs font-bold text-text-1">{title}</div>
      <ResponsiveContainer width="100%" height={200}>
        <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis dataKey="t" tick={{ fontSize: 10, fill: '#64748b' }} tickFormatter={(v) => `${(v / 3600).toFixed(0)}h`} />
          <YAxis domain={yDomain} tick={{ fontSize: 10, fill: '#64748b' }} width={48} />
          <Tooltip
            contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', fontSize: 11 }}
            labelFormatter={(v) => `${((v as number) / 3600).toFixed(2)} h`}
          />
          <Legend wrapperStyle={{ fontSize: 10 }} />
          {series.map((s) => (
            <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} dot={false} strokeWidth={1.5} />
          ))}
          {yDomain && <ReferenceLine y={yDomain[0] as number} stroke="#f59e0b" strokeDasharray="4 4" />}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function SimResults({ result, isLoading }: { result: SimResult | null; isLoading: boolean }) {
  const { t } = useI18n();

  if (isLoading) return <div className={`${cardCls} animate-pulse text-sm text-text-2`}>{t('sim.input.running')}</div>;
  if (!result) return <div className={`${cardCls} text-sm text-text-2`}>{t('sim.results.empty')}</div>;

  const c = result.constant;
  const p = result.ppo;
  const k = c.kpis;

  // 合併兩策略的時間序列
  const len = c.series.tS.length;
  const powerData = Array.from({ length: len }, (_, i) => ({
    t: c.series.tS[i],
    it: c.series.itLoadMw[i],
    grid: c.series.gridImportMw[i],
    bess: c.series.bessPowerMw[i],
    gridPpo: p?.series.gridImportMw[i],
  }));
  const voltData = Array.from({ length: len }, (_, i) => ({
    t: c.series.tS[i],
    v: c.series.busVoltagePu[i],
    vPpo: p?.series.busVoltagePu[i],
  }));
  const socData = Array.from({ length: len }, (_, i) => ({ t: c.series.tS[i], soc: c.series.soc[i], socPpo: p?.series.soc[i] }));
  const tokData = Array.from({ length: len }, (_, i) => ({
    t: c.series.tS[i],
    tok: c.series.tokensPerS[i],
    tokPpo: p?.series.tokensPerS[i],
  }));

  const best = result.opSweep.filter((o) => o.feasible).sort((a, b) => b.tokPerKwh - a.tokPerKwh)[0];

  const cmpRows: { label: string; fmt: (x: number) => string; get: (kk: typeof k) => number }[] = [
    { label: t('sim.kpi.tok'), fmt: (x) => `${(x / 1e6).toFixed(2)}M`, get: (x) => x.tokPerKwh },
    { label: t('sim.kpi.jobs'), fmt: (x) => `${x}`, get: (x) => x.jobsCompleted },
    { label: t('sim.kpi.jain'), fmt: (x) => x.toFixed(3), get: (x) => x.jainIndex },
    { label: t('sim.kpi.slowdown'), fmt: (x) => x.toFixed(2), get: (x) => x.slowdown },
    { label: t('sim.kpi.viol'), fmt: (x) => `${x} s`, get: (x) => x.voltageViolS },
    { label: t('sim.kpi.minV'), fmt: (x) => `${x.toFixed(3)} pu`, get: (x) => x.minVoltagePu },
    { label: t('sim.kpi.peak'), fmt: (x) => `${x} MW`, get: (x) => x.peakGridMw },
    { label: t('sim.kpi.kwhJob'), fmt: (x) => `${x}`, get: (x) => x.kwhPerJob },
    { label: t('sim.kpi.ramp10'), fmt: (x) => `${x}`, get: (x) => x.ramp10P99 },
    { label: t('sim.kpi.uv1'), fmt: (x) => `${x}`, get: (x) => x.uv1Alarms },
    { label: t('sim.kpi.uv2'), fmt: (x) => `${x}`, get: (x) => x.uv2Trips },
    { label: t('sim.kpi.cost'), fmt: (x) => `$${x.toLocaleString()}`, get: (x) => x.electricityCost },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* KPI（const-optimal 主指標） */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={t('sim.kpi.tok')} value={(k.tokPerKwh / 1e6).toFixed(2)} unit="M" />
        <Kpi label={t('sim.kpi.jobs')} value={String(k.jobsCompleted)} />
        <Kpi label={t('sim.kpi.viol')} value={String(k.voltageViolS)} unit="s" />
        <Kpi label={t('sim.kpi.minV')} value={k.minVoltagePu.toFixed(3)} unit="pu" />
        <Kpi label={t('sim.kpi.peak')} value={String(k.peakGridMw)} unit="MW" />
        <Kpi label={t('sim.kpi.jain')} value={k.jainIndex.toFixed(3)} />
        <Kpi label={t('sim.kpi.slowdown')} value={k.slowdown.toFixed(2)} />
        <Kpi label={t('sim.kpi.tokens')} value={(k.totalTokens / 1e9).toFixed(1)} unit="B" />
      </div>

      {/* 時間序列 */}
      <div className={cardCls}>
        <h3 className="mb-3 font-display text-sm font-bold text-text-0">{t('sim.section.series')}</h3>
        <div className="grid gap-3 xl:grid-cols-2">
          <Chart
            title={t('sim.chart.power')}
            data={powerData}
            series={[
              { key: 'it', color: '#22d3ee', name: t('sim.chart.it') },
              { key: 'grid', color: '#a78bfa', name: `${t('sim.chart.grid')}（const）` },
              { key: 'gridPpo', color: '#f59e0b', name: `${t('sim.chart.grid')}（PPO）` },
              { key: 'bess', color: '#34d399', name: t('sim.chart.bess') },
            ]}
          />
          <Chart
            title={t('sim.chart.voltage')}
            data={voltData}
            series={[
              { key: 'v', color: '#22d3ee', name: 'const' },
              { key: 'vPpo', color: '#f59e0b', name: 'PPO' },
            ]}
            yDomain={[0.9, 1.06]}
          />
          <Chart
            title={t('sim.chart.soc')}
            data={socData}
            series={[
              { key: 'soc', color: '#34d399', name: 'const' },
              { key: 'socPpo', color: '#f59e0b', name: 'PPO' },
            ]}
            yDomain={[0, 1]}
          />
          <Chart
            title={t('sim.chart.tokens')}
            data={tokData}
            series={[
              { key: 'tok', color: '#22d3ee', name: 'const' },
              { key: 'tokPpo', color: '#f59e0b', name: 'PPO' },
            ]}
          />
        </div>
      </div>

      {/* 常數 vs PPO */}
      <div className={cardCls}>
        <h3 className="mb-3 font-display text-sm font-bold text-text-0">{t('sim.section.compare')}</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-text-2">
                <th className="py-2 pr-4 font-medium">{t('sim.compare.metric')}</th>
                <th className="py-2 pr-4 font-medium">{t('sim.compare.constant')}</th>
                <th className="py-2 font-medium">{t('sim.compare.ppo')}</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {cmpRows.map((r) => (
                <tr key={r.label} className="border-b border-line/50 last:border-0">
                  <td className="py-2 pr-4 font-sans text-text-1">{r.label}</td>
                  <td className="py-2 pr-4 text-text-0">{r.fmt(r.get(k))}</td>
                  <td className="py-2 text-text-0">{p ? r.fmt(r.get(p.kpis)) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 操作點掃描 */}
      <div className={cardCls}>
        <h3 className="mb-3 font-display text-sm font-bold text-text-0">{t('sim.section.sweep')}</h3>
        {best && (
          <div className="mb-3 rounded-lg border border-green/40 bg-green/10 px-3 py-2 text-xs text-green">
            {t('sim.sweep.best')}：pcap {best.pcap} · bias {best.biasMw} MW · tok/kWh {(best.tokPerKwh / 1e6).toFixed(2)}M
          </div>
        )}
        {!best && (
          <div className="mb-3 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-400">
            {t('sim.sweep.best')}：—
          </div>
        )}
        <div className="grid grid-cols-3 gap-2 md:grid-cols-5">
          {result.opSweep.map((o, i) => (
            <div
              key={i}
              className={`rounded-lg border px-2.5 py-2 text-center font-mono text-[11px] ${
                o.feasible ? 'border-green/40 bg-green/10 text-green' : 'border-line bg-bg-2 text-text-2'
              }`}
            >
              <div className="font-bold">pcap {o.pcap}</div>
              <div>bias {o.biasMw}</div>
              <div>{(o.tokPerKwh / 1e6).toFixed(2)}M</div>
              <div className="text-[10px] opacity-80">{o.voltageViolS}s</div>
            </div>
          ))}
        </div>
      </div>

      {/* Fabric 與 BGP */}
      <div className={cardCls}>
        <h3 className="mb-3 font-display text-sm font-bold text-text-0">{t('sim.section.fabric')}</h3>
        <div className="grid grid-cols-3 gap-3 md:grid-cols-6">
          <Kpi label={t('sim.fabric.gpuServers')} value={String(result.fabric.gpuServers)} />
          <Kpi label={t('sim.fabric.totalGpus')} value={result.fabric.totalGpus.toLocaleString()} />
          <Kpi label={t('sim.fabric.racks')} value={String(result.fabric.racks)} />
          <Kpi label={t('sim.fabric.leaf')} value={String(result.fabric.leafSwitches)} />
          <Kpi label={t('sim.fabric.spine')} value={String(result.fabric.spineSwitches)} />
          <Kpi label={t('sim.fabric.rails')} value={String(result.fabric.rails)} />
        </div>
        <div className="mt-3 flex items-center gap-2 text-sm">
          {k.bgpConverged === true && (
            <>
              <CheckCircle2 className="h-4 w-4 text-green" />
              <span className="text-green">{t('sim.bgp.ok')}</span>
            </>
          )}
          {k.bgpConverged === false && (
            <>
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              <span className="text-amber-400">{t('sim.bgp.violations')}：{k.bgpViolations.join('；')}</span>
            </>
          )}
          {k.bgpConverged === null && (
            <>
              <MinusCircle className="h-4 w-4 text-text-2" />
              <span className="text-text-2">{t('sim.bgp.na')}</span>
            </>
          )}
        </div>
      </div>

      {/* 結論 */}
      <div className={`${cardCls} border-accent/30`}>
        <h3 className="mb-2 font-display text-sm font-bold text-text-0">{t('sim.section.conclusion')}</h3>
        <p className="text-sm leading-relaxed text-text-1">{result.conclusion}</p>
      </div>
    </div>
  );
}
