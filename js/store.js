// Small key-value store on the student's device (IndexedDB), with an in-memory fallback.

// Each child on this device has their own database (siblings sharing a tablet). The first child keeps the
// original name, so nothing moves for families who had one child before. See KIDS in app.js.
const DB = (() => { try { const r = JSON.parse(localStorage.getItem('prepbuddy.kids')); const k = r && r.list && r.list.find((x) => x.id === r.cur); return (k && k.db) || 'prepbuddy'; } catch (e) { return 'prepbuddy'; } })(), STORE = 'kv';
let dbPromise = null;
const memory = new Map();
// Values already read or written this session, so screens that read every chapter (mastery %, progress)
// don't go back to the database each time. Every write goes through set/del below, so it stays in step.
// Objects are handed out as copies, exactly as the database would, so changing one never changes the cache.
const cache = new Map();
const out = (v, fallback) => (v === undefined ? fallback : v !== null && typeof v === 'object' ? structuredClone(v) : v);

function open() {
  if (dbPromise) return dbPromise;
  try { if (window.PB_QPV) return (dbPromise = Promise.resolve(null)); } catch (e) {} // the admin's question preview keeps nothing
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      // another tab is deleting everything (or the delete is still waiting on another tab): don't hang on the
      // loading screen; after 5 seconds carry on in memory and say why
      const slow = setTimeout(() => { try { window.PB_DB_BLOCKED = true; } catch (e) {} resolve(null); }, 5000);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => { clearTimeout(slow); const db = req.result;
        // "Delete everything" in another tab: let go of the database so it can be deleted, then start fresh
        db.onversionchange = () => { try { db.close(); } catch (e) {} dbPromise = Promise.resolve(null); try { location.reload(); } catch (e) {} };
        // the browser closed it (phone browsers do this to a tab left in the background): open it again next time
        db.onclose = () => { if (dbPromise && dbPromise.db === db) dbPromise = null; };
        dbPromise.db = db; resolve(db); };
      req.onerror = () => { clearTimeout(slow); resolve(null); };
    } catch (e) { resolve(null); }
  });
  return dbPromise;
}

// Close the database so it can be deleted ("Delete everything on this device"). Later reads and writes use memory.
export async function close() {
  try { const db = await open(); if (db) db.close(); } catch (e) {}
  dbPromise = Promise.resolve(null);
}

// One transaction. If the connection has been closed under us ("The database connection is closing"), open a
// fresh one and try once more, instead of failing whatever the child was doing.
async function tx(db, mode, fn) {
  try { return await tx1(db, mode, fn); } catch (e) {
    if (!e || (e.name !== 'InvalidStateError' && !/closing|closed/i.test(String(e.message || '')))) throw e;
    if (dbPromise && dbPromise.db === db) dbPromise = null;
    const db2 = await open(); if (!db2 || db2 === db) throw e;
    return tx1(db2, mode, fn);
  }
}
function tx1(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(r && r.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function get(key, fallback = null) {
  if (cache.has(key)) return out(cache.get(key), fallback);
  const db = await open();
  if (!db) return memory.has(key) ? memory.get(key) : fallback;
  const v = await tx(db, 'readonly', (s) => s.get(key));
  cache.set(key, v);
  return out(v, fallback);
}

// Many keys in one go (one database transaction for everything not cached yet).
export async function getMany(keys, fallback = null) {
  const res = new Array(keys.length), miss = [];
  keys.forEach((k, i) => { if (cache.has(k)) res[i] = out(cache.get(k), fallback); else miss.push(i); });
  if (!miss.length) return res;
  const db = await open();
  if (!db) { miss.forEach((i) => { res[i] = memory.has(keys[i]) ? memory.get(keys[i]) : fallback; }); return res; }
  await tx(db, 'readonly', (st) => { for (const i of miss) { const r = st.get(keys[i]); r.onsuccess = () => { cache.set(keys[i], r.result); res[i] = out(r.result, fallback); }; } });
  return res;
}

export async function set(key, value) {
  const db = await open();
  if (!db) { memory.set(key, value); return; }
  await tx(db, 'readwrite', (s) => s.put(value, key));
  cache.set(key, value !== null && typeof value === 'object' ? structuredClone(value) : value);
}

export async function del(key) {
  const db = await open();
  if (!db) { memory.delete(key); return; }
  await tx(db, 'readwrite', (s) => s.delete(key));
  cache.set(key, undefined);
}

export async function keys(prefix) {
  const db = await open();
  const all = db ? await tx(db, 'readonly', (s) => s.getAllKeys()) : [...memory.keys()];
  return all.filter((k) => String(k).startsWith(prefix));
}

// Ask the browser not to clear our data when space is low (best effort).
export async function persist() {
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
}
