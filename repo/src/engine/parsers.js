/*
 *  Cookie File Manager Dashboard - parse-only cookie file parsers
 *  Based on Cookie Quick Manager by Ysard (GPLv3)
 *
 *  These parsers are refactored from the original src/export.js
 *  (parseJSONFile / parseNETSCAPEFile). The original functions parsed a file
 *  AND immediately wrote cookies to the browser via browser.cookies.set().
 *  Here parsing is pure: text in -> normalized cookie objects + validation out.
 *  Writing to the browser happens only on demand, in engine/apply.js.
 *
 *  SECURITY: cookie values are treated as sensitive credentials. They are never
 *  logged here and never leave the parsed object.
 */
'use strict';

/**
 * @typedef {Object} ParsedCookie
 * @property {string} domain   Hostname used for display + allowlist checks (no leading dot).
 * @property {string} url      Full URL to hand to browser.cookies.set().
 * @property {string} name
 * @property {string} value    Sensitive.
 * @property {string} path
 * @property {boolean} secure
 * @property {boolean} httpOnly
 * @property {?string} sameSite
 * @property {?number} expirationDate  Epoch seconds, or null for a session cookie.
 * @property {boolean} expired
 * @property {?string} firstPartyDomain
 * @property {?string} storeIdHint
 */

/**
 * @typedef {Object} ParseResult
 * @property {('JSON'|'NETSCAPE'|'UNKNOWN')} format
 * @property {ParsedCookie[]} cookies
 * @property {string[]} domains       Unique hostnames referenced by the file.
 * @property {number} cookieCount
 * @property {number} sessionCount
 * @property {number} expiredCount
 * @property {boolean} empty          No usable cookies found.
 * @property {boolean} malformed      Content could not be parsed in its format.
 * @property {?string} error          Human-readable reason when malformed.
 * @property {?string} suggestedStatus  'empty' | 'invalid' | 'expired' | null
 */

const nowSeconds = () => (Date.now() / 1000) | 0;

function stripLeadingDot(host) {
    return host && host[0] === "." ? host.slice(1) : host;
}

