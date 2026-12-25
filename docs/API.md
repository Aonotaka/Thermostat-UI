# API

JSON over HTTP. The types and validation are in [`shared/contract.ts`](../shared/contract.ts).

## `GET /api/status`

```json
{
  "currentTempC": 22.5,
  "humidityPct": 45,
  "targetTempC": 21.0,
  "mode": "heat",
  "fanSpeed": "med",
  "online": true,
  "lastUpdated": "2026-12-24T21:00:00Z"
}
```

| Field | Values |
| --- | --- |
| `currentTempC`, `humidityPct` | number, or `null` when there is no reading |
| `targetTempC` | 16–30 in steps of 0.5 |
| `mode` | `off`, `heat`, `cool` |
| `fanSpeed` | `low`, `med`, `high`, `auto` |
| `online` | `false` when the ESP32 is running but the fan coil board does not answer it |
| `lastUpdated` | when the board last answered; empty until the clock is set |
| `simulated` | optional; `true` makes the app show a **Demo** badge |

## `POST /api/control`

Send any of `targetTempC`, `mode` and `fanSpeed`. The reply is the full new status.

```json
{ "targetTempC": 21.5, "fanSpeed": "high" }
```

Temperatures are clamped and rounded. Bad values get `400`, a missing `Content-Type: application/json` gets
`415`, and the ESP32 replies `503` if the fan coil is not answering.

## `GET` and `PUT /api/schedule`

`PUT` replaces the whole schedule, which must contain all four periods. Times are local to the thermostat.

```json
{
  "periods": [
    { "id": "morning", "enabled": true, "start": "07:00", "targetTempC": 21.5 },
    { "id": "day", "enabled": false, "start": "09:00", "targetTempC": 20 },
    { "id": "evening", "enabled": true, "start": "17:00", "targetTempC": 22 },
    { "id": "sleep", "enabled": true, "start": "22:30", "targetTempC": 19 }
  ]
}
```

The thermostat runs the schedule, not the phone. Each period sets the target once when it starts, so a manual
change lasts until the next one. Saving an edit to the period in force applies it at once.

## How the app uses it

The app asks for the status every 2.5 seconds while it is on screen, which is also how one phone sees the
other's changes. There is no WebSocket. Changes wait 300 ms for further taps, then go out as one request.
