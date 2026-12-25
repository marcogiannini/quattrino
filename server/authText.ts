/**
 * Testi delle pagine di accesso e dell'email con il codice. Le pagine sono scritte in italiano
 * in auth.ts e tradotte qui in uscita: si sostituisce solo il testo tra un tag e l'altro,
 * quindi valori dei campi e indirizzi email non vengono mai toccati.
 */

export type PageLang = 'it' | 'en' | 'fr' | 'es' | 'de';

/** Prima lingua del browser se è tradotta; senza intestazione italiano, altrimenti inglese. */
export function pageLang(accept: string | null): PageLang {
  if (!accept) return 'it';
  const first = accept.trim().slice(0, 2).toLowerCase();
  return first === 'it' || first === 'fr' || first === 'es' || first === 'de' ? first : 'en';
}

type Row = [en: string, fr: string, es: string, de: string];
const COLUMN = { en: 0, fr: 1, es: 2, de: 3 } as const;

/** Testo italiano → traduzioni. {n} sta per un numero. */
export const PAGE_TEXT: Record<string, Row> = {
  'Accedi · Quattrino': ['Sign in · Quattrino', 'Connexion · Quattrino', 'Acceder · Quattrino', 'Anmelden · Quattrino'],
  'Accedi per aprire le tue spese.': ['Sign in to open your expenses.', 'Connectez-vous pour ouvrir vos dépenses.', 'Inicia sesión para abrir tus gastos.', 'Melde dich an, um deine Ausgaben zu öffnen.'],
  'Email': ['Email', 'E-mail', 'Correo electrónico', 'E-Mail'],
  'Password': ['Password', 'Mot de passe', 'Contraseña', 'Passwort'],
  'Accedi': ['Sign in', 'Se connecter', 'Entrar', 'Anmelden'],
  'Password dimenticata?': ['Forgot your password?', 'Mot de passe oublié ?', '¿Olvidaste la contraseña?', 'Passwort vergessen?'],
  'Codice di {n} cifre': ['{n}-digit code', 'Code à {n} chiffres', 'Código de {n} cifras', '{n}-stelliger Code'],
  'Dispositivo nuovo: ti ho inviato un codice via email. Vale 10 minuti.': ['New device: I sent you a code by email. It is valid for 10 minutes.', 'Nouvel appareil : un code vous a été envoyé par e-mail. Il est valable 10 minutes.', 'Dispositivo nuevo: te he enviado un código por correo. Vale 10 minutos.', 'Neues Gerät: Ich habe dir einen Code per E-Mail geschickt. Er gilt 10 Minuten.'],
  'Conferma': ['Confirm', 'Confirmer', 'Confirmar', 'Bestätigen'],
  'Ricomincia': ['Start over', 'Recommencer', 'Empezar de nuevo', 'Neu beginnen'],
  'Scrivi l’email dell’account: riceverai un codice per scegliere una nuova password.': ['Type the account email: you will receive a code to choose a new password.', 'Saisissez l’e-mail du compte : vous recevrez un code pour choisir un nouveau mot de passe.', 'Escribe el correo de la cuenta: recibirás un código para elegir una contraseña nueva.', 'Gib die E-Mail des Kontos ein: Du erhältst einen Code, um ein neues Passwort zu wählen.'],
  'Inviami il codice': ['Send me the code', 'Envoyez-moi le code', 'Enviarme el código', 'Code senden'],
  'Torna all’accesso': ['Back to sign-in', 'Retour à la connexion', 'Volver al acceso', 'Zurück zur Anmeldung'],
  'Se l’indirizzo è quello dell’account, ti è arrivato un codice.': ['If that is the account address, a code has been sent to it.', 'Si cette adresse est celle du compte, un code vous a été envoyé.', 'Si la dirección es la de la cuenta, te ha llegado un código.', 'Wenn die Adresse zum Konto gehört, wurde dir ein Code geschickt.'],
  'Nuova password (almeno {n} caratteri)': ['New password (at least {n} characters)', 'Nouveau mot de passe (au moins {n} caractères)', 'Nueva contraseña (mínimo {n} caracteres)', 'Neues Passwort (mindestens {n} Zeichen)'],
  'Salva la nuova password': ['Save the new password', 'Enregistrer le mot de passe', 'Guardar la contraseña', 'Neues Passwort speichern'],
  'Troppi tentativi. Riprova tra 15 minuti.': ['Too many attempts. Try again in 15 minutes.', 'Trop de tentatives. Réessayez dans 15 minutes.', 'Demasiados intentos. Vuelve a probar en 15 minutos.', 'Zu viele Versuche. Versuche es in 15 Minuten erneut.'],
  'Non riesco a inviare il codice via email. Riprova più tardi.': ['I can’t send the code by email. Try again later.', 'Impossible d’envoyer le code par e-mail. Réessayez plus tard.', 'No puedo enviar el código por correo. Inténtalo más tarde.', 'Der Code kann nicht per E-Mail gesendet werden. Versuche es später.'],
  'Richiesta non valida.': ['Invalid request.', 'Demande non valide.', 'Solicitud no válida.', 'Ungültige Anfrage.'],
  'Email o password non corrette.': ['Wrong email or password.', 'E-mail ou mot de passe incorrect.', 'Correo o contraseña incorrectos.', 'E-Mail oder Passwort falsch.'],
  'Codice scaduto: accedi di nuovo.': ['Code expired: sign in again.', 'Code expiré : reconnectez-vous.', 'Código caducado: vuelve a entrar.', 'Code abgelaufen: Bitte erneut anmelden.'],
  'Codice non corretto.': ['Wrong code.', 'Code incorrect.', 'Código incorrecto.', 'Falscher Code.'],
  'La password deve avere almeno {n} caratteri.': ['The password must be at least {n} characters long.', 'Le mot de passe doit comporter au moins {n} caractères.', 'La contraseña debe tener al menos {n} caracteres.', 'Das Passwort muss mindestens {n} Zeichen lang sein.'],
  'Codice scaduto: richiedine un altro.': ['Code expired: request a new one.', 'Code expiré : demandez-en un autre.', 'Código caducado: pide otro.', 'Code abgelaufen: Fordere einen neuen an.'],
  'Password cambiata: accedi con quella nuova.': ['Password changed: sign in with the new one.', 'Mot de passe changé : connectez-vous avec le nouveau.', 'Contraseña cambiada: entra con la nueva.', 'Passwort geändert: Melde dich mit dem neuen an.'],
};

