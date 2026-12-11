# Introduction

When integrating the CrazyGames SDK, make sure to follow the CrazyGames requirements. They will help you use the SDK in the best way possible and guide you in terms of technical, gameplay, ads and account integration requirements.

The HTML5 and Unity SDKs support all the scenarios. The other SDKs miss a few features. If you need something that's missing, you can usually still reach it through the HTML5 SDK, since most engines that export to the web have a way of calling JavaScript in the browser.

The SDK has the following modules:

| Module            | Description                                         | HTML5              |
| ----------------- | --------------------------------------------------- | ------------------ |
| `ad`              | Display video ads & detect adblockers               | 🟩 Fully supported |
| `banner`          | Display banners                                     | 🟩 Fully supported |
| `game`            | Various game events and integration                 | 🟩 Fully supported |
| `user`            | Interact with the logged in user                    | 🟩 Fully supported |
| `data`            | Store user data that persists across devices        | 🟩 Fully supported |
| In-game purchases | Handle in-game purchases (not a separate module)    | 🟩 Fully supported |

## Getting started

Install the SDK by including the following script in the `<head>` of your game's `index.html`:

```html
<!-- Load the SDK before your game code -->
<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>
```

### Manual initialization

The v3 SDK requires initialization before being used. This can be done by calling the `init` method:

```js
await window.CrazyGames.SDK.init();
```

It is important to `await` the initialization since it happens asynchronously, and the SDK is unusable until initialized. Do this before the game starts, for example on the loading screen.

### Promises

The SDK relies on promises and doesn't accept a callback parameter. If you can't use `await`, call the async methods with `.then(...).catch(...)`:

```js
// await example
try {
    const user = await window.CrazyGames.SDK.user.getUser();
    console.log(user);
} catch (e) {
    console.log("Get user error: ", e);
}

// .then .catch example
window.CrazyGames.SDK.user
    .getUser()
    .then((user) => console.log(user))
    .catch((e) => console.log("Get user error: ", e));
```

The HTML5 SDK docs contain only examples using `await`.

## Important information

### Major changes when migrating from v2 to v3

- The SDK now requires manual initialization.
- Some async get methods are now simple variables:
  - `window.CrazyGames.SDK.environment`
  - `window.CrazyGames.SDK.user.isUserAccountAvailable`
  - `window.CrazyGames.SDK.user.systemInfo`
- The methods to report loading changed from `sdkGameLoadingStart()` and `sdkGameLoadingStop()` to `loadingStart()` and `loadingStop()`.
- The v2 SDK threw inconsistent errors (strings or objects). The v3 SDK uses the following error format:

```js
// there is always a "code" and a "message" containing more information
{ code: "userAlreadySignedIn", message: "The user is already signed in" }
```

## Development & Testing

During development, you will be running your game on different domains/environments:

- **localhost** – the SDKs work fine on localhost domains, where they display demo ads/banners and try to simulate other behaviour.
- **Editors** – applies to Unity, Construct, Cocos, etc. In editors the SDKs also display demo ads/banners and try to simulate other behaviour.
- **Preview tool** – the QA environment (on `crazygames.com/preview`) offers the most realistic version of CrazyGames.com. After you've finished integrating the SDK, create a new game on the Developer Portal, upload your files, and you will be able to preview your game. Obtaining a working Xsolla token is possible only here.

### HTML5 environments

- The `localhost` and `127.0.0.1` domains are considered **local** environments. Advertisements are not available; an overlay text is displayed instead. For other events such as happy time, gameplay start, etc. consult the console output. If you use a different domain/IP for local development, you can enforce the local environment by appending the `?useLocalSdk=true` query parameter to the URL.
- On CrazyGames domains the SDK has the **`crazygames`** environment, where it functions properly.
- On any other domain (including your own domain on which you may host your game), `init()` waits 7 seconds for a reply from CrazyGames before it resolves, and the SDK then has the **`disabled`** environment. All calls to the SDK methods will throw an error. To prevent this, check which environment the SDK is running in and avoid using it outside the `local` or `crazygames` environments.
- Before `init()` resolves, the environment is **`uninitialized`** on every domain.

The environment can be retrieved like this:

```js
window.CrazyGames.SDK.environment;
```
