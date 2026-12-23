/** Promemoria del backup: si ricordano solo due date, su questo dispositivo. */
const LAST = 'quattrino.backup.at';
const SNOOZE = 'quattrino.backup.snooze';
const DAY = 86_400_000;
export const BACKUP_EVERY_DAYS = 30;
export const BACKUP_MIN_MOVEMENTS = 20;

function read(key: string): number {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}
function write(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* ignorato */
  }
}

export const markBackup = (now = Date.now()): void => write(LAST, now);
export const snoozeBackup = (now = Date.now()): void => write(SNOOZE, now + 7 * DAY);
export function backupDue(movements: number, now = Date.now()): boolean {
  return movements >= BACKUP_MIN_MOVEMENTS && now - read(LAST) > BACKUP_EVERY_DAYS * DAY && now >= read(SNOOZE);
}
