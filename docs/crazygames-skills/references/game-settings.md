# Game settings: muteAudio and disableChat

Shared reference of `cg-audio-mute` and `cg-chat-moderation`. Condensed from the CrazyGames Game module.

```js
const { muteAudio, disableChat } = window.CrazyGames.SDK.game.settings;

const listener = (newSettings) => { /* apply again */ };
window.CrazyGames.SDK.game.addSettingsChangeListener(listener);
window.CrazyGames.SDK.game.removeSettingsChangeListener(listener);
```

| Setting | Meaning | Local test |
|---|---|---|
| `muteAudio` | Silence all game audio. It **overrides** the in-game audio settings: an in-game "sound on" switch must not unmute while it is true. Required for a Full Launch. | `?muteAudio=true` |
| `disableChat` | Disable the game's chat (if it has one). CrazyGames may require chat to be removed entirely after complaints. | `?disableChat=true` |

Settings can change while the game runs: apply them at start and in the listener.
