# Leaderboards API

Server-side score submission. For the leaderboard configuration and the client-side alternative, see [Leaderboards](08-leaderboard-intor.md).

## Overview

The Leaderboard API allows game developers to submit player scores directly from their backend servers to CrazyGames leaderboards. It is designed for games that need to validate scores server-side before submitting them.

Key features:

- Authentication using API keys
- Batch score submissions (up to 100 scores per request)
- Higher rate limits compared to client-side submissions
- Partial success support (individual score failures don't block the entire batch)
- Detailed error responses with only the failed scores returned, including the original score data

## Endpoint

```http
POST https://leaderboard.crazygames.com/leaderboard/scores
```

## Authentication

Authentication is performed via an API key sent in the request header.

### Headers

| Header         | Required | Value              |
| -------------- | -------- | ------------------ |
| `X-API-Key`    | Yes      | The game's API key |
| `Content-Type` | Yes      | `application/json` |

> [!CAUTION]
> **API key security**
>
> The API key is unique to the game and can be found in the Developer Portal under the **Leaderboard** tab of your game (only visible for games with leaderboards enabled). Keep this key secret.

### Authentication errors

| Status code        | Response                   | Description |
| ------------------ | -------------------------- | ----------- |
| `401 Unauthorized` | `{"error": "Unauthorized"}` | Missing, invalid format, or unrecognized API key |

## Rate limiting

The endpoint implements rate limiting to prevent abuse:

- **Limit:** 1000 requests per 60 seconds per API key
- **Response:** `429 Too Many Requests` when the limit is exceeded

## Request format

### Body structure

The request body must be a JSON object containing a `scores` array. The maximum batch size is 100 scores per request.

```jsonc
{
  "scores": [
    {
      "userId": "string",
      "score": number,
      "timestamp": "ISO 8601 string (e.g., 2026-04-07T12:39:32.989Z)"
    }
  ]
}
```

### Score object fields

| Field       | Type   | Required | Description |
| ----------- | ------ | -------- | ----------- |
| `userId`    | string | Yes      | Unique identifier of the user (obtained by verifying and decoding the user token on your backend). |
| `score`     | number | Yes      | The score value (must be a finite number). |
| `timestamp` | string | Yes      | ISO 8601 timestamp of when the score was achieved. Must include date, time, and timezone (e.g. `2026-04-07T12:39:32.989Z`). Cannot be in the future. |

## Response format

### Response status codes

| Status            | Condition |
| ----------------- | --------- |
| `200 OK`          | Scores were processed (check `errors` for individual failures). |
| `400 Bad Request` | The request payload is invalid, or score format/timestamp validation failed. |

```jsonc
{
  "success": boolean,
  "total": number,
  "successCount": number,
  "failureCount": number,
  "errors": [
    {
      "score": object,
      "type": "string"
    }
  ]
}
```

### Response fields

| Field          | Type    | Description |
| -------------- | ------- | ----------- |
| `success`      | boolean | `true` if all scores succeeded, `false` if any failures occurred. |
| `total`        | number  | Total number of scores processed. |
| `successCount` | number  | Number of successfully submitted scores. |
| `failureCount` | number  | Number of failed score submissions. |
| `errors`       | array   | Only the failed scores, with their error details. |

### Error object

| Field   | Type   | Description |
| ------- | ------ | ----------- |
| `score` | object | The original score object that was submitted, exactly as received. |
| `type`  | string | The error type (see [Error types](#error-types)). |

### Error types

| Type                    | Description |
| ----------------------- | ----------- |
| `no-active-season`      | No active leaderboard season for this game. |
| `user-not-found`        | The user ID does not exist in the system. |
| `privacy-disabled`      | The user has disabled leaderboards in their privacy settings. |
| `validation`            | Score validation failed (score out of range, invalid timestamp, or invalid format). |
| `internal-server-error` | Database or unknown internal error. |

### Error responses

| Status code                 | Response body | Description |
| --------------------------- | ------------- | ----------- |
| `400 Bad Request`           | `{"error": "Request body must contain a scores array"}` | Missing `scores` field. |
| `400 Bad Request`           | `{"error": "Scores must be an array"}` | `scores` is not an array. |
| `400 Bad Request`           | `{"error": "Scores must be a non-empty array"}` | Empty `scores` array. |
| `400 Bad Request`           | `{"error": "Batch size must not exceed 100 scores"}` | Batch size exceeds the maximum of 100. |
| `400 Bad Request`           | Standard response with `errors` array | Some scores failed format/timestamp validation (entire batch rejected). |
| `401 Unauthorized`          | `{"error": "Unauthorized"}` | Missing or invalid API key. |
| `429 Too Many Requests`     | `{"error": "Too Many Requests"}` | Rate limit exceeded. The `Retry-After` response header contains the number of seconds to wait before retrying. |
| `500 Internal Server Error` | `{"error": "Internal Server Error"}` | Unexpected server error. |

## Example requests

### Batch score submission

```bash
curl -X POST https://leaderboard.crazygames.com/leaderboard/scores \
  -H "X-API-Key: api-key-here" \
  -H "Content-Type: application/json" \
  -d '{
    "scores": [
      {
        "userId": "user123",
        "score": 1500,
        "timestamp": "2026-03-25T10:30:00.000Z"
      },
      {
        "userId": "user456",
        "score": 2000,
        "timestamp": "2026-03-25T10:31:00.000Z"
      },
      {
        "userId": "user789",
        "score": 1750,
        "timestamp": "2026-03-25T10:32:00.000Z"
      }
    ]
  }'
```

### Success response example (200 OK)

When all scores succeed:

```json
{
  "success": true,
  "total": 3,
  "successCount": 3,
  "failureCount": 0,
  "errors": []
}
```

### Partial success response example (200 OK)

When some scores fail to be processed (e.g. `user-not-found`) but others succeed:

```json
{
  "success": false,
  "total": 3,
  "successCount": 2,
  "failureCount": 1,
  "errors": [
    {
      "score": {
        "userId": "user456",
        "score": 2000,
        "timestamp": "2026-03-25T10:31:00.000Z"
      },
      "type": "user-not-found"
    }
  ]
}
```

> [!WARNING]
> **Validation errors abort the entire batch**
>
> If any score in the batch fails format or timestamp validation (invalid field types, missing fields, future timestamp), the entire batch is rejected: no scores are processed and `successCount` is `0`.
>
> In this case `failureCount` reflects the total number of scores submitted (the entire batch), while `errors` contains only the scores that failed validation (not the valid scores that were collaterally rejected). Fix the validation errors listed in `errors`, then re-submit the entire original batch.
>
> Non-validation errors (`user-not-found`, `privacy-disabled`, `no-active-season`) are per-score and allow partial success.

### All failures response example (200 OK)

When all scores fail due to per-score errors:

```json
{
  "success": false,
  "total": 3,
  "successCount": 0,
  "failureCount": 3,
  "errors": [
    {
      "score": {
        "userId": "user123",
        "score": 1500,
        "timestamp": "2026-03-25T10:30:00.000Z"
      },
      "type": "no-active-season"
    },
    {
      "score": {
        "userId": "user456",
        "score": 2000,
        "timestamp": "2026-03-25T10:31:00.000Z"
      },
      "type": "user-not-found"
    },
    {
      "score": {
        "userId": "user789",
        "score": 1750,
        "timestamp": "2026-03-25T10:32:00.000Z"
      },
      "type": "privacy-disabled"
    }
  ]
}
```

## Best practices

### 1. Batch multiple scores

For better performance, submit multiple scores in a single request when possible. The maximum batch size is 100 scores per request.

```js
const scores = [
  { userId: 'user123', score: 1500, timestamp: '2026-03-25T10:30:00.000Z' },
  { userId: 'user456', score: 2000, timestamp: '2026-03-25T10:31:00.000Z' },
  // ...
];

// If you have more than 100 scores, split them into chunks
const BATCH_SIZE = 100;
for (let i = 0; i < scores.length; i += BATCH_SIZE) {
  const batch = scores.slice(i, i + BATCH_SIZE);
  await submitScores({ scores: batch });
}
```

### 2. Handle partial failures

Always check the `errors` array in the response:

```js
const response = await submitScores({ scores });

if (!response.success || response.errors.length > 0) {
  // some scores failed
  response.errors.forEach(error => {
    console.error(`Score submission failed:`, {
      userId: error.score.userId,
      score: error.score.score,
      errorType: error.type
    });
  });
}
```

### 3. Respect rate limits

Implement exponential backoff when receiving `429` responses:

```js
async function submitWithRetry(scores, maxRetries = 3) {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await submitScores({ scores });
    } catch (error) {
      if (error.response?.status === 429 && attempt < maxRetries - 1) {
        const retryAfter = parseInt(error.response.headers['retry-after']) || 60;
        await new Promise(resolve => setTimeout(resolve, retryAfter * 1000));
      } else {
        throw error;
      }
    }
  }
}
```

### 4. Validate scores before submission

Ensure scores meet the game's leaderboard configuration (min/max values) before submitting:

```js
function isValidScore(score, minScore, maxScore) {
  return Number.isFinite(score) && score >= minScore && score <= maxScore;
}

const validScores = allScores.filter(s =>
  isValidScore(s.score, 0, 999999)
);
```

### 5. Use accurate timestamps

Always use the actual time when the score was achieved, not when you submit it, as it is used to sort rankings:

```js
// when score is achieved
const scoreData = {
  userId: user.id,
  score: finalScore,
  timestamp: new Date().toISOString()
};

// later, when submitting (timestamp remains unchanged)
await submitScores({ scores: [scoreData] });
```

## Complete implementation example

A complete implementation example with error handling and best practices:

> [!NOTE]
> The original example uses `https://userportal.crazygames.com` as the default `baseURL`, while the [endpoint](#endpoint) above is on `https://leaderboard.crazygames.com`. Check which host is correct before using it.

```js
const axios = require('axios');

class CrazyGamesScoreAPI {
  constructor(apiKey, options = {}) {
    this.apiKey = apiKey;
    this.baseURL = options.baseURL || 'https://userportal.crazygames.com';
    this.maxRetries = options.maxRetries || 3;
    this.maxBatchSize = 100; // Maximum batch size enforced by the API
  }

  async submitScores(scores) {
    try {
      const response = await axios.post(
        `${this.baseURL}/leaderboard/scores`,
        { scores },
        {
          headers: {
            'X-API-Key': this.apiKey,
            'Content-Type': 'application/json'
          }
        }
      );

      return response.data;
    } catch (error) {
      if (error.response) {
        if (error.response.status === 400 && error.response.data?.errors) {
          return error.response.data;
        }
        switch (error.response.status) {
          case 401:
            throw new Error('Invalid API key');
          case 429: {
            const retryAfter = parseInt(error.response.headers['retry-after']) || 60;
            const rateLimitError = new Error('Rate limit exceeded');
            rateLimitError.retryAfter = retryAfter;
            throw rateLimitError;
          }
          case 400:
            throw new Error(`Bad request: ${error.response.data.error}`);
          default:
            throw new Error(`API error: ${error.response.status}`);
        }
      }
      throw error;
    }
  }

  async submitScoresWithRetry(scores) {
    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      try {
        return await this.submitScores(scores);
      } catch (error) {
        if (error.message === 'Rate limit exceeded' && attempt < this.maxRetries - 1) {
          const delay = (error.retryAfter || 60) * 1000;
          await new Promise(resolve => setTimeout(resolve, delay));
        } else {
          throw error;
        }
      }
    }
  }

  async submitSingleScore(userId, score, timestamp = new Date().toISOString()) {
    return this.submitScores([{
      userId,
      score,
      timestamp
    }]);
  }

  async submitLargeBatch(scores) {
    const results = [];

    // Split into chunks of maxBatchSize
    for (let i = 0; i < scores.length; i += this.maxBatchSize) {
      const batch = scores.slice(i, i + this.maxBatchSize);
      const batchResult = await this.submitScoresWithRetry(batch);
      results.push(batchResult);
    }

    // Combine results
    return {
      success: results.every(r => r.success),
      total: results.reduce((sum, r) => sum + r.total, 0),
      successCount: results.reduce((sum, r) => sum + r.successCount, 0),
      failureCount: results.reduce((sum, r) => sum + r.failureCount, 0),
      errors: results.flatMap(r => r.errors)
    };
  }

  validateScore(score, minScore, maxScore) {
    return Number.isFinite(score) && score >= minScore && score <= maxScore;
  }
}

// usage
const api = new CrazyGamesScoreAPI('api-key');

// submit single score
try {
  const result = await api.submitSingleScore('user123', 1500);
  console.log('Score submitted:', result);
} catch (error) {
  console.error('Failed to submit score:', error.message);
}

// submit batch with retry
try {
  const batchResult = await api.submitScoresWithRetry([
    { userId: 'user1', score: 100, timestamp: new Date().toISOString() },
    { userId: 'user2', score: 200, timestamp: new Date().toISOString() },
    { userId: 'user3', score: 300, timestamp: new Date().toISOString() }
  ]);

  if (!batchResult.success) {
    console.warn(`${batchResult.failureCount} scores failed`);
    batchResult.errors.forEach(error => {
      console.error(`Failed: ${error.score.userId} - ${error.type}`);
    });
  }
} catch (error) {
  console.error('Failed to submit batch:', error.message);
}

// submit large batch (automatically splits into chunks of 100)
try {
  const largeScoreArray = [
    { userId: 'user1', score: 1500, timestamp: '2026-03-25T10:30:00.000Z' },
    { userId: 'user2', score: 2000, timestamp: '2026-03-25T10:31:00.000Z' },
    // ... 250 scores total
  ];

  const result = await api.submitLargeBatch(largeScoreArray);
  console.log(`Submitted ${result.total} scores: ${result.successCount} succeeded, ${result.failureCount} failed`);
} catch (error) {
  console.error('Failed to submit large batch:', error.message);
}
```

## Troubleshooting

### Getting 401 Unauthorized

Possible causes:

- Missing `X-API-Key` header
- Invalid API key format
- API key not associated with any game

**Solution:** verify that the API key is correct and properly set in the request header.

### Scores failing with validation errors

Possible causes:

- Scores have invalid field types or values
- Missing required fields (`userId`, `score`, `timestamp`)
- Invalid timestamp format

**Solution:** check the `errors` array in the response to see exactly which scores failed and why. Each error object contains the original score data and the error type.

### Scores failing with `user-not-found`

**Possible cause:** the provided `userId` does not exist in the CrazyGames system.

**Solution:** make sure you use the correct user ID obtained from the user token.

### Scores showing as failed with `validation`

Possible causes:

- Score values exceed the minimum or maximum values configured for the leaderboard
- Invalid timestamp format

**Solution:** check the leaderboard configuration in the Developer Portal and make sure scores fall within the allowed range. Verify that timestamps are valid.

### Getting 429 Too Many Requests

**Possible cause:** exceeding the rate limit of 1000 requests per 60 seconds.

**Solution:** batch scores to reduce request frequency and add retry logic with exponential backoff.

### Scores not appearing on the leaderboard

Possible causes:

- No active season configured for the game (`no-active-season`)
- User ID does not exist (`user-not-found`)
- User has disabled leaderboards in their settings (`privacy-disabled`)
- Score failed validation (`validation`)
- An internal server error occurred (`internal-server-error`)

**Solution:** check the response `errors` array for the details of each failed score submission.

### Getting 400 Bad Request – "Batch size must not exceed 100 scores"

**Possible cause:** submitting more than 100 scores in a single request.

**Solution:** split the scores into batches of 100 or fewer. The `submitLargeBatch` method from the implementation example above does this automatically.
