/*
 *  Cookie File Manager Dashboard - settings view (GPLv3)
 *  Authorized-domain allowlist, status manager, number-key shortcut mapping,
 *  and library reset.
 */
'use strict';

import { $, el, clear } from "../util/dom.js";

let wired = false;

export function renderSettings(app) {
    // Allowlist
    const allow = $("#allowlist-editor");
    if (document.activeElement !== allow) allow.value = (app.state.prefs.allowlist || []).join("\n");
    $("#override-default").checked = !!app.state.prefs.allowOverride;

    renderStatusManager(app);
    renderShortcutMap(app);
}

function renderStatusManager(app) {
    const host = $("#status-manager");
    clear(host);
    for (const s of app.state.statuses) {
        const colorInput = el("input", {
            type: "color", value: s.color,
            onchange: (e) => app.recolorStatus(s.id, e.target.value),
        });
        const children = [colorInput];

        if (s.builtin) {
            children.push(el("span", { class: "nm", text: s.label + " (built-in)" }));
        } else {
            const label = el("input", {
                type: "text", value: s.label, class: "search",
                onchange: (e) => app.renameStatus(s.id, e.target.value.trim() || s.label),
            });
            children.push(label);
            children.push(el("button", {
                class: "btn btn-danger-ghost", text: "Delete",
                onclick: () => app.deleteStatus(s.id),
            }));
        }
        host.appendChild(el("div", { class: "status-row" }, children));
    }
}

function renderShortcutMap(app) {
    const host = $("#shortcut-map");
    clear(host);
    const map = app.state.prefs.shortcutMap || {};
    for (let n = 1; n <= 9; n++) {
        const key = String(n);
        const sel = el("select", { class: "select",
            onchange: (e) => app.setShortcut(key, e.target.value),
        }, [el("option", { value: "", text: "— none —" })].concat(
            app.state.statuses.map((s) =>
                el("option", { value: s.id, text: s.label, selected: map[key] === s.id })
            )
        ));
        host.appendChild(el("label", {}, [el("kbd", { text: key }), sel]));
    }
}

export function wireSettings(app) {
    if (wired) return;
    wired = true;

    $("#save-allowlist-btn").addEventListener("click", () => {
        const list = $("#allowlist-editor").value
            .split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        const override = $("#override-default").checked;
        app.setAllowlist(list, override).then(() => {
            const saved = $("#allowlist-saved");
            saved.textContent = `Saved ${list.length} domain(s).`;
            setTimeout(() => (saved.textContent = ""), 2000);
        });
    });

    $("#add-status-btn").addEventListener("click", () => {
        const label = $("#new-status-label").value.trim();
        const color = $("#new-status-color").value;
        if (!label) return;
        app.addStatus(label, color);
        $("#new-status-label").value = "";
    });

    $("#clear-library-btn").addEventListener("click", () => app.clearLibrary());
}
