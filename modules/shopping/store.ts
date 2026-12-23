// All SQL of the module. Merging rule: saving (name, quantity, category), ticking and removing
// are independent changes with their own times, and the latest of each kind wins. The result
// does not depend on the order in which devices send their changes.
import { HttpError, type Db } from '../../server/core/api.ts';
import type { Category, Item, List, Op, State, Suggestion } from './contract.ts';

const MAX_SUGGESTIONS = 300;

// A removed item returns when it was edited or un-ticked ("we need it again") after the removal.
const ITEM_VISIBLE = "(removed_at < saved_at OR (done = 0 AND removed_at < done_at))";

export function readState(db: Db, now: string): State {
  // A removed list returns when it was renamed or got an item after the removal: nothing gets lost.
  const lists = db.all<List>(
    `SELECT id, name FROM shopping_list AS l
     WHERE removed_at < saved_at OR EXISTS (
       SELECT 1 FROM shopping_item AS i WHERE i.list_id = l.id AND i.saved_at > l.removed_at
         AND (i.removed_at < i.saved_at OR (i.done = 0 AND i.removed_at < i.done_at)))
     ORDER BY l.rowid`,
  );
  const shown = new Set(lists.map((l) => l.id));
  const items = db
    .all<Omit<Item, 'done'> & { done: number }>(
      `SELECT id, list_id AS listId, name, quantity, category, done FROM shopping_item
       WHERE ${ITEM_VISIBLE} ORDER BY rowid`,
    )
    .filter((i) => shown.has(i.listId))
    .map((i) => ({ ...i, done: i.done === 1 }));
  const suggestions = db.all<Suggestion>(
    'SELECT name, category FROM shopping_history ORDER BY uses DESC, last_used_at DESC LIMIT ?',
    MAX_SUGGESTIONS,
  );
  return { now, lists, items, suggestions };
}

function remember(db: Db, name: string, category: Category, at: string, isNew: boolean): void {
  db.run(
    `INSERT INTO shopping_history (name_key, name, category, uses, last_used_at) VALUES (?, ?, ?, 1, ?)
     ON CONFLICT (name_key) DO UPDATE SET
       name = excluded.name, category = excluded.category, uses = uses + ?, last_used_at = excluded.last_used_at`,
    name.toLocaleLowerCase('pl'),
    name,
    category,
    at,
    isNew ? 1 : 0,
  );
}

function saveItem(db: Db, op: Extract<Op, { type: 'item.save' }>): void {
  if (!db.get('SELECT 1 FROM shopping_list WHERE id = ?', op.listId)) {
    throw new HttpError(400, 'Tej listy już nie ma. Dodaj produkt do innej listy.');
  }
  const before = db.get<{ name: string }>('SELECT name FROM shopping_item WHERE id = ?', op.itemId);
  const saved = db.run(
    `INSERT INTO shopping_item (id, list_id, name, quantity, category, saved_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       list_id = excluded.list_id, name = excluded.name, quantity = excluded.quantity,
       category = excluded.category, saved_at = excluded.saved_at
     WHERE excluded.saved_at >= shopping_item.saved_at`,
    op.itemId,
    op.listId,
    op.name,
    op.quantity,
    op.category,
    op.at,
  );
  if (saved.changes > 0) remember(db, op.name, op.category, op.at, before?.name !== op.name);
}

// Returns false when the operation was applied before. Call inside a transaction.
export function applyOp(db: Db, op: Op, now: string): boolean {
  const fresh = db.run('INSERT INTO shopping_op (id, applied_at) VALUES (?, ?) ON CONFLICT (id) DO NOTHING', op.id, now);
  if (fresh.changes === 0) return false;
  switch (op.type) {
    case 'list.save':
      db.run(
        `INSERT INTO shopping_list (id, name, saved_at) VALUES (?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, saved_at = excluded.saved_at
         WHERE excluded.saved_at >= shopping_list.saved_at`,
        op.listId,
        op.name,
        op.at,
      );
      break;
    case 'list.remove':
      db.run('UPDATE shopping_list SET removed_at = ? WHERE id = ? AND removed_at < ?', op.at, op.listId, op.at);
      break;
    case 'item.save':
      saveItem(db, op);
      break;
    case 'item.done':
      db.run(
        'UPDATE shopping_item SET done = ?, done_at = ? WHERE id = ? AND done_at <= ?',
        op.done ? 1 : 0,
        op.at,
        op.itemId,
        op.at,
      );
      break;
    case 'item.remove':
      db.run('UPDATE shopping_item SET removed_at = ? WHERE id = ? AND removed_at < ?', op.at, op.itemId, op.at);
      break;
  }
  return true;
}