export function translatePage(html: string, lang: PageLang): string {
  if (lang === 'it') return html;
  return html.replace('<html lang="it">', `<html lang="${lang}">`).replace(/>([^<>]+)</g, (whole, text: string) => {
    const number = /\d+/.exec(text)?.[0];
    const row = PAGE_TEXT[text] ?? (number ? PAGE_TEXT[text.replace(number, '{n}')] : undefined);
    return row ? `>${row[COLUMN[lang]].replace('{n}', number ?? '')}<` : whole;
  });
}

const MAIL: Record<PageLang, { subject: string; login: string; reset: string; tail: string }> = {
  it: { subject: '{code} è il tuo codice Quattrino', login: 'Codice per accedere da un nuovo dispositivo', reset: 'Codice per scegliere una nuova password', tail: 'Vale {m} minuti. Se non sei stato tu, cambia la password di accesso.' },
  en: { subject: '{code} is your Quattrino code', login: 'Code to sign in from a new device', reset: 'Code to choose a new password', tail: 'Valid for {m} minutes. If it wasn’t you, change your sign-in password.' },
  fr: { subject: '{code} est votre code Quattrino', login: 'Code pour vous connecter depuis un nouvel appareil', reset: 'Code pour choisir un nouveau mot de passe', tail: 'Valable {m} minutes. Si ce n’était pas vous, changez votre mot de passe.' },
  es: { subject: '{code} es tu código de Quattrino', login: 'Código para entrar desde un dispositivo nuevo', reset: 'Código para elegir una contraseña nueva', tail: 'Vale {m} minutos. Si no has sido tú, cambia la contraseña.' },
  de: { subject: '{code} ist dein Quattrino-Code', login: 'Code für die Anmeldung auf einem neuen Gerät', reset: 'Code für ein neues Passwort', tail: 'Gilt {m} Minuten. Falls du das nicht warst, ändere dein Passwort.' },
};

export function codeMail(lang: PageLang, purpose: string, code: string, minutes: number): { subject: string; text: string } {
  const m = MAIL[lang];
  return {
    subject: m.subject.replace('{code}', code),
    text: `${purpose === 'login' ? m.login : m.reset}: ${code}\n\n${m.tail.replace('{m}', String(minutes))}`,
  };
}
