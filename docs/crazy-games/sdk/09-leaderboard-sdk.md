# Leaderboards SDK

Client-side score submission. For the leaderboard configuration and the server-side alternative, see [Leaderboards](08-leaderboard-intor.md).

## Score reporting

Start by encrypting the score. This is crucial to make it harder for hackers to tamper with your leaderboard.

```js
export async function encryptScore(score, encryptionKey) {
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const algorithm = { name: "AES-GCM", iv: iv };

    const keyBytes = new Uint8Array(
        atob(encryptionKey)
            .split("")
            .map((c) => c.charCodeAt(0)),
    );

    const cryptoKey = await window.crypto.subtle.importKey("raw", keyBytes, algorithm, false, ["encrypt"]);

    const dataBuffer = new TextEncoder().encode(score.toString());
    const encryptedBuffer = await window.crypto.subtle.encrypt(algorithm, cryptoKey, dataBuffer);

    const combined = new Uint8Array(iv.length + encryptedBuffer.byteLength);
    combined.set(iv);
    combined.set(new Uint8Array(encryptedBuffer), iv.length);

    return btoa(String.fromCharCode(...combined));
}
```

Then submit the score. You need to pass both the encrypted and the plain score:

```js
const encryptionKey = "your-32-byte-base64-key-here";

// Encrypt the score
const finalScore = 152.1;
const encryptedScore = await encryptScore(finalScore, encryptionKey);

// Submit the score
CrazyGames.SDK.user.submitScore({
    encryptedScore: encryptedScore,
    score: finalScore,
});
```

## Testing

You can test your leaderboard integration in the preview tool on the Developer Portal (Leaderboard QA Tool).

- When your game submits a score, a `submitScore` message appears in the logs and in the browser console.
- To avoid hacking, the server response is always successful; validation is applied in the CrazyGames back-end.
