# User

The `user` module provides account functionality that you can use to authenticate a user in your game. CrazyGames players who are logged in on the platform can play games that require a user account without having to register in the game. They are also logged in automatically in the game on other devices where they use the same CrazyGames account.

The account integration page describes the possible user integration scenarios. Each section below is tagged with the scenario it applies to (*Basic Implementation*, *Full Implementation*, or *Guideline*).

## Getting started

After reading the SDK Introduction page, the user module can be accessed like this:

```js
window.CrazyGames.SDK.user;
```

## Check availability

*Basic Implementation · Full Implementation*

The user account functionality is not available on other domains that embed your CrazyGames game. Before using any user account features, always ensure that the user account system is available.

```js
const available = window.CrazyGames.SDK.user.isUserAccountAvailable;
console.log("User account system available", available);
```

## Get current user

*Basic Implementation · Full Implementation*

Retrieve the user currently logged in to CrazyGames with the following method:

```js
const user = await window.CrazyGames.SDK.user.getUser();
console.log("Get user result", user);
```

If the user is not logged in to CrazyGames, the returned user is `null`.

> [!CAUTION]
> **User ID**
>
> The user ID `__dangerousUserId` must not be used for authentication. Anyone can easily inject malicious code in the browser, including user IDs, and gain access to other user accounts. For authentication, use the [user token](#get-user-token).

The returned user object looks like this:

```js
{
    "__dangerousUserId": "GAR5irLOPebfbol3QXww2WL1Ja61",
    "username": "SingingCheese.TLNU", // 6-20 chars (alphanumeric, period, underscores)
    "profilePictureUrl": "https://images.crazygames.com/userportal/avatars/4.png"
}
```

CrazyGames usernames are 6–20 characters and can contain letters, numbers, period and underscore.

## System info

*Basic Implementation · Full Implementation*

System info can be retrieved like this:

```js
const systemInfo = window.CrazyGames.SDK.user.systemInfo;
```

The response looks like this:

```js
{
    "countryCode": "US",
    "locale": "en-US",
    "device": {
        // possible values: "desktop", "tablet", "mobile"
        "type": "desktop"
    },
    "os": {
        // format: see ua-parser-js (https://github.com/faisalman/ua-parser-js)
        "name": "Windows",
        "version": "10"
    },
    "browser": {
        // format: see ua-parser-js (https://github.com/faisalman/ua-parser-js)
        "name": "Chrome",
        "version": "107.0.0.0"
    },
    "applicationType": "web" // possible values: "google_play_store", "apple_store", "pwa", "web"
}
```

> [!WARNING]
> If you want to set the language of the game automatically based on the user's location, use the `locale` field.

## Get friends

*Basic Implementation · Full Implementation*

Retrieve the current user's friends like this:

```js
try {
    // page starts at 1, max size is 50
    const friendsPage = await window.CrazyGames.SDK.user.listFriends({ page: 1, size: 10 });
    console.log("List friends result", friendsPage);
} catch (e) {
    console.log("Error:", e);
}
```

The response looks like this:

```json
{
    "friends": [
        {
            "id": "Uvqz2K6p7qOG9BMW0gW3Lso6lC02",
            "username": "SunMedusa.cWV0",
            "profilePictureUrl": "https://images.crazygames.com/userportal/avatars/16.png"
        }
    ],
    "page": 1,
    "size": 10,
    "hasMore": false,
    "total": 1
}
```

Possible error codes:

| Code                   | Meaning |
| ---------------------- | ------- |
| `userNotAuthenticated` | The user is not logged in to CrazyGames. |
| `rateLimited`          | Method calls are limited to one every 250 ms. |
| `requestInProgress`    | Only one active call is allowed. |
| `unexpectedError`      | Any other error. |

## Get user token

*Basic Implementation · Full Implementation*

The user token contains the `userId` of the player currently logged in to CrazyGames, as well as other useful information (`username`, `profilePictureUrl`, etc.). Send it to your server when required, and verify/decode it there to extract the `userId`. This is useful for linking user accounts, for example with a `crazyGamesId` column in your user table populated with the user id from the token.

Retrieve the user token with the following method:

```js
try {
    const token = await window.CrazyGames.SDK.user.getUserToken({ signingKeyType: "IN_GAME_AUTH" });
    console.log("Get token result", token);
} catch (e) {
    console.log("Error:", e);
}
```

> [!IMPORTANT]
> **Upgrade to the `IN_GAME_AUTH` signing key**
>
> The token can be signed with one of the following keys:
>
> - `IN_GAME_AUTH` – the recommended key. Its public key is available in the JWKS at <https://userportal.crazygames.com/.well-known/jwks.json>.
> - `IN_GAME_AUTH_LEGACY` – the legacy key, used when no signing key is provided, for backwards compatibility. Its public key is hosted at <https://sdk.crazygames.com/publicKey.json>.
>
> If your game calls `getUserToken` without a signing key, upgrade it to request the token with the `IN_GAME_AUTH` key, as shown above, and update your server to verify the token with the JWKS. Use the same signing key for all calls in your game, since the SDK caches the token until it is about to expire.

The token has a lifetime of 1 hour. The method handles the token refresh. Don't store the token; always call this method when the token is required.

Possible error codes:

| Code                   | Meaning |
| ---------------------- | ------- |
| `userNotAuthenticated` | The user is not logged in to CrazyGames. |
| `unexpectedError`      | Any other error. |

## Verify the token

The returned token can be decoded for testing purposes on [jwt.io](https://jwt.io).

The token payload contains the following data:

```js
{
    "userId": "UOuZBKgjwpY9k4TSBB2NPugbsHD3",
    "gameId": "20267",
    "username": "RustyCake.ZU9H", // 6-20 chars (alphanumeric, period, underscores)
    "profilePictureUrl": "https://images.crazygames.com/userportal/avatars/16.png",
    "iat": 1670328680,
    "exp": 1670332280
}
```

> [!CAUTION]
> **Do not decrypt tokens on the client**
>
> Decrypting the user token on the client side is insecure. The typical info you need on the front-end (username, avatar) can easily be obtained with the `getUser` method.

When you need to authenticate requests with your server, send the token together with the requests.

> [!WARNING]
> **Make sure the token belongs to your game**
>
> Besides verifying the token signature, your server must also check that the `gameId` from the token payload matches your game ID. Otherwise, a token generated in another game could be used to sign in to your game as that user. Your game ID is on the Developer Portal, below the game name on your game's page.

The public keys used to verify the token are published as a JSON Web Key Set (JWKS) at <https://userportal.crazygames.com/.well-known/jwks.json>. The JWKS contains both signing keys, and the `kid` field of the token header tells which one was used to sign the token: `ingame-auth` for `IN_GAME_AUTH`, and `ingame-auth-legacy` for `IN_GAME_AUTH_LEGACY`. Most JWT libraries can fetch and cache the JWKS for you and pick the right key based on the `kid`.

Below is a TypeScript example using the [`jose`](https://github.com/panva/jose) library to decode and verify the token:

```ts
import { createRemoteJWKSet, jwtVerify } from "jose";

export interface CrazyTokenPayload {
    userId: string;
    gameId: string;
    username: string; // 6-20 chars (alphanumeric, period, underscores)
    profilePictureUrl: string;
}

// Your game ID, available on the Developer Portal below the game name
const MY_GAME_ID = "YOUR_GAME_ID";

const crazyGamesJWKS = createRemoteJWKSet(
    new URL("https://userportal.crazygames.com/.well-known/jwks.json"),
);

export const DecodeCGToken = async (
    token: string,
): Promise<CrazyTokenPayload> => {
    const { payload } = await jwtVerify(token, crazyGamesJWKS, {
        algorithms: ["RS256"],
    });
    const crazyPayload = payload as unknown as CrazyTokenPayload;
    if (crazyPayload.gameId !== MY_GAME_ID) {
        throw new Error("The CrazyGames token belongs to another game");
    }
    return crazyPayload;
};
```

> [!NOTE]
> The original page has a collapsed section, *"Verify tokens signed with the legacy key"*, whose content was not captured in this copy.

## Auth prompt

*Basic Implementation · Full Implementation*

Calling this method displays the log in / register popup on CrazyGames. The user can log in to an existing account or create a new one. The method returns the user object.

```js
try {
    const user = await window.CrazyGames.SDK.user.showAuthPrompt();
    console.log("Auth prompt result", user);
} catch (e) {
    console.log("Error:", e);
}
```

Possible error codes:

| Code                       | Meaning |
| -------------------------- | ------- |
| `showAuthPromptInProgress` | An auth prompt is already open on the website. |
| `userAlreadySignedIn`      | The user is already logged in. |
| `userCancelled`            | The user closed the auth prompt without logging in or registering. |

## Auth listener

*Guideline*

You can register user auth listeners that are triggered when the player logs in to CrazyGames. A log out doesn't trigger the auth listeners, since the entire page is refreshed when the player logs out.

```js
const listener = (user) => console.log("User changed", user);

// to add a listener
window.CrazyGames.SDK.user.addAuthListener(listener);

// to remove a listener
window.CrazyGames.SDK.user.removeAuthListener(listener);
```

After detecting a login with the auth listener, if you use the CrazyGames account as an identifier, fetch the user's progress from your back-end.

If you rely on the data module or automatic progress save, the platform automatically reloads the game in case of a login.

## Account link prompt

*Guideline*

To support advanced account use cases, you need to handle account linking between the CrazyGames account and other providers. See the User linking page for more about user account linking.

To request the user's permission to link their CrazyGames account to the in-game account, use the provided account link modal instead of implementing it yourself. This gives players a standard modal.

Display the modal by calling the following method:

```js
try {
    const response = await window.CrazyGames.SDK.user.showAccountLinkPrompt();
    console.log("Link account response", response);
} catch (e) {
    console.log("Error:", e);
}
```

The response object is either `{ "response": "yes" }` or `{ "response": "no" }`.

Possible error codes:

| Code                              | Meaning |
| --------------------------------- | ------- |
| `showAccountLinkPromptInProgress` | The link account modal is already displayed. |
| `userNotAuthenticated`            | The user is not logged in to CrazyGames. |

## Local testing

*Basic Implementation · Full Implementation*

When the SDK is in the local environment (on `127.0.0.1` or `localhost`), it returns hardcoded default values for the method calls in the user module.

Customize the returned local values by appending these query parameters:

| Query parameter                  | Affects                  | Accepted values |
| -------------------------------- | ------------------------ | --------------- |
| `?user_account_available=false`  | `isUserAccountAvailable` | `false` (default is `true`) |
| `?show_auth_prompt_response=`    | `showAuthPrompt`         | `user1`, `user2`, `user_cancelled` |
| `?link_account_response=`        | `showAccountLinkPrompt`  | `yes`, `no`, `logged_out` |
| `?user_response=`                | `getUser`                | `user1`, `user2`, `logged_out` |
| `?token_response=`               | `getUserToken`           | `user1`, `user2`, `expired_token` (returns an expired token), `logged_out` |

By default, `getUser` returns `user1`, `getUserToken` returns the token for `user1`, `showAccountLinkPrompt` returns `yes`, `showAuthPrompt` returns `user1`, and `isUserAccountAvailable` returns `true`.