function hostFromUrl(url) {
    try {
        return new URL(url).hostname;
    } catch (e) {
        // "Host raw" may be stored without a scheme in some exports.
        const m = String(url).replace(/^https?:\/\//, "").split("/")[0];
        return stripLeadingDot(m);
    }
}

function getHostUrl(secure, domain, path) {
    // Mirrors vAPI.getHostUrl but self-contained (domain already dot-stripped).
    return (secure ? "https://" : "http://") + domain + (path || "/");
}

function summarize(format, cookies, { empty = false, malformed = false, error = null } = {}) {
    const now = nowSeconds();
    const domains = [...new Set(cookies.map((c) => c.domain).filter(Boolean))];
    const sessionCount = cookies.filter((c) => c.expirationDate === null).length;
    const expiredCount = cookies.filter((c) => c.expired).length;

    let suggestedStatus = null;
    if (malformed) suggestedStatus = "invalid";
    else if (empty || cookies.length === 0) suggestedStatus = "empty";
    else if (expiredCount === cookies.length) suggestedStatus = "expired";

    return {
        format,
        cookies,
        domains,
        cookieCount: cookies.length,
        sessionCount,
        expiredCount,
        empty: malformed ? false : cookies.length === 0,
        malformed,
        error,
        suggestedStatus,
    };
}

/**
 * Parse a Netscape cookies.txt (tab-separated) file.
 * Columns: 0 domain, 1 includeSubdomains, 2 path, 3 secure, 4 expires, 5 name, 6 value
 * @returns {ParseResult}
 */
export function parseNetscape(content) {
    if (!content || !content.trim()) {
        return summarize("NETSCAPE", [], { empty: true });
    }

    const now = nowSeconds();
    const lines = content.split(/\r\n|\n/);
    const cookies = [];
    let sawAnyDataLine = false;

    for (let i = 0; i < lines.length; i++) {
        const raw = lines[i];
        if (!raw || !raw.trim()) continue;

        // Support the "#HttpOnly_" prefix some tools emit, before the generic
        // comment skip below (otherwise these valid lines would be dropped).
        let httpOnly = false;
        let lineStr = raw;
        if (lineStr.startsWith("#HttpOnly_")) {
            httpOnly = true;
            lineStr = lineStr.slice("#HttpOnly_".length);
        } else if (lineStr.trimStart()[0] === "#") {
            continue; // comment
        }

        const col = lineStr.split("\t");
        if (col.length !== 7) continue; // not a valid data line
        sawAnyDataLine = true;

        const rawDomain = col[0];
        const domain = stripLeadingDot(rawDomain);
        const path = col[2] || "/";
        const secure = col[3].toLowerCase() === "true";

        const expiresRaw = parseInt(col[4], 10);
        let expirationDate = null;
        let expired = false;
        if (col[4] !== "0" && !Number.isNaN(expiresRaw)) {
            expirationDate = expiresRaw;
            expired = expirationDate <= now + 1;
        }

        cookies.push({
            domain,
            url: getHostUrl(secure, domain, path),
            name: col[5],
            value: col[6],
            path,
            secure,
            httpOnly,
            sameSite: null,
            expirationDate,
            expired,
            firstPartyDomain: null,
            storeIdHint: null,
        });
    }

    if (!sawAnyDataLine) {
        // Lines present but none matched the 7-column shape -> malformed, not empty.
        return summarize("NETSCAPE", [], { malformed: true, error: "No valid Netscape cookie lines (expected 7 tab-separated columns)." });
    }
    return summarize("NETSCAPE", cookies);
}

/**
 * Parse a Cookie Quick Manager JSON export.
 * @returns {ParseResult}
 */
export function parseJSON(content) {
    if (!content || !content.trim()) {
        return summarize("JSON", [], { empty: true });
    }

    let data;
    try {
        data = JSON.parse(content);
    } catch (e) {
        return summarize("JSON", [], { malformed: true, error: "Invalid JSON: " + e.message });
    }
    if (!Array.isArray(data)) {
        return summarize("JSON", [], { malformed: true, error: "Expected a JSON array of cookie objects." });
    }

    const now = nowSeconds();
    const cookies = [];

    for (const c of data) {
        if (!c || typeof c !== "object") continue;
        const url = c["Host raw"];
        const name = c["Name raw"];
        if (url === undefined || name === undefined) continue; // not a CQM cookie record

        const secure = c["Send for raw"] === "true";
        const expiresRaw = c["Expires raw"];
        let expirationDate = null;
        let expired = false;
        if (expiresRaw !== undefined && expiresRaw !== "0") {
            const n = parseInt(expiresRaw, 10);
            if (!Number.isNaN(n)) {
                expirationDate = n;
                expired = expirationDate <= now + 1;
            }
        }

        let storeIdHint = null;
        if (c["Store raw"] !== undefined) storeIdHint = c["Store raw"];
        else if (c["Private raw"] === "true") storeIdHint = "firefox-private";

        cookies.push({
            domain: hostFromUrl(url),
            url,
            name,
            value: c["Content raw"] !== undefined ? c["Content raw"] : "",
            path: c["Path raw"] || "/",
            secure,
            httpOnly: c["HTTP only raw"] === "true",
            sameSite: c["SameSite raw"] !== undefined ? c["SameSite raw"] : null,
            expirationDate,
            expired,
            firstPartyDomain: c["First Party Domain"] ? c["First Party Domain"] : null,
            storeIdHint,
        });
    }

    return summarize("JSON", cookies);
}

/**
 * Detect the format from filename/mimetype then parse.
 * @param {string} content
 * @param {{name?:string, type?:string}} meta
 * @returns {ParseResult}
 */
export function parseCookieFile(content, meta = {}) {
    const name = (meta.name || "").toLowerCase();
    const type = (meta.type || "").toLowerCase();

    const looksJSON = type.includes("json") || name.endsWith(".json");
    const looksNetscape =
        type.includes("text/plain") || name.endsWith(".txt") || name.includes("cookies");

    if (looksJSON) return parseJSON(content);
    if (looksNetscape) return parseNetscape(content);

    // Fall back to content sniffing: a leading [ or { => JSON.
    const trimmed = (content || "").trimStart();
    if (trimmed[0] === "[" || trimmed[0] === "{") return parseJSON(content);
    return parseNetscape(content);
}
