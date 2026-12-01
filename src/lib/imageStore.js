/*
 * Tiny IndexedDB store for inventory screenshots (localStorage is too small for images).
 * Every call fails soft: if IndexedDB is blocked (private mode…) images just live in memory.
 */
const DB = 'solrng-inventory'
const STORE = 'images'

let dbPromise = null
function db() {
  if (!dbPromise)
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  return dbPromise
}

async function run(mode, fn) {
  try {
    const d = await db()
    return await new Promise((resolve, reject) => {
      const tx = d.transaction(STORE, mode)
      const req = fn(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(req?.result)
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    return undefined
  }
}

/** [{ id, blob, name, addedAt }] oldest first. */
export const loadImages = async () => ((await run('readonly', (s) => s.getAll())) ?? []).sort((a, b) => a.addedAt - b.addedAt)
export const saveImage = (img) => run('readwrite', (s) => s.put(img))
export const deleteImage = (id) => run('readwrite', (s) => s.delete(id))
