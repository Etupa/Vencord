# ResizableColumns

A Vencord plugin that adds:
1. **Search Column Width Resizing**: Adds a draggable resize handle to the message search results column (identical to the resize handle when opening a forum Post or thread). Supports drag-to-resize, width persistence, and double-click to reset.
2. **Unlocked Friends & Channel List Resizing**: Unlocks the hardcoded 264px minimum width limit on Discord's channel list (servers) and friends list (DMs), allowing you to resize them all the way down to 0px or whatever width you prefer.

## Features
- **Search Column Resize**:
  - Hover over the left edge of the search results panel to reveal the resize handle.
  - Click and drag to smoothly resize the search column width.
  - Double-click the resize handle to reset back to default (418px).
  - Width is remembered and persisted across sessions.
- **Unlocked Sidebar Minimums**:
  - Removes the 264px clamp on the channel list and direct message / friends list.
  - Allows full collapsing or compacting down to 0px (or customizable min/max).
