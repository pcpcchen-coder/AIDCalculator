import { Link } from 'react-router';
import { Zap, ArrowRight } from 'lucide-react';
import DocSection from '@/components/docs/DocSection';
import { useI18n } from '@/i18n';

const PILLARS = [
  { key: 'ref', name: 'DSX Reference Design', desc: '世代化驗證設計：GB300 NVL72（132–142 kW/rack）與 Vera Rubin NVL72（190/230 kW Max-Q/P），涵蓋運算、網路、儲存與廠務（電力、冷卻、控制）。' },
  { key: 'sim', name: 'DSX Sim', desc: 'AI 工廠數位孿生框架：動工前建模、模擬與驗證設計，對應本站之配置演算與 Layout Studio。' },
  { key: 'air', name: 'DSX Air', desc: '雲端環境中映射、規劃與測試運算／網路／儲存／安全基礎設施，硬體開箱前完成部署驗證。' },
  { key: 'maxlps', name: 'DSX MaxLPS', desc: '動態功率分配：GPU／機架／工作負載層級協調，固定電力預算下最高 +40% GPU 佈建，最大化 tokens/watt。' },
  { key: 'flex', name: 'DSX Flex', desc: '電網互動協調：負載隨電網狀況（需量反應、價格訊號、再生能源）動態調整，AI 工廠成為彈性負載；BESS 掛 34.5 kV 中壓匯流排。' },
  { key: 'exchange', name: 'DSX Exchange', desc: 'IT／OT 與 AI 代理間的安全資料交換：即時運維訊號與驗證訊息傳遞（AsyncAPI schema）。' },
  { key: 'os', name: 'DSX OS', desc: '開源基礎設施管理平台：自動化佈建、AI 工作負載協調與機隊健康，營運多租戶 AI 工廠。' },
  { key: 'pod', name: 'DSX POD', desc: '模組化預製參考設計：504 GPU/pod，工廠預先整線測試，現場約 14 天完成部署。' },
  { key: '800vdc', name: 'NVIDIA 800 VDC', desc: '直流供電架構：更少轉換級數、更低配電損耗、大幅減少銅用量，對應 Kyber 世代百萬瓦級機架。' },
];

export default function DsxSection() {
  const { t } = useI18n();
  return (
    <DocSection id="dsx" title="NVIDIA DSX 架構（v2 主軸）">
      <p className="text-sm leading-relaxed text-text-1">
        v2 以 NVIDIA DSX 平台為架構主軸：輸入規模目標（GPU 數／IT MW／POD 數），產生符合 DSX
        要求的完整 AI 工廠配置，並輸出 12 項合規檢查。核心原則：最大化 tokens/watt、100%
        液冷與 45°C 供液、閉環乾冷卻近零水耗（2 GW 規模每日省水 5,400 萬升）、800 VDC 供電、
        電網彈性互動。
      </p>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {PILLARS.map((p) => (
          <div key={p.key} className="rounded-lg border border-line bg-bg-2 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-text-0">
              <Zap className="h-3.5 w-3.5 text-accent" />
              {p.name}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-text-1">{p.desc}</p>
          </div>
        ))}
      </div>
      <Link
        to="/dsx"
        className="mt-4 inline-flex items-center gap-1.5 text-sm text-accent transition-colors hover:text-cool"
      >
        {t('home.capabilities.dsx.link')}
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </DocSection>
  );
}
