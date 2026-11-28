/*
 *  Cookie File Manager Dashboard - file library model (GPLv3)
 *
 *  Turns imported files into library records: parse (reusing the engine
 *  parsers), hash for duplicate detection, classify empty/malformed, and
 *  attach review metadata. Supports multi-file and whole-directory imports.
 */
'use strict';

import { parseCookieFile } from "../../../engine/parsers.js";
import { uuid, sha256 } from "../store/db.js";
import { DEFAULT_STATUS_ID } from "./statuses.js";
import { unzipEntries } from "../util/unzip.js";

/** A ZIP inner file is kept only if it looks like a cookie file. */
function looksLikeCookieFile(name) {
    return /\.(json|txt)$/i.test(name) || /cookies/i.test(name);
}

/**
 * Read a FileList (or array of File) into {name,type,content} entries.
 * @param {FileList|File[]} fileList
 */
export async function readFileEntries(fileList) {
    const files = Array.from(fileList || []);
    const entries = [];
    for (const file of files) {
        // ZIP archive: expand it in-browser. This is how "folder import" works
        // on platforms without a folder picker (e.g. Firefox for Android).
        const isZip = /\.zip$/i.test(file.name) ||
            /zip/i.test(file.type || "");
        if (isZip) {
            let inner;
            try {
                inner = await unzipEntries(await file.arrayBuffer());
            } catch (err) {
                throw new Error(`Could not read ZIP "${file.name}": ${err && err.message}`);
            }
            for (const e of inner) {
                if (looksLikeCookieFile(e.name)) entries.push(e);
            }
            continue;
        }
        // Directory imports expose a relative path; keep just the leaf name.
        const relPath = file.webkitRelativePath || file.name;
        const content = await file.text();
        entries.push({ name: file.name, path: relPath, type: file.type, content });
    }
    return entries;
}

/**
 * Build a library record from a file entry.
 * @param {{name,type,content,path?}} entry
 * @param {number} order
 * @returns {Promise<Object>}
 */
export async function makeRecord(entry, order) {
    const parsed = parseCookieFile(entry.content, { name: entry.name, type: entry.type });
    const hash = await sha256(entry.content);
    const now = Date.now();

    let status = DEFAULT_STATUS_ID;
    if (parsed.suggestedStatus) status = parsed.suggestedStatus;

    return {
        id: uuid(),
        order,
        name: entry.name,
        originalName: entry.name,
        path: entry.path || entry.name,
        format: parsed.format,
        hash,
        rawContent: entry.content, // sensitive, local-only
        cookies: parsed.cookies, // sensitive, local-only
        cookieCount: parsed.cookieCount,
        sessionCount: parsed.sessionCount,
        expiredCount: parsed.expiredCount,
        domains: parsed.domains,
        malformed: parsed.malformed,
        parseError: parsed.error,
        status,
        notes: "",
        createdAt: now,
        updatedAt: now,
    };
}

/**
 * Import file entries into records, skipping duplicates (by content hash).
 * @param {{name,type,content}[]} entries
 * @param {Set<string>} existingHashes  hashes already in the library
 * @param {number} startOrder
 * @returns {Promise<{records:Object[], duplicates:number}>}
 */
export async function importEntries(entries, existingHashes, startOrder) {
    const seen = new Set(existingHashes);
    const records = [];
    let duplicates = 0;
    let order = startOrder;

    for (const entry of entries) {
        const hash = await sha256(entry.content);
        if (seen.has(hash)) {
            duplicates++;
            continue;
        }
        seen.add(hash);
        const record = await makeRecord(entry, order++);
        records.push(record);
    }
    return { records, duplicates };
}

/**
 * Filter + sort records for display.
 * @param {Object[]} files
 * @param {{search:string, statusFilter:string, sortKey:string, sortDir:number}} view
 */
export function viewFiles(files, view) {
    const { search = "", statusFilter = "all", sortKey = "order", sortDir = 1 } = view || {};
    const q = search.trim().toLowerCase();

    let out = files.filter((f) => {
        if (statusFilter !== "all" && f.status !== statusFilter) return false;
        if (!q) return true;
        if (f.name.toLowerCase().includes(q)) return true;
        if (f.format.toLowerCase().includes(q)) return true;
        // Domains are not sensitive; names/values are not matched beyond the file name.
        return f.domains.some((d) => d.toLowerCase().includes(q));
    });

    const cmp = (a, b) => {
        let av, bv;
        switch (sortKey) {
            case "name": av = a.name.toLowerCase(); bv = b.name.toLowerCase(); break;
            case "cookies": av = a.cookieCount; bv = b.cookieCount; break;
            case "status": av = a.status; bv = b.status; break;
            case "updated": av = a.updatedAt; bv = b.updatedAt; break;
            default: av = a.order; bv = b.order;
        }
        if (av < bv) return -1 * sortDir;
        if (av > bv) return 1 * sortDir;
        return (a.order - b.order);
    };
    return out.sort(cmp);
}

/**
 * Build export-safe review metadata. Deliberately excludes rawContent and all
 * cookie values — only review bookkeeping and non-sensitive counts leave here.
 */
export function toReviewMetadata(files, statuses) {
    const statusLabel = (id) => (statuses.find((s) => s.id === id) || {}).label || id;
    return {
        exportedAt: new Date().toISOString(),
        note: "Review metadata only. Cookie values are never included.",
        files: files.map((f) => ({
            name: f.name,
            format: f.format,
            status: f.status,
            statusLabel: statusLabel(f.status),
            notes: f.notes,
            cookieCount: f.cookieCount,
            sessionCount: f.sessionCount,
            expiredCount: f.expiredCount,
            domainCount: f.domains.length,
        })),
    };
}
