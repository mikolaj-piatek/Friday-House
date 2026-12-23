// Input validation at the route boundary. Messages are Polish and shown to the user.
import { HttpError } from './router.ts';

export function bodyObject(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'Nieprawidłowe dane. Odśwież aplikację i spróbuj ponownie.');
  }
  return body as Record<string, unknown>;
}

// Trimmed text with a length limit. `label` names the field as the user sees it.
export function text(value: unknown, label: string, min: number, max: number): string {
  const s = typeof value === 'string' ? value.trim() : '';
  if (s.length < min) throw new HttpError(400, min <= 1 ? `Uzupełnij pole „${label}”.` : `Pole „${label}” musi mieć co najmniej ${min} znaków.`);
  if (s.length > max) throw new HttpError(400, `Pole „${label}” może mieć najwyżej ${max} znaków. Skróć je.`);
  return s;
}

export function oneOf<T extends string>(value: unknown, label: string, allowed: readonly T[]): T {
  if (!allowed.includes(value as T)) throw new HttpError(400, `Wybierz poprawną wartość pola „${label}”.`);
  return value as T;
}

export function intBetween(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new HttpError(400, `Pole „${label}” musi być liczbą całkowitą od ${min} do ${max}.`);
  }
  return value;
}

export function idParam(value: string | undefined): number {
  if (!value || !/^[1-9]\d{0,14}$/.test(value)) throw new HttpError(404, 'Nie znaleziono. Odśwież listę.');
  return Number(value);
}
