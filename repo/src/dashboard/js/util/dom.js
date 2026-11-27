/*
 *  Cookie File Manager Dashboard - tiny DOM helpers (GPLv3)
 *  No framework; just small conveniences used across UI modules.
 */
'use strict';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** Create an element with props/attrs and children. */
export function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k === "html") node.innerHTML = v;
        else if (k === "dataset") Object.assign(node.dataset, v);
        else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
        else if (v === true) node.setAttribute(k, "");
        else if (v !== false && v != null) node.setAttribute(k, v);
    }
    for (const c of [].concat(children)) {
        if (c == null) continue;
        node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return node;
}

export function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
}

/** Pick readable black/white text for a background color. */
export function contrastText(hex) {
    const h = hex.replace("#", "");
    if (h.length < 6) return "#fff";
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.6 ? "#111" : "#fff";
}

let toastHost;
export function toast(message, kind = "") {
    toastHost = toastHost || document.getElementById("toast-host");
    const node = el("div", { class: "toast " + kind, text: message });
    toastHost.appendChild(node);
    setTimeout(() => {
        node.style.opacity = "0";
        node.style.transition = "opacity .3s";
        setTimeout(() => node.remove(), 300);
    }, 3200);
}

/**
 * Minimal modal. `buttons` is [{label, kind, value}]. Resolves with the chosen
 * value, or null if dismissed. Optional `input` renders a text/number field.
 */
export function modal({ title, body, buttons, input }) {
    return new Promise((resolve) => {
        const host = document.getElementById("modal-host");
        clear(host);
        host.hidden = false;

        let inputEl = null;
        const children = [el("h3", { text: title })];
        if (body) children.push(typeof body === "string" ? el("p", { html: body }) : body);
        if (input) {
            inputEl = el("input", {
                type: input.type || "text",
                value: input.value != null ? input.value : "",
                placeholder: input.placeholder || "",
            });
            children.push(inputEl);
        }

        const close = (val) => { host.hidden = true; clear(host); document.removeEventListener("keydown", onKey, true); resolve(val); };
        const onKey = (e) => {
            if (e.key === "Escape") { e.stopPropagation(); close(null); }
            if (e.key === "Enter" && input) { e.stopPropagation(); close(inputEl ? inputEl.value : true); }
        };
        document.addEventListener("keydown", onKey, true);

        const actions = el("div", { class: "modal-actions" },
            buttons.map((b) =>
                el("button", {
                    class: "btn " + (b.kind || ""),
                    text: b.label,
                    onclick: () => close(b.value !== undefined ? b.value : (inputEl ? inputEl.value : true)),
                })
            )
        );
        children.push(actions);

        const dialog = el("div", { class: "modal" }, children);
        host.appendChild(dialog);
        host.onclick = (e) => { if (e.target === host) close(null); };
        if (inputEl) inputEl.focus();
    });
}
