import { useMemo, useState } from 'react';
import { BarChart3, ChevronDown, ChevronUp, PieChart, ShieldCheck, X } from 'lucide-react';
import {
  computeCategoryInventoryAnalytics,
  formatCurrency,
  roundMoney,
} from '../store/shopLogic';
import { Product } from '../types/shop';

const CHART_PALETTE = [
  '#0f766e', // teal
  '#2563eb', // blue
  '#d97706', // amber
  '#7c3aed', // violet
  '#db2777', // pink
  '#0891b2', // cyan
  '#65a30d', // lime
  '#ea580c', // orange
];

interface InventoryCategoryChartsProps {
  products: Product[];
  currencySymbol: string;
  activeCategory: string;
  onSelectCategory: (category: string) => void;
}

export function InventoryCategoryCharts({
  products,
  currencySymbol: sym,
  activeCategory,
  onSelectCategory,
}: InventoryCategoryChartsProps) {
  const [expanded, setExpanded] = useState(true);
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);

  const summary = useMemo(
    () => computeCategoryInventoryAnalytics(products),
    [products],
  );

  const totals = useMemo(() => {
    let totalRetail = 0;
    let totalCost = 0;
    let totalItems = 0;
    for (const c of summary) {
      totalRetail = roundMoney(totalRetail + c.retailValue);
      totalCost = roundMoney(totalCost + c.costValue);
      totalItems += c.itemCount;
    }
    return { totalRetail, totalCost, totalItems };
  }, [summary]);

  // Collapse tiny tail slices beyond top 6 into "Others" for a crisp Donut chart
  const donutSlices = useMemo(() => {
    const positive = summary.filter((c) => c.retailValue > 0);
    if (positive.length === 0) return [];
    const top = positive.slice(0, 6);
    const rest = positive.slice(6);
    const slices = top.map((c, idx) => ({
      category: c.category,
      value: c.retailValue,
      items: c.itemCount,
      color: CHART_PALETTE[idx % CHART_PALETTE.length],
      isOther: false,
    }));
    if (rest.length > 0) {
      const otherVal = roundMoney(
        rest.reduce((acc, r) => acc + r.retailValue, 0),
      );
      const otherItems = rest.reduce((acc, r) => acc + r.itemCount, 0);
      slices.push({
        category: `Others (${rest.length})`,
        value: otherVal,
        items: otherItems,
        color: '#64748b',
        isOther: true,
      });
    }
    return slices;
  }, [summary]);

  const maxBarValue = useMemo(() => {
    let m = 0;
    for (const c of summary) {
      m = Math.max(m, c.retailValue, c.costValue);
    }
    return m > 0 ? m : 1;
  }, [summary]);

  if (products.length === 0) {
    return null;
  }

  const focusedSlice =
    donutSlices.find(
      (s) =>
        s.category.toLowerCase() === (hoveredCat || '').toLowerCase() ||
        (!hoveredCat &&
          activeCategory !== 'All' &&
          s.category.toLowerCase() === activeCategory.toLowerCase()),
    ) ?? null;

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let runningOffset = 0;

  return (
    <div className="card inv-charts-card">
      <div
        className="inv-charts-header"
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded((prev) => !prev);
          }
        }}
      >
        <div className="inv-charts-title-wrap">
          <span className="inv-kpi-icon">
            <BarChart3 size={15} />
          </span>
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>
              Category-Wise Inventory Analytics
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {summary.length} {summary.length === 1 ? 'category' : 'categories'} •{' '}
              Click any category bar or slice to filter the table below
            </div>
          </div>
        </div>

        <div
          style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
          onClick={(e) => e.stopPropagation()}
        >
          {activeCategory !== 'All' && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => onSelectCategory('All')}
              title="Clear category filter"
            >
              Filtered: {activeCategory}
              <X size={13} />
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? (
              <>
                Hide Charts <ChevronUp size={14} />
              </>
            ) : (
              <>
                Show Charts <ChevronDown size={14} />
              </>
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="inv-charts-grid">
          {/* 1. Category Stock Value Share Donut */}
          <div className="inv-chart-panel">
            <div className="inv-chart-panel-head">
              <span className="inv-chart-panel-title">
                <PieChart size={14} />
                Stock Value Share
              </span>
              <span className="inv-inline-meta tabular">
                Retail Total: {formatCurrency(totals.totalRetail, sym)}
              </span>
            </div>

            {donutSlices.length === 0 ? (
              <div className="inv-chart-empty">
                Add stock quantities to see category value distribution.
              </div>
            ) : (
              <div className="inv-donut-layout">
                <div className="inv-donut-svg-wrap">
                  <svg
                    viewBox="0 0 156 156"
                    className="inv-donut-svg"
                    role="img"
                    aria-label="Category retail stock value share chart"
                  >
                    <circle
                      cx="78"
                      cy="78"
                      r={radius}
                      fill="none"
                      stroke="var(--meter-track)"
                      strokeWidth="22"
                    />
                    {donutSlices.map((slice) => {
                      const ratio =
                        totals.totalRetail > 0
                          ? slice.value / totals.totalRetail
                          : 0;
                      const dashLen = ratio * circumference;
                      const offset = -runningOffset;
                      runningOffset += dashLen;
                      const isSelected =
                        !slice.isOther &&
                        activeCategory.toLowerCase() ===
                          slice.category.toLowerCase();
                      const isHovered = hoveredCat === slice.category;
                      return (
                        <circle
                          key={slice.category}
                          cx="78"
                          cy="78"
                          r={radius}
                          fill="none"
                          stroke={slice.color}
                          strokeWidth={isSelected || isHovered ? 26 : 22}
                          strokeDasharray={`${dashLen} ${circumference}`}
                          strokeDashoffset={offset}
                          transform="rotate(-90 78 78)"
                          style={{
                            cursor: slice.isOther ? 'default' : 'pointer',
                            opacity:
                              activeCategory !== 'All' &&
                              !isSelected &&
                              !hoveredCat
                                ? 0.45
                                : 1,
                            transition:
                              'stroke-width 0.16s ease, opacity 0.16s ease',
                          }}
                          onMouseEnter={() => setHoveredCat(slice.category)}
                          onMouseLeave={() => setHoveredCat(null)}
                          onClick={() => {
                            if (slice.isOther) return;
                            onSelectCategory(
                              isSelected ? 'All' : slice.category,
                            );
                          }}
                        />
                      );
                    })}
                  </svg>
                  <div className="inv-donut-center tabular">
                    <span className="inv-donut-center-label">
                      {focusedSlice ? focusedSlice.category : 'All Stock'}
                    </span>
                    <strong className="inv-donut-center-val">
                      {formatCurrency(
                        focusedSlice ? focusedSlice.value : totals.totalRetail,
                        sym,
                      )}
                    </strong>
                    <span className="inv-donut-center-sub">
                      {focusedSlice && totals.totalRetail > 0
                        ? `${roundMoney((focusedSlice.value / totals.totalRetail) * 100)}% • ${focusedSlice.items} items`
                        : `${totals.totalItems} items`}
                    </span>
                  </div>
                </div>

                <div className="inv-donut-legend">
                  {donutSlices.map((slice) => {
                    const pct =
                      totals.totalRetail > 0
                        ? roundMoney((slice.value / totals.totalRetail) * 100)
                        : 0;
                    const isSelected =
                      !slice.isOther &&
                      activeCategory.toLowerCase() ===
                        slice.category.toLowerCase();
                    return (
                      <button
                        key={slice.category}
                        type="button"
                        disabled={slice.isOther}
                        className={`inv-legend-row ${isSelected ? 'active' : ''}`}
                        onMouseEnter={() => setHoveredCat(slice.category)}
                        onMouseLeave={() => setHoveredCat(null)}
                        onClick={() => {
                          if (slice.isOther) return;
                          onSelectCategory(isSelected ? 'All' : slice.category);
                        }}
                      >
                        <span
                          className="inv-legend-dot"
                          style={{ background: slice.color }}
                        />
                        <span className="inv-legend-name">{slice.category}</span>
                        <span className="inv-legend-pct tabular">{pct}%</span>
                        <strong className="inv-legend-val tabular">
                          {formatCurrency(slice.value, sym)}
                        </strong>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 2. Investment (Cost) vs Retail Value & Margin by Category */}
          <div className="inv-chart-panel">
            <div className="inv-chart-panel-head">
              <span className="inv-chart-panel-title">
                <BarChart3 size={14} />
                Cost vs Retail Value
              </span>
              <div className="inv-bar-legend">
                <span className="inv-bar-legend-item">
                  <span
                    className="inv-legend-dot"
                    style={{ background: '#64748b' }}
                  />
                  Cost
                </span>
                <span className="inv-bar-legend-item">
                  <span
                    className="inv-legend-dot"
                    style={{ background: 'var(--primary)' }}
                  />
                  Retail
                </span>
              </div>
            </div>

            <div className="inv-bars-list">
              {summary.slice(0, 7).map((cat) => {
                const costPct = Math.min(
                  100,
                  Math.round((cat.costValue / maxBarValue) * 100),
                );
                const retailPct = Math.min(
                  100,
                  Math.round((cat.retailValue / maxBarValue) * 100),
                );
                const isSelected =
                  activeCategory.toLowerCase() === cat.category.toLowerCase();
                const profitPositive = cat.expectedProfit >= 0;
                return (
                  <button
                    key={cat.category}
                    type="button"
                    className={`inv-bar-row ${isSelected ? 'active' : ''}`}
                    onClick={() =>
                      onSelectCategory(isSelected ? 'All' : cat.category)
                    }
                  >
                    <div className="inv-bar-row-top">
                      <span className="inv-bar-cat">
                        {cat.category}{' '}
                        <span className="inv-inline-meta">({cat.itemCount})</span>
                      </span>
                      <span className="inv-bar-nums tabular">
                        {formatCurrency(cat.costValue, sym)} →{' '}
                        <strong>{formatCurrency(cat.retailValue, sym)}</strong>
                        {cat.profitPercent !== null && (
                          <span
                            className={`inv-bar-margin ${profitPositive ? 'profit' : 'loss'}`}
                          >
                            {profitPositive
                              ? `+${cat.profitPercent}%`
                              : `-${Math.abs(cat.profitPercent)}%`}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="inv-dual-track">
                      <div
                        className="inv-track-bar cost"
                        style={{
                          width: `${cat.costValue > 0 ? Math.max(2, costPct) : 0}%`,
                        }}
                        title={`Invested Cost: ${formatCurrency(cat.costValue, sym)}`}
                      />
                      <div
                        className="inv-track-bar retail"
                        style={{
                          width: `${cat.retailValue > 0 ? Math.max(2, retailPct) : 0}%`,
                        }}
                        title={`Retail Value: ${formatCurrency(cat.retailValue, sym)}`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Stock Health Status by Category */}
          <div className="inv-chart-panel">
            <div className="inv-chart-panel-head">
              <span className="inv-chart-panel-title">
                <ShieldCheck size={14} />
                Stock Health by Category
              </span>
              <div className="inv-bar-legend">
                <span className="inv-bar-legend-item">
                  <span
                    className="inv-legend-dot"
                    style={{ background: 'var(--success)' }}
                  />
                  OK
                </span>
                <span className="inv-bar-legend-item">
                  <span
                    className="inv-legend-dot"
                    style={{ background: 'var(--warning)' }}
                  />
                  Low
                </span>
                <span className="inv-bar-legend-item">
                  <span
                    className="inv-legend-dot"
                    style={{ background: 'var(--danger)' }}
                  />
                  Out
                </span>
              </div>
            </div>

            <div className="inv-bars-list">
              {summary.slice(0, 7).map((cat) => {
                const total = Math.max(1, cat.itemCount);
                const okPct = Math.round((cat.healthyCount / total) * 100);
                const lowPct = Math.round((cat.lowCount / total) * 100);
                const outPct = Math.max(0, 100 - okPct - lowPct);
                const isSelected =
                  activeCategory.toLowerCase() === cat.category.toLowerCase();
                return (
                  <button
                    key={cat.category}
                    type="button"
                    className={`inv-bar-row ${isSelected ? 'active' : ''}`}
                    onClick={() =>
                      onSelectCategory(isSelected ? 'All' : cat.category)
                    }
                  >
                    <div className="inv-bar-row-top">
                      <span className="inv-bar-cat">{cat.category}</span>
                      <span className="inv-health-counts tabular">
                        <span style={{ color: 'var(--success-ink)' }}>
                          {cat.healthyCount} OK
                        </span>
                        {cat.lowCount > 0 && (
                          <span style={{ color: 'var(--warning-ink)' }}>
                            · {cat.lowCount} Low
                          </span>
                        )}
                        {cat.outCount > 0 && (
                          <span style={{ color: 'var(--danger-ink)' }}>
                            · {cat.outCount} Out
                          </span>
                        )}
                      </span>
                    </div>
                    <div
                      className="inv-stacked-track"
                      title={`${cat.healthyCount} Healthy, ${cat.lowCount} Low, ${cat.outCount} Out`}
                    >
                      {cat.healthyCount > 0 && (
                        <div
                          className="inv-stacked-seg ok"
                          style={{ width: `${okPct}%` }}
                        />
                      )}
                      {cat.lowCount > 0 && (
                        <div
                          className="inv-stacked-seg low"
                          style={{ width: `${lowPct}%` }}
                        />
                      )}
                      {cat.outCount > 0 && (
                        <div
                          className="inv-stacked-seg out"
                          style={{ width: `${outPct}%` }}
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
