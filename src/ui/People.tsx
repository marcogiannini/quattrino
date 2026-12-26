import { useState, type FormEvent } from 'react';
import type { Ledger } from '../core/ledger';
import { SHARED_PERSON, type Person, type TxType } from '../core/types';
import type { TFn } from '../i18n';
import { Sheet, errorText, useT } from './common';
import { confirmAction } from './files';

const KEY = 'quattrino.me';

/** Chi usa questo dispositivo: resta solo qui, non si sincronizza. Vuoto = non indicato. */
export function myPerson(ledger: Ledger): string {
  try {
    const id = localStorage.getItem(KEY) ?? '';
    return ledger.person(id) ? id : '';
  } catch {
    return '';
  }
}

function setMyPerson(id: string): void {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    // Senza memoria del browser si sceglie la persona ogni volta.
  }
}

/** Nome da mostrare; vuoto se il movimento non ha una persona. */
export const personName = (ledger: Ledger, t: TFn, id: string | undefined): string =>
  !id ? '' : id === SHARED_PERSON ? (ledger.people().length ? t('pe.shared') : '') : (ledger.person(id)?.name ?? '');

/** Persona + nome, nell'ordine in cui si scelgono: prima le persone, poi quella comune. */
export const personOptions = (ledger: Ledger, t: TFn): [string, string][] => [
  ...ledger.people().map((p): [string, string] => [p.id, p.name]),
  [SHARED_PERSON, t('pe.shared')],
];

/** Chi ha pagato; non compare finché non esiste almeno una persona. */
export function PersonPicker({ ledger, type, value, onChange }: { ledger: Ledger; type: TxType; value: string; onChange: (id: string) => void }) {
  const t = useT(ledger);
  if (ledger.people().length === 0) return null;
  return (
    <div className="field">
      <span className="field-label" id="person-label">{t(type === 'income' ? 'pe.received' : 'pe.paid')}</span>
      <div className="chips" role="radiogroup" aria-labelledby="person-label">
        {personOptions(ledger, t).map(([id, name]) => (
          <button key={id} type="button" role="radio" aria-checked={value === id} className="chip" onClick={() => onChange(value === id ? '' : id)}>{name}</button>
        ))}
      </div>
    </div>
  );
}

function PersonSheet({ ledger, person, onClose }: { ledger: Ledger; person?: Person; onClose: () => void }) {
  const t = useT(ledger);
  const [name, setName] = useState(person?.name ?? '');
  const [error, setError] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    try {
      ledger.savePerson({ ...(person ? { id: person.id } : {}), name });
      onClose();
    } catch (err) {
      setError(errorText(err, ledger));
    }
  };
  return (
    <Sheet title={t(person ? 'pe.edit' : 'pe.add')} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <label>{t('pe.name')}<input autoFocus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row between">
          {person ? (
            <button type="button" className="btn danger" onClick={async () => {
              if (!(await confirmAction(t('pe.delete')))) return;
              ledger.deletePerson(person.id);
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

export function PeoplePanel({ ledger }: { ledger: Ledger }) {
  const t = useT(ledger);
  const [sheet, setSheet] = useState<{ person?: Person } | null>(null);
  const [me, setMe] = useState(() => myPerson(ledger));
  const [target, setTarget] = useState('');
  const people = ledger.people();
  const mine = people.some((p) => p.id === me) ? me : '';
  const options = personOptions(ledger, t);
  const chosen = options.some(([id]) => id === target) ? target : options[0]![0];
  const missing = ledger.unassigned().length;
  return (
    <div className="card" id="people">
      <h2>{t('pe.title')}</h2>
      <p className="muted small">{t('pe.help')}</p>
      <ul className="list">
        {people.map((p) => (
          <li key={p.id}>
            <span className="persondot" style={{ background: p.color }} aria-hidden="true" />
            <span className="grow">{p.name}</span>
            <button className="btn sm" onClick={() => setSheet({ person: p })}>{t('common.edit')}</button>
          </li>
        ))}
      </ul>
      <button className={people.length ? 'btn' : 'btn primary'} onClick={() => setSheet({})}>{t('pe.add')}</button>
      {people.length > 0 && (
        <>
          <label style={{ marginTop: 14 }}>
            {t('pe.me')}
            <select value={mine} onChange={(e) => {
              setMyPerson(e.target.value);
              setMe(e.target.value);
            }}>
              <option value="">{t('pe.meNone')}</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <p className="muted small">{t('pe.meHelp')}</p>
          {missing > 0 && (
            <>
              <label>
                {t('pe.missing', { n: missing })}
                <select value={chosen} onChange={(e) => setTarget(e.target.value)}>
                  {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
              <button className="btn" onClick={async () => {
                if (await confirmAction(t('pe.assignConfirm', { n: missing, name: personName(ledger, t, chosen) }))) ledger.assignUnassigned(chosen);
              }}>{t('pe.assign')}</button>
            </>
          )}
        </>
      )}
      {sheet && <PersonSheet ledger={ledger} person={sheet.person} onClose={() => setSheet(null)} />}
    </div>
  );
}
