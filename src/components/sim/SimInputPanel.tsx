import { useState } from 'react';
import type { SimInput } from '@contracts/sim';
import { useI18n } from '@/i18n';
import { trpc } from '@/providers/trpc';

const inputCls =
  'h-9 w-full rounded-lg border border-line bg-bg-2 px-2.5 text-xs text-text-0 focus:border-accent focus:outline-none';
const labelCls = 'mb-1 block text-[11px] font-medium text-text-1';

const GRADE_STYLE: Record<string, string> = {
  public_spec: 'border-green/40 bg-green/10 text-green',
  assumption: 'border-amber-400/40 bg-amber-400/10 text-amber-400',
  design: 'border-sky-400/40 bg-sky-400/10 text-sky-400',
};

export default function SimInputPanel({
  onRun,
  isRunning,
}: {
  onRun: (input: SimInput) => void;
  isRunning: boolean;
}) {
  const { t } = useI18n();
  const defaultsQuery = trpc.sim.defaults.useQuery();
  const [topologyText, setTopologyText] = useState('');
  const [topologyError, setTopologyError] = useState<string | null>(null);
  const [horizonS, setHorizonS] = useState(86400);

  const defaults = defaultsQuery.data as SimInput | undefined;

  const handleRun = () => {
    if (!defaults) return;
    let topology;
    if (topologyText.trim()) {
      try {
        topology = JSON.parse(topologyText);
        setTopologyError(null);
      } catch (e) {
        setTopologyError(e instanceof Error ? e.message : 'Invalid JSON');
        return;
      }
    }
    onRun({ ...defaults, horizonS, topology });
  };

  const paramGroups = defaults
    ? [
        {
          title: 'SST',
          keys: ['sst.ratedMw', 'sst.voltageV', 'sst.eta', 'sst.lightLoadDerate', 'sst.droopPu', 'sst.rideThroughMs'],
        },
        { title: t('sim.input.fabric'), keys: [] },
        {
          title: 'Grid',
          keys: ['grid.mva', 'grid.rPu', 'grid.xPu', 'grid.vBand', 'grid.demandChargePerKw'],
        },
        {
          title: 'BESS',
          keys: ['bess.energyMwh', 'bess.powerMw', 'bess.etaRoundtrip', 'bess.rampKwPerS'],
        },
        { title: 'Cooling', keys: ['cooling.tauS', 'cooling.cop', 'cooling.pumpShare'] },
        {
          title: 'Workload / Token / Scheduler',
          keys: ['workload.gpuPowerW', 'tokenModel.speedExponent', 'scheduler.minSpeed', 'scheduler.splitPenalty'],
        },
        {
          title: 'Operating Point',
          keys: ['constantPolicy.pcap', 'constantPolicy.bessBiasMw', 'constantPolicy.ramp'],
        },
      ]
    : [];

  return (
    <div className="rounded-xl border border-line bg-bg-1 p-5">
      <h2 className="font-display text-base font-bold text-text-0">{t('sim.input.title')}</h2>

      <div className="mt-4">
        <label className={labelCls}>{t('sim.input.horizon')}</label>
        <select className={inputCls} value={horizonS} onChange={(e) => setHorizonS(Number(e.target.value))}>
          <option value={43200}>{t('sim.input.horizon.12h')}</option>
          <option value={86400}>{t('sim.input.horizon.24h')}</option>
          <option value={259200}>{t('sim.input.horizon.72h')}</option>
        </select>
      </div>

      <div className="mt-3.5">
        <label className={labelCls}>{t('sim.input.topology')}</label>
        <textarea
          className="h-28 w-full rounded-lg border border-line bg-bg-2 p-2.5 font-mono text-[11px] text-text-0 placeholder:text-text-2 focus:border-accent focus:outline-none"
          placeholder='{"format":"JSON","content":{"nodes":{...},"links":[...]}}'
          value={topologyText}
          onChange={(e) => setTopologyText(e.target.value)}
        />
        <p className="mt-1 text-[10px] text-text-2">{t('sim.input.topology.hint')}</p>
        {topologyError && <p className="mt-1 text-[11px] text-red-400">{topologyError}</p>}
      </div>

      {defaults && (
        <div className="mt-4 border-t border-line pt-4">
          <h3 className="mb-2.5 text-xs font-bold text-text-0">{t('sim.input.params')}</h3>
          <div className="flex max-h-[300px] flex-col gap-3 overflow-y-auto pr-1">
            {paramGroups.map((g) => (
              <div key={g.title}>
                <div className="mb-1 text-[11px] font-bold text-text-2">{g.title}</div>
                <div className="grid grid-cols-1 gap-1">
                  {g.keys.map((k) => {
                    const p = defaults.paramGrades[k];
                    if (!p) return null;
                    const v = p.value as number | string;
                    return (
                      <div key={k} className="flex items-center justify-between rounded bg-bg-2 px-2 py-1">
                        <span className="font-mono text-[10px] text-text-2">{k.split('.').pop()}</span>
                        <span className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] text-text-0">
                            {typeof v === 'number' ? v : String(v)}
                            {p.unit ? ` ${p.unit}` : ''}
                          </span>
                          <span
                            className={`rounded-full border px-1.5 py-px text-[9px] font-bold ${GRADE_STYLE[p.grade]}`}
                            title={p.note}
                          >
                            {t(`sim.grade.${p.grade}`)}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={handleRun}
        disabled={isRunning || !defaults}
        className="mt-4 w-full rounded-lg bg-accent py-2.5 text-sm font-bold text-bg-0 shadow-glow transition-all hover:shadow-glow-strong disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
      >
        {isRunning ? t('sim.input.running') : t('sim.input.run')}
      </button>
    </div>
  );
}
