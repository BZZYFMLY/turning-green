# Banners

The `banner` module contains functionality for displaying banners within your game.

> [!IMPORTANT]
> **Requirements for advertisements**
>
> Be sure to read the CrazyGames advertisement requirements, since your game will be rejected without any feedback if it doesn't follow them.

## Getting started

After reading the SDK Introduction page, access the banner module like this:

```js
window.CrazyGames.SDK.banner;
```

## Request static banner

There are 5 banner sizes available:

| Name         | Size    |
| ------------ | ------- |
| Leaderboard  | 728×90  |
| Medium       | 300×250 |
| Mobile       | 320×50  |
| Main         | 468×60  |
| Large Mobile | 320×100 |

To begin, you need an HTML container of the banner size present on the screen:

```html
<div id="banner-container" style="width: 300px; height: 250px"></div>
```

Then fill it using JavaScript:

```js
try {
    // await is not mandatory when requesting banners,
    // but it will allow you to catch errors
    await window.CrazyGames.SDK.banner.requestBanner({
        id: "banner-container",
        width: 300,
        height: 250,
    });
} catch (e) {
    console.log("Banner request error", e);
}
```

## Request responsive banner

The responsive banners feature requests ads that fit into your container, without the need to specify or select a size beforehand. The resulting banners will have one of the following sizes:

`970×90`, `320×50`, `160×600`, `336×280`, `728×90`, `300×600`, `468×60`, `970×250`, `300×250`, `250×250`, `120×600`

Only banners that fit into your container are displayed; if your container cannot fit any of these sizes, no ad is rendered. The rendered banner is automatically centered vertically and horizontally in your container.

Set your container size to a non-null value:

```html
<div id="responsive-banner-container" style="width: 500px; height: 500px"></div>
```

Request the responsive banner:

```js
try {
    // await is not mandatory when requesting banners, but it will allow you to catch errors
    await window.CrazyGames.SDK.banner.requestResponsiveBanner("responsive-banner-container");
} catch (e) {
    console.log("Error on request responsive banner", e);
}
```

## Errors

Requesting a banner can throw an error, for example:

```json
{
    "code": "bannerCooldown",
    "message": "A banner has already been requested for container banner-container-crazygames-inner less than 20 seconds ago, please wait.",
    "containerId": "banner-container-crazygames-inner"
}
```

Possible error codes:

| Code                | Meaning |
| ------------------- | ------- |
| `bannersDisabled`   | Banners are not available for this session, for example during Basic Launch, in Kids mode, or when your game runs in the CrazyGames mobile app. The error message explains the reason. |
| `unfilled`          | No banner available. |
| `missingId`         | The banner id wasn't provided. |
| `notVisible`        | The banner container is not fully visible on the page. Ensure it doesn't go out of the page and is not hidden. |
| `noAvailableSizes`  | The requested responsive banner size doesn't fit any of the available sizes. |
| `notCreated`        | The banner container is not present on the page. |
| `videoAdPlaying`    | Banners cannot be rendered/refreshed while a video ad is playing. |
| `invalidSize`       | The banner size is not valid; use only the available sizes. |
| `bannerCooldown`    | Banners cannot be refreshed too quickly. Allow some time, normally 20 seconds, before refreshing the same container banner. |
| `maxRefreshReached` | You reached the banner refresh limit per gaming session. |
| `other`             | Any other error. |

> [!NOTE]
> `bannersDisabled` replaces the former `bannersDisabledBasicLaunch` and `bannersDisabledMobileApp` codes.

## Refreshing & clearing banners

> [!TIP]
> **Automatic refresh**
>
> CrazyGames automatically refreshes visible in-game banners, so you don't need to refresh them yourself.

If you call `requestBanner` or `requestResponsiveBanner` again for a container id that is still showing a banner, the SDK will try to refresh the banner. However, since banners are already refreshed automatically, there is no need to do this.

The banners have the following limitation:

- There is a minimum delay of 20 seconds between banner refreshes. If you call the request banner methods more often, you will receive the error: *"A banner has already been requested for container banner-container less than 20 seconds ago, please wait."* The SDK counts both automatic and manual refreshes when checking delays.

### Clearing the banners

The SDK provides 2 methods for clearing the banners:

```js
window.CrazyGames.SDK.banner.clearBanner("banner-container");
// or
window.CrazyGames.SDK.banner.clearAllBanners();
```

Clear the banners after hiding them. Otherwise, when you request new banners again, the old banners may still appear for a fraction of a second, which negatively impacts the user experience.

## Limitations

Banners won't display if they don't follow these rules:

- The same banner can be re-displayed only 20 seconds after the last display.
- The banner has to be fully inside the game window.
