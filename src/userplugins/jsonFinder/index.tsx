/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { ChatBarButton, ChatBarButtonFactory } from "@api/ChatButtons";
import { ApplicationCommandOptionType, findOption } from "@api/Commands";
import { findGroupChildrenByChildId } from "@api/ContextMenu";
import { definePluginSettings } from "@api/Settings";
import definePlugin, { OptionType } from "@utils/types";
import { Menu, React } from "@webpack/common";

import { openJsonSearchModal } from "./JsonSearchModal";
import { TimeRangeKey } from "./types";

export const settings = definePluginSettings({
    defaultTimeRange: {
        type: OptionType.SELECT,
        description: "Default search time range preset",
        options: [
            { label: "This Week (Past 7 days)", value: "week" },
            { label: "This Month (Past 30 days)", value: "month", default: true },
            { label: "Past 3 Months", value: "3months" },
            { label: "Past 6 Months", value: "6months" },
            { label: "Past 1 Year", value: "year" },
            { label: "Today (Past 24 hours)", value: "24h" },
            { label: "All Time", value: "all" }
        ]
    }
});

function JsonBracketIcon() {
    return (
        <svg viewBox="0 0 24 24" width={18} height={18} fill="currentColor">
            <path d="M5 3h2v2H5v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5h2v2H5c-1.1 0-2-.9-2-2v-4a2 2 0 0 0-2-2 2 2 0 0 0 2-2V5c0-1.1.9-2 2-2zm14 0c1.1 0 2 .9 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4c0 1.1-.9 2-2 2h-2v-2h2v-5a2 2 0 0 1 2-2 2 2 0 0 1-2-2V5h-2V3h2z" />
        </svg>
    );
}

const JsonChatBarButton: ChatBarButtonFactory = ({ isAnyChat, channel }) => {
    if (!isAnyChat) return null;

    return (
        <ChatBarButton
            tooltip="Search JSON Files in Server / Channel"
            onClick={() => openJsonSearchModal({
                initialGuildId: channel?.guild_id,
                initialChannelId: channel?.id,
                initialRange: settings.store.defaultTimeRange as TimeRangeKey
            })}
            buttonProps={{ "aria-haspopup": "dialog" }}
        >
            <JsonBracketIcon />
        </ChatBarButton>
    );
};

export default definePlugin({
    name: "JsonFinder",
    description: "Search and fetch .json files from Discord servers or channels within customizable time ranges (this week, this month, 3 months, etc.)",
    authors: [{ name: "Fractal", id: 0n }],
    settings,

    chatBarButton: {
        icon: JsonBracketIcon,
        render: JsonChatBarButton
    },

    toolboxActions: {
        "Search JSON Files": () => openJsonSearchModal({
            initialRange: settings.store.defaultTimeRange as TimeRangeKey
        })
    },

    contextMenus: {
        "guild-context": (children: any, { guild }: { guild: any; }) => {
            if (!guild?.id) return;
            const target = findGroupChildrenByChildId("devmode-copy-id", children) ?? children;
            if (Array.isArray(target)) {
                target.push(
                    <Menu.MenuItem
                        id="vjf-guild-search-json"
                        label="Search JSON Files"
                        action={() => openJsonSearchModal({
                            initialGuildId: guild.id,
                            initialRange: settings.store.defaultTimeRange as TimeRangeKey
                        })}
                    />
                );
            }
        },
        "guild-header-popout": (children: any, { guild }: { guild: any; }) => {
            if (!guild?.id) return;
            const target = findGroupChildrenByChildId("devmode-copy-id", children) ?? children;
            if (Array.isArray(target)) {
                target.push(
                    <Menu.MenuItem
                        id="vjf-guild-search-json-popout"
                        label="Search JSON Files"
                        action={() => openJsonSearchModal({
                            initialGuildId: guild.id,
                            initialRange: settings.store.defaultTimeRange as TimeRangeKey
                        })}
                    />
                );
            }
        },
        "channel-context": (children: any, { channel }: { channel: any; }) => {
            if (!channel?.id) return;
            const target = findGroupChildrenByChildId("devmode-copy-id", children) ?? children;
            if (Array.isArray(target)) {
                target.push(
                    <Menu.MenuItem
                        id="vjf-channel-search-json"
                        label="Search JSON Files in Channel"
                        action={() => openJsonSearchModal({
                            initialGuildId: channel.guild_id,
                            initialChannelId: channel.id,
                            initialRange: settings.store.defaultTimeRange as TimeRangeKey
                        })}
                    />
                );
            }
        }
    },

    commands: [
        {
            name: "searchjson",
            description: "Search for .json files in this server or channel inside a time range",
            options: [
                {
                    name: "range",
                    description: "Time range (week, month, 3months, 6months, year, 24h, all)",
                    type: ApplicationCommandOptionType.STRING,
                    required: false,
                    choices: [
                        { name: "This Week (Past 7 days)", label: "This Week (Past 7 days)", value: "week" },
                        { name: "This Month (Past 30 days)", label: "This Month (Past 30 days)", value: "month" },
                        { name: "Past 3 Months", label: "Past 3 Months", value: "3months" },
                        { name: "Past 6 Months", label: "Past 6 Months", value: "6months" },
                        { name: "Past 1 Year", label: "Past 1 Year", value: "year" },
                        { name: "Today (Past 24 hours)", label: "Today (Past 24 hours)", value: "24h" },
                        { name: "All Time", label: "All Time", value: "all" }
                    ]
                },
                {
                    name: "query",
                    description: "Optional keyword or filename filter (e.g. workflow, lora, config)",
                    type: ApplicationCommandOptionType.STRING,
                    required: false
                }
            ],
            execute(args, ctx) {
                const range = findOption(args, "range", settings.store.defaultTimeRange);
                const query = findOption(args, "query", "");

                openJsonSearchModal({
                    initialGuildId: ctx.channel?.guild_id,
                    initialChannelId: ctx.channel?.id,
                    initialRange: range as TimeRangeKey,
                    initialQuery: query
                });
            }
        }
    ]
});
