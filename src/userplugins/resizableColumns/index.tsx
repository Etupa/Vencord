/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { definePluginSettings } from "@api/Settings";
import definePlugin, { OptionType } from "@utils/types";

export const settings = definePluginSettings({
    searchResize: {
        type: OptionType.BOOLEAN,
        description: "Enable draggable width resizing for the Search column (like when opening a Post)",
        default: true
    },
    searchWidth: {
        type: OptionType.NUMBER,
        description: "Default / saved width for the Search column (in pixels)",
        default: 418
    },
    searchMinWidth: {
        type: OptionType.NUMBER,
        description: "Minimum width for the Search column (in pixels)",
        default: 280
    },
    searchMaxWidth: {
        type: OptionType.NUMBER,
        description: "Maximum width for the Search column (in pixels)",
        default: 1200
    },
    unlockSidebarMin: {
        type: OptionType.BOOLEAN,
        description: "Unlock minimum width limit (264px) for Friends list and Channel list",
        default: true,
        restartNeeded: true
    },
    sidebarMinWidth: {
        type: OptionType.NUMBER,
        description: "Minimum width allowed when resizing Friends list and Channel list (default: 0)",
        default: 0,
        restartNeeded: true
    },
    sidebarMaxWidth: {
        type: OptionType.NUMBER,
        description: "Maximum width allowed when resizing Friends list and Channel list (default: 600)",
        default: 600,
        restartNeeded: true
    }
});

let searchObserver: MutationObserver | null = null;
let activeCleanups: Array<() => void> = [];

function updateSearchWidthVar(width: number) {
    document.documentElement.style.setProperty("--vc-search-width", `${width}px`);
}

function attachSearchResizeHandle(searchEl: HTMLElement) {
    if (searchEl.querySelector(".vc-search-resize-handle")) return;

    searchEl.style.position = "relative";
    const currentWidth = settings.store.searchWidth || 418;
    updateSearchWidthVar(currentWidth);

    const handle = document.createElement("div");
    handle.className = "vc-search-resize-handle";
    handle.setAttribute("role", "separator");
    handle.setAttribute("tabindex", "0");
    handle.setAttribute("aria-orientation", "vertical");
    handle.setAttribute("aria-label", "Resize Search Results");

    const onMouseDown = (e: MouseEvent) => {
        if (e.button !== 0 || !settings.store.searchResize) return;
        e.preventDefault();
        e.stopPropagation();

        const startX = e.clientX;
        const startWidth = searchEl.getBoundingClientRect().width;

        handle.classList.add("vc-resizing");
        document.body.classList.add("vc-search-resizing");

        let lastWidth = startWidth;

        const onMouseMove = (moveEvent: MouseEvent) => {
            moveEvent.preventDefault();
            // Since Search column is on the right, moving left increases width
            const deltaX = startX - moveEvent.clientX;
            const minWidth = settings.store.searchMinWidth || 280;
            const maxWidth = Math.min(settings.store.searchMaxWidth || 1200, window.innerWidth - 300);
            const newWidth = Math.round(Math.min(Math.max(startWidth + deltaX, minWidth), maxWidth));

            lastWidth = newWidth;
            updateSearchWidthVar(newWidth);
        };

        const onMouseUp = () => {
            window.removeEventListener("mousemove", onMouseMove);
            window.removeEventListener("mouseup", onMouseUp);

            handle.classList.remove("vc-resizing");
            document.body.classList.remove("vc-search-resizing");

            settings.store.searchWidth = lastWidth;
        };

        window.addEventListener("mousemove", onMouseMove);
        window.addEventListener("mouseup", onMouseUp);
    };

    const onDblClick = (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const defaultWidth = 418;
        updateSearchWidthVar(defaultWidth);
        settings.store.searchWidth = defaultWidth;
    };

    handle.addEventListener("mousedown", onMouseDown);
    handle.addEventListener("dblclick", onDblClick);

    searchEl.prepend(handle);

    activeCleanups.push(() => {
        handle.removeEventListener("mousedown", onMouseDown);
        handle.removeEventListener("dblclick", onDblClick);
        handle.remove();
    });
}

function scanForSearchColumn() {
    const searchElements = document.querySelectorAll<HTMLElement>('[class*="searchResultsWrap_"], [class*="searchResultsWrap"]');
    for (const el of searchElements) {
        attachSearchResizeHandle(el);
    }
}

export default definePlugin({
    name: "ResizableColumns",
    description: "Adds a draggable width resize feature for the Search column (like when opening a Post), and unlocks the minimum resize limit for Friends list and Channel list.",
    authors: [{ name: "Fractal", id: 0n }],
    settings,
    enabledByDefault: true,

    getMinSidebarWidth() {
        return settings.store.unlockSidebarMin ? (settings.store.sidebarMinWidth ?? 0) : 264;
    },

    getMaxSidebarWidth() {
        return settings.store.sidebarMaxWidth ?? 600;
    },

    patches: [
        {
            find: ".CHANNEL_SIDEBAR_RESIZED,",
            replacement: [
                {
                    match: /minDimension:264/g,
                    replace: "minDimension:$self.getMinSidebarWidth()"
                },
                {
                    match: /"aria-valuemin":264/g,
                    replace: '"aria-valuemin":$self.getMinSidebarWidth()'
                },
                {
                    match: /(\i)<=264(?=\?document\.body\.classList\.add)/g,
                    replace: "$1<=$self.getMinSidebarWidth()"
                },
                {
                    match: /Math\.min\(Math\.max\((\i),264\),432\)/g,
                    replace: "Math.min(Math.max($1,$self.getMinSidebarWidth()),$self.getMaxSidebarWidth())"
                },
                {
                    match: /(case"Home":\i=)264;/g,
                    replace: "$1$self.getMinSidebarWidth();"
                },
                {
                    match: /maxDimension:432/g,
                    replace: "maxDimension:$self.getMaxSidebarWidth()"
                },
                {
                    match: /"aria-valuemax":432/g,
                    replace: '"aria-valuemax":$self.getMaxSidebarWidth()'
                },
                {
                    match: /(\i)>=432(?=\?document\.body\.classList\.add)/g,
                    replace: "$1>=$self.getMaxSidebarWidth()"
                },
                {
                    match: /(case"End":\i=)432;/g,
                    replace: "$1$self.getMaxSidebarWidth();"
                }
            ]
        }
    ],

    start() {
        updateSearchWidthVar(settings.store.searchWidth || 418);

        // Initial scan
        scanForSearchColumn();

        // Observe DOM for search results column appearance
        searchObserver = new MutationObserver(() => {
            scanForSearchColumn();
        });

        searchObserver.observe(document.body, {
            childList: true,
            subtree: true
        });
    },

    stop() {
        if (searchObserver) {
            searchObserver.disconnect();
            searchObserver = null;
        }

        for (const cleanup of activeCleanups) {
            cleanup();
        }
        activeCleanups = [];

        document.body.classList.remove("vc-search-resizing");
        document.documentElement.style.removeProperty("--vc-search-width");
    }
});
