import { monthLabel, monthName } from '../core/dates';
import type { Ledger } from '../core/ledger';
import type { CategoryTotal, MonthPoint, PaymentTotal, PersonTotal } from '../core/stats';
import { CategoryIcon, Icon, categoryName, money, useT } from './common';
import { PAYMENT_ICON, paymentName } from './pickers';
import { personName } from './People';

/** Ripartizione per categoria: barre orizzontali in HTML (leggibili da screen reader, con valori in chiaro). */
export function CategoryBars({ ledger, rows }: { ledger: Ledger; rows: CategoryTotal[] }) {
  const t = useT(ledger);
  if (rows.length === 0) return <p className="empty">{t('st.none')}</p>;
  return (
    <ul className="bars">
      {rows.map((r) => {
        const c = ledger.category(r.categoryId);
        return (
          <li key={r.categoryId}>
            <div className="head">
              <span>
                <CategoryIcon category={c} size={16} /> {categoryName(t, c)}
              </span>
              <span className="num">
                <strong>{money(ledger, r.totalCents)}</strong> <span className="muted">{Math.round(r.share * 100)}%</span>
              </span>
            </div>
            <div className="track" aria-hidden="true">
              <div className="fill" style={{ width: `${Math.max(2, r.share * 100)}%`, background: c?.color ?? '#868e96' }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Ripartizione per persona. */
export function PersonBars({ ledger, rows }: { ledger: Ledger; rows: PersonTotal[] }) {
  const t = useT(ledger);
  if (rows.length === 0) return <p className="empty">{t('st.none')}</p>;
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.personId ?? 'none'}>
          <div className="head">
            <span>{personName(ledger, t, r.personId) || t('pe.none')}</span>
            <span className="num">
              <strong>{money(ledger, r.totalCents)}</strong> <span className="muted">{Math.round(r.share * 100)}%</span>
            </span>
          </div>
          <div className="track" aria-hidden="true">
            <div className="fill" style={{ width: `${Math.max(2, r.share * 100)}%`, background: (r.personId && ledger.person(r.personId)?.color) || '#868e96' }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Ripartizione per metodo di pagamento. */
export function PaymentBars({ ledger, rows }: { ledger: Ledger; rows: PaymentTotal[] }) {
  const t = useT(ledger);
  if (rows.length === 0) return <p className="empty">{t('st.none')}</p>;
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.payment ?? 'none'}>
          <div className="head">
            <span className="withicon">
              <Icon name={r.payment ? PAYMENT_ICON[r.payment] : 'ellipsis'} size={16} /> {r.payment ? paymentName(t, r.payment) : t('st.noPayment')}
            </span>
            <span className="num">
              <strong>{money(ledger, r.totalCents)}</strong> <span className="muted">{Math.round(r.share * 100)}%</span>
            </span>
          </div>
          <div className="track" aria-hidden="true">
            <div className="fill pay-fill" style={{ width: `${Math.max(2, r.share * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export interface BarPoint {
  key: string;
  /** Scritta sotto le barre. */
  label: string;
  /** Nome completo, per chi usa un lettore di schermo. */
  name: string;
  incomeCents: number;
  expenseCents: number;
}

/** Entrate e uscite per mese. */
export function MonthlyChart({ ledger, series }: { ledger: Ledger; series: MonthPoint[] }) {
  const t = useT(ledger);
  const loc = ledger.settings.locale;
  return (
    <BarsChart
      ledger={ledger}
      title={t('st.monthly')}
      points={series.map((p) => {
        const name = monthLabel(p.month, loc, 'short');
        // Con molti mesi l'anno non ci sta: il periodo è già scritto sopra.
        return { ...p, key: p.month, name, label: series.length > 6 ? monthName(Number(p.month.slice(5)), loc, 'short').replace('.', '') : name };
      })}
    />
  );
}

/** Entrate e uscite: barre affiancate in SVG con legenda testuale. */
export function BarsChart({ ledger, title, points }: { ledger: Ledger; title: string; points: BarPoint[] }) {
  const t = useT(ledger);
  const W = 640;
  const H = 220;
  const pad = { l: 8, r: 8, t: 12, b: 28 };
  const max = Math.max(1, ...points.flatMap((p) => [p.incomeCents, p.expenseCents]));
  const gw = (W - pad.l - pad.r) / Math.max(1, points.length);
  const bw = Math.min(points.length <= 4 ? 48 : 28, gw / 2.6);
  const step = Math.ceil(points.length / 12);
  const y = (v: number) => H - pad.b - (v / max) * (H - pad.t - pad.b);
  const summary = points.map((p) => t('st.chartPoint', { month: p.name, inc: money(ledger, p.incomeCents), exp: money(ledger, p.expenseCents) })).join('; ');
  return (
    <figure style={{ margin: 0 }}>
      <div className="legend">
        <span><i style={{ background: 'var(--inc)' }} />{t('common.income')}</span>
        <span><i style={{ background: 'var(--exp)' }} />{t('common.expenses')}</span>
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${summary}`}>
        {[0, 0.5, 1].map((f) => (
          <line key={f} x1={pad.l} x2={W - pad.r} y1={y(max * f)} y2={y(max * f)} stroke="var(--line)" />
        ))}
        {points.map((p, i) => {
          const cx = pad.l + gw * i + gw / 2;
          return (
            <g key={p.key}>
              <rect x={cx - bw - 1} y={y(p.incomeCents)} width={bw} height={y(0) - y(p.incomeCents)} rx={3} fill="var(--inc)" />
              <rect x={cx + 1} y={y(p.expenseCents)} width={bw} height={y(0) - y(p.expenseCents)} rx={3} fill="var(--exp)" />
              {i % step === 0 && <text x={cx} y={H - 6} textAnchor="middle">{p.label}</text>}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** Dal più recente. Il tratteggio distingue gli anni anche senza i colori. */
const YEAR_STYLE = [
  { stroke: 'var(--accent)', strokeWidth: 5 },
  { stroke: 'var(--text)', strokeWidth: 4 },
  { stroke: 'var(--muted)', strokeWidth: 4, strokeDasharray: '11 9' },
  { stroke: 'var(--muted)', strokeWidth: 4, strokeDasharray: '1 9' },
];

/** I 12 mesi di più anni, una linea per anno. */
export function YearLines({ ledger, title, years, months }: { ledger: Ledger; title: string; years: readonly number[]; months: readonly (readonly (number | null)[])[] }) {
  const loc = ledger.settings.locale;
  const W = 640;
  const H = 300;
  const max = Math.max(1, ...months.flat().map((v) => v ?? 0));
  const x = (m: number) => 24 + (m * (W - 48)) / 11;
  const y = (v: number) => H - 34 - (v / max) * (H - 34 - 38);
  const summary = years
    .map((yr, i) => `${yr}: ${months[i]!.flatMap((v, m) => (v === null ? [] : [`${monthName(m + 1, loc)} ${money(ledger, v)}`])).join(', ')}`)
    .join('; ');
  return (
    <figure style={{ margin: 0 }}>
      <div className="legend years">
        {years.map((yr, i) => (
          <span key={yr}><svg width="24" height="10" viewBox="0 0 56 20" aria-hidden="true"><line x1="4" x2="52" y1="10" y2="10" strokeLinecap="round" {...YEAR_STYLE[i]} strokeWidth={8} /></svg> {yr}</span>
        ))}
      </div>
      <svg className="chart lines" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${summary}`}>
        {[0, 0.5, 1].map((f) => <line key={f} x1={8} x2={W - 8} y1={y(max * f)} y2={y(max * f)} stroke="var(--line)" />)}
        <text x={8} y={y(max) - 10}>{money(ledger, max)}</text>
        {/* Prima gli anni vecchi, così il più recente resta sopra. */}
        {years.map((yr, i) => {
          const pts = months[i]!.flatMap((v, m) => (v === null ? [] : [{ x: x(m), y: y(v) }]));
          const s = YEAR_STYLE[i]!;
          return (
            <g key={yr}>
              <polyline points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" strokeLinejoin="round" strokeLinecap="round" {...s} />
              {pts.map((p) => <circle key={p.x} cx={p.x} cy={p.y} r={5} fill={s.stroke} />)}
            </g>
          );
        }).reverse()}
        {Array.from({ length: 12 }, (_, m) => <text key={m} x={x(m)} y={H - 6} textAnchor="middle">{monthName(m + 1, loc, 'narrow')}</text>)}
      </svg>
    </figure>
  );
}
