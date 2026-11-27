/*
 *  Cookie File Manager Dashboard - apply parsed cookies to the browser
 *  Based on Cookie Quick Manager by Ysard (GPLv3)
 *
 *  This is the ONLY place the dashboard writes cookies into the browser.
 *  Every write is gated by an authorized-domain allowlist (hard block with an
 *  explicit per-apply override). Container (contextualIdentities) and
 *  First-Party-Isolation behavior is preserved by reusing the vAPI engine.
 *
 *  SECURITY: cookie values are never logged.
 */
'use strict';

/* global browser */

const vAPI = () => window.vAPI;
const nowSeconds = () => (Date.now() / 1000) | 0;

/**
 * Normalize an allowlist entry for comparison.
 */
function normalizeEntry(entry) {
    return String(entry || "").trim().toLowerCase().replace(/^\*\./, "").replace(/^\./, "");
}

/**
 * Is `host` authorized by the allowlist?
 * An entry authorizes itself and all of its subdomains.
 *   entry "example.com"  -> example.com, www.example.com, a.b.example.com
 *   entry "localhost"    -> localhost
 * @param {string} host
 * @param {string[]} allowlist
 */
export function isDomainAllowed(host, allowlist) {
    if (!host) return false;
    const h = host.trim().toLowerCase().replace(/^\./, "");
    for (const raw of allowlist) {
        const e = normalizeEntry(raw);
        if (!e) continue;
        if (h === e || h.endsWith("." + e)) return true;
    }
    return false;
}

/**
 * Split the cookies of a parse result into allowed / blocked by the allowlist.
 * @param {{cookies: Array}} parseResult
 * @param {string[]} allowlist
 * @returns {{offending: string[], allowedCount: number, blockedCount: number}}
 */
export function checkAllowlist(parseResult, allowlist) {
    const offending = new Set();
    let allowedCount = 0;
    let blockedCount = 0;
    for (const c of parseResult.cookies) {
        if (isDomainAllowed(c.domain, allowlist)) allowedCount++;
        else {
            blockedCount++;
            offending.add(c.domain);
        }
    }
    return { offending: [...offending], allowedCount, blockedCount };
}

/**
 * Build a browser.cookies.set() parameter object from a normalized parsed cookie.
 * Mirrors the original export.js parsers' param construction.
 */
function buildSetParams(cookie, { storeId, fpiStatus }) {
    const params = {
        url: cookie.url,
        name: cookie.name,
        value: cookie.value,
        path: cookie.path,
        httpOnly: cookie.httpOnly,
        secure: cookie.secure,
    };

    if (cookie.sameSite) params.sameSite = cookie.sameSite;

    // Container / store selection:
    //  - explicit storeId from the UI wins
    //  - otherwise use the hint carried in the file (JSON "Store raw"/"Private raw")
    //  - otherwise let the browser pick the default store
    if (storeId && storeId !== "auto") params.storeId = storeId;
    else if (cookie.storeIdHint) params.storeId = cookie.storeIdHint;

    // Session cookie => omit expirationDate. Expired cookies are skipped upstream.
    if (cookie.expirationDate !== null) params.expirationDate = cookie.expirationDate;

    // First-Party Isolation: only set firstPartyDomain when the browser supports it.
    if (fpiStatus !== undefined)
        params.firstPartyDomain = cookie.firstPartyDomain || "";

    return params;
}

/**
 * Apply the cookies of a parse result to the browser, gated by the allowlist.
 *
 * @param {{cookies: Array}} parseResult
 * @param {Object} opts
 * @param {string[]} opts.allowlist
 * @param {boolean} [opts.override=false]  Allow writing cookies whose domain is off-list.
 * @param {string} [opts.storeId="auto"]   Target cookie store / container id.
 * @returns {Promise<{applied:number, skippedExpired:number, skippedOffList:number, offending:string[]}>}
 * @throws {{blocked:true, offending:string[]}} when off-list domains exist and override is false.
 */
export async function applyCookieFile(parseResult, opts) {
    const { allowlist = [], override = false, storeId = "auto" } = opts || {};
    const check = checkAllowlist(parseResult, allowlist);

    if (check.blockedCount > 0 && !override) {
        const err = new Error("Blocked by authorized-domain allowlist");
        err.blocked = true;
        err.offending = check.offending;
        throw err;
    }

    // Detect FPI support/status once (sets window.vAPI.FPI). Preserves engine behavior.
    await vAPI().FPI_detection();
    const fpiStatus = vAPI().FPI;

    const now = nowSeconds();
    let skippedExpired = 0;
    let skippedOffList = 0;
    const setPromises = [];

    for (const cookie of parseResult.cookies) {
        if (!override && !isDomainAllowed(cookie.domain, allowlist)) {
            skippedOffList++;
            continue;
        }
        if (cookie.expirationDate !== null && cookie.expirationDate <= now + 1) {
            skippedExpired++;
            continue;
        }
        setPromises.push(browser.cookies.set(buildSetParams(cookie, { storeId, fpiStatus })));
    }

    // Reuse the engine's add_cookies: it resolves once every set() has run and
    // rejects on a failed write. No protection-on-import here.
    await vAPI().add_cookies(Promise.all(setPromises), false);

    return {
        applied: setPromises.length,
        skippedExpired,
        skippedOffList,
        offending: check.offending,
    };
}

/**
 * Reload the currently active normal-window tab (the "test page").
 * Uses existing <all_urls> host access; no extra permission required.
 * @returns {Promise<?string>} the reloaded tab's URL hostname, or null.
 */
export async function reloadTestPage() {
    const dashboardUrl = browser.runtime.getURL("dashboard/dashboard.html");
    // Active tab(s) across all normal windows that are a real web page (not this dashboard).
    const tabs = await browser.tabs.query({ active: true });
    const target = tabs.find(
        (t) => t.url && /^https?:/i.test(t.url) && t.url !== dashboardUrl
    );
    if (!target) return null;
    await browser.tabs.reload(target.id);
    try {
        return new URL(target.url).hostname;
    } catch (e) {
        return null;
    }
}
