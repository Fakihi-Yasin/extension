/*
 *  Cookie File Manager Dashboard - selected-file detail panel (GPLv3)
 *  Shows file info (never cookie values), status buttons, notes, navigation,
 *  and the gated apply / reload actions.
 */
'use strict';

import { $, $$, el, clear, contrastText } from "../util/dom.js";
import { getStatus } from "../models/statuses.js";

let wired = false;
let notesTimer = null;

export function renderDetail(app) {
    const file = app.getCurrentFile();
    const emptyEl = $("#detail-empty");
    const bodyEl = $("#detail-body");

    if (!file) {
        emptyEl.hidden = false;
        bodyEl.hidden = true;
        return;
    }
    emptyEl.hidden = true;
    bodyEl.hidden = false;

    // Name + position
    const nameInput = $("#detail-name");
    if (document.activeElement !== nameInput) nameInput.value = file.name;

    const visible = app.getVisibleFiles();
    const pos = visible.findIndex((f) => f.id === file.id);
    $("#pos-indicator").textContent =
        pos >= 0 ? `${pos + 1} / ${visible.length}` : `— / ${visible.length}`;

    // Store select (containers)
    renderStoreSelect(app);

    // Info grid (no cookie values)
    const grid = $("#info-grid");
    clear(grid);
    const row = (dt, dd) => { grid.appendChild(el("dt", { text: dt })); grid.appendChild(el("dd", { text: dd })); };
    row("Format", file.format);
    row("Cookies", String(file.cookieCount));
    row("Session cookies", String(file.sessionCount));
    row("Expired", String(file.expiredCount));
    row("Domains", file.domains.length ? file.domains.join(", ") : "—");
    row("Imported", new Date(file.createdAt).toLocaleString());
    if (file.malformed && file.parseError) row("Parse error", file.parseError);

    // Apply preview note
    renderApplyNote(app, file);

    // Status buttons
    const btns = $("#status-buttons");
    clear(btns);
    const keyByStatus = reverseShortcutMap(app.state.prefs.shortcutMap);
    for (const s of app.state.statuses) {
        const active = s.id === file.status;
        const chip = el("button", {
            class: "status-chip" + (active ? " is-active" : ""),
            style: active ? `background:${s.color};color:${contrastText(s.color)}` : "",
            onclick: () => app.setStatus(file.id, s.id),
        }, [
            el("span", { class: "stat-dot", style: `background:${s.color}` }),
            s.label,
            keyByStatus[s.id] ? el("span", { class: "key", text: keyByStatus[s.id] }) : null,
        ]);
        btns.appendChild(chip);
    }

    // Notes
    const notes = $("#notes-editor");
    if (document.activeElement !== notes) notes.value = file.notes || "";
}

function renderStoreSelect(app) {
    const sel = $("#store-select");
    const want = app.state.prefs.defaultStoreId || "auto";
    // Rebuild only if option set changed.
    const signature = "auto|" + app.state.stores.map((s) => s.cookieStoreId).join("|");
    if (sel.dataset.sig !== signature) {
        clear(sel);
        sel.appendChild(el("option", { value: "auto", text: "Auto (from file / default)" }));
        for (const store of app.state.stores) {
            sel.appendChild(el("option", { value: store.cookieStoreId, text: store.name }));
        }
        sel.dataset.sig = signature;
    }
    sel.value = want;
}

function renderApplyNote(app, file) {
    const note = $("#apply-note");
    const check = app.previewApply(file);
    if (file.cookieCount === 0) {
        note.className = "apply-note muted tiny";
        note.textContent = "No cookies to apply.";
    } else if (check.blockedCount === 0) {
        note.className = "apply-note ok tiny";
        note.textContent = `All ${check.allowedCount} cookie domain(s) are on the authorized allowlist.`;
    } else {
        note.className = "apply-note warn tiny";
        note.textContent = `${check.blockedCount} cookie(s) target off-list domain(s): ${check.offending.join(", ")}. Apply will be blocked unless you override.`;
    }
}

function reverseShortcutMap(map = {}) {
    const out = {};
    for (const [key, statusId] of Object.entries(map)) out[statusId] = key;
    return out;
}

export function wireDetail(app) {
    if (wired) return;
    wired = true;

    $("#detail-name").addEventListener("change", (e) => {
        const file = app.getCurrentFile();
        if (file) app.renameFile(file.id, e.target.value.trim() || file.name);
    });

    $("#nav-controls").addEventListener("click", (e) => {
        const btn = e.target.closest("[data-nav]");
        if (!btn) return;
        app.nav(btn.dataset.nav);
    });

    $("#store-select").addEventListener("change", (e) => {
        app.setPref("defaultStoreId", e.target.value);
    });

    $("#apply-btn").addEventListener("click", () => app.applyCurrent());
    $("#reload-btn").addEventListener("click", () => app.reloadTest());

    const notes = $("#notes-editor");
    notes.addEventListener("input", (e) => {
        const file = app.getCurrentFile();
        if (!file) return;
        const saved = $("#notes-saved");
        saved.textContent = "Saving…";
        clearTimeout(notesTimer);
        notesTimer = setTimeout(() => {
            app.setNotes(file.id, e.target.value).then(() => {
                saved.textContent = "Saved";
                setTimeout(() => { if (saved.textContent === "Saved") saved.textContent = ""; }, 1500);
            });
        }, 400);
    });

    $("#remove-file-btn").addEventListener("click", () => {
        const file = app.getCurrentFile();
        if (file) app.removeFile(file.id);
    });
}
