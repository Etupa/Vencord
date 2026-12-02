/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { copyToClipboard } from "@utils/clipboard";
import { showToast } from "@webpack/common";
import { strToU8, zipSync } from "fflate";

import { JsonFileResult } from "./types";

/**
 * Formats byte size into human-readable B, KB, or MB.
 */
export function formatFileSize(bytes: number): string {
    if (!bytes || bytes <= 0) return "0 B";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Returns a human-friendly relative and formatted date string.
 */
export function formatTimestamp(ts: number): { relative: string; full: string; } {
    const date = new Date(ts);
    const now = Date.now();
    const diffSec = Math.max(0, (now - ts) / 1000);

    let relative = "";
    if (diffSec < 60) relative = "just now";
    else if (diffSec < 3600) relative = `${Math.floor(diffSec / 60)}m ago`;
    else if (diffSec < 86400) relative = `${Math.floor(diffSec / 3600)}h ago`;
    else if (diffSec < 604800) relative = `${Math.floor(diffSec / 86400)}d ago`;
    else relative = date.toLocaleDateString();

    const full = `${date.toLocaleDateString()} ${date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    return { relative, full };
}

/**
 * Downloads a single JSON file directly to user's disk.
 */
export function downloadJsonFile(filename: string, content: string | Blob) {
    try {
        const blob = typeof content === "string"
            ? new Blob([content], { type: "application/json" })
            : content;

        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename.endsWith(".json") ? filename : `${filename}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 2000);

        showToast({ text: `Saved ${filename}`, variant: "success" });
    } catch (e) {
        console.error("[JsonFinder] Download failed", e);
        showToast({ text: "Could not save file", variant: "critical" });
    }
}

/**
 * Fetches the raw text content of a JSON file from its URL.
 */
export async function fetchJsonText(url: string): Promise<string> {
    const res = await fetch(url);
    if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    }
    return res.text();
}

/**
 * Copies text to clipboard and displays a Discord toast.
 */
export async function copyToClipboardWithToast(text: string, label = "Copied to clipboard!") {
    try {
        await copyToClipboard(text);
        showToast({ text: label, variant: "success" });
    } catch (e) {
        console.error("[JsonFinder] Copy failed", e);
        showToast({ text: "Failed to copy to clipboard", variant: "critical" });
    }
}

/**
 * Downloads all found JSON files bundled in a single .zip archive using fflate.
 */
export async function downloadAllAsZip(
    files: JsonFileResult[],
    timeRangeLabel: string,
    onProgress?: (done: number, total: number, currentName: string) => void
): Promise<void> {
    if (files.length === 0) {
        showToast({ text: "No files to download", variant: "critical" });
        return;
    }

    showToast({ text: `Packaging ${files.length} JSON files into ZIP...`, variant: "default" });

    const zipEntries: Record<string, Uint8Array> = {};
    const usedNames = new Map<string, number>();

    let completed = 0;
    const total = files.length;

    for (const file of files) {
        if (onProgress) {
            onProgress(completed, total, file.filename);
        }

        try {
            const raw = await fetchJsonText(file.url);

            // Clean & deduplicate filenames
            let baseName = file.filename.replace(/[/\\?%*:|"<>]/g, "_");
            if (!baseName.toLowerCase().endsWith(".json")) baseName += ".json";

            const count = usedNames.get(baseName) ?? 0;
            usedNames.set(baseName, count + 1);

            const finalName = count === 0
                ? baseName
                : baseName.replace(/\.json$/i, `_${count}.json`);

            zipEntries[finalName] = strToU8(raw);
        } catch (err) {
            console.warn(`[JsonFinder] Skipping ${file.filename} due to download error`, err);
        }

        completed++;
        if (onProgress) {
            onProgress(completed, total, file.filename);
        }
    }

    const packagedCount = Object.keys(zipEntries).length;
    if (packagedCount === 0) {
        showToast({ text: "Failed to download any files for the ZIP archive", variant: "critical" });
        return;
    }

    try {
        const zipped = zipSync(zipEntries, { level: 6 });
        const blob = new Blob([zipped], { type: "application/zip" });
        const stamp = new Date().toISOString().slice(0, 10);
        const zipFilename = `discord-json-${timeRangeLabel.toLowerCase().replace(/\s+/g, "_")}-${stamp}.zip`;

        downloadJsonFile(zipFilename, blob);
        showToast({ text: `Downloaded ${packagedCount} files in ${zipFilename}!`, variant: "success" });
    } catch (err) {
        console.error("[JsonFinder] Failed to generate zip", err);
        showToast({ text: "Failed to create ZIP file", variant: "critical" });
    }
}
