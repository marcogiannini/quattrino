import { SEED_HLC } from './hlc';
import { SCHEMA_VERSION, type Category, type Snapshot } from './types';

/**
 * Categorie predefinite con id stabili: ogni dispositivo crea gli stessi record con lo
 * stesso timestamp "seed", quindi la prima sincronizzazione non produce duplicati né conflitti.
 */
const seed = (id: string, name: string, kind: Category['kind'], icon: string, color: string): Category => ({
  id: `cat-${id}`,
  name,
  kind,
  icon,
  color,
  builtin: true,
  archived: false,
  updatedAt: SEED_HLC,
});

export const DEFAULT_CATEGORIES: Category[] = [
  // Uscite (le prime sette sono quelle della 0.1: stessi id, stessi colori)
  seed('alimentari', 'Alimentari', 'expense', '🛒', '#2f9e44'),
  seed('ristoranti', 'Ristoranti e bar', 'expense', '🍽️', '#d9480f'),
  seed('trasporti', 'Trasporti', 'expense', '🚌', '#1c7ed6'),
  seed('auto', 'Auto e carburante', 'expense', '🚗', '#364fc7'),
  seed('casa', 'Casa', 'expense', '🏠', '#e8590c'),
  seed('utenze', 'Utenze', 'expense', '💡', '#f08c00'),
  seed('telefono', 'Telefono e internet', 'expense', '📱', '#0c8599'),
  seed('salute', 'Salute', 'expense', '💊', '#e03131'),
  seed('cura-persona', 'Cura della persona', 'expense', '💇', '#d6336c'),
  seed('abbigliamento', 'Abbigliamento', 'expense', '👕', '#7048e8'),
  seed('shopping', 'Shopping', 'expense', '🛍️', '#ae3ec9'),
  seed('svago', 'Svago', 'expense', '🎬', '#9c36b5'),
  seed('abbonamenti', 'Abbonamenti', 'expense', '🔁', '#4263eb'),
  seed('sport', 'Sport e benessere', 'expense', '🏋️', '#2b8a3e'),
  seed('viaggi', 'Viaggi e vacanze', 'expense', '✈️', '#1098ad'),
  seed('istruzione', 'Istruzione', 'expense', '🎓', '#5f3dc4'),
  seed('figli', 'Figli', 'expense', '🧸', '#f76707'),
  seed('animali', 'Animali', 'expense', '🐾', '#a9690b'),
  seed('regali', 'Regali e donazioni', 'expense', '🎁', '#c2255c'),
  seed('assicurazioni', 'Assicurazioni', 'expense', '🛡️', '#495057'),
  seed('tasse', 'Tasse e imposte', 'expense', '🏛️', '#868e96'),
  seed('banca', 'Banca e commissioni', 'expense', '💳', '#6741d9'),
  seed('tecnologia', 'Tecnologia', 'expense', '💻', '#1864ab'),
  seed('altro-spese', 'Altre spese', 'expense', '📦', '#868e96'),
  // Entrate
  seed('stipendio', 'Stipendio', 'income', '💼', '#0b7285'),
  seed('bonus', 'Bonus e premi', 'income', '🏆', '#e67700'),
  seed('rimborsi', 'Rimborsi', 'income', '↩️', '#2f9e44'),
  seed('investimenti', 'Investimenti e interessi', 'income', '📈', '#1971c2'),
  seed('vendite', 'Vendite', 'income', '🤝', '#c2255c'),
  seed('regali-ricevuti', 'Regali ricevuti', 'income', '🎉', '#ae3ec9'),
  seed('altre-entrate', 'Altre entrate', 'income', '💰', '#5c940d'),
];

/**
 * Aggiunge le categorie predefinite mancanti (id stabili, timestamp "seed": nessun duplicato né conflitto
 * tra dispositivi). Una categoria già presente, anche archiviata o cancellata, non viene toccata.
 * Restituisce lo stesso oggetto se non manca nulla.
 */
export function withDefaultCategories(cats: Record<string, Category>): Record<string, Category> {
  const missing = DEFAULT_CATEGORIES.filter((c) => !Object.prototype.hasOwnProperty.call(cats, c.id));
  return missing.length === 0 ? cats : { ...cats, ...Object.fromEntries(missing.map((c) => [c.id, { ...c }])) };
}

export function seedSnapshot(locale = 'it-IT'): Snapshot {
  return {
    schema: SCHEMA_VERSION,
    transactions: {},
    categories: Object.fromEntries(DEFAULT_CATEGORIES.map((c) => [c.id, { ...c }])),
    budgets: {},
    recurring: {},
    accounts: {},
    transfers: {},
    goals: {},
    people: {},
    settings: { currency: 'EUR', locale, updatedAt: SEED_HLC },
  };
}

/** Palette per le categorie create dall'utente. */
export const CATEGORY_COLORS = [
  '#2f9e44', '#1c7ed6', '#e8590c', '#e03131', '#9c36b5', '#f08c00',
  '#0b7285', '#5c940d', '#c2255c', '#5f3dc4', '#868e96',
];
