/*
 *  Cookie File Manager Dashboard - keyboard shortcuts (GPLv3)
 *  Shortcuts are ignored while typing in a text field (except Ctrl/Cmd+F).
 */
'use strict';

import { $ } from "../util/dom.js";

function isTyping() {
    const a = document.activeElement;
    if (!a) return false;
    const tag = a.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || a.isContentEditable;
}

export function initShortcuts(app) {
    document.addEventListener("keydown", (e) => {
        // A modal is open: let it handle its own keys.
        if (!$("#modal-host").hidden) return;

        // Ctrl/Cmd+F -> focus search (works even while typing elsewhere).
        if ((e.ctrlKey || e.metaKey) && (e.key === "f" || e.key === "F")) {
            e.preventDefault();
            app.showView("dashboard");
            const s = $("#search-input");
            s.focus();
            s.select();
            return;
        }

        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (isTyping()) return;
        // Only act on the dashboard view.
        if (app.state.currentView !== "dashboard") return;

        switch (e.key) {
            case "ArrowLeft": e.preventDefault(); app.nav("prev"); break;
            case "ArrowRight": e.preventDefault(); app.nav("next"); break;
            case "Home": e.preventDefault(); app.nav("first"); break;
            case "End": e.preventDefault(); app.nav("last"); break;
            case "g": case "G": e.preventDefault(); app.nav("goto"); break;
            case "s": case "S": e.preventDefault(); app.nav("skip"); break;
            default:
                if (/^[1-9]$/.test(e.key)) {
                    const statusId = (app.state.prefs.shortcutMap || {})[e.key];
                    const file = app.getCurrentFile();
                    if (statusId && file) {
                        e.preventDefault();
                        app.setStatus(file.id, statusId);
                    }
                }
        }
    });
}
