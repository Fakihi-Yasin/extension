/*
 *  Cookie File Manager Dashboard - searchable file table (GPLv3)
 */
'use strict';

import { $, el, clear, contrastText } from "../util/dom.js";
import { getStatus } from "../models/statuses.js";

let wired = false;

export function renderTable(app) {
    const tbody = $("#file-tbody");
    const emptyState = $("#empty-state");
    const visible = app.getVisibleFiles();
    clear(tbody);

    emptyState.hidden = app.state.files.length !== 0;

    visible.forEach((f, idx) => {
        const status = getStatus(app.state.statuses, f.status);
        const badge = el("span", {
            class: "badge",
            style: `background:${status.color};color:${contrastText(status.color)}`,
            text: status.label,
        });

        const domainText = f.domains.length === 0 ? "—"
            : f.domains.length <= 2 ? f.domains.join(", ")
            : `${f.domains[0]} +${f.domains.length - 1}`;

        const row = el("tr", {
            class: f.id === app.state.selectedId ? "is-selected" : "",
            dataset: { id: f.id },
            onclick: () => app.selectById(f.id),
        }, [
            el("td", { text: String(f.order + 1) }),
            el("td", { class: "name-cell", title: f.name, text: f.name }),
            el("td", [el("span", { class: "fmt-tag", text: f.format })]),
            el("td", { text: String(f.cookieCount) }),
            el("td", { title: f.domains.join(", "), text: domainText }),
            el("td", [badge]),
        ]);
        tbody.appendChild(row);
    });

    $("#file-count").textContent =
        `${visible.length} of ${app.state.files.length} file${app.state.files.length === 1 ? "" : "s"}`;
}

export function wireTableControls(app) {
    if (wired) return;
    wired = true;

    $("#search-input").addEventListener("input", (e) => {
        app.setView({ search: e.target.value });
    });
    $("#status-filter").addEventListener("change", (e) => {
        app.setView({ statusFilter: e.target.value });
    });
    $("#sort-select").addEventListener("change", (e) => {
        const [sortKey, dir] = e.target.value.split(":");
        app.setView({ sortKey, sortDir: parseInt(dir, 10) });
    });
}

/** Rebuild the status-filter dropdown (statuses can change). */
export function renderStatusFilter(app) {
    const sel = $("#status-filter");
    const current = app.state.view.statusFilter;
    clear(sel);
    sel.appendChild(el("option", { value: "all", text: "All statuses" }));
    for (const s of app.state.statuses) {
        sel.appendChild(el("option", { value: s.id, text: s.label }));
    }
    sel.value = current;
}
