# Common fixes

The snippet below addresses common UX issues caused by default browser behavior:

- unwanted page scroll,
- unwanted key events,
- visibility changes in the Samsung app,
- the context menu appearing outside the Unity canvas.

```js
// Disable unwanted page scroll.
window.addEventListener("wheel", (event) => event.preventDefault(), {
    passive: false,
});

// Disable unwanted key events and spacebar scrolling.
window.addEventListener("keydown", (event) => {
    if (["ArrowUp", "ArrowDown", " "].includes(event.key)) {
        event.preventDefault();
    }
});

// Fix visibility change handling on webview (reported on Samsung App).
document.addEventListener("visibilitychange", () => {
    if (document.visibilityState) {
        if (document.visibilityState === "hidden") {
            application.publishEvent("OnWebDocumentPause", "True");
        } else if (document.visibilityState === "visible") {
            application.publishEvent("OnWebDocumentPause", "False");
        }
    }
});

// Disable context menu after right click outside the canvas.
document.addEventListener("contextmenu", (event) => event.preventDefault());
```

> [!NOTE]
> `application.publishEvent(...)` is the Unity WebGL bridge from the original snippet. In a non-Unity (e.g. Phaser) game, replace it with your own pause/resume logic.
