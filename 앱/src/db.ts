// 기기 안 저장소(IndexedDB). 화면은 항상 메모리의 사본에서 그리고, 여기에는 뒤에서 적는다.
const NAME = 'jachwi', VER = 1;
const KEYED = ['recs', 'kinds', 'blobs'], PLAIN = ['meta', 'dirty'];
let dbp: Promise<IDBDatabase> | null = null;

export function open(): Promise<IDBDatabase> {
  return dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(NAME, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of KEYED) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
      for (const s of PLAIN) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s);
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const wrap = <T>(r: IDBRequest<T>): Promise<T> => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const tx = async (store: string, mode: IDBTransactionMode) => (await open()).transaction(store, mode).objectStore(store);

// 기기 저장소를 열지 못하는 환경에서는 이번 실행 동안 메모리에만 둔다
let useMem = false;
const mem = new Map<string, Map<string, any>>();
const ms = (s: string) => { let m = mem.get(s); if (!m) mem.set(s, m = new Map()); return m; };
export const inMemory = () => useMem;
async function run<T>(idb: () => Promise<T>, fb: () => T): Promise<T> {
  if (!useMem) { try { await open(); } catch { useMem = true; } }
  return useMem ? fb() : idb();
}

export const getAll = <T>(store: string): Promise<T[]> => run(async () => wrap((await tx(store, 'readonly')).getAll()), () => [...ms(store).values()]);
export const get = <T>(store: string, key: string): Promise<T | undefined> => run(async () => wrap((await tx(store, 'readonly')).get(key)), () => ms(store).get(key));
export const keys = (store: string): Promise<string[]> => run(async () => wrap((await tx(store, 'readonly')).getAllKeys()) as Promise<string[]>, () => [...ms(store).keys()]);
export const put = (store: string, value: any, key?: string): Promise<void> => run(async () => { await wrap((await tx(store, 'readwrite')).put(value, key)); }, () => { ms(store).set(key ?? value.id, value); });
export const del = (store: string, key: string): Promise<void> => run(async () => { await wrap((await tx(store, 'readwrite')).delete(key)); }, () => { ms(store).delete(key); });
export const clear = (store: string): Promise<void> => run(async () => { await wrap((await tx(store, 'readwrite')).clear()); }, () => { ms(store).clear(); });
export const bulkPut = (store: string, values: any[]): Promise<void> => run(async () => {
  if (!values.length) return;
  const db = await open();
  await new Promise<void>((res, rej) => {
    const t = db.transaction(store, 'readwrite'), os = t.objectStore(store);
    for (const v of values) os.put(v);
    t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
}, () => { for (const v of values) ms(store).set(v.id, v); });
export const bulkDel = (store: string, ids: string[]): Promise<void> => run(async () => {
  if (!ids.length) return;
  const db = await open();
  await new Promise<void>((res, rej) => {
    const t = db.transaction(store, 'readwrite'), os = t.objectStore(store);
    for (const id of ids) os.delete(id);
    t.oncomplete = () => res(); t.onerror = () => rej(t.error);
  });
}, () => { for (const id of ids) ms(store).delete(id); });
