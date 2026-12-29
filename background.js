// Truncate long window titles for submenu labels
function truncate(str, maxLen = 50) {
  return str.length > maxLen ? str.slice(0, maxLen - 1) + "\u2026" : str;
}

// Move the selected tabs (or just the clicked tab) to a target window.
async function moveTabToWindow(tab, targetWindowId) {
  const highlightedTabs = await browser.tabs.query({
    highlighted: true,
    windowId: tab.windowId
  });

  // Firefox may clear a selection when the user right-clicks an unselected
  // tab. In that case, preserve the normal single-tab relocation behaviour.
  const selectedTabs = highlightedTabs.some(selectedTab => selectedTab.id === tab.id)
    ? highlightedTabs
    : [tab];

  // Preserve the source window's tab order. Pinned tabs must remain in the
  // pinned section of the destination, so move the two groups separately.
  selectedTabs.sort((a, b) => a.index - b.index);
  const pinnedTabs = selectedTabs.filter(selectedTab => selectedTab.pinned);
  const unpinnedTabs = selectedTabs.filter(selectedTab => !selectedTab.pinned);

  const destinationTabs = await browser.tabs.query({ windowId: targetWindowId });
  const destinationPinnedCount = destinationTabs.filter(destinationTab => destinationTab.pinned).length;

  if (pinnedTabs.length > 0) {
    await browser.tabs.move(
      pinnedTabs.map(selectedTab => selectedTab.id),
      { windowId: targetWindowId, index: destinationPinnedCount }
    );
  }

  if (unpinnedTabs.length > 0) {
    await browser.tabs.move(
      unpinnedTabs.map(selectedTab => selectedTab.id),
      { windowId: targetWindowId, index: -1 }
    );
  }

  // Re-query to get the tabs' destination indices, then restore the selection.
  const tabsInDestination = await browser.tabs.query({ windowId: targetWindowId });
  const movedTabIds = new Set(selectedTabs.map(selectedTab => selectedTab.id));
  const movedTabs = tabsInDestination
    .filter(destinationTab => movedTabIds.has(destinationTab.id))
    .sort((a, b) => a.index - b.index);

  if (movedTabs.length > 1) {
    const clickedTab = movedTabs.find(movedTab => movedTab.id === tab.id);

    if (clickedTab) {
      await browser.tabs.highlight({
        windowId: targetWindowId,
        // The first index becomes active; the remaining indices stay selected.
        tabs: [
          clickedTab.index,
          ...movedTabs
            .filter(movedTab => movedTab.id !== tab.id)
            .map(movedTab => movedTab.index)
        ]
      });
    }
  } else if (movedTabs.length === 1) {
    await browser.tabs.update(tab.id, { active: true });
  }

  await browser.windows.update(targetWindowId, { focused: true });
}

// Dynamically rebuild the context menu just before it is shown on a tab
browser.menus.onShown.addListener(async (info, tab) => {
  if (!info.contexts.includes("tab")) return;

  // Clear any previously built items so we start fresh
  await browser.menus.removeAll();

  const windows = await browser.windows.getAll({ windowTypes: ["normal"], populate: true });
  const otherWindows = windows.filter(w => w.id !== tab.windowId);

  if (otherWindows.length === 1) {
    // Exactly two windows — single top-level item
    browser.menus.create({
      id: "move-tab-to-other-window",
      title: "Tab Relocation",
      contexts: ["tab"]
    });
  } else if (otherWindows.length > 1) {
    // Three or more windows — parent item with one child per destination window
    browser.menus.create({
      id: "move-tab-parent",
      title: "Tab Relocation",
      contexts: ["tab"]
    });

    for (const win of otherWindows) {
      const activeTab = win.tabs.find(t => t.active);
      const label = activeTab ? truncate(activeTab.title) : `Window ${win.id}`;
      browser.menus.create({
        id: `move-tab-to-window-${win.id}`,
        parentId: "move-tab-parent",
        title: label,
        contexts: ["tab"]
      });
    }
  }
  // If otherWindows.length === 0 (only one window), no item is added

  browser.menus.refresh();
});

// Handle clicks for both the single-item and submenu cases
browser.menus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "move-tab-to-other-window") {
    // Two-window case: move to the one other window
    const windows = await browser.windows.getAll({ windowTypes: ["normal"] });
    const targetWindow = windows.find(w => w.id !== tab.windowId);
    if (targetWindow) {
      await moveTabToWindow(tab, targetWindow.id);
    }
  } else if (typeof info.menuItemId === "string" && info.menuItemId.startsWith("move-tab-to-window-")) {
    // Submenu case: parse the target window ID from the menu item ID
    const targetWindowId = parseInt(info.menuItemId.slice("move-tab-to-window-".length), 10);
    await moveTabToWindow(tab, targetWindowId);
  }
});