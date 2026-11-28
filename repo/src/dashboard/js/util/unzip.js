/*
 *  Cookie File Manager Dashboard - minimal in-browser ZIP reader (GPLv3)
 *
 *  Lets "folder import" work on platforms without a folder picker (notably
 *  Firefox for Android): the user picks a single .zip and we expand it here.
 *
 *  Supports the two methods real cookie-file archives use: stored (0) and
 *  deflate (8), decoded via the browser's built-in DecompressionStream.
 *  No Zip64 / encryption (not needed for small cookie-file collections).
 *
 *  SECURITY: contents stay in memory on this device; nothing is logged.
 */
'use strict';

const SIG_EOCD = 0x06054b50; // End Of Central Directory
const SIG_CEN = 0x02014b50;  // Central directory file header

/** Inflate a raw DEFLATE byte range to a UTF-8 string. */
async function inflateRaw(bytes) {
    const ds = new DecompressionStream("deflate-raw");
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    const buf = await new Response(stream).arrayBuffer();
    return new TextDecoder().decode(buf);
}

/**
 * Expand a ZIP archive into text file entries.
 * @param {ArrayBuffer} arrayBuffer
 * @returns {Promise<{name:string, path:string, type:string, content:string}[]>}
 */
export async function unzipEntries(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);
    const dec = new TextDecoder();

    if (bytes.length < 22) throw new Error("file is too small to be a ZIP");

    // Find the End Of Central Directory record (scan back past any comment).
    let eocd = -1;
    for (let i = bytes.length - 22; i >= 0; i--) {
        if (view.getUint32(i, true) === SIG_EOCD) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("not a valid ZIP (no end-of-central-directory record)");

    const entryCount = view.getUint16(eocd + 10, true);
    let offset = view.getUint32(eocd + 16, true); // start of central directory

    const out = [];
    for (let n = 0; n < entryCount; n++) {
        if (offset + 46 > bytes.length || view.getUint32(offset, true) !== SIG_CEN) break;

        const method = view.getUint16(offset + 10, true);
        const compSize = view.getUint32(offset + 20, true);
        const nameLen = view.getUint16(offset + 28, true);
        const extraLen = view.getUint16(offset + 30, true);
        const commentLen = view.getUint16(offset + 32, true);
        const localOffset = view.getUint32(offset + 42, true);
        const name = dec.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
        offset += 46 + nameLen + extraLen + commentLen;

        // Skip directory entries and common archive junk.
        if (name.endsWith("/")) continue;
        if (name.startsWith("__MACOSX/") || name.split("/").pop() === ".DS_Store") continue;

        // Local header gives the real start of the compressed data.
        const lhNameLen = view.getUint16(localOffset + 26, true);
        const lhExtraLen = view.getUint16(localOffset + 28, true);
        const dataStart = localOffset + 30 + lhNameLen + lhExtraLen;
        const comp = bytes.subarray(dataStart, dataStart + compSize);

        let content;
        if (method === 0) content = dec.decode(comp);
        else if (method === 8) content = await inflateRaw(comp);
        else continue; // unsupported compression method

        out.push({ name: name.split("/").pop(), path: name, type: "", content });
    }
    return out;
}
