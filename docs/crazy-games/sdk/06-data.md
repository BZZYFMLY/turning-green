# Data

The `data` module saves and retrieves user data for logged in CrazyGames users. The data is synced across all devices where the user plays the game.

If the user is not logged in, the data module stores the game data in `localStorage`. If the user logs in later, the `localStorage` game data is synced and backed up to the user's account.

> [!WARNING]
> If you intend to use the data module, don't forget to select the appropriate **Progress Save** toggle in the submission flow. Otherwise the data module is disabled and its methods throw a `dataModuleDisabled` error. Locally the data module always works, so check your game in the Preview tool.
>
> Rely fully on the Data Module save (for both guest and logged-in users on CrazyGames) and avoid relying on local saves, to ensure the Data Module save works correctly.

## Using the data module

After reading the SDK Introduction page, follow these steps to use the data module.

### Initialization

Before using any method of the data module, make sure the SDK is initialized:

```js
await window.CrazyGames.SDK.init();
```

Do this during the loading screen of your game, since the SDK preloads all the game data when it is initialized. This may take some time, depending on how much user data is stored.

### Usage

The data module has the same API as `localStorage`. Like `localStorage`, it stores values as strings: use `JSON.stringify` and `JSON.parse` to save numbers or objects.

```ts
clear(): void;
getItem(key: string): string | null;
removeItem(key: string): void;
setItem(key: string, value: string): void;
```

Call methods of the data module like this:

```js
window.CrazyGames.SDK.data.setItem("gold", "100");
```

> [!TIP]
> **Avoid losing user progress**
>
> It's good practice to always retrieve your data before setting data, to ensure the player's previous progress isn't lost.

## Errors

The data module can throw errors, for example:

```json
{
    "code": "dataLimitExcedeed",
    "message": "Game data when converted to a JSON string cannot exceed 1048576 bytes. Data was not saved"
}
```

Possible error codes:

| Code                 | Meaning |
| -------------------- | ------- |
| `dataLimitExcedeed`  | You can store at most 1 MB of user data. |
| `dataModuleDisabled` | Make sure you selected the *"Yes, using the Data Module from the CrazyGames SDK"* option when submitting your game. |
| `other`              | Any other error. |

## Guest user behaviour

For guest users, the data module stores the game data in `localStorage`. When a guest user signs in, you don't need to do anything: the SDK automatically loads the account game data if there is any, or, if this user hasn't played your game before, transfers the guest data to the user account.

When the user signs out, the SDK reverts to using the guest game data.

## Data saving limits

The SDK debounces data saving by 1 second, meaning that multiple calls to the methods are saved after 1 second. In some cases saving may be debounced longer, up to 30 seconds.

There is a 1 MB data limit. If you are approaching it, you will see warnings in the browser console. The data is no longer backed up once it exceeds 1 MB.

## Help with the data module

If you're unsure how to use the data module to save & load progress data, refer to the `localStorage` API, which works identically.

## Integrating the data module into already published games

Since the data module offers the same API as `window.localStorage`, it is easy to integrate into already published games. To avoid players losing their data, copy all existing `localStorage` keys into the data module if the user played your game before.
