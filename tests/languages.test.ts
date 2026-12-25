import { describe, expect, it } from 'vitest';
import { PAGE_TEXT, codeMail, pageLang, translatePage } from '../server/authText';
import { guard, makePasswordHash } from '../server/auth';
import { detectColumns, parsePayment, parseType } from '../src/core/csvImport';
import { LANGUAGES, builtinAliases, coreMessage, detectLocale, langOf, translator, type Key } from '../src/i18n';

const sources = import.meta.glob(['../src/i18n/index.ts', '../server/auth.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const keys = [...new Set([...sources['../src/i18n/index.ts']!.matchAll(/^ {2}'([a-z][\w.-]*)':/gm)].map((m) => m[1] as Key))];
const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();

describe('cinque lingue', () => {
  it('ogni testo esiste e conserva gli stessi parametri dell’italiano', () => {
    const it = translator('it');
    expect(keys.length).toBeGreaterThan(400);
    for (const { lang } of LANGUAGES) for (const k of keys) {
      expect(translator(lang)(k), `${lang} ${k}`).toBeTruthy();
      expect(holes(translator(lang)(k)), `${lang} ${k}`).toBe(holes(it(k)));
    }
  });
  it('riconosce la lingua del dispositivo', () => {
    expect(detectLocale('fr-CA')).toBe('fr-FR');
    expect(detectLocale('es-AR')).toBe('es-ES');
    expect(detectLocale('de-CH')).toBe('de-DE');
    expect(detectLocale('pt-BR')).toBe('en-GB');
    expect(langOf('de-DE')).toBe('de');
    expect(coreMessage('de', 'Importo non valido.')).toBe('Ungültiger Betrag.');
  });
  it('i file CSV esportati in ogni lingua si reimportano', () => {
    for (const { lang } of LANGUAGES) {
      const t = translator(lang);
      const cols = detectColumns(t('csv.header').split(';'));
      expect(Object.values(cols ?? {}).every((v) => v !== null), lang).toBe(true);
      expect(parseType(t('csv.income')), lang).toBe('income');
      expect(parseType(t('csv.expense')), lang).toBe('expense');
      for (const p of ['cash', 'debit', 'credit', 'transfer', 'direct-debit', 'wallet', 'other'] as const) {
        expect(parsePayment(t(`pay.${p}`)), `${lang} ${p}`).toBe(p);
      }
      expect(builtinAliases().get(t('cat.alimentari'))).toBe('cat-alimentari');
    }
  });
  it('pagina di accesso ed email nella lingua del browser, senza toccare i campi', async () => {
    expect(pageLang('de-DE,de;q=0.9')).toBe('de');
    expect(pageLang('pt-BR')).toBe('en');
    expect(pageLang(null)).toBe('it');
    expect(translatePage('<p>Codice di 6 cifre<input value="Accedi"></p>', 'fr')).toBe('<p>Code à 6 chiffres<input value="Accedi"></p>');
    expect(codeMail('es', 'login', '123456', 10).subject).toContain('123456');
    const env = { email: 'a@b.it', passwordHash: await makePasswordHash('una-password-lunga'), sessionSecret: 'x'.repeat(40) };
    const res = await guard(new Request('https://x.test/', { headers: { Accept: 'text/html', 'Accept-Language': 'fr' } }), env);
    const html = await res!.text();
    expect(res!.status).toBe(401);
    expect(html).toContain('Se connecter');
    expect(html).toContain('<html lang="fr">');
  });
  it('nelle pagine di accesso non resta italiano', () => {
    const src = sources['../server/auth.ts']!;
    const fixed = [...src.matchAll(/(?:heading\(|loginPage\(\d+, |codePage\(\d+, |resetPage\(\d+, |newPasswordPage\(\d+, )'([^']{4,})'/g)].map((m) => m[1]!);
    expect(fixed.length).toBeGreaterThan(10);
    for (const s of fixed) expect(Object.keys(PAGE_TEXT), s).toContain(s);
  });
});
