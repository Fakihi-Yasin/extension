/*
 *  Cookie File Manager Dashboard - IndexedDB persistence layer (GPLv3)
 *
 *  All app data lives locally in the browser's IndexedDB:
 *    - "files" : the cookie-file library (raw content + parsed cookies + review metadata)
 *    - "meta"  : preferences, custom statuses, selected index, theme, allowlist, shortcuts
 *
 *  SECURITY: cookie file contents and values persist only here, on the user's
 *  machine. Nothing is sent off-device and values are never logged.
 */
'use strict';

const DB_NAME = "cqm_dashboard";
const DB_VERSION = 1;
const FILES = "files";
const META = "meta";

let _dbPromise = null;

function openDB() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (event) => {
            const db = req.result;
            if (!db.objectStoreNames.contains(FILES)) {
                const store = db.createObjectStore(FILES, { keyPath: "id" });
                store.createIndex("order", "order", { unique: false });
                store.createIndex("status", "status", { unique: false });
                store.createIndex("hash", "hash", { unique: false });
            }
            if (!db.objectStoreNames.contains(META)) {
                db.createObjectStore(META, { keyPath: "key" });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
    return _dbPromise;
}

function tx(storeName, mode, fn) {
    return openDB().then(
        (db) =>
            new Promise((resolve, reject) => {
                const transaction = db.transaction(storeName, mode);
                const store = transaction.objectStore(storeName);
                let result;
                Promise.resolve(fn(store, transaction)).then((r) => {
                    result = r;
                });
                transaction.oncomplete = () => resolve(result);
                transaction.onerror = () => reject(transaction.error);
                transaction.onabort = () => reject(transaction.error);
            })
    );
}

function reqToPromise(request) {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

/* ------------------------------- files ------------------------------- */

export const filesDB = {
    async getAll() {
        return tx(FILES, "readonly", (store) => reqToPromise(store.getAll()));
    },
    async get(id) {
        return tx(FILES, "readonly", (store) => reqToPromise(store.get(id)));
    },
    async put(record) {
        return tx(FILES, "readwrite", (store) => reqToPromise(store.put(record)));
    },
    async bulkPut(records) {
        return tx(FILES, "readwrite", (store) => {
            for (const r of records) store.put(r);
        });
    },
    async delete(id) {
        return tx(FILES, "readwrite", (store) => reqToPromise(store.delete(id)));
    },
    async clear() {
        return tx(FILES, "readwrite", (store) => reqToPromise(store.clear()));
    },
    async hashes() {
        const all = await this.getAll();
        return new Set(all.map((f) => f.hash));
    },
};

/* -------------------------------- meta ------------------------------- */

export const metaDB = {
    async get(key, fallback = undefined) {
        const row = await tx(META, "readonly", (store) => reqToPromise(store.get(key)));
        return row ? row.value : fallback;
    },
    async set(key, value) {
        return tx(META, "readwrite", (store) => reqToPromise(store.put({ key, value })));
    },
    async getMany(keys, fallbacks = {}) {
        const out = {};
        for (const k of keys) out[k] = await this.get(k, fallbacks[k]);
        return out;
    },
};

/* ------------------------------- utils ------------------------------- */

export function uuid() {
    if (crypto && crypto.randomUUID) return crypto.randomUUID();
    return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
}

/** SHA-256 hex digest of a string, for duplicate detection. */
export async function sha256(text) {
    const data = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
