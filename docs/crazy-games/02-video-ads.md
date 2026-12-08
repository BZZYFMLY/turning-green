# Video ads

The `ad` module contains functionality for displaying video ads and for detecting adblockers.

> [!IMPORTANT]
> **Requirements for advertisements**
>
> Be sure to read the CrazyGames advertisement requirements, since your game will be rejected without any feedback if it doesn't follow them.

## Getting started

After reading the SDK Introduction page, access the ad module like this:

```js
window.CrazyGames.SDK.ad;
```

## Video ads

Two types of video ads are supported: **midgame** and **rewarded**.

- **Midgame** advertisements can happen when a user died, a level has been completed, etc.
- **Rewarded** advertisements can be requested by the user in exchange for a reward (an additional life, a retry when the user died, a bonus starting item, extra starting health, etc.).

To request a video ad:

```js
const callbacks = {
    adFinished: () => console.log("End midgame ad"),
    adError: (error) => console.log("Error midgame ad", error),
    adStarted: () => console.log("Start midgame ad"),
};
window.CrazyGames.SDK.ad.requestAd("midgame", callbacks);
// or
window.CrazyGames.SDK.ad.requestAd("rewarded", callbacks);
```

> [!WARNING]
> Make sure to mute the audio and pause the game when the ad starts (`adStarted` callback), and to unmute the audio and continue the game when the ad finishes or fails to load (`adError` and `adFinished` callbacks).

## Callbacks

The `adError` callback is also triggered if the ad is not filled or if something else goes wrong. Your game should be able to handle this. If you don't pass an `adError` callback, the SDK calls `adFinished` instead. **For rewarded ads, always pass `adError`**, or the player gets the reward even though no ad was shown. CrazyGames provides fallback banners and house-ads to limit unfilled ads.

The returned `errorData` object looks like this:

```json
{
    "code": "unfilled",
    "message": "No ad available"
}
```

Possible error codes:

| Code          | Meaning |
| ------------- | ------- |
| `adsDisabled` | Ads are not available for this session, for example during Basic Launch, in Kids mode, or in offline mode where only rewarded ads are available. The error message explains the reason. |
| `unfilled`    | No ad available. |
| `adblock`     | An adblocker prevents showing ads. |
| `adCooldown`  | The ad was requested too soon. The usual midgame ad request interval is 3 minutes, taking rewarded and preroll ads into consideration. |
| `other`       | Any other error. |

> [!NOTE]
> `adsDisabled` replaces the former `adsDisabledBasicLaunch` code.

## Adblock detection

> [!TIP]
> Games are required to function even when the user has an adblocker. The detection is not foolproof, and it would be very frustrating for a user not running any adblocker to get a non-functional game. You can block extra content, such as custom skins or some levels, to motivate the user to turn off their adblocker. Keep in mind that turning off the adblocker usually requires a page refresh: make sure the progress is saved, or the user may just decide to stop playing your game.

Use the code below to detect if the user has an adblocker:

```js
const result = await window.CrazyGames.SDK.ad.hasAdblock();
console.log("Adblock usage fetched", result);
```
