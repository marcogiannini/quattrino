import { useState, type FormEvent } from 'react';
import { dateLabel, todayISO } from '../../core/dates';
import type { Ledger } from '../../core/ledger';
import { centsToInput, parseAmountToCents } from '../../core/money';
import { goalStatus } from '../../core/planning';
import type { Goal } from '../../core/types';
import { Sheet, errorText, money, useT } from '../common';
import { confirmAction } from '../files';

function GoalSheet({ ledger, goal, onClose }: { ledger: Ledger; goal?: Goal; onClose: () => void }) {
  const t = useT(ledger);
  const [name, setName] = useState(goal?.name ?? '');
  const [target, setTarget] = useState(goal ? centsToInput(goal.targetCents) : '');
  const [saved, setSaved] = useState(goal && goal.savedCents > 0 ? centsToInput(goal.savedCents) : '');
  const [due, setDue] = useState(goal?.dueDate ?? '');
  const [error, setError] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const targetCents = parseAmountToCents(target);
    const savedCents = /^\s*(0([.,]0{1,2})?)?\s*$/.test(saved) ? 0 : parseAmountToCents(saved);
    if (targetCents === null || savedCents === null) return setError(t('sheet.amountInvalid'));
    try {
      ledger.saveGoal({ ...(goal ? { id: goal.id } : {}), name, targetCents, savedCents, dueDate: due || null });
      onClose();
    } catch (err) {
      setError(errorText(err, ledger));
    }
  };
  return (
    <Sheet title={goal ? t('go.edit') : t('go.add')} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <label>{t('go.name')}<input autoFocus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>{t('go.target', { currency: ledger.settings.currency })}<input inputMode="decimal" placeholder="0,00" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
        <label>{t('go.saved', { currency: ledger.settings.currency })}<input inputMode="decimal" placeholder="0,00" value={saved} onChange={(e) => setSaved(e.target.value)} /></label>
        <label>{t('go.due')}<input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row between">
          {goal ? (
            <button type="button" className="btn danger" onClick={async () => {
              if (!(await confirmAction(t('go.delete')))) return;
              ledger.deleteGoal(goal.id);
              onClose();
            }}>{t('common.delete')}</button>
          ) : <span />}
          <div className="row">
            <button type="button" className="btn" onClick={onClose}>{t('common.cancel')}</button>
            <button type="submit" className="btn primary">{t('common.save')}</button>
          </div>
        </div>
      </form>
    </Sheet>
  );
}

export function GoalsPanel({ ledger }: { ledger: Ledger }) {
  const t = useT(ledger);
  const [sheet, setSheet] = useState<{ goal?: Goal } | null>(null);
  const goals = ledger.goals();
  return (
    <div className="card">
      <h2>{t('go.title')}</h2>
      {goals.length === 0 && <p className="muted small">{t('go.empty')}</p>}
      {goals.map((g) => {
        const s = goalStatus(g, todayISO());
        return (
          <div key={g.id} className="goal">
            <div className="row between"><strong>{g.name}</strong><button className="btn sm" onClick={() => setSheet({ goal: g })}>{t('common.edit')}</button></div>
            <div className="track" role="progressbar" aria-label={g.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.floor(s.ratio * 100))}>
              <div className="fill" style={{ width: `${Math.min(100, s.ratio * 100)}%`, background: 'var(--accent)' }} />
            </div>
            <div className="small muted num">{t('go.status', { saved: money(ledger, g.savedCents), target: money(ledger, g.targetCents) })}</div>
            <div className="small">
              {s.missingCents === 0 ? t('go.done') : s.overdue ? t('go.overdue', { amount: money(ledger, s.missingCents) }) : s.monthlyCents !== null ? t('go.monthly', { amount: money(ledger, s.monthlyCents), date: dateLabel(g.dueDate!, ledger.settings.locale) }) : ''}
            </div>
          </div>
        );
      })}
      <button className="btn primary" onClick={() => setSheet({})}>{t('go.add')}</button>
      {sheet && <GoalSheet ledger={ledger} goal={sheet.goal} onClose={() => setSheet(null)} />}
    </div>
  );
}
