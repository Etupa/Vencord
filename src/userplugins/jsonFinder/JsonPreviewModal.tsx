/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import ErrorBoundary from "@components/ErrorBoundary";
import { RenderModalProps } from "@vencord/discord-types";
import { Modal, NavigationRouter, openModal, React, useEffect, useMemo, useState } from "@webpack/common";

import { copyToClipboardWithToast, downloadJsonFile, fetchJsonText, formatFileSize, formatTimestamp } from "./downloader";
import { JsonFileResult } from "./types";

interface JsonPreviewModalProps {
    modalProps: RenderModalProps;
    file: JsonFileResult;
}

export function JsonPreviewModal({ modalProps, file }: JsonPreviewModalProps) {
    const [rawText, setRawText] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [filterQuery, setFilterQuery] = useState("");
    const [viewMode, setViewMode] = useState<"pretty" | "raw">("pretty");

    const time = useMemo(() => formatTimestamp(file.timestamp), [file.timestamp]);

    const loadContent = async () => {
        setLoading(true);
        setError(null);
        try {
            const text = await fetchJsonText(file.url);
            setRawText(text);
        } catch (err: any) {
            setError(err?.message || "Failed to fetch file content");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadContent();
    }, [file.url]);

    const parsedInfo = useMemo(() => {
        if (!rawText) return null;
        try {
            const parsed = JSON.parse(rawText);
            const isArray = Array.isArray(parsed);
            const isObject = typeof parsed === "object" && parsed !== null && !isArray;
            const keyCount = isArray ? parsed.length : isObject ? Object.keys(parsed).length : 0;
            const pretty = JSON.stringify(parsed, null, 2);
            const lineCount = pretty.split("\n").length;

            return {
                valid: true,
                parsed,
                pretty,
                isArray,
                isObject,
                keyCount,
                lineCount,
                charCount: rawText.length
            };
        } catch {
            return {
                valid: false,
                pretty: rawText,
                lineCount: rawText.split("\n").length,
                charCount: rawText.length
            };
        }
    }, [rawText]);

    const displayedContent = useMemo(() => {
        if (!parsedInfo) return "";
        const base = viewMode === "pretty" && parsedInfo.valid ? parsedInfo.pretty : rawText ?? "";
        if (!filterQuery.trim()) return base;

        const q = filterQuery.toLowerCase();
        return base
            .split("\n")
            .filter(line => line.toLowerCase().includes(q))
            .join("\n");
    }, [parsedInfo, rawText, viewMode, filterQuery]);

    const jump = () => {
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
                    <span className="vjf-badge-json">JSON</span>
                    <span className="vjf-title-text" title={file.filename}>{file.filename}</span>
                </div>
            }
        >
            <div className="vjf-preview-container">
                {/* File Metadata Overview */}
                <div className="vjf-preview-meta">
                    <div className="vjf-meta-pill" title="File Size">
                        📦 {formatFileSize(file.size || parsedInfo?.charCount || 0)}
                    </div>
                    <div className="vjf-meta-pill" title="Channel">
                        💬 {file.channelName}
                    </div>
                    <div className="vjf-meta-pill" title="Posted by">
                        👤 {file.author.globalName || file.author.username}
                    </div>
                    <div className="vjf-meta-pill" title={time.full}>
                        🕒 {time.relative}
                    </div>
                    {parsedInfo?.valid && (
                        <div className="vjf-meta-pill vjf-meta-success" title="Structure">
                            🏷️ {parsedInfo.isArray ? `Array (${parsedInfo.keyCount} items)` : `Object (${parsedInfo.keyCount} keys)`} • {parsedInfo.lineCount} lines
                        </div>
                    )}
                </div>

                {/* Controls Bar */}
                <div className="vjf-preview-tools">
                    <input
                        type="text"
                        className="vjf-input-search"
                        placeholder="Search within this JSON..."
                        value={filterQuery}
                        onChange={e => setFilterQuery(e.currentTarget.value)}
                    />
                    {filterQuery && (
                        <button className="vjf-btn-clear" onClick={() => setFilterQuery("")}>✕</button>
                    )}
                    <div className="vjf-view-toggle">
                        <button
                            className={`vjf-btn-toggle ${viewMode === "pretty" ? "active" : ""}`}
                            onClick={() => setViewMode("pretty")}
                            disabled={!parsedInfo?.valid}
                        >
                            Pretty
                        </button>
                        <button
                            className={`vjf-btn-toggle ${viewMode === "raw" ? "active" : ""}`}
                            onClick={() => setViewMode("raw")}
                        >
                            Raw
                        </button>
                    </div>
                </div>

                {/* Code / Content Area */}
                <div className="vjf-preview-code-wrap">
                    {loading && (
                        <div className="vjf-loading-state">
                            <div className="vjf-spinner" />
                            <span>Fetching JSON content...</span>
                        </div>
                    )}

                    {error && (
                        <div className="vjf-error-state">
                            <span>⚠️ {error}</span>
                            <Button size="small" onClick={loadContent}>Retry</Button>
                        </div>
                    )}

                    {!loading && !error && (
                        <pre className="vjf-code-block">
                            <code>{displayedContent || (filterQuery ? "No matching lines found." : "(Empty JSON)")}</code>
                        </pre>
                    )}
                </div>

                {/* Footer Action Buttons */}
                <div className="vjf-preview-footer">
                    <Button
                        size="small"
                        variant="primary"
                        onClick={() => copyToClipboardWithToast(parsedInfo?.pretty || rawText || "", "Copied JSON to clipboard!")}
                        disabled={loading || !!error}
                    >
                        📋 Copy JSON
                    </Button>
                    <Button
                        size="small"
                        variant="secondary"
                        onClick={() => downloadJsonFile(file.filename, rawText || "")}
                        disabled={loading || !!error}
                    >
                        ⬇ Download
                    </Button>
                    <Button
                        size="small"
                        variant="secondary"
                        onClick={jump}
                    >
                        ↗ Jump to Message
                    </Button>
                    <Button
                        size="small"
                        variant="link"
                        onClick={modalProps.onClose}
                        style={{ marginLeft: "auto" }}
                    >
                        Close
                    </Button>
                </div>
            </div>
        </Modal>
    );
}

export function openJsonPreviewModal(file: JsonFileResult) {
    openModal(props => (
        <ErrorBoundary>
            <JsonPreviewModal modalProps={props} file={file} />
        </ErrorBoundary>
    ));
}
