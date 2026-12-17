import type { DsxComplianceStatus, DsxGenerateResult } from '@contracts/dsx';
import { CheckCircle2, AlertTriangle, XCircle, Info, BadgeCheck } from 'lucide-react';
import { useI18n } from '@/i18n';

const cardCls = 'rounded-xl border border-line bg-bg-1 p-5';
const kpiCls = 'rounded-xl border border-line bg-bg-2 p-4';

function Kpi({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className={kpiCls}>
      <div className="text-[11px] font-medium uppercase tracking-wide text-text-2">{label}</div>
      <div className="mt-1 font-mono text-xl font-bold text-text-0">
        {value}
        {unit && <span className="ml-1 text-xs font-normal text-text-2">{unit}</span>}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between border-b border-line/60 py-2 text-sm last:border-0">
      <span className="text-text-1">{label}</span>
      <span className="font-mono text-text-0">{value}</span>
    </div>
  );
}

const STATUS_STYLE: Record<DsxComplianceStatus, { cls: string; icon: typeof CheckCircle2 }> = {
  pass: { cls: 'text-green border-green/40 bg-green/10', icon: CheckCircle2 },
  warn: { cls: 'text-amber-400 border-amber-400/40 bg-amber-400/10', icon: AlertTriangle },
  fail: { cls: 'text-red-400 border-red-400/40 bg-red-400/10', icon: XCircle },
  info: { cls: 'text-sky-400 border-sky-400/40 bg-sky-400/10', icon: Info },
};

