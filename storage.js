// Локальне сховище на базі IndexedDB (налаштування).
// Якщо IndexedDB недоступна (наприклад, приватний режим), використовується localStorage.

const DB_NAME = 'accordion-pwa';
const DB_VERSION = 1;
let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (!('indexedDB' in window)) return resolve(null);
    let req;
    try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { return resolve(null); }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('recordings')) db.createObjectStore('recordings', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
  return dbPromise;
}

function tx(db, store, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const r = fn(s);
    t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function kvGet(key) {
  const db = await openDB();
  if (!db) {
    const v = localStorage.getItem('acc:' + key);
    return v ? JSON.parse(v) : undefined;
  }
  return tx(db, 'kv', 'readonly', (s) => s.get(key));
}

export async function kvSet(key, value) {
  const db = await openDB();
  if (!db) { localStorage.setItem('acc:' + key, JSON.stringify(value)); return; }
  return tx(db, 'kv', 'readwrite', (s) => s.put(value, key));
}

// Просимо браузер не видаляти дані автоматично
export function requestPersistence() {
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
}
