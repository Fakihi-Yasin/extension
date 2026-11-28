/*
 *  Cookie File Manager Dashboard - application controller (GPLv3)
 *
 *  Central state + actions. Loads/persists everything through IndexedDB
 *  (store/db.js), reuses the cookie engine (window.vAPI from engine/api.js)
 *  via engine/apply.js, and drives the UI render modules.
 *
 *  SECURITY: cookie file contents and values live only in IndexedDB on this
 *  device. They are never logged and never leave via the metadata export.
 */
'use strict';

import { filesDB, metaDB } from "./store/db.js";
import { readFileEntries, importEntries, viewFiles, toReviewMetadata } from "./models/library.js";
import {
    resolveStatuses, getStatus, slugifyStatusId, DEFAULT_STATUS_ID,
} from "./models/statuses.js";
import { computeStats } from "./models/stats.js";
import { applyCookieFile, checkAllowlist, reloadTestPage } from "../../engine/apply.js";
import { $, el, toast, modal } from "./util/dom.js";
import { renderStats } from "./ui/statsCards.js";
import { renderTable, wireTableControls, renderStatusFilter } from "./ui/table.js";
import { renderDetail, wireDetail } from "./ui/detail.js";
import { renderSettings, wireSettings } from "./ui/settings.js";
import { initShortcuts } from "./ui/shortcuts.js";

const DEFAULT_PREFS = {
    allowlist: [],
    allowOverride: true,
    theme: "dark",
    defaultStoreId: "auto",
    shortcutMap: {
        1: "pending", 2: "working", 3: "notworking", 4: "empty",
        5: "expired", 6: "invalid", 7: "needsreview", 8: "skipped",
    },
};
const DEFAULT_VIEW = { search: "", statusFilter: "all", sortKey: "order", sortDir: 1 };

