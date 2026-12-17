import type {
  DsxDeploymentMode,
  DsxGenerateInput,
  DsxPlatformId,
  DsxPowerArch,
  DsxPowerMode,
} from '@contracts/dsx';
import {
  DEFAULT_DSX_REDUNDANCY,
  DSX_DEPLOYMENT_LABELS,
  DSX_MAXLPS_GPU_HEADROOM_MAX,
  DSX_PLATFORM_LABELS,
  DSX_PLATFORM_SPECS,
  DSX_POWER_ARCH_LABELS,
  DSX_POWER_MODE_LABELS,
} from '@contracts/dsx';
import { useI18n } from '@/i18n';

export interface DsxFormState {
  platform: DsxPlatformId;
  scaleTarget: 'gpu_count' | 'it_power_mw' | 'pods';
  scaleValue: number;
  powerMode: DsxPowerMode;
  maxlpsHeadroom: number;
  deployment: DsxDeploymentMode;
  powerArch: DsxPowerArch;
  ambientC: number;
  safetyMargin: number;
  redCdu: string;
  redDry: string;
  redPower: string;
  bessMinutes: number;
  shedRatio: number;
  gridEventHours: number;
  gridEventDepth: number;
}

export const DEFAULT_DSX_FORM: DsxFormState = {
  platform: 'vr_nvl72',
  scaleTarget: 'gpu_count',
  scaleValue: 4032,
  powerMode: 'max_q',
  maxlpsHeadroom: 0.2,
  deployment: 'dsx_pod',
  powerArch: 'hvdc_800vdc',
  ambientC: 35,
  safetyMargin: 0.1,
  redCdu: DEFAULT_DSX_REDUNDANCY.cdus,
  redDry: DEFAULT_DSX_REDUNDANCY.dryCoolers,
  redPower: DEFAULT_DSX_REDUNDANCY.powerChain,
  bessMinutes: 10,
  shedRatio: 0.25,
  gridEventHours: 2,
  gridEventDepth: 0.2,
};

export function buildDsxInput(f: DsxFormState): DsxGenerateInput {
  return {
    platform: f.platform,
    scale:
      f.scaleTarget === 'gpu_count'
        ? { target: 'gpu_count', gpus: f.scaleValue }
        : f.scaleTarget === 'it_power_mw'
          ? { target: 'it_power_mw', powerMw: f.scaleValue }
          : { target: 'pods', pods: f.scaleValue },
    powerMode: f.powerMode,
    maxlpsHeadroom: f.maxlpsHeadroom,
    deployment: f.deployment,
    powerArch: f.powerArch,
    ambientC: f.ambientC,
    safetyMargin: f.safetyMargin,
    redundancy: { cdus: f.redCdu, dryCoolers: f.redDry, powerChain: f.redPower },
    flex: {
      bessMinutes: f.bessMinutes,
      shedRatio: f.shedRatio,
      gridEventHours: f.gridEventHours,
      gridEventDepth: f.gridEventDepth,
    },
  };
}

export function formStateFromInput(input: DsxGenerateInput): DsxFormState {
  return {
    platform: input.platform,
    scaleTarget: input.scale.target,
    scaleValue:
      input.scale.target === 'gpu_count'
        ? input.scale.gpus
        : input.scale.target === 'it_power_mw'
          ? input.scale.powerMw
          : input.scale.pods,
    powerMode: input.powerMode,
    maxlpsHeadroom: input.maxlpsHeadroom,
    deployment: input.deployment,
    powerArch: input.powerArch,
    ambientC: input.ambientC,
    safetyMargin: input.safetyMargin,
    redCdu: input.redundancy.cdus,
    redDry: input.redundancy.dryCoolers,
    redPower: input.redundancy.powerChain,
    bessMinutes: input.flex.bessMinutes,
    shedRatio: input.flex.shedRatio,
    gridEventHours: input.flex.gridEventHours,
    gridEventDepth: input.flex.gridEventDepth,
  };
}

const REDUNDANCY_OPTIONS = ['N', 'N+1', 'N+2', '2N', '3N/2', '2N/2'];

