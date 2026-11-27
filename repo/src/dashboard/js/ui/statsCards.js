/*
 *  Cookie File Manager Dashboard - stats cards + progress (GPLv3)
 */
'use strict';

import { $, el, clear } from "../util/dom.js";

export function renderStats(app) {
    const stats = app.getStats();

    // Progress bar
    $("#progress-pct").textContent = stats.progress + "%";
    $("#progress-bar").style.width = stats.progress + "%";

    const grid = $("#stats-grid");
    clear(grid);

    const card = (value, label, color) =>
        el("div", { class: "stat-card" }, [
            el("div", { class: "stat-value", text: String(value) }),
            el("div", { class: "stat-label" }, [
                color ? el("span", { class: "stat-dot", style: `background:${color}` }) : null,
                label,
            ]),
        ]);

    grid.appendChild(card(stats.total, "Total files"));
    grid.appendChild(card(stats.reviewed, "Reviewed"));

    // One card per status (covers Pending, Working, Invalid, Empty, custom, …)
    for (const s of app.state.statuses) {
        grid.appendChild(card(stats.byStatus[s.id] || 0, s.label, s.color));
    }
}
