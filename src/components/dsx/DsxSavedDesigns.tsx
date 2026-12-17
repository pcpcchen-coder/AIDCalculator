import type { DsxGenerateResult } from '@contracts/dsx';
import { trpc } from '@/providers/trpc';
import { useI18n } from '@/i18n';
import { toast } from 'sonner';

export default function DsxSavedDesigns({
  onLoad,
}: {
  onLoad: (d: { name: string; input: DsxGenerateResult['input']; result: DsxGenerateResult }) => void;
}) {
  const { t } = useI18n();
  const utils = trpc.useUtils();
  const listQuery = trpc.dsx.listDesigns.useQuery();
  const deleteMutation = trpc.dsx.deleteDesign.useMutation({
    onSuccess: () => void utils.dsx.listDesigns.invalidate(),
    onError: (e) => toast.error(e.message),
  });

  const designs = listQuery.data ?? [];
  if (designs.length === 0) return null;

  return (
    <div className="mt-8 rounded-xl border border-line bg-bg-1 p-5">
      <h3 className="mb-3 font-display text-sm font-bold text-text-0">{t('dsx.saved.title')}</h3>
      <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {designs.map((d) => (
          <div
            key={d.id}
            className="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg-2 px-3 py-2.5"
          >
            <div className="min-w-0">
              <div className="truncate text-sm text-text-0">{d.name}</div>
              <div className="font-mono text-[10px] text-text-2">
                {new Date(d.createdAt).toLocaleString()} · {d.result.kpis.gpuCount.toLocaleString()} GPU ·{' '}
                {d.result.kpis.facilityMw} MW
              </div>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <button
                type="button"
                onClick={() => onLoad(d)}
                className="rounded-md border border-line px-2.5 py-1 text-xs text-text-1 transition-colors hover:border-accent/50 hover:text-accent"
              >
                {t('dsx.saved.load')}
              </button>
              <button
                type="button"
                onClick={() => deleteMutation.mutate({ id: d.id })}
                className="rounded-md border border-line px-2.5 py-1 text-xs text-text-2 transition-colors hover:border-red-400/50 hover:text-red-400"
              >
                {t('dsx.saved.delete')}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
