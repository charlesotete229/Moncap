import type { ISODate, ISODateTime, UUID } from '../domain/types.ts';

/**
 * Génère un UUID v4 compatible Hermes / React Native / Node.js sans dépendance native obligatoire.
 */
export function generateId(): UUID {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const val = char === 'x' ? rand : (rand & 0x3) | 0x8;
    return val.toString(16);
  });
}

export function nowIso(): ISODateTime {
  return new Date().toISOString();
}

export function formatLocalDate(date: Date = new Date()): ISODate {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToIsoDate(isoDate: ISODate, days: number): ISODate {
  const parts = isoDate.split('-').map(Number);
  const year = parts[0] ?? 1970;
  const month = (parts[1] ?? 1) - 1;
  const day = parts[2] ?? 1;
  const dt = new Date(Date.UTC(year, month, day + days));
  return dt.toISOString().slice(0, 10);
}
