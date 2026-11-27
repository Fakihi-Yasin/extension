/*
 *  Cookie File Manager Dashboard
 *  Based on Cookie Quick Manager by Ysard
 *  Copyright (C) 2017-2019 Ysard
 *
 *  This program is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU General Public License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.
 *
 *  This program is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU General Public License for more details.
 *
 *  You should have received a copy of the GNU General Public License
 *  along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 *  Home: https://github.com/ysard/cookie-quick-manager
 */
'use strict';

const DASHBOARD_URL = browser.runtime.getURL("dashboard/dashboard.html");

function openDashboard() {
    // Focus an already-open dashboard tab if there is one, otherwise create it.
    browser.tabs.query({}).then((tabs) => {
        const existing = tabs.find((t) => t.url === DASHBOARD_URL);
        if (existing) {
            browser.tabs.update(existing.id, { active: true });
            if (existing.windowId !== undefined)
                browser.windows.update(existing.windowId, { focused: true });
        } else {
            browser.tabs.create({ url: DASHBOARD_URL });
        }
    }).catch((err) => console.error("openDashboard:", err));
}

browser.browserAction.onClicked.addListener(openDashboard);
