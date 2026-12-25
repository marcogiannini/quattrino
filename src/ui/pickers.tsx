import { useState } from 'react';
import type { Category, PaymentMethod } from '../core/types';
import { PAYMENT_METHODS } from '../core/types';
import type { TFn } from '../i18n';
import { categoryName } from '../i18n';
import { CategoryIcon, Icon, type IconName } from './icons';

export const PAYMENT_ICON: Record<PaymentMethod, IconName> = {
  cash: 'banknote',
  debit: 'credit-card',
  credit: 'wallet-cards',
  transfer: 'arrow-left-right',
  'direct-debit': 'repeat',
  wallet: 'wallet',
  other: 'ellipsis',
};

export const paymentName = (t: TFn, p: PaymentMethod): string => t(`pay.${p}`);

/** Categorie visibili prima di "Altro": con quel tasto fanno tre righe da tre. */
export const CATEGORY_LIMIT = 8;

/** Scelta della categoria: griglia di tessere con icona e nome (più rapida di un menu a tendina con molte voci). */
export function CategoryPicker({
  options,
  value,
  onChange,
  t,
  label,
}: {
  options: readonly Category[];
  value: string;
  onChange: (id: string) => void;
  t: TFn;
  label: string;
}) {
  const [all, setAll] = useState(false);
  const long = options.length > CATEGORY_LIMIT + 1;
  let shown = options;
  if (long && !all) {
    shown = options.slice(0, CATEGORY_LIMIT);
    // La categoria scelta resta sempre in vista, anche se è tra quelle nascoste.
    const chosen = options.find((c) => c.id === value);
    if (chosen && !shown.includes(chosen)) shown = [...shown.slice(0, -1), chosen];
  }
  return (
    <div className="field">
      <span className="field-label" id="cat-label">{label}</span>
      <div className="catgrid" role="radiogroup" aria-labelledby="cat-label">
        {shown.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={c.id === value}
            className="cat"
            onClick={() => {
              onChange(c.id);
              setAll(false);
            }}
          >
            <span className="cat-ic" style={{ ['--cat' as string]: c.color }}>
              <CategoryIcon category={c} size={22} />
            </span>
            <span className="cat-name">
              {categoryName(t, c)}
              {c.archived ? ` ${t('sheet.archived')}` : ''}
            </span>
          </button>
        ))}
        {long && (
          <button type="button" className="cat" aria-expanded={all} onClick={() => setAll(!all)}>
            <span className="cat-ic">
              <Icon name="ellipsis" size={22} />
            </span>
            <span className="cat-name">{t(all ? 'cats.less' : 'cats.more')}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** Scelta del metodo di pagamento (facoltativa: toccando di nuovo la voce scelta si torna a "non indicato"). */
export function PaymentPicker({
  value,
  onChange,
  t,
}: {
  value: PaymentMethod | undefined;
  onChange: (p: PaymentMethod | undefined) => void;
  t: TFn;
}) {
  return (
    <div className="field">
      <span className="field-label" id="pay-label">{t('sheet.payment')}</span>
      <div className="chips" role="radiogroup" aria-labelledby="pay-label">
        {PAYMENT_METHODS.map((p) => (
          <button key={p} type="button" role="radio" aria-checked={value === p} className="chip" onClick={() => onChange(value === p ? undefined : p)}>
            <Icon name={PAYMENT_ICON[p]} size={18} />
            {paymentName(t, p)}
          </button>
        ))}
      </div>
    </div>
  );
}
