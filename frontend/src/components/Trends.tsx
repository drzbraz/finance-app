import type { CategoryTrend } from '@finance/shared';
import { categoryIcon } from '../categories';
import { trendDetail, trendTitle } from '../analytics/detectionCards';

/** "Tendências": categories rising month after month or heading past their limit. */
export default function Trends({ trends }: { trends: CategoryTrend[] }) {
  if (trends.length === 0) return null;
  return (
    <section className="card mb-5" aria-labelledby="trends-title">
      <h2 id="trends-title" className="mb-3 text-sm font-semibold">Tendências</h2>
      <ul className="divide-y divide-line">
        {trends.map((t) => (
          <li key={`${t.kind}-${t.category}`} className="flex items-start gap-3 py-2">
            <span className="text-lg" aria-hidden>{categoryIcon(t.category)}</span>
            <div>
              <p className={`text-sm font-medium ${t.kind === 'willExceed' ? 'text-bad' : ''}`}>{trendTitle(t)}</p>
              <p className="text-xs text-ink-3">{trendDetail(t)}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
