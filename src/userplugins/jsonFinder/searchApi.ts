/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChannelStore, GuildStore, RestAPI, SnowflakeUtils } from "@webpack/common";

import { JsonFileResult, SearchOptions, SearchProgress, TimeRangeKey, TimeRangePreset } from "./types";

const DISCORD_EPOCH = 1420070400000n;

/**
 * Converts a millisecond timestamp to a Discord Snowflake ID.
 */
export function timestampToSnowflake(timestamp: number): string {
    if (SnowflakeUtils?.fromTimestamp) {
        try {
            return SnowflakeUtils.fromTimestamp(timestamp);
        } catch {
            // fallback to pure BigInt logic below
        }
    }
    const ms = BigInt(Math.max(0, timestamp));
    return ((ms - DISCORD_EPOCH) << 22n).toString();
}

const DAY_MS = 86_400_000;

export const TIME_RANGE_PRESETS: Record<TimeRangeKey, TimeRangePreset> = {
    "24h": {
        key: "24h",
        label: "Today (24h)",
        description: "Past 24 hours",
        getBounds: () => {
            const start = Date.now() - DAY_MS;
            return {
                minId: timestampToSnowflake(start),
                startTimestamp: start
            };
        }
    },
    "week": {
        key: "week",
        label: "This Week",
        description: "Past 7 days",
        getBounds: () => {
            const start = Date.now() - 7 * DAY_MS;
            return {
                minId: timestampToSnowflake(start),
                startTimestamp: start
            };
        }
    },
    "month": {
        key: "month",
        label: "This Month",
        description: "Past 30 days",
        getBounds: () => {
            const start = Date.now() - 30 * DAY_MS;
            return {
                minId: timestampToSnowflake(start),
                startTimestamp: start
            };
        }
    },
    "3months": {
        key: "3months",
        label: "3 Months",
        description: "Past 90 days",
        getBounds: () => {
            const start = Date.now() - 90 * DAY_MS;
            return {
                minId: timestampToSnowflake(start),
                startTimestamp: start
            };
        }
    },
    "6months": {
        key: "6months",
        label: "6 Months",
        description: "Past 180 days",
        getBounds: () => {
            const start = Date.now() - 180 * DAY_MS;
            return {
                minId: timestampToSnowflake(start),
                startTimestamp: start
            };
        }
    },
    "year": {
        key: "year",
        label: "1 Year",
        description: "Past 365 days",
        getBounds: () => {
            const start = Date.now() - 365 * DAY_MS;
            return {
                minId: timestampToSnowflake(start),
                startTimestamp: start
            };
        }
    },
    "all": {
        key: "all",
        label: "All Time",
        description: "No date restriction",
        getBounds: () => ({})
    },
    "custom": {
        key: "custom",
        label: "Custom",
        description: "Specific date range",
        getBounds: (customStart, customEnd) => {
            const bounds: { minId?: string; maxId?: string; startTimestamp?: number; endTimestamp?: number; } = {};
            if (customStart) {
                const s = new Date(customStart + "T00:00:00").getTime();
                if (!isNaN(s)) {
                    bounds.minId = timestampToSnowflake(s);
                    bounds.startTimestamp = s;
                }
            }
            if (customEnd) {
                const e = new Date(customEnd + "T23:59:59").getTime();
                if (!isNaN(e)) {
                    bounds.maxId = timestampToSnowflake(e);
                    bounds.endTimestamp = e;
                }
            }
            return bounds;
        }
    }
};

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

export interface SearchController {
    cancel: () => void;
    isCancelled: () => boolean;
}

export function createSearchController(): SearchController {
    let cancelled = false;
    return {
        cancel: () => { cancelled = true; },
        isCancelled: () => cancelled
    };
}

/**
 * Searches Discord messages in a guild or channel and extracts all .json files.
 */
