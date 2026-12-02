/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export type TimeRangeKey =
    | "24h"
    | "week"
    | "month"
    | "3months"
    | "6months"
    | "year"
    | "all"
    | "custom";

export interface TimeRangePreset {
    key: TimeRangeKey;
    label: string;
    description: string;
    getBounds: (customStart?: string, customEnd?: string) => {
        minId?: string;
        maxId?: string;
        startTimestamp?: number;
        endTimestamp?: number;
    };
}

export type SearchScope = "guild" | "channel";

export interface JsonFileResult {
    id: string; // unique ID: `${messageId}_${attachmentId}`
    messageId: string;
    channelId: string;
    channelName: string;
    guildId?: string;
    guildName?: string;
    author: {
        id: string;
        username: string;
        avatar?: string;
        discriminator?: string;
        globalName?: string;
    };
    timestamp: number; // in milliseconds
    messageContent: string;
    filename: string;
    size: number; // in bytes
    url: string;
    proxyUrl?: string;
    isUrlMatch?: boolean; // true if found via url in message body
}

export interface SearchProgress {
    status: "idle" | "searching" | "indexing" | "rate_limited" | "completed" | "cancelled" | "error";
    page: number;
    totalPages: number;
    totalApiHits: number;
    jsonFilesFound: number;
    message: string;
    retryAfter?: number;
}

export interface SearchOptions {
    scope: SearchScope;
    guildId?: string;
    channelId?: string;
    timeRange: TimeRangeKey;
    customStartDate?: string; // YYYY-MM-DD
    customEndDate?: string;   // YYYY-MM-DD
    query?: string;           // Optional text or filename filter (e.g. "workflow", "json")
    maxPages?: number;        // Safety cap (default 20 = up to 500 Discord search hits)
}

