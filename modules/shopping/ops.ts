// Validation of operations sent by the browser.
import { bodyObject, HttpError, oneOf, text } from '../../server/core/api.ts';
import { CATEGORIES, LIMITS, type Change, type Op } from './contract.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const INVALID = 'Nieprawidłowe dane. Odśwież aplikację i spróbuj ponownie.';

function uuid(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new HttpError(400, INVALID);
  return value;
}

// A clock running ahead must not win with everyone, so the future becomes "now".
function pastTime(value: unknown, now: string): string {
  if (typeof value !== 'string' || !ISO.test(value) || Number.isNaN(Date.parse(value))) throw new HttpError(400, INVALID);
  return value > now ? now : value;
}

function parseChange(o: Record<string, unknown>): Change {
  switch (o.type) {
    case 'list.save':
      return { type: o.type, listId: uuid(o.listId), name: text(o.name, 'Nazwa listy', 1, LIMITS.listName) };
    case 'list.remove':
      return { type: o.type, listId: uuid(o.listId) };
    case 'item.save':
      return {
        type: o.type,
        itemId: uuid(o.itemId),
        listId: uuid(o.listId),
        name: text(o.name, 'Produkt', 1, LIMITS.itemName),
        quantity: text(o.quantity, 'Ilość', 0, LIMITS.quantity),
        category: oneOf(o.category, 'Kategoria', CATEGORIES),
      };
    case 'item.done':
      if (typeof o.done !== 'boolean') throw new HttpError(400, INVALID);
      return { type: o.type, itemId: uuid(o.itemId), done: o.done };
    case 'item.remove':
      return { type: o.type, itemId: uuid(o.itemId) };
    default:
      throw new HttpError(400, INVALID);
  }
}

export function parseOp(raw: unknown, now: string): Op {
  const o = bodyObject(raw);
  return { ...parseChange(o), id: uuid(o.id), at: pastTime(o.at, now) };
}
