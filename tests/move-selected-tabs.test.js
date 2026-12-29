const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const backgroundSource = fs.readFileSync(path.join(__dirname, "..", "background.js"), "utf8");

function createHarness({ highlightedTabs, sourceTabs = highlightedTabs, destinationTabs = [] }) {
  const calls = { moves: [], highlights: [], updates: [], windowUpdates: [] };
  let destination = destinationTabs.map(tab => ({ ...tab }));

  const browser = {
    tabs: {
      async query(queryInfo) {
        if (queryInfo.highlighted) {
          return highlightedTabs.map(tab => ({ ...tab }));
        }
        if (queryInfo.windowId === 2) {
          return destination.map((tab, index) => ({ ...tab, index }));
        }
        return [];
      },
      async move(tabIds, moveProperties) {
        const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
        calls.moves.push({ ids: [...ids], ...moveProperties });
        const moving = ids.map(id => {
          const tab = sourceTabs.find(candidate => candidate.id === id)
            || destination.find(candidate => candidate.id === id);
          assert.ok(tab, `Expected tab ${id} to exist in the harness`);
          return { ...tab };
        });
        const insertionIndex = moveProperties.index === -1
          ? destination.length
          : moveProperties.index;
        destination.splice(insertionIndex, 0, ...moving);
        destination = destination.map((tab, index) => ({ ...tab, index, windowId: moveProperties.windowId }));
        return moving;
      },
      async highlight(properties) {
        calls.highlights.push({ windowId: properties.windowId, tabs: [...properties.tabs] });
      },
      async update(tabId, properties) {
        calls.updates.push({ tabId, ...properties });
      }
    },
    windows: {
      async update(windowId, properties) {
        calls.windowUpdates.push({ windowId, ...properties });
      }
    },
    menus: {
      onShown: { addListener() {} },
      onClicked: { addListener() {} },
      async removeAll() {},
      create() {},
      refresh() {}
    }
  };

  const context = vm.createContext({ browser });
  vm.runInContext(`${backgroundSource}\nglobalThis.__moveTabToWindow = moveTabToWindow;`, context);
  return { move: context.__moveTabToWindow, calls };
}

test("moves all highlighted tabs together and keeps the clicked tab active", async () => {
  const { move, calls } = createHarness({
    highlightedTabs: [
      { id: 7, windowId: 1, index: 4, pinned: false },
      { id: 3, windowId: 1, index: 0, pinned: false },
      { id: 5, windowId: 1, index: 2, pinned: false }
    ],
    destinationTabs: [
      { id: 20, windowId: 2, index: 0, pinned: false },
      { id: 21, windowId: 2, index: 1, pinned: false }
    ]
  });

  await move({ id: 5, windowId: 1, index: 2, pinned: false }, 2);

  assert.deepEqual(calls.moves, [{ ids: [3, 5, 7], windowId: 2, index: -1 }]);
  assert.deepEqual(calls.highlights, [{ windowId: 2, tabs: [3, 2, 4] }]);
  assert.deepEqual(calls.windowUpdates, [{ windowId: 2, focused: true }]);
});

test("falls back to moving only the right-clicked tab when it is not highlighted", async () => {
  const { move, calls } = createHarness({
    highlightedTabs: [{ id: 1, windowId: 1, index: 0, pinned: false }],
    sourceTabs: [
      { id: 1, windowId: 1, index: 0, pinned: false },
      { id: 9, windowId: 1, index: 3, pinned: false }
    ]
  });

  await move({ id: 9, windowId: 1, index: 3, pinned: false }, 2);

  assert.deepEqual(calls.moves, [{ ids: [9], windowId: 2, index: -1 }]);
  assert.deepEqual(calls.updates, [{ tabId: 9, active: true }]);
});

test("moves pinned and unpinned selections into their matching destination sections", async () => {
  const { move, calls } = createHarness({
    highlightedTabs: [
      { id: 12, windowId: 1, index: 3, pinned: false },
      { id: 10, windowId: 1, index: 0, pinned: true },
      { id: 11, windowId: 1, index: 1, pinned: true },
      { id: 13, windowId: 1, index: 4, pinned: false }
    ],
    destinationTabs: [
      { id: 20, windowId: 2, index: 0, pinned: true },
      { id: 21, windowId: 2, index: 1, pinned: true },
      { id: 22, windowId: 2, index: 2, pinned: false }
    ]
  });

  await move({ id: 12, windowId: 1, index: 3, pinned: false }, 2);

  assert.deepEqual(calls.moves, [
    { ids: [10, 11], windowId: 2, index: 2 },
    { ids: [12, 13], windowId: 2, index: -1 }
  ]);
  assert.deepEqual(calls.highlights, [{ windowId: 2, tabs: [5, 2, 3, 6] }]);
});

test("activates a single moved tab without creating a multi-selection", async () => {
  const { move, calls } = createHarness({
    highlightedTabs: [{ id: 4, windowId: 1, index: 1, pinned: false }]
  });

  await move({ id: 4, windowId: 1, index: 1, pinned: false }, 2);

  assert.deepEqual(calls.highlights, []);
  assert.deepEqual(calls.updates, [{ tabId: 4, active: true }]);
});
