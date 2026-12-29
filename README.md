Tab Relocator adds a context-menu option to move the active tab, or all highlighted tabs when the right-clicked tab is part of the selection, to any of your other open Firefox windows. It eliminates the need for manual dragging and makes it easier to organise tabs across windows.

Tab Relocator uses the `browser.menus.onShown` event to update the right-click menu every time it is opened, ensuring the list of destination windows is current. When a relocation action is selected, the extension checks the highlighted tabs in the source window. If the right-clicked tab is included in that selection, all highlighted tabs are moved together in their original order. The right-clicked tab becomes active and the moved tabs remain selected in the destination window. If the clicked tab is not highlighted (for example, Firefox has cleared the selection after right-clicking an unselected tab), only that tab is moved.

Pinned and unpinned tabs are moved into their corresponding sections in the destination window, preserving Firefox's pinned-tab ordering rules.

### Running the tests

With Node.js installed, run:

```sh
node --test tests/move-selected-tabs.test.js
```

[Firefox Browser Add-Ons Page](https://addons.mozilla.org/en-US/firefox/addon/tab-relocation/)
