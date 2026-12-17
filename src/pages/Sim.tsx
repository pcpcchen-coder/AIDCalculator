import { useState } from 'react';
import { toast } from 'sonner';
import type { SimInput, SimResult } from '@contracts/sim';
import { trpc } from '@/providers/trpc';
import { tpl, useI18n } from '@/i18n';
import PageHeader from '@/components/PageHeader';
import SimInputPanel from '@/components/sim/SimInputPanel';
import SimResults from '@/components/sim/SimResults';

export default function Sim() {
  const { t } = useI18n();
  const [result, setResult] = useState<SimResult | null>(null);

  const runMutation = trpc.sim.run.useMutation({
    onSuccess: (data) => {
      setResult(data);
      toast.success(t('sim.toast.success'));
    },
    onError: (err) => toast.error(tpl(t('sim.toast.error'), { msg: err.message })),
  });

  const handleRun = (input: SimInput) => {
    runMutation.mutate(input);
  };

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-10 md:px-8">
      <PageHeader
        breadcrumb={[t('sim.page.breadcrumbHome'), t('sim.page.title')]}
        title={t('sim.page.title')}
        description={t('sim.page.description')}
      />
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="w-full shrink-0 lg:w-[360px]">
          <SimInputPanel onRun={handleRun} isRunning={runMutation.isPending} />
        </div>
        <div className="min-w-0 flex-1">
          <SimResults result={result} isLoading={runMutation.isPending} />
        </div>
      </div>
    </div>
  );
}
