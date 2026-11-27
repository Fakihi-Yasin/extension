/*
 *  Cookie File Manager Dashboard - statistics model (GPLv3)
 *  Derives real-time counts from the local file library. No cookie values used.
 */
'use strict';

import { isReviewed } from "./statuses.js";

/**
 * @param {Array} files   library records (each with .status)
 * @param {Array} statuses resolved status list
 * @returns {{total,pending,reviewed,working,invalid,empty,progress, byStatus}}
 */
export function computeStats(files, statuses) {
    const byStatus = {};
    for (const s of statuses) byStatus[s.id] = 0;

    let reviewed = 0;
    for (const f of files) {
        if (byStatus[f.status] === undefined) byStatus[f.status] = 0;
        byStatus[f.status]++;
        if (isReviewed(f.status)) reviewed++;
    }

    const total = files.length;
    return {
        total,
        pending: byStatus["pending"] || 0,
        reviewed,
        working: byStatus["working"] || 0,
        invalid: byStatus["invalid"] || 0,
        empty: byStatus["empty"] || 0,
        progress: total === 0 ? 0 : Math.round((reviewed / total) * 100),
        byStatus,
    };
}
