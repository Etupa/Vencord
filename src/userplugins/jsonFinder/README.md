# JsonFinder - Discord & Vencord .JSON File Search & Fetcher

**JsonFinder** is a Vencord / Vesktop plugin designed to quickly search, fetch, preview, and download `.json` files (workflows, configurations, datasets, presets) from any Discord server or channel within custom time ranges.

---

## ⚡ Key Features

1. **Flexible Time Ranges**:
   - **Today (Past 24 Hours)**
   - **This Week (Past 7 Days)**
   - **This Month (Past 30 Days)**
   - **Past 3 Months (90 Days)**
   - **Past 6 Months (180 Days)**
   - **Past 1 Year (365 Days)**
   - **Custom Date Range** (Interactive Start Date & End Date pickers)
   - **All Time** (Unbounded historical search)

2. **Server & Channel Scopes**:
   - Search across the entire current server (guild).
   - Filter down to a specific text channel.
   - Works in DMs and group chats.

3. **Keyword & Filename Filtering**:
   - Filter by specific terms (e.g. `workflow`, `lora`, `config`, `settings`).
   - Live client-side search within found results without re-querying Discord.
   - Sort by Date (newest / oldest), File Size (largest / smallest), or Filename (A–Z).

4. **Rich JSON File Inspector**:
   - **👁 Interactive Preview**: Formatted code view with line counts, character counts, key counts, and root structure (Object vs Array).
   - **Filter within JSON**: Search for keys or values directly inside the preview window.
   - **Pretty / Raw View Modes**.

5. **Export & Download Options**:
   - **⬇ One-Click Download**: Saves any individual `.json` file.
   - **📦 Download All as .ZIP**: Automatically packages all found `.json` files into a `.zip` archive via `fflate`.
   - **📋 Copy JSON Content / URL**: Instant copy to clipboard with Discord toast confirmations.
   - **📄 Export Manifest**: Generates a `manifest.json` with metadata, download links, and message jump URLs.
   - **↗ Jump to Message**: One-click jump directly to the original Discord message.

6. **Robust Discord Search Handling**:
   - Accurate Discord Snowflake timestamp conversion.
   - Gracefully handles Discord search indexing (`HTTP 202`) with automatic retries.
   - Handles rate limits (`HTTP 429`) with automatic backoff.
   - Live "Stop Search" button to cancel or pause whenever you want.

---

## 🚀 How to Access

- **Chat Input Bar**: Click the `{ }` bracket icon right next to the gift / emoji buttons.
- **Vencord Toolbox**: Open the Vencord Toolbox in the header and select **"Search JSON Files"**.
- **Slash Command**: Type `/searchjson` in any channel (with optional parameters `range` and `query`).
- **Server Context Menu**: Right-click any server icon in your server list → **"Search JSON Files"**.
- **Channel Context Menu**: Right-click any channel in the channel list → **"Search JSON Files in Channel"**.