const app = {
    state: {
        files: [],
        stores: [],
        statuses: [],
        customStatuses: [],
        statusOverrides: {},
        selectedId: null,
        prefs: { ...DEFAULT_PREFS },
        view: { ...DEFAULT_VIEW },
        currentView: "dashboard",
    },

    /* ----------------------------- derived ----------------------------- */
    getVisibleFiles() { return viewFiles(this.state.files, this.state.view); },
    getCurrentFile() { return this.state.files.find((f) => f.id === this.state.selectedId) || null; },
    getStats() { return computeStats(this.state.files, this.state.statuses); },
    previewApply(file) { return checkAllowlist({ cookies: file.cookies }, this.state.prefs.allowlist); },

    resolveStatuses() {
        this.state.statuses = resolveStatuses(this.state.statusOverrides, this.state.customStatuses);
    },

    /* ----------------------------- render ------------------------------ */
    render() {
        document.body.dataset.theme = this.state.prefs.theme;
        renderStatusFilter(this);
        renderStats(this);
        renderTable(this);
        renderDetail(this);
        renderSettings(this);
    },

    showView(name) {
        this.state.currentView = name;
        $("#view-dashboard").hidden = name !== "dashboard";
        $("#view-settings").hidden = name !== "settings";
        document.querySelectorAll(".nav-item").forEach((b) =>
            b.classList.toggle("is-active", b.dataset.view === name));
    },

    /* --------------------------- selection ----------------------------- */
    selectById(id) {
        this.state.selectedId = id;
        metaDB.set("selectedId", id);
        this.render();
    },

    nav(action) {
        const visible = this.getVisibleFiles();
        if (visible.length === 0) return;
        const idx = visible.findIndex((f) => f.id === this.state.selectedId);
        const clamp = (i) => Math.max(0, Math.min(visible.length - 1, i));

        switch (action) {
            case "first": this.selectById(visible[0].id); break;
            case "last": this.selectById(visible[visible.length - 1].id); break;
            case "prev": this.selectById(visible[clamp((idx < 0 ? 0 : idx) - 1)].id); break;
            case "next": this.selectById(visible[clamp((idx < 0 ? -1 : idx) + 1)].id); break;
            case "skip":
                if (idx >= 0) {
                    this.setStatus(visible[idx].id, "skipped");
                    const after = this.getVisibleFiles();
                    const nextIdx = Math.min(idx + 1, after.length - 1);
                    if (after[nextIdx]) this.selectById(after[nextIdx].id);
                }
                break;
            case "goto":
                modal({
                    title: "Go to file",
                    body: `Enter a position between 1 and ${visible.length}.`,
                    input: { type: "number", value: String((idx < 0 ? 0 : idx) + 1) },
                    buttons: [
                        { label: "Cancel", value: null },
                        { label: "Go", kind: "btn-primary" },
                    ],
                }).then((val) => {
                    if (val == null) return;
                    const n = parseInt(val, 10);
                    if (!Number.isNaN(n) && visible[n - 1]) this.selectById(visible[n - 1].id);
                });
                break;
        }
    },

    /* --------------------------- mutations ----------------------------- */
    async _persistFile(file) {
        file.updatedAt = Date.now();
        await filesDB.put(file);
    },

    async setStatus(id, statusId) {
        const file = this.state.files.find((f) => f.id === id);
        if (!file) return;
        file.status = statusId;
        await this._persistFile(file);
        this.render();
    },

    async setNotes(id, text) {
        const file = this.state.files.find((f) => f.id === id);
        if (!file) return;
        file.notes = text;
        await this._persistFile(file);
        renderStats(this); // notes don't affect table; keep it light
    },

    async renameFile(id, name) {
        const file = this.state.files.find((f) => f.id === id);
        if (!file) return;
        file.name = name;
        await this._persistFile(file);
        this.render();
    },

    async removeFile(id) {
        const file = this.state.files.find((f) => f.id === id);
        if (!file) return;
        const ok = await modal({
            title: "Remove file",
            body: `Remove <b>${escapeHtml(file.name)}</b> from the library? Its stored cookies and notes are deleted from this device.`,
            buttons: [{ label: "Cancel", value: false }, { label: "Remove", kind: "btn-danger-ghost", value: true }],
        });
        if (!ok) return;
        await filesDB.delete(id);
        const idx = this.state.files.findIndex((f) => f.id === id);
        this.state.files = this.state.files.filter((f) => f.id !== id);
        if (this.state.selectedId === id) {
            const next = this.state.files[Math.min(idx, this.state.files.length - 1)];
            this.state.selectedId = next ? next.id : null;
            metaDB.set("selectedId", this.state.selectedId);
        }
        this.render();
        toast("File removed.");
    },

    /* ----------------------------- import ------------------------------ */
    async importFiles(fileList) {
        try {
            const entries = await readFileEntries(fileList);
            if (entries.length === 0) return;
            const existing = await filesDB.hashes();
            const startOrder = this.state.files.length;
            const { records, duplicates } = await importEntries(entries, existing, startOrder);
            if (records.length) {
                await filesDB.bulkPut(records);
                this.state.files.push(...records);
                this.state.selectedId = records[0].id;
                metaDB.set("selectedId", this.state.selectedId);
            }
            this.render();

            const empties = records.filter((r) => r.status === "empty").length;
            const invalids = records.filter((r) => r.malformed).length;
            let msg = `Imported ${records.length} file(s).`;
            if (duplicates) msg += ` Skipped ${duplicates} duplicate(s).`;
            if (empties) msg += ` ${empties} empty.`;
            if (invalids) msg += ` ${invalids} malformed.`;
            toast(msg, "ok");
        } catch (err) {
            console.error("import failed:", err && err.message);
            toast("Import failed: " + (err && err.message), "err");
        }
    },

    /* ------------------------------ apply ------------------------------ */
    async applyCurrent() {
        const file = this.getCurrentFile();
        if (!file) return;
        if (file.cookieCount === 0) { toast("This file has no cookies to apply.", "err"); return; }

        const parseLike = { cookies: file.cookies };
        const check = checkAllowlist(parseLike, this.state.prefs.allowlist);
        let override = false;

        if (check.blockedCount > 0) {
            if (!this.state.prefs.allowOverride) {
                toast(`Blocked: off-list domains (${check.offending.join(", ")}). Add them to the allowlist in Settings.`, "err");
                return;
            }
            const body = el("div", {}, [
                el("p", { html: `This file contains cookies for domains <b>not</b> on your authorized allowlist. Applying will write real cookies into your browser for:` }),
                el("div", { class: "offending", text: check.offending.join("\n") }),
                el("p", { class: "muted tiny", text: "Only override for environments you are authorized to test." }),
            ]);
            const choice = await modal({
                title: "Off-list domains — override?",
                body,
                buttons: [
                    { label: "Cancel", value: "cancel" },
                    { label: "Override & apply", kind: "btn-danger-ghost", value: "override" },
                ],
            });
            if (choice !== "override") return;
            override = true;
        }

        try {
            const res = await applyCookieFile(parseLike, {
                allowlist: this.state.prefs.allowlist,
                override,
                storeId: this.state.prefs.defaultStoreId,
            });
            let msg = `Applied ${res.applied} cookie(s).`;
            if (res.skippedExpired) msg += ` Skipped ${res.skippedExpired} expired.`;
            if (res.skippedOffList) msg += ` Skipped ${res.skippedOffList} off-list.`;
            toast(msg, "ok");
        } catch (err) {
            if (err && err.blocked) {
                toast(`Blocked by allowlist: ${err.offending.join(", ")}.`, "err");
            } else {
                console.error("apply failed:", err && err.message);
                toast("Apply failed: " + (err && err.message), "err");
            }
        }
    },

    async reloadTest() {
        try {
            const host = await reloadTestPage();
            toast(host ? `Reloaded active tab (${host}).` : "No active web page tab to reload.", host ? "ok" : "");
        } catch (err) {
            toast("Reload failed: " + (err && err.message), "err");
        }
    },

    /* ------------------------------ view ------------------------------- */
    setView(partial) {
        Object.assign(this.state.view, partial);
        metaDB.set("view", this.state.view);
        renderStats(this);
        renderStatusFilter(this);
        renderTable(this);
        renderDetail(this);
    },

    setPref(key, value) {
        this.state.prefs[key] = value;
        metaDB.set(key, value);
    },

    async setAllowlist(list, override) {
        this.state.prefs.allowlist = list;
        this.state.prefs.allowOverride = override;
        await metaDB.set("allowlist", list);
        await metaDB.set("allowOverride", override);
        this.render();
    },

    toggleTheme() {
        this.state.prefs.theme = this.state.prefs.theme === "dark" ? "light" : "dark";
        metaDB.set("theme", this.state.prefs.theme);
        document.body.dataset.theme = this.state.prefs.theme;
    },

    /* --------------------------- statuses ------------------------------ */
    async _persistStatuses() {
        await metaDB.set("customStatuses", this.state.customStatuses);
        await metaDB.set("statusOverrides", this.state.statusOverrides);
        this.resolveStatuses();
        this.render();
    },

    addStatus(label, color) {
        const id = slugifyStatusId(label, this.state.statuses);
        this.state.customStatuses.push({ id, label, color });
        this._persistStatuses();
    },

    recolorStatus(id, color) {
        const custom = this.state.customStatuses.find((s) => s.id === id);
        if (custom) custom.color = color;
        else this.state.statusOverrides[id] = color; // built-in override
        this._persistStatuses();
    },

    renameStatus(id, label) {
        const custom = this.state.customStatuses.find((s) => s.id === id);
        if (custom) { custom.label = label; this._persistStatuses(); }
    },

    async deleteStatus(id) {
        const custom = this.state.customStatuses.find((s) => s.id === id);
        if (!custom) return;
        const affected = this.state.files.filter((f) => f.status === id);
        const ok = await modal({
            title: "Delete status",
            body: `Delete the custom status "<b>${escapeHtml(custom.label)}</b>"?` +
                (affected.length ? ` ${affected.length} file(s) using it will be reset to Pending.` : ""),
            buttons: [{ label: "Cancel", value: false }, { label: "Delete", kind: "btn-danger-ghost", value: true }],
        });
        if (!ok) return;
        this.state.customStatuses = this.state.customStatuses.filter((s) => s.id !== id);
        for (const f of affected) { f.status = DEFAULT_STATUS_ID; await this._persistFile(f); }
        await this._persistStatuses();
    },

    setShortcut(key, statusId) {
        if (statusId) this.state.prefs.shortcutMap[key] = statusId;
        else delete this.state.prefs.shortcutMap[key];
        metaDB.set("shortcutMap", this.state.prefs.shortcutMap);
        renderDetail(this);
    },

    /* ----------------------------- library ----------------------------- */
    async clearLibrary() {
        const ok = await modal({
            title: "Clear library",
            body: "Permanently delete <b>all</b> imported files, parsed cookies, statuses selections and notes from this device? This cannot be undone.",
            buttons: [{ label: "Cancel", value: false }, { label: "Delete everything", kind: "btn-danger-ghost", value: true }],
        });
        if (!ok) return;
        await filesDB.clear();
        this.state.files = [];
        this.state.selectedId = null;
        await metaDB.set("selectedId", null);
        this.render();
        toast("Library cleared.");
    },

    exportMetadata() {
        const data = toReviewMetadata(this.state.files, this.state.statuses);
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = el("a", { href: url, download: "cookie-review-metadata.json" });
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        toast("Exported review metadata (no cookie values).", "ok");
    },

    /* ------------------------------ init ------------------------------- */
    async init() {
        // Load persisted prefs/meta.
        const meta = await metaDB.getMany(
            ["allowlist", "allowOverride", "theme", "defaultStoreId", "shortcutMap",
             "view", "selectedId", "customStatuses", "statusOverrides"],
            {
                allowlist: DEFAULT_PREFS.allowlist,
                allowOverride: DEFAULT_PREFS.allowOverride,
                theme: DEFAULT_PREFS.theme,
                defaultStoreId: DEFAULT_PREFS.defaultStoreId,
                shortcutMap: DEFAULT_PREFS.shortcutMap,
                view: DEFAULT_VIEW,
                selectedId: null,
                customStatuses: [],
                statusOverrides: {},
            }
        );
        this.state.prefs.allowlist = meta.allowlist;
        this.state.prefs.allowOverride = meta.allowOverride;
        this.state.prefs.theme = meta.theme;
        this.state.prefs.defaultStoreId = meta.defaultStoreId;
        this.state.prefs.shortcutMap = meta.shortcutMap || DEFAULT_PREFS.shortcutMap;
        this.state.view = { ...DEFAULT_VIEW, ...(meta.view || {}) };
        this.state.selectedId = meta.selectedId;
        this.state.customStatuses = meta.customStatuses || [];
        this.state.statusOverrides = meta.statusOverrides || {};
        this.resolveStatuses();

        // Load files.
        this.state.files = (await filesDB.getAll()).sort((a, b) => a.order - b.order);
        if (this.state.selectedId && !this.state.files.some((f) => f.id === this.state.selectedId)) {
            this.state.selectedId = this.state.files[0] ? this.state.files[0].id : null;
        }

        // Containers / cookie stores (reuse engine). get_stores() can fail to
        // settle on some setups, so race it against a timeout fallback.
        const fallbackStores = [{ name: "Default", cookieStoreId: "firefox-default" }];
        try {
            const timeout = new Promise((res) => setTimeout(() => res(null), 3000));
            const stores = await Promise.race([window.vAPI.get_stores(), timeout]);
            this.state.stores = Array.isArray(stores) && stores.length ? stores : fallbackStores;
        } catch (e) {
            this.state.stores = fallbackStores;
        }

        // Restore the sort <select> value.
        $("#sort-select").value = `${this.state.view.sortKey}:${this.state.view.sortDir}`;
        $("#search-input").value = this.state.view.search || "";

        wireChrome(this);
        wireTableControls(this);
        wireDetail(this);
        wireSettings(this);
        initShortcuts(this);

        this.showView("dashboard");
        this.render();
    },
};

/* ------------------------- static UI wiring -------------------------- */
function wireChrome(app) {
    document.getElementById("nav").addEventListener("click", (e) => {
        const btn = e.target.closest("[data-view]");
        if (btn) app.showView(btn.dataset.view);
    });
    $("#theme-toggle").addEventListener("click", () => app.toggleTheme());
    $("#export-meta-btn").addEventListener("click", () => app.exportMetadata());

    $("#import-files-btn").addEventListener("click", () => $("#file-input").click());
    $("#import-dir-btn").addEventListener("click", () => $("#dir-input").click());
    $("#import-zip-btn").addEventListener("click", () => $("#zip-input").click());
    $("#file-input").addEventListener("change", (e) => { app.importFiles(e.target.files); e.target.value = ""; });
    $("#dir-input").addEventListener("change", (e) => { app.importFiles(e.target.files); e.target.value = ""; });
    $("#zip-input").addEventListener("change", (e) => { app.importFiles(e.target.files); e.target.value = ""; });
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Boot once the DOM is ready.
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => app.init());
} else {
    app.init();
}

window.__cqmApp = app; // handy for debugging; carries no secrets of its own