export default function DsxResults({
  result,
  isLoading,
  error,
  stale,
}: {
  result: DsxGenerateResult | null;
  isLoading: boolean;
  error: string | null;
  stale: boolean;
}) {
  const { t } = useI18n();

  if (error) {
    return (
      <div className={`${cardCls} border-red-400/40 text-sm text-red-400`}>{error}</div>
    );
  }
  if (isLoading) {
    return <div className={`${cardCls} animate-pulse text-sm text-text-2`}>{t('dsx.form.generating')}</div>;
  }
  if (!result) {
    return <div className={`${cardCls} text-sm text-text-2`}>{t('dsx.results.empty')}</div>;
  }

  const { it, cooling, power, flex, kpis, compliance } = result;
  const e2ePct = (power.endToEndEfficiency * 100).toFixed(1);

  return (
    <div className="flex flex-col gap-5">
      {stale && (
        <div className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-xs text-amber-400">
          {t('dsx.results.stale')}
        </div>
      )}

      {/* KPI */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={t('dsx.kpi.facilityMw')} value={kpis.facilityMw.toLocaleString()} unit="MW" />
        <Kpi label={t('dsx.kpi.gpu')} value={kpis.gpuCount.toLocaleString()} />
        <Kpi label={t('dsx.kpi.racks')} value={kpis.rackCount.toLocaleString()} />
        <Kpi label={t('dsx.kpi.pods')} value={String(kpis.pods)} />
        <Kpi label={t('dsx.kpi.pue')} value={String(kpis.pue)} />
        <Kpi label={t('dsx.kpi.wue')} value={String(kpis.wue)} unit="L/kWh" />
        <Kpi label={t('dsx.kpi.tokens')} value={`${kpis.tokensPerMwIndex}×`} />
        <Kpi label={t('dsx.kpi.maxlpsExtra')} value={it.maxlpsExtraGpus.toLocaleString()} />
        <Kpi label={t('dsx.kpi.waterSaved')} value={(kpis.waterSavedLitersPerDay / 1e6).toFixed(2)} unit="ML" />
        <Kpi label={t('dsx.kpi.grid')} value={kpis.gridConnectionMw.toLocaleString()} unit="MW" />
        <Kpi label={t('dsx.kpi.bess')} value={String(kpis.bessEnergyMwh)} unit="MWh" />
        <Kpi label={t('dsx.kpi.copper')} value={`${(kpis.copperSavingShare * 100).toFixed(0)}%`} />
      </div>

      {/* IT 配置 */}
      <div className={cardCls}>
        <h3 className="mb-2 font-display text-sm font-bold text-text-0">{t('dsx.section.it')}</h3>
        <Row label={t('dsx.form.platform')} value={it.platformName} />
        <Row label={t('dsx.form.powerMode')} value={`${it.powerMode === 'max_p' ? 'Max-P' : 'Max-Q'} · ${it.rackKw} kW/rack`} />
        <Row label={t('dsx.kpi.gpu')} value={it.gpuCount.toLocaleString()} />
        <Row label={t('dsx.kpi.racks')} value={it.rackCount.toLocaleString()} />
        <Row label="IT Load" value={`${it.itLoadMw.toLocaleString()} MW`} />
        <Row label="Facility kW / GPU（NVIDIA ratio）" value={String(it.facilityKwPerGpu)} />
      </div>

      {/* 供電鏈 */}
      <div className={cardCls}>
        <h3 className="mb-3 font-display text-sm font-bold text-text-0">
          {t('dsx.section.powerChain')} · {t('dsx.power.e2e')} {e2ePct}%
        </h3>
        <div className="flex flex-col gap-2">
          {power.stages.map((s) => (
            <div key={s.key} className="flex items-center gap-3">
              <div className="w-40 shrink-0 text-xs text-text-1">{s.label}</div>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-bg-3">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-accent to-sky-500"
                  style={{ width: `${s.efficiency * 100}%` }}
                />
              </div>
              <div className="w-28 shrink-0 text-right font-mono text-xs text-text-1">
                η {(s.efficiency * 100).toFixed(1)}%
              </div>
              <div className="w-28 shrink-0 text-right font-mono text-xs text-amber-400">
                -{s.lossMw.toLocaleString()} MW
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 border-t border-line pt-2">
          <Row label={t('dsx.power.distLoss')} value={`${power.distributionLossMw.toLocaleString()} MW`} />
          <Row label={t('dsx.power.cooling')} value={`${cooling.coolingOverheadMw.toLocaleString()} MW`} />
          <Row label={t('dsx.kpi.facilityMw')} value={`${power.facilityDrawMw.toLocaleString()} MW`} />
          <Row label={t('dsx.kpi.grid')} value={`${power.gridConnectionMw.toLocaleString()} MW`} />
        </div>
      </div>

      {/* 冷卻 BOM */}
      <div className={cardCls}>
        <h3 className="mb-2 font-display text-sm font-bold text-text-0">{t('dsx.section.cooling')}</h3>
        {cooling.cdu && (
          <div className="mb-2 flex items-center justify-between rounded-lg border border-line bg-bg-2 px-3 py-2.5 text-sm">
            <span className="flex items-center gap-2 text-text-0">
              {cooling.cdu.name}
              {cooling.cdu.dsxReady && <BadgeCheck className="h-4 w-4 text-green" aria-label="DSX Ready" />}
              <span className="text-xs text-text-2">{cooling.cdu.vendor}</span>
            </span>
            <span className="font-mono text-text-0">
              × {cooling.cdu.count} · {(cooling.cdu.unitCapacityKw / 1e3).toFixed(1)} MW
            </span>
          </div>
        )}
        {cooling.dryCooler && (
          <div className="mb-2 flex items-center justify-between rounded-lg border border-line bg-bg-2 px-3 py-2.5 text-sm">
            <span className="flex items-center gap-2 text-text-0">
              {cooling.dryCooler.name}
              {cooling.dryCooler.dsxReady && <BadgeCheck className="h-4 w-4 text-green" aria-label="DSX Ready" />}
              <span className="text-xs text-text-2">{cooling.dryCooler.vendor}</span>
            </span>
            <span className="font-mono text-text-0">
              × {cooling.dryCooler.count} · {(cooling.dryCooler.unitCapacityKw / 1e3).toFixed(1)} MW
            </span>
          </div>
        )}
        <Row label={t('dsx.cooling.supply')} value={`${cooling.supplyTempC} °C`} />
        <Row label={t('dsx.cooling.freeShare')} value={`${(cooling.freeCoolingShare * 100).toFixed(0)}%`} />
        <Row label={t('dsx.cooling.trim')} value={`${cooling.trimChillerMw} MW`} />
        <Row label={t('dsx.cooling.overhead')} value={`${cooling.coolingOverheadMw} MW`} />
        <Row label={t('dsx.cooling.water')} value={`${cooling.waterLitersPerDay.toLocaleString()} L`} />
        <Row label={t('dsx.kpi.waterSaved')} value={`${cooling.waterSavedLitersPerDay.toLocaleString()} L`} />
      </div>

      {/* Flex */}
      <div className={cardCls}>
        <h3 className="mb-2 font-display text-sm font-bold text-text-0">{t('dsx.section.flex')}</h3>
        <div className="grid gap-x-8 md:grid-cols-2">
          <div>
            <Row label={t('dsx.flex.bessPower')} value={`${flex.bessPowerMw} MW`} />
            <Row label={t('dsx.flex.bessEnergy')} value={`${flex.bessEnergyMwh} MWh`} />
            <Row label={t('dsx.flex.sheddable')} value={`${flex.sheddableMw} MW`} />
          </div>
          <div>
            <Row
              label={`${t('dsx.flex.event')}（${flex.gridEvent.durationHours} ${t('dsx.flex.hour')}）`}
              value={`${flex.gridEvent.depthMw} MW`}
            />
            <Row
              label={t('dsx.flex.ride')}
              value={flex.gridEvent.bessRideThroughHours < 0 ? '∞' : `${flex.gridEvent.bessRideThroughHours} ${t('dsx.flex.hour')}`}
            />
            <Row label={t('dsx.flex.unmet')} value={`${flex.gridEvent.unmetMwh} MWh`} />
            <Row label={t('dsx.flex.tokenLoss')} value={`${(flex.gridEvent.tokenLossShare * 100).toFixed(1)}%`} />
          </div>
        </div>
      </div>

      {/* 合規檢查清單 */}
      <div className={cardCls}>
        <h3 className="mb-3 font-display text-sm font-bold text-text-0">{t('dsx.section.compliance')}</h3>
        <div className="flex flex-col gap-2">
          {compliance.map((c) => {
            const s = STATUS_STYLE[c.status];
            const Icon = s.icon;
            return (
              <div key={c.key} className="flex items-start gap-3 rounded-lg border border-line bg-bg-2 px-3 py-2.5">
                <span className={`mt-0.5 flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${s.cls}`}>
                  <Icon className="h-3 w-3" />
                  {t(`dsx.compliance.${c.status}`)}
                </span>
                <div className="min-w-0">
                  <div className="text-sm text-text-0">
                    <span className="mr-2 rounded bg-bg-3 px-1.5 py-0.5 font-mono text-[10px] text-text-2">{c.pillar}</span>
                    {c.requirement}
                  </div>
                  <div className="mt-0.5 text-xs text-text-2">{c.detail}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
