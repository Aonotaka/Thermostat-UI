# Condo Thermostat

A phone app for our Unilux fan coil thermostat, talking to an ESP32 over home Wi-Fi.

## Run it

Needs Node 22.18 or newer.

```bash
npm install
```

```bash
npm run dev
```

This starts the app together with a mock thermostat, so everything works without hardware.

## Preview it on a phone

With the phone on the same Wi-Fi, open the **Network** address that `npm run dev` prints, such as
`http://192.168.1.20:5173`.

To see every state, open Settings (the sliders icon), turn on **Demo mode**, then try Heat, Cool, Off and the
fan speeds. **Pretend it's unplugged** shows the offline message after 10 seconds.

If the phone can't connect, your computer's firewall is probably blocking Node.

## Install it on a phone

- **iPhone:** in Safari, Share → Add to Home Screen.
- **Android:** in Chrome, ⋮ → Add to Home screen → Install.

Browsers only allow a full install (service worker, opening without a network) from an `https://` address.
Over plain `http://`, iPhones still open the app full screen, but Android only adds a bookmark that keeps the
browser bar. That decides how to host it:

| Where the app lives | iPhone | Android |
| --- | --- | --- |
| **On the ESP32.** Nothing else to run. See [firmware](firmware/README.md). | Full screen | Bookmark with browser bar |
| **On an always-on computer** (such as a Raspberry Pi) with HTTPS. | Full install | Full install |
| **On a public web host**, with the thermostat's address in Settings. | Cannot reach the thermostat | Works if Chrome is allowed to access the local network |

For the second option, [Tailscale](https://tailscale.com) is a simple way to get HTTPS without opening your
network to the internet. Both phones need its app; it also works away from home. On the computer:

```bash
npm install && npm run build
```

```bash
THERMOSTAT_URL=http://192.168.1.50 npm start
```

```bash
tailscale serve --bg 8080
```

Leave **Thermostat address** empty in the app: the server passes requests on. An installed iPhone app keeps
its own settings, separate from Safari's, so set the name and units after installing.

The API has no password. Anyone on your Wi-Fi can change the temperature, so never forward its port from
your router.

## Layout

| Path | What it is |
| --- | --- |
| `src/` | The app. `src/lib/store.ts` holds the polling, debounce and offline logic. |
| `shared/` | API types and validation, the schedule rule, and the mock thermostat |
| `server/` | Serves the built app; mocks the API or forwards it to the ESP32 |
| `firmware/` | ESP32 starter |
| `docs/API.md` | The API |

`npm test` runs the tests. `npm run build` type-checks and builds to `dist/`.