const inputCls =
  'h-10 w-full rounded-lg border border-line bg-bg-2 px-3 text-sm text-text-0 focus:border-accent focus:outline-none focus:shadow-[0_0_0_3px_rgba(34,211,238,0.15)]';
const labelCls = 'mb-1.5 block text-xs font-medium text-text-1';
const sectionCls = 'border-t border-line pt-4 mt-4';

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="mb-3.5">
      <label className={labelCls}>{label}</label>
      {children}
      {hint && <p className="mt-1 text-[11px] leading-snug text-text-2">{hint}</p>}
    </div>
  );
}

export default function DsxForm({
  form,
  onChange,
  onGenerate,
  isGenerating,
}: {
  form: DsxFormState;
  onChange: (patch: Partial<DsxFormState>) => void;
  onGenerate: () => void;
  isGenerating: boolean;
}) {
  const { t } = useI18n();
  const spec = DSX_PLATFORM_SPECS[form.platform];

  return (
    <div className="rounded-xl border border-line bg-bg-1 p-5">
      <h2 className="font-display text-base font-bold text-text-0">{t('dsx.form.title')}</h2>

      <div className="mt-4">
        <Field label={t('dsx.form.platform')}>
          <select
            className={inputCls}
            value={form.platform}
            onChange={(e) => onChange({ platform: e.target.value as DsxPlatformId })}
          >
            {(Object.keys(DSX_PLATFORM_LABELS) as DsxPlatformId[]).map((p) => (
              <option key={p} value={p}>
                {DSX_PLATFORM_LABELS[p]}
              </option>
            ))}
          </select>
        </Field>
        <div className="mb-3.5 rounded-lg border border-line bg-bg-2 px-3 py-2 font-mono text-[11px] leading-relaxed text-text-2">
          {spec.gpusPerRack} GPU/rack · {spec.rackKwMaxQ}–{spec.rackKwMaxP} kW · 100% 液冷 · ≤
          {spec.maxSupplyTempC}°C
        </div>

        <Field label={t('dsx.form.scale')}>
          <div className="flex gap-2">
            <select
              className={`${inputCls} w-[46%]`}
              value={form.scaleTarget}
              onChange={(e) =>
                onChange({ scaleTarget: e.target.value as DsxFormState['scaleTarget'] })
              }
            >
              <option value="gpu_count">{t('dsx.form.scale.gpu')}</option>
              <option value="it_power_mw">{t('dsx.form.scale.mw')}</option>
              <option value="pods">{t('dsx.form.scale.pods')}</option>
            </select>
            <input
              type="number"
              className={inputCls}
              value={form.scaleValue}
              min={1}
              onChange={(e) => onChange({ scaleValue: Number(e.target.value) })}
            />
          </div>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('dsx.form.powerMode')}>
            <select
              className={inputCls}
              value={form.powerMode}
              onChange={(e) => onChange({ powerMode: e.target.value as DsxPowerMode })}
            >
              {(Object.keys(DSX_POWER_MODE_LABELS) as DsxPowerMode[]).map((m) => (
                <option key={m} value={m}>
                  {DSX_POWER_MODE_LABELS[m]}
                </option>
              ))}
            </select>
          </Field>
          <Field label={`${t('dsx.form.maxlps')} ${(form.maxlpsHeadroom * 100).toFixed(0)}%`} hint={t('dsx.form.maxlps.hint')}>
            <input
              type="range"
              min={0}
              max={DSX_MAXLPS_GPU_HEADROOM_MAX}
              step={0.05}
              value={form.maxlpsHeadroom}
              onChange={(e) => onChange({ maxlpsHeadroom: Number(e.target.value) })}
              className="mt-3 w-full accent-accent"
            />
          </Field>
        </div>

        <Field label={t('dsx.form.deployment')}>
          <select
            className={inputCls}
            value={form.deployment}
            onChange={(e) => onChange({ deployment: e.target.value as DsxDeploymentMode })}
          >
            {(Object.keys(DSX_DEPLOYMENT_LABELS) as DsxDeploymentMode[]).map((d) => (
              <option key={d} value={d}>
                {DSX_DEPLOYMENT_LABELS[d]}
              </option>
            ))}
          </select>
        </Field>

        <Field label={t('dsx.form.powerArch')}>
          <select
            className={inputCls}
            value={form.powerArch}
            onChange={(e) => onChange({ powerArch: e.target.value as DsxPowerArch })}
          >
            {(Object.keys(DSX_POWER_ARCH_LABELS) as DsxPowerArch[]).map((a) => (
              <option key={a} value={a}>
                {DSX_POWER_ARCH_LABELS[a]}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('dsx.form.ambient')}>
            <input
              type="number"
              className={inputCls}
              value={form.ambientC}
              onChange={(e) => onChange({ ambientC: Number(e.target.value) })}
            />
          </Field>
          <Field label={`${t('dsx.form.safetyMargin')} ${(form.safetyMargin * 100).toFixed(0)}%`}>
            <input
              type="range"
              min={0}
              max={0.5}
              step={0.05}
              value={form.safetyMargin}
              onChange={(e) => onChange({ safetyMargin: Number(e.target.value) })}
              className="mt-3 w-full accent-accent"
            />
          </Field>
        </div>
      </div>

      <div className={sectionCls}>
        <h3 className="mb-3 text-sm font-bold text-text-0">{t('dsx.form.redundancy')}</h3>
        <div className="grid grid-cols-3 gap-3">
          {(
            [
              ['redCdu', t('dsx.form.red.cdu')],
              ['redDry', t('dsx.form.red.dry')],
              ['redPower', t('dsx.form.red.power')],
            ] as const
          ).map(([key, label]) => (
            <div key={key}>
              <label className={labelCls}>{label}</label>
              <select
                className={inputCls}
                value={form[key]}
                onChange={(e) => onChange({ [key]: e.target.value } as Partial<DsxFormState>)}
              >
                {REDUNDANCY_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>

      <div className={sectionCls}>
        <h3 className="mb-3 text-sm font-bold text-text-0">{t('dsx.form.flex')}</h3>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`${t('dsx.form.flex.bess')}：${form.bessMinutes}`}>
            <input
              type="range"
              min={0}
              max={120}
              step={5}
              value={form.bessMinutes}
              onChange={(e) => onChange({ bessMinutes: Number(e.target.value) })}
              className="mt-3 w-full accent-accent"
            />
          </Field>
          <Field label={`${t('dsx.form.flex.shed')}：${(form.shedRatio * 100).toFixed(0)}%`}>
            <input
              type="range"
              min={0}
              max={0.5}
              step={0.05}
              value={form.shedRatio}
              onChange={(e) => onChange({ shedRatio: Number(e.target.value) })}
              className="mt-3 w-full accent-accent"
            />
          </Field>
          <Field label={`${t('dsx.form.flex.eventHours')}：${form.gridEventHours}`}>
            <input
              type="range"
              min={0.5}
              max={8}
              step={0.5}
              value={form.gridEventHours}
              onChange={(e) => onChange({ gridEventHours: Number(e.target.value) })}
              className="mt-3 w-full accent-accent"
            />
          </Field>
          <Field label={`${t('dsx.form.flex.eventDepth')}：${(form.gridEventDepth * 100).toFixed(0)}%`}>
            <input
              type="range"
              min={0}
              max={0.5}
              step={0.05}
              value={form.gridEventDepth}
              onChange={(e) => onChange({ gridEventDepth: Number(e.target.value) })}
              className="mt-3 w-full accent-accent"
            />
          </Field>
        </div>
      </div>

      <button
        type="button"
        onClick={onGenerate}
        disabled={isGenerating}
        className="mt-5 w-full rounded-lg bg-accent py-3 text-sm font-bold text-bg-0 shadow-glow transition-all hover:shadow-glow-strong disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
      >
        {isGenerating ? t('dsx.form.generating') : t('dsx.form.generate')}
      </button>
    </div>
  );
}
