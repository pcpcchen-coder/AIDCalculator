import { useRef, useState } from 'react';
import { Download, Save } from 'lucide-react';
import { toast } from 'sonner';
import type { DsxGenerateResult } from '@contracts/dsx';
import { DSX_PLATFORM_SPECS } from '@contracts/dsx';
import { trpc } from '@/providers/trpc';
import { tpl, useI18n } from '@/i18n';
import PageHeader from '@/components/PageHeader';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import DsxForm, {
  DEFAULT_DSX_FORM,
  buildDsxInput,
  formStateFromInput,
  type DsxFormState,
} from '@/components/dsx/DsxForm';
import DsxResults from '@/components/dsx/DsxResults';
import DsxSavedDesigns from '@/components/dsx/DsxSavedDesigns';

function exportJson(result: DsxGenerateResult) {
  const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `dsx-factory-${result.input.platform}-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function Dsx() {
  const { t } = useI18n();
  const [form, setForm] = useState<DsxFormState>(DEFAULT_DSX_FORM);
  const [result, setResult] = useState<DsxGenerateResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const lastInputRef = useRef<string | null>(null);

  const patchForm = (patch: Partial<DsxFormState>) => setForm((prev) => ({ ...prev, ...patch }));

  const generateMutation = trpc.dsx.run.useMutation({
    onSuccess: (data) => {
      setResult(data);
      setError(null);
      toast.success(t('dsx.toast.success'));
    },
    onError: (err) => {
      setResult(null);
      setError(err.message);
      toast.error(tpl(t('dsx.toast.error'), { msg: err.message }));
    },
  });

  const utils = trpc.useUtils();
  const saveMutation = trpc.dsx.saveDesign.useMutation({
    onSuccess: () => {
      toast.success(t('dsx.toast.saved'));
      setSaveOpen(false);
      void utils.dsx.listDesigns.invalidate();
    },
    onError: (err) => toast.error(tpl(t('dsx.toast.saveError'), { msg: err.message })),
  });

  const handleGenerate = () => {
    const input = buildDsxInput(form);
    lastInputRef.current = JSON.stringify(input);
    setError(null);
    generateMutation.mutate(input);
  };

  const stale =
    result != null &&
    lastInputRef.current != null &&
    JSON.stringify(buildDsxInput(form)) !== lastInputRef.current;

  const openSaveDialog = () => {
    if (!result) return;
    const input = result.input;
    const scale =
      input.scale.target === 'gpu_count'
        ? `${input.scale.gpus.toLocaleString()} GPU`
        : input.scale.target === 'it_power_mw'
          ? `${input.scale.powerMw} MW`
          : `${input.scale.pods} POD`;
    setSaveName(
      tpl(t('dsx.save.defaultName'), {
        platform: DSX_PLATFORM_SPECS[input.platform].name,
        scale,
        mode: input.powerMode === 'max_p' ? 'Max-P' : 'Max-Q',
      }),
    );
    setSaveOpen(true);
  };

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-10 md:px-8">
      <PageHeader
        breadcrumb={[t('dsx.page.breadcrumbHome'), t('dsx.page.title')]}
        title={t('dsx.page.title')}
        description={t('dsx.page.description')}
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!result}
              onClick={() => result && exportJson(result)}
              className="flex items-center gap-1.5 rounded-lg border border-line bg-bg-2 px-3.5 py-2 text-sm text-text-1 transition-colors hover:border-accent/50 hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download className="h-4 w-4" />
              {t('dsx.export.json')}
            </button>
            <button
              type="button"
              disabled={!result}
              onClick={openSaveDialog}
              className="flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-sm font-bold text-bg-0 shadow-glow transition-all hover:shadow-glow-strong disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
            >
              <Save className="h-4 w-4" />
              {t('dsx.save.button')}
            </button>
          </div>
        }
      />

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="w-full shrink-0 lg:w-[380px]">
          <DsxForm
            form={form}
            onChange={patchForm}
            onGenerate={handleGenerate}
            isGenerating={generateMutation.isPending}
          />
        </div>
        <div className="min-w-0 flex-1">
          <DsxResults
            result={result}
            isLoading={generateMutation.isPending}
            error={error}
            stale={stale}
          />
        </div>
      </div>

      <DsxSavedDesigns
        onLoad={(d) => {
          setForm(formStateFromInput(d.input));
          setResult(d.result);
          setError(null);
          lastInputRef.current = JSON.stringify(d.input);
        }}
      />

      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent className="border-line bg-bg-1">
          <DialogHeader>
            <DialogTitle className="text-text-0">{t('dsx.save.dialogTitle')}</DialogTitle>
            <DialogDescription className="text-text-1">{t('dsx.save.dialogDesc')}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <label htmlFor="dsx-save-name" className="text-xs font-medium text-text-1">
              {t('dsx.save.nameLabel')}
            </label>
            <input
              id="dsx-save-name"
              type="text"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              className="h-10 rounded-lg border border-line bg-bg-2 px-3 text-sm text-text-0 focus:border-accent focus:outline-none focus:shadow-[0_0_0_3px_rgba(34,211,238,0.15)]"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && result && saveName.trim()) {
                  saveMutation.mutate({ name: saveName.trim(), result });
                }
              }}
            />
          </div>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setSaveOpen(false)}
              className="rounded-lg border border-line bg-bg-2 px-4 py-2 text-sm text-text-1 transition-colors hover:bg-bg-3"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={!saveName.trim() || saveMutation.isPending || !result}
              onClick={() => result && saveMutation.mutate({ name: saveName.trim(), result })}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-bg-0 transition-all hover:shadow-glow disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t('common.save')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