export async function searchDiscordForJsonFiles(
    options: SearchOptions,
    controller: SearchController,
    onProgress: (progress: SearchProgress, newResults: JsonFileResult[]) => void
): Promise<JsonFileResult[]> {
    const { scope, guildId, channelId, timeRange, customStartDate, customEndDate, query, maxPages = 20 } = options;

    const boundsCalculator = TIME_RANGE_PRESETS[timeRange] ?? TIME_RANGE_PRESETS.month;
    const { minId, maxId } = boundsCalculator.getBounds(customStartDate, customEndDate);

    const isGuildSearch = scope === "guild" && !!guildId;
    const endpoint = isGuildSearch
        ? `/guilds/${guildId}/messages/search`
        : `/channels/${channelId}/messages/search`;

    const allResults: JsonFileResult[] = [];
    const seenIds = new Set<string>();

    let offset = 0;
    let page = 0;
    let totalResults = -1;

    const progress: SearchProgress = {
        status: "searching",
        page: 0,
        totalPages: 1,
        totalApiHits: 0,
        jsonFilesFound: 0,
        message: "Initiating search..."
    };

    while (!controller.isCancelled() && (totalResults === -1 || offset < totalResults) && page < maxPages) {
        page++;
        progress.page = page;
        progress.message = `Searching page ${page}...`;
        onProgress({ ...progress }, []);

        const queryParams: Record<string, any> = {
            has: "file",
            offset
        };

        if (minId) queryParams.min_id = minId;
        if (maxId) queryParams.max_id = maxId;

        // If user typed a search term or filename filter
        const trimmedQuery = query?.trim();
        if (trimmedQuery) {
            queryParams.content = trimmedQuery;
        }

        // If searching a specific channel in a guild
        if (isGuildSearch && channelId) {
            queryParams.channel_id = channelId;
        }

        let resData: any = null;
        let retries = 0;
        const maxRetries = 5;

        while (!controller.isCancelled() && retries < maxRetries) {
            try {
                const response = await RestAPI.get({
                    url: endpoint,
                    query: queryParams
                });

                if (response.status === 202) {
                    // Discord search indexing in progress
                    const retrySeconds = response.body?.retry_after ?? 2.5;
                    progress.status = "indexing";
                    progress.retryAfter = retrySeconds;
                    progress.message = `Discord is indexing results, retrying in ${Math.ceil(retrySeconds)}s...`;
                    onProgress({ ...progress }, []);
                    await sleep(Math.ceil(retrySeconds * 1000));
                    retries++;
                    continue;
                }

                resData = response.body;
                break;
            } catch (err: any) {
                if (controller.isCancelled()) break;

                const status = err?.status || err?.statusCode;
                if (status === 202) {
                    const retrySeconds = err?.body?.retry_after ?? 2.5;
                    progress.status = "indexing";
                    progress.retryAfter = retrySeconds;
                    progress.message = `Discord is indexing results, retrying in ${Math.ceil(retrySeconds)}s...`;
                    onProgress({ ...progress }, []);
                    await sleep(Math.ceil(retrySeconds * 1000));
                    retries++;
                    continue;
                } else if (status === 429) {
                    const retrySeconds = err?.body?.retry_after ?? 3;
                    progress.status = "rate_limited";
                    progress.retryAfter = retrySeconds;
                    progress.message = `Rate limited by Discord, waiting ${Math.ceil(retrySeconds)}s...`;
                    onProgress({ ...progress }, []);
                    await sleep(Math.ceil(retrySeconds * 1000));
                    retries++;
                    continue;
                } else {
                    console.error("[JsonFinder] Search request failed", err);
                    progress.status = "error";
                    progress.message = `Search error: ${err?.message || "Failed to fetch messages"}`;
                    onProgress({ ...progress }, []);
                    return allResults;
                }
            }
        }

        if (controller.isCancelled()) {
            progress.status = "cancelled";
            progress.message = "Search cancelled by user.";
            onProgress({ ...progress }, []);
            return allResults;
        }

        if (!resData || !Array.isArray(resData.messages)) {
            break;
        }

        if (totalResults === -1) {
            totalResults = resData.total_results ?? 0;
            progress.totalApiHits = totalResults;
            progress.totalPages = Math.max(1, Math.min(maxPages, Math.ceil(totalResults / 25)));
        }

        const messageGroups: any[][] = resData.messages;
        if (messageGroups.length === 0) {
            break;
        }

        const pageNewResults: JsonFileResult[] = [];

        for (const group of messageGroups) {
            if (!Array.isArray(group) || group.length === 0) continue;
            // In Discord search response, the hit message has hit === true
            const hitMsg = group.find(m => m.hit) || group[0];
            if (!hitMsg) continue;

            const cId = hitMsg.channel_id;
            const channel = ChannelStore.getChannel(cId);
            const channelName = channel?.name ? `#${channel.name}` : `channel-${cId}`;
            const gId = hitMsg.guild_id || guildId;
            const guild = gId ? GuildStore.getGuild(gId) : undefined;
            const guildName = guild?.name;

            const authorInfo = {
                id: hitMsg.author?.id || "0",
                username: hitMsg.author?.username || "Unknown",
                avatar: hitMsg.author?.avatar,
                discriminator: hitMsg.author?.discriminator,
                globalName: hitMsg.author?.global_name
            };

            const timestamp = hitMsg.timestamp ? new Date(hitMsg.timestamp).getTime() : Date.now();
            const messageContent = hitMsg.content || "";

            // 1. Check attachments for .json
            if (Array.isArray(hitMsg.attachments)) {
                for (const att of hitMsg.attachments) {
                    const fname = att.filename || "";
                    const isJson = fname.toLowerCase().endsWith(".json")
                        || att.content_type?.toLowerCase().includes("json");

                    if (isJson) {
                        const uniqueId = `${hitMsg.id}_${att.id}`;
                        if (!seenIds.has(uniqueId)) {
                            seenIds.add(uniqueId);
                            const item: JsonFileResult = {
                                id: uniqueId,
                                messageId: hitMsg.id,
                                channelId: cId,
                                channelName,
                                guildId: gId,
                                guildName,
                                author: authorInfo,
                                timestamp,
                                messageContent,
                                filename: fname || "file.json",
                                size: att.size || 0,
                                url: att.url,
                                proxyUrl: att.proxy_url
                            };
                            pageNewResults.push(item);
                            allResults.push(item);
                        }
                    }
                }
            }

            // 2. Check for direct .json links in message text (e.g. pastebin / github / raw CDN)
            if (messageContent) {
                const urlMatches = messageContent.match(/https?:\/\/[^\s<>"']+\.json(?:\?[^\s<>"']*)?/gi);
                if (urlMatches) {
                    for (let i = 0; i < urlMatches.length; i++) {
                        const linkUrl = urlMatches[i];
                        const linkFname = linkUrl.split("/").pop()?.split("?")[0] || "linked.json";
                        const uniqueId = `${hitMsg.id}_url_${i}`;
                        if (!seenIds.has(uniqueId)) {
                            seenIds.add(uniqueId);
                            const item: JsonFileResult = {
                                id: uniqueId,
                                messageId: hitMsg.id,
                                channelId: cId,
                                channelName,
                                guildId: gId,
                                guildName,
                                author: authorInfo,
                                timestamp,
                                messageContent,
                                filename: linkFname,
                                size: 0,
                                url: linkUrl,
                                isUrlMatch: true
                            };
                            pageNewResults.push(item);
                            allResults.push(item);
                        }
                    }
                }
            }
        }

        progress.jsonFilesFound = allResults.length;
        progress.status = "searching";
        progress.message = `Fetched page ${page} of ${progress.totalPages} (${allResults.length} .json files found so far)...`;
        onProgress({ ...progress }, pageNewResults);

        offset += 25;

        // Polite pause between pages to prevent triggering rate limits
        if (offset < totalResults && page < maxPages && !controller.isCancelled()) {
            await sleep(900);
        }
    }

    if (controller.isCancelled()) {
        progress.status = "cancelled";
        progress.message = `Search stopped. Found ${allResults.length} .json files.`;
    } else {
        progress.status = "completed";
        progress.message = `Search complete. Found ${allResults.length} .json files across ${page} page(s).`;
    }

    onProgress({ ...progress }, []);
    return allResults;
}

