/*
 *  Cookie File Manager Dashboard - status model (GPLv3)
 *
 *  Default statuses are built in; users may add unlimited custom statuses,
 *  recolor any status, and edit/delete custom ones. Status definitions carry
 *  no cookie data, so they are safe to export.
 */
'use strict';

export const DEFAULT_STATUSES = [
    { id: "pending", label: "Pending", color: "#9aa0a6", builtin: true },
    { id: "working", label: "Working", color: "#2e9e5b", builtin: true },
    { id: "notworking", label: "Doesn't work", color: "#e5484d", builtin: true },
    { id: "empty", label: "Empty", color: "#d9a300", builtin: true },
    { id: "expired", label: "Expired", color: "#e8710a", builtin: true },
    { id: "invalid", label: "Invalid", color: "#b3261e", builtin: true },
    { id: "needsreview", label: "Needs review", color: "#3b82f6", builtin: true },
    { id: "skipped", label: "Skipped", color: "#8b5cf6", builtin: true },
];

export const DEFAULT_STATUS_ID = "pending";

// Statuses that count a file as "reviewed" for progress purposes:
// everything except the still-untouched "pending".
export function isReviewed(statusId) {
    return statusId !== "pending";
}

/**
 * Merge built-in statuses with user color overrides and custom statuses into a
 * single ordered list of {id,label,color,builtin}.
 * @param {Object<string,string>} overrides  builtinId -> color
 * @param {Array<{id,label,color}>} custom
 */
export function resolveStatuses(overrides = {}, custom = []) {
    const builtins = DEFAULT_STATUSES.map((s) => ({
        ...s,
        color: overrides[s.id] || s.color,
    }));
    const customs = custom.map((s) => ({ ...s, builtin: false }));
    return [...builtins, ...customs];
}

export function getStatus(statuses, id) {
    return statuses.find((s) => s.id === id) || statuses.find((s) => s.id === DEFAULT_STATUS_ID);
}

export function slugifyStatusId(label, existing) {
    let base = String(label).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    if (!base) base = "status";
    let id = "custom-" + base;
    let n = 2;
    const ids = new Set(existing.map((s) => s.id));
    while (ids.has(id)) id = "custom-" + base + "-" + n++;
    return id;
}
