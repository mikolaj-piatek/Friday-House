// Types and constants shared by the server and the browser. No imports allowed here.

// In the order of a walk through a shop; the list is grouped this way.
export const CATEGORY_NAMES = {
  produce: 'Warzywa i owoce',
  bakery: 'Pieczywo',
  dairy: 'Nabiał i jajka',
  meat: 'Mięso i ryby',
  dry: 'Produkty suche',
  frozen: 'Mrożonki',
  sweets: 'Słodycze i przekąski',
  drinks: 'Napoje',
  household: 'Chemia i higiena',
  other: 'Inne',
} as const;
export type Category = keyof typeof CATEGORY_NAMES;
export const CATEGORIES = Object.keys(CATEGORY_NAMES) as Category[];

export const LIMITS = { listName: 60, itemName: 100, quantity: 30, opsPerRequest: 50 } as const;

export type List = { id: string; name: string };
export type Item = { id: string; listId: string; name: string; quantity: string; category: Category; done: boolean };
export type Suggestion = { name: string; category: Category };

// Everything the module shows. `now` is the server's clock (UTC ISO).
export type State = { now: string; lists: List[]; items: Item[]; suggestions: Suggestion[] };

export type Change =
  | { type: 'list.save'; listId: string; name: string } // new or renamed
  | { type: 'list.remove'; listId: string }
  | { type: 'item.save'; itemId: string; listId: string; name: string; quantity: string; category: Category } // new or edited
  | { type: 'item.done'; itemId: string; done: boolean }
  | { type: 'item.remove'; itemId: string };

// A change waiting in the browser's queue. Ids are UUIDs made by the browser, so sending
// the same operation again changes nothing. `at` is the time of the tap in the server's clock.
export type Op = Change & { id: string; at: string };

export type SyncRequest = { ops: Op[] };
// Rejected operations are invalid and must not be sent again.
export type SyncAnswer = { state: State; rejected: { id: string; error: string }[] };
