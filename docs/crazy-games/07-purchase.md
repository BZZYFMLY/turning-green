# In-game purchases

*Full Implementation*

CrazyGames has partnered with Xsolla to offer a more convenient way to integrate in-game purchases.

> [!WARNING]
> In-game purchases are an **invite-only** feature. If you are interested in using them, get in touch with CrazyGames.

- In-game purchases should be available only for signed-in users. Guest users should not be able to purchase items.
- You need to integrate the User module if your game has a back-end, or the Data module, to save user progress securely.
- If your game uses Xsolla or another external payment flow, only show it when `store.isAvailable` is `true`. Inside the CrazyGames App, players can only pay on app versions and in store countries that support it.

## Getting started

When using the Xsolla SDK, and once you are invited to the CrazyGames Xsolla project dashboard, you need one of the following ways of authentication:

1. **Standard – linked to CrazyGames user accounts**
   - Create your game on the Developer Portal and contact CrazyGames so they can generate credentials for the token.
   - Use the token received from the SDK's `getXsollaUserToken()` method. It generates a custom Xsolla token that you use with the Xsolla SDK. Purchases are linked to the CrazyGames user account automatically (see Account integration requirements).
2. **Custom – linked to your in-game accounts**
   - Generate the necessary Xsolla credentials yourself in the CrazyGames Xsolla project dashboard, and use the Xsolla SDK with them.
   - Orders must reference the CrazyGames `userId` (see the User module). Either use the CrazyGames `userId` as the user identifier when registering an order, or pass `crazyGamesUserId` with the CrazyGames user ID in the `custom_parameters`.

## Get Xsolla token

> [!IMPORTANT]
> **Set-up required**
>
> This method requires set-up on the CrazyGames side, otherwise it will not work. If you are interested in using it, get in touch with CrazyGames.

To use Xsolla with the custom-generated token, retrieve the Xsolla token like this:

```js
try {
    const token = await window.CrazyGames.SDK.user.getXsollaUserToken();
    console.log("Get Xsolla token result", token);
} catch (e) {
    console.log("Error:", e);
}
```

Retrieve the token every time before using it, since tokens are usually short-lived (for example only 1 hour). The SDK handles the token refresh.

After retrieving the token, use it like this:

```js
// obtain player's inventory example
// xsollaProjectId will be provided by CrazyGames
const resp = await fetch(
    `https://store.xsolla.com/api/v2/project/${xsollaProjectId}/user/inventory/items`,
    {
        method: "GET",
        headers: {
            Authorization: `Bearer ${token}`,
        },
    }
);
```

You don't need to handle any Xsolla login functionality: Xsolla automatically creates the user account with the user ID included in the token, which is the ID of the CrazyGames user. All purchases made with the token are therefore linked to the CrazyGames user account.

## Registering orders

For the typical use case, use the Shop Builder API offered by Xsolla. See these resources, and check the [requirements](#requirements) below:

- Get started selling virtual goods (Xsolla docs)
- Shop Builder API documentation (Xsolla docs)

> [!WARNING]
> If you integrate Xsolla without `getXsollaUserToken()`, make sure to pass the CrazyGames `userId` in your orders, either as the main user identifier or in the `custom_parameters`. See [Getting started](#getting-started).

## Testing

The `getXsollaUserToken()` method works only on CrazyGames.com. You can preview your game through the Developer Portal.

For initial testing, use sandbox orders, which allow purchasing items with fake money. When you submit the game, make sure sandbox orders are disabled.

## Order tracking

Order tracking through the SDK is optional.

When using Xsolla, you will mostly deal with 3 order statuses:

- `new`
- `done`
- `canceled`

Every time an order has been successfully completed (`done`), call the analytics module:

```js
// order must be a JSON object
window.CrazyGames.SDK.analytics.trackOrder("xsolla", order);
```

You can obtain the order, for example, from the Xsolla Order endpoint.

Tracking `new` and `canceled` orders is also encouraged, as these may be useful in the future.

## Requirements & guidelines

### Requirements

- Use the CrazyGames account ID to register purchases.
- Ensure there is a working **close** button to close the PayStation widget, so players can resume their session properly.
- If your PayStation opens in a new tab (desktop and/or mobile), notify players (via text only) on the in-game shop page that they should allow browser popups.
- Hide any **"Back to the game"** hyperlink after a successful payment to avoid confusing players. Do this by setting the *Manual redirect condition* to *None* in the Settings under the PayStation menu of your Xsolla project dashboard.
- Make sure your game handles payment statuses correctly, to avoid charging players without crediting them (for example when they close the window during payment processing). Rely on one of these options:
  - **Webhooks** – get notified on your API about the order status. Xsolla calls the webhook when various events occur, for example `order_paid`. If you don't have an API, you can use the Webhooks API.
  - **Inventory** – contains all items purchased by the user. It's the safest way to retrieve player purchases.
  - **Client-side order tracking** – useful for continuously monitoring the order and instantly adding the item to the player when the purchase completes, but it needs to be validated through Webhooks or Inventory. Avoid navigating away from the shop screen while the purchase hasn't been attributed yet.
- If your game supports purchases on the web version and is mobile friendly, hide or disable those UI elements when the game is opened in the CrazyGames App, so players are not sent into an unsupported flow.

### Common mistakes

- The integration is complex. Consider the embeddable widget Xsolla provides for a simpler integration.
- On mobile, the **Back** button is sometimes hidden.
- Players can accidentally close the Xsolla window by clicking outside the overlay or pressing <kbd>Esc</kbd>. Disable `closeByClick` and `closeByKeyboard`.
  - **Unity:** in `Assets/Xsolla/Core/Plugins/paystation.jslib`, add `closeByClick: false` and `closeByKeyboard: false` to the options.

### Lootbox and similar mechanics

CrazyGames does not adhere to any specialized definition of loot boxes or similar mechanics. A *loot box* is a mechanic where a player receives a random item or set of random items, usually in a sealed "box" or "container" that can be opened either for free or for in-game/real currency. From a restriction standpoint, the main concern is purchasing items with hidden random content when they:

- are bought for money, or
- are bought for virtual currency that can be purchased for money.

Other cases that may lead to restrictions are considered case by case, but the ones above are the most common.

"Other loot boxes" (loot box mechanics) include "wheel of fortune", card packs, etc., i.e. mechanics with similar elements: hidden content, randomness of item drops, and monetization (for example, purchasing attempts to spin the wheel).

If the game includes loot boxes / loot box mechanics, the following territories are subject to sales restrictions:

- **Belgium, China, Netherlands, Serbia, Slovakia.**
- **Taiwan, South Korea** – additionally, if the acquisition probabilities (in percent) of items obtained from loot boxes or similar mechanics are **not** disclosed. This refers to individual items with the same value (weight), not to item categories where item weights may differ.
- **Japan** – additionally, if:
  - the user receives an item from the loot box with a value lower than the price paid for the loot box (the item must be worth at least the price of the loot box), or
  - the project's Terms of Service do not prohibit real money trading (RMT) and trading between players on secondary markets.
