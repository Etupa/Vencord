/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import ErrorBoundary from "@components/ErrorBoundary";
import { RenderModalProps } from "@vencord/discord-types";
import {
    ChannelStore,
    GuildChannelStore,
    GuildStore,
    Modal,
    NavigationRouter,
    openModal,
    React,
    SelectedChannelStore,
    SelectedGuildStore,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState
} from "@webpack/common";

import { copyToClipboardWithToast, downloadAllAsZip, downloadJsonFile, formatFileSize, formatTimestamp } from "./downloader";
import { openJsonPreviewModal } from "./JsonPreviewModal";
import { createSearchController, searchDiscordForJsonFiles, TIME_RANGE_PRESETS } from "./searchApi";
import { JsonFileResult, SearchOptions, SearchProgress, SearchScope, TimeRangeKey } from "./types";

interface JsonSearchModalProps {
    modalProps: RenderModalProps;
    initialGuildId?: string;
    initialChannelId?: string;
    initialRange?: TimeRangeKey;
    initialQuery?: string;
}

type SortOption = "newest" | "oldest" | "size_desc" | "size_asc" | "name";

export function JsonSearchModal({
    modalProps,
    initialGuildId,
    initialChannelId,
    initialRange = "month",
    initialQuery = ""
}: JsonSearchModalProps) {
    const currentSelectedGuild = SelectedGuildStore.getGuildId();
    const currentSelectedChannel = SelectedChannelStore.getChannelId();

    const activeGuildId = initialGuildId ?? (currentSelectedGuild !== "@me" ? currentSelectedGuild : undefined);
    const activeChannelId = initialChannelId ?? currentSelectedChannel;

    const guild = activeGuildId ? GuildStore.getGuild(activeGuildId) : undefined;
    const currentChannel = activeChannelId ? ChannelStore.getChannel(activeChannelId) : undefined;

    const [scope, setScope] = useState<SearchScope>(activeGuildId ? "guild" : "channel");
    const [selectedChannelId, setSelectedChannelId] = useState<string>(activeChannelId || "");
    const [timeRange, setTimeRange] = useState<TimeRangeKey>(initialRange);
    const [customStart, setCustomStart] = useState<string>("");
    const [customEnd, setCustomEnd] = useState<string>("");
    const [query, setQuery] = useState<string>(initialQuery);

    const [isSearching, setIsSearching] = useState<boolean>(false);
    const [results, setResults] = useState<JsonFileResult[]>([]);
    const [progress, setProgress] = useState<SearchProgress | null>(null);

    const [filterQuery, setFilterQuery] = useState<string>("");
    const [sortBy, setSortBy] = useState<SortOption>("newest");
    const [zipProgress, setZipProgress] = useState<{ done: number; total: number; name: string; } | null>(null);

    const activeControllerRef = useRef<ReturnType<typeof createSearchController> | null>(null);

    // List available text channels in current guild for the channel filter dropdown
    const guildChannels = useMemo(() => {
        if (!activeGuildId) return [];
        try {
            const raw = GuildChannelStore.getChannels(activeGuildId);
            const list: Array<{ id: string; name: string; }> = [];
            if (raw && Array.isArray(raw.SELECTABLE)) {
                for (const item of raw.SELECTABLE) {
                    if (item.channel && (item.channel.type === 0 || item.channel.type === 5)) {
                        list.push({ id: item.channel.id, name: `#${item.channel.name}` });
                    }
                }
            }
            return list;
        } catch {
            return [];
        }
    }, [activeGuildId]);

    const handleStop = useCallback(() => {
        if (activeControllerRef.current) {
            activeControllerRef.current.cancel();
        }
    }, []);

    const handleSearch = useCallback(async () => {
        if (isSearching) return;

        handleStop();
        const controller = createSearchController();
        activeControllerRef.current = controller;

        setIsSearching(true);
        setResults([]);
        setProgress({
            status: "searching",
            page: 0,
            totalPages: 1,
            totalApiHits: 0,
            jsonFilesFound: 0,
            message: "Starting search..."
        });

        const options: SearchOptions = {
            scope,
            guildId: activeGuildId ?? undefined,
            channelId: scope === "channel" ? (selectedChannelId || activeChannelId) : (selectedChannelId || undefined),
            timeRange,
            customStartDate: customStart,
            customEndDate: customEnd,
            query: query.trim() || undefined,
            maxPages: 25 // up to ~625 search hits
        };

        try {
            await searchDiscordForJsonFiles(options, controller, (prog, newItems) => {
                setProgress(prog);
                if (newItems.length > 0) {
                    setResults(prev => [...prev, ...newItems]);
                }
            });
        } catch (err: any) {
            console.error("[JsonFinder] Search execution failed", err);
            setProgress({
                status: "error",
                page: 0,
                totalPages: 0,
                totalApiHits: 0,
                jsonFilesFound: 0,
                message: err?.message || "Search failed."
            });
        } finally {
            setIsSearching(false);
        }
    }, [isSearching, handleStop, scope, activeGuildId, selectedChannelId, activeChannelId, timeRange, customStart, customEnd, query]);

    // Cleanup active controller on unmount
    useEffect(() => {
        return () => {
            if (activeControllerRef.current) {
                activeControllerRef.current.cancel();
            }
        };
    }, []);

    // Filter results locally
    const filteredResults = useMemo(() => {
        let list = [...results];
        const q = filterQuery.trim().toLowerCase();
        if (q) {
            list = list.filter(item =>
                item.filename.toLowerCase().includes(q) ||
                item.channelName.toLowerCase().includes(q) ||
                item.author.username.toLowerCase().includes(q) ||
                (item.author.globalName && item.author.globalName.toLowerCase().includes(q)) ||
                item.messageContent.toLowerCase().includes(q)
            );
        }

        switch (sortBy) {
            case "newest":
                list.sort((a, b) => b.timestamp - a.timestamp);
                break;
            case "oldest":
                list.sort((a, b) => a.timestamp - b.timestamp);
                break;
            case "size_desc":
                list.sort((a, b) => b.size - a.size);
                break;
            case "size_asc":
                list.sort((a, b) => a.size - b.size);
                break;
            case "name":
                list.sort((a, b) => a.filename.localeCompare(b.filename));
                break;
        }

        return list;
    }, [results, filterQuery, sortBy]);

    const totalBytes = useMemo(() => {
        return results.reduce((acc, item) => acc + (item.size || 0), 0);
    }, [results]);

    const handleDownloadAllZip = async () => {
        if (filteredResults.length === 0) return;
        setZipProgress({ done: 0, total: filteredResults.length, name: "Initializing..." });
        try {
            const rangeLabel = TIME_RANGE_PRESETS[timeRange]?.label || "search";
            await downloadAllAsZip(filteredResults, rangeLabel, (done, total, name) => {
                setZipProgress({ done, total, name });
            });
        } finally {
            setZipProgress(null);
        }
    };

    const handleCopyAllUrls = () => {
        if (filteredResults.length === 0) return;
        const text = filteredResults.map(f => f.url).join("\n");
        copyToClipboardWithToast(text, `Copied ${filteredResults.length} download links to clipboard!`);
    };

    const handleExportManifest = () => {
        if (filteredResults.length === 0) return;
        const manifest = {
            exportedAt: new Date().toISOString(),
            timeRange: TIME_RANGE_PRESETS[timeRange]?.label || timeRange,
            totalFiles: filteredResults.length,
            totalSize: formatFileSize(totalBytes),
            files: filteredResults.map(f => ({
                filename: f.filename,
                size: f.size,
                sizeFormatted: formatFileSize(f.size),
                url: f.url,
                channel: f.channelName,
                author: f.author.globalName || f.author.username,
                timestamp: new Date(f.timestamp).toISOString(),
                messageLink: `https://discord.com/channels/${f.guildId || "@me"}/${f.channelId}/${f.messageId}`
            }))
        };
        downloadJsonFile(`discord-json-manifest-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(manifest, null, 2));
    };

    const jumpToMessage = (file: JsonFileResult) => {
        const dest = `/channels/${file.guildId || "@me"}/${file.channelId}/${file.messageId}`;
        NavigationRouter.transitionTo(dest);
        modalProps.onClose();
    };

    return (
        <Modal
            {...modalProps}
            size="lg"
            title={
                <div className="vjf-modal-header-title">
                    <span className="vjf-badge-json">{`{ }`}</span>
                    <span className="vjf-title-text">JSON File Finder & Fetcher</span>
                    {results.length > 0 && (
                        <span className="vjf-badge-count">{results.length} found</span>
                    )}
                </div>
            }
        >
            <div className="vjf-modal-body">
                {/* Search Configuration Section */}
                <div className="vjf-config-card">
                    {/* Scope Selector */}
                    <div className="vjf-row vjf-scope-row">
                        <div className="vjf-label">Search Scope:</div>
                        {activeGuildId && (
                            <button
                                className={`vjf-btn-pill ${scope === "guild" ? "active" : ""}`}
                                onClick={() => setScope("guild")}
                            >
                                🏰 Server: {guild?.name || "Current Server"}
                            </button>
                        )}
                        <button
                            className={`vjf-btn-pill ${scope === "channel" ? "active" : ""}`}
                            onClick={() => setScope("channel")}
                        >
                            💬 Channel: {currentChannel?.name ? `#${currentChannel.name}` : "Current Channel"}
                        </button>

                        {scope === "guild" && guildChannels.length > 0 && (
                            <select
                                className="vjf-select"
                                value={selectedChannelId}
                                onChange={e => setSelectedChannelId(e.currentTarget.value)}
                                title="Restrict search to specific channel"
                            >
                                <option value="">(All channels in server)</option>
                                {guildChannels.map(c => (
                                    <option key={c.id} value={c.id}>{c.name}</option>
                                ))}
                            </select>
                        )}
                    </div>

                    {/* Time Range Selector */}
                    <div className="vjf-row vjf-time-row">
                        <div className="vjf-label">Time Range:</div>
                        <div className="vjf-pill-group">
                            {(Object.keys(TIME_RANGE_PRESETS) as TimeRangeKey[]).map(key => {
                                const preset = TIME_RANGE_PRESETS[key];
                                return (
                                    <button
                                        key={key}
                                        className={`vjf-btn-pill ${timeRange === key ? "active" : ""}`}
                                        onClick={() => setTimeRange(key)}
                                        title={preset.description}
                                    >
                                        {preset.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Custom Date Pickers */}
                    {timeRange === "custom" && (
                        <div className="vjf-row vjf-custom-dates-row">
                            <div className="vjf-label">From:</div>
                            <input
                                type="date"
                                className="vjf-input-date"
                                value={customStart}
                                onChange={e => setCustomStart(e.currentTarget.value)}
                            />
                            <div className="vjf-label">To:</div>
                            <input
                                type="date"
                                className="vjf-input-date"
                                value={customEnd}
                                onChange={e => setCustomEnd(e.currentTarget.value)}
                            />
                        </div>
                    )}

                    {/* Keyword / Filename Input & Search Button */}
                    <div className="vjf-row vjf-query-row">
                        <div className="vjf-label">Keyword:</div>
                        <input
                            type="text"
                            className="vjf-input-query"
                            placeholder="Optional keyword or filename filter (e.g. 'workflow', 'lora', 'settings')..."
                            value={query}
                            onChange={e => setQuery(e.currentTarget.value)}
                            onKeyDown={e => { if (e.key === "Enter") void handleSearch(); }}
                        />
                        {!isSearching ? (
                            <Button
                                size="small"
                                variant="primary"
                                onClick={handleSearch}
                            >
                                🔍 Search .JSON
                            </Button>
                        ) : (
                            <Button
                                size="small"
                                variant="dangerPrimary"
                                onClick={handleStop}
                            >
                                ⏹ Stop
                            </Button>
                        )}
                    </div>
                </div>

                {/* Progress / Status Banner */}
                {progress && (
                    <div className={`vjf-status-banner vjf-status-${progress.status}`}>
                        {isSearching && <div className="vjf-spinner" />}
                        <span className="vjf-status-text">{progress.message}</span>
                        {zipProgress && (
                            <span className="vjf-zip-progress">
                                📦 Zipping: {zipProgress.done}/{zipProgress.total} ({zipProgress.name})
                            </span>
                        )}
                    </div>
                )}

                {/* Search Results Area */}
                {results.length > 0 && (
                    <div className="vjf-results-section">
                        {/* Results Controls: Filter within results + Sorting */}
                        <div className="vjf-results-header">
                            <input
                                type="text"
                                className="vjf-input-filter"
                                placeholder={`Filter ${results.length} found files...`}
                                value={filterQuery}
                                onChange={e => setFilterQuery(e.currentTarget.value)}
                            />
                            {filterQuery && (
                                <button className="vjf-btn-clear" onClick={() => setFilterQuery("")}>✕</button>
                            )}

                            <div className="vjf-sort-control">
                                <span className="vjf-sort-label">Sort:</span>
                                <select
                                    className="vjf-select vjf-select-sort"
                                    value={sortBy}
                                    onChange={e => setSortBy(e.currentTarget.value as SortOption)}
                                >
                                    <option value="newest">Newest First</option>
                                    <option value="oldest">Oldest First</option>
                                    <option value="size_desc">Largest Size</option>
                                    <option value="size_asc">Smallest Size</option>
                                    <option value="name">Filename (A-Z)</option>
                                </select>
                            </div>
                        </div>

                        {/* Results List */}
                        <div className="vjf-results-list">
                            {filteredResults.length === 0 ? (
                                <div className="vjf-empty-state">
                                    No files match "{filterQuery}".
                                </div>
                            ) : (
                                filteredResults.map(file => {
                                    const time = formatTimestamp(file.timestamp);
                                    const avatarUrl = file.author.avatar
                                        ? `https://cdn.discordapp.com/avatars/${file.author.id}/${file.author.avatar}.png?size=32`
                                        : null;

                                    return (
                                        <div key={file.id} className="vjf-file-card">
                                            <div className="vjf-card-main">
                                                <div className="vjf-card-title-row">
                                                    <span className="vjf-icon-file">{`{ }`}</span>
                                                    <span className="vjf-file-name" title={file.filename}>
                                                        {file.filename}
                                                    </span>
                                                    <span className="vjf-file-size">
                                                        {formatFileSize(file.size)}
                                                    </span>
                                                    {file.isUrlMatch && (
                                                        <span className="vjf-pill-link" title="Discovered via URL link in message">
                                                            URL Link
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="vjf-card-sub-row">
                                                    <div className="vjf-author-info">
                                                        {avatarUrl ? (
                                                            <img className="vjf-avatar-img" src={avatarUrl} alt="" />
                                                        ) : (
                                                            <div className="vjf-avatar-fallback">
                                                                {file.author.username[0]?.toUpperCase() || "?"}
                                                            </div>
                                                        )}
                                                        <span className="vjf-author-name">
                                                            {file.author.globalName || file.author.username}
                                                        </span>
                                                    </div>

                                                    <span className="vjf-card-channel">
                                                        💬 {file.channelName}
                                                    </span>

                                                    <span className="vjf-card-time" title={time.full}>
                                                        🕒 {time.relative}
                                                    </span>
                                                </div>

                                                {file.messageContent && (
                                                    <div className="vjf-card-message-snippet" title={file.messageContent}>
                                                        "{file.messageContent}"
                                                    </div>
                                                )}
                                            </div>

                                            {/* Action Buttons */}
                                            <div className="vjf-card-actions">
                                                <Button
                                                    size="small"
                                                    variant="primary"
                                                    onClick={() => openJsonPreviewModal(file)}
                                                    title="Preview and inspect JSON contents"
                                                >
                                                    👁 Preview
                                                </Button>
                                                <Button
                                                    size="small"
                                                    variant="secondary"
                                                    onClick={() => downloadJsonFile(file.filename, file.url)}
                                                    title="Download file directly"
                                                >
                                                    ⬇
                                                </Button>
                                                <Button
                                                    size="small"
                                                    variant="secondary"
                                                    onClick={() => copyToClipboardWithToast(file.url, "Copied file URL!")}
                                                    title="Copy attachment URL"
                                                >
                                                    🔗
                                                </Button>
                                                <Button
                                                    size="small"
                                                    variant="secondary"
                                                    onClick={() => jumpToMessage(file)}
                                                    title="Jump to message in Discord"
                                                >
                                                    ↗
                                                </Button>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                )}

                {/* Empty State when no search done or 0 results */}
                {!isSearching && results.length === 0 && (!progress || progress.status === "completed") && (
                    <div className="vjf-empty-state">
                        <div className="vjf-empty-icon">{`{ }`}</div>
                        <div className="vjf-empty-title">Search Discord for .JSON Files</div>
                        <div className="vjf-empty-desc">
                            Select a time range (This Week, This Month, 3 Months...) and scope above, then hit <b>Search .JSON</b> to scan messages and collect all .json attachments.
                        </div>
                    </div>
                )}

                {/* Bottom Summary & Batch Actions Bar */}
                <div className="vjf-modal-footer">
                    {results.length > 0 && (
                        <div className="vjf-footer-stats">
                            <span><b>{filteredResults.length}</b> file{filteredResults.length === 1 ? "" : "s"}</span>
                            <span className="vjf-dot-sep">•</span>
                            <span>Total: <b>{formatFileSize(totalBytes)}</b></span>
                        </div>
                    )}

                    <div className="vjf-footer-actions">
                        {results.length > 0 && (
                            <>
                                <Button
                                    size="small"
                                    variant="positive"
                                    onClick={handleDownloadAllZip}
                                    disabled={zipProgress !== null}
                                    title="Download all listed .json files bundled as a ZIP archive"
                                >
                                    📦 Download All as ZIP
                                </Button>
                                <Button
                                    size="small"
                                    variant="secondary"
                                    onClick={handleCopyAllUrls}
                                    title="Copy all download links to clipboard"
                                >
                                    📋 Copy All Links
                                </Button>
                                <Button
                                    size="small"
                                    variant="secondary"
                                    onClick={handleExportManifest}
                                    title="Export file list and metadata as a JSON manifest"
                                >
                                    📄 Export Manifest
                                </Button>
                            </>
                        )}
                        <Button
                            size="small"
                            variant="link"
                            onClick={modalProps.onClose}
                        >
                            Close
                        </Button>
                    </div>
                </div>
            </div>
        </Modal>
    );
}

export function openJsonSearchModal(initialProps: Omit<JsonSearchModalProps, "modalProps"> = {}) {
    openModal(props => (
        <ErrorBoundary>
            <JsonSearchModal modalProps={props} {...initialProps} />
        </ErrorBoundary>
    ));
}
