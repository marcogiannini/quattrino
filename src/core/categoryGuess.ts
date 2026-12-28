import type { Category, TxType } from './types';

/**
 * Proposta di abbinamento tra una categoria di un altro programma ("Abitazione:Telefono") e una di Quattrino.
 * È solo un suggerimento: l'utente lo vede e lo può cambiare prima di importare.
 * Parole nelle cinque lingue dell'app; l'asterisco vale "comincia con".
 */
const WORDS: [id: string, words: string][] = [
  ['stipendio', 'stipend* salar* paycheck wages lohn gehalt nomina sueldo'],
  ['rimborsi', 'rimbors* refund* reimburs* rembours* reembols* erstattung*'],
  ['investimenti', 'investiment* interess* dividend* interest investment* invers* zinsen'],
  ['telefono', 'telefon* phone telephone cell* mobile mobil* internet adsl fibra'],
  ['utenze', 'elettric* luce gas acqua bollett* utenz* riscaldament* electric* water utilit* heating eau electricid* agua strom wasser heizung nebenkosten'],
  ['auto', 'carburant* benzina gasolio diesel fuel gasoline petrol auto automobil* car veicol* vehicle parchegg* parking kraftstoff tanken benzin coche combustible gasolina voiture essence'],
  ['alimentari', 'aliment* spesa supermercat* grocer* food lebensmittel supermarkt* supermarche courses comida'],
  ['ristoranti', 'ristorant* bar pizzeri* restaurant* dining caffe cafe gaststatte*'],
  ['trasporti', 'trasport* treno autobus metro taxi transport* train bus transit bahn'],
  ['salute', 'salute medic* farmac* dottor* dentist* health doctor pharmac* sante arzt apotheke gesundheit salud'],
  ['assicurazioni', 'assicura* insurance assurance* seguro* versicherung*'],
  ['tasse', 'tass* impost* tax* f24 imu tari impot* impuesto* steuer*'],
  ['banca', 'banc* commission* bank* fee* banque* gebuhr*'],
  ['abbonamenti', 'abbonament* subscription* abonnement* suscripcion* abo'],
  ['abbigliamento', 'abbigliament* vestit* scarpe cloth* vetement* ropa kleidung'],
  ['istruzione', 'istruzione scuola libri education school books ecole escuela schule bildung'],
  ['figli', 'figli bambin* child* kids enfant* hijos kinder'],
  ['animali', 'animal* veterinar* pet pets haustier*'],
  ['regali', 'regal* donazion* gift* donation* charity cadeau* geschenk*'],
  ['viaggi', 'viagg* vacanz* hotel travel vacation* holiday* voyage* viaje* reise*'],
  ['sport', 'sport* palestra gym fitness'],
  ['svago', 'svago cinema tempo hobby divertiment* entertainment leisure ocio loisir* freizeit'],
  ['tecnologia', 'tecnolog* informatic* computer elettronic* electronics software'],
  ['casa', 'casa affitto mutuo condomini* abitazion* mobili home house rent mortgage household maison loyer hogar alquiler haus wohnung miete'],
];

const plain = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function guessCategory(name: string, type: TxType, categories: readonly Category[], aliases: ReadonlyMap<string, string> = new Map()): string | null {
  const active = categories.filter((c) => !c.deleted && !c.archived && (c.kind === 'both' || c.kind === type));
  const ids = new Set(active.map((c) => c.id));
  const byName = new Map<string, string>();
  for (const [n, id] of aliases) if (ids.has(id)) byName.set(plain(n.trim()), id);
  for (const c of active) byName.set(plain(c.name.trim()), c.id);
  // Prima la sottocategoria, più precisa, poi quella che la contiene.
  for (const part of name.split(':').reverse()) {
    const p = plain(part.trim());
    const exact = byName.get(p);
    if (exact) return exact;
    const tokens = p.split(/[^a-z0-9]+/).filter(Boolean);
    for (const [id, words] of WORDS) {
      if (!ids.has(`cat-${id}`)) continue;
      if (words.split(' ').some((w) => (w.endsWith('*') ? tokens.some((x) => x.startsWith(w.slice(0, -1))) : tokens.includes(w)))) return `cat-${id}`;
    }
  }
  return null;
}
