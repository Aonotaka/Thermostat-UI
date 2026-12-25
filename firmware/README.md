# Firmware

A PlatformIO (Arduino) starter for an ESP32 with an RS-485 transceiver. It serves the web app, the
[API](../docs/API.md) and the schedule. The RS-485 frames themselves are still to be written.

This is C++ rather than ESPHome because ESPHome's web server has its own fixed URLs and JSON; matching
`/api/status` and `/api/control` would need a custom component anyway.

## Flash it

```bash
cp firmware/include/config.example.h firmware/include/config.h
```

Fill in your Wi-Fi details in `config.h`, then:

```bash
npm run build
```

```bash
pio run -d firmware -t upload && pio run -d firmware -t uploadfs
```

With `SIMULATE_BOARD 1` it returns pretend readings, and the app shows a **Demo** badge. Open
`http://unilux-thermostat.local` on your phone to check Wi-Fi, the API and the schedule before any wiring.

## Connect the fan coil

1. Record the traffic between the DSC-450 and the R15 board with the [capture tool](capture/README.md).
2. Set the pins and speed in `config.h`. The values there are placeholders, not known-good settings.
3. Fill in `read()` and `write()` in `src/unilux_bus.cpp`, then set `SIMULATE_BOARD 0`.

Until step 3, a build with `SIMULATE_BOARD 0` reports offline. That is deliberate.

**The DSC-450 stays in charge.** The ESP32 works alongside it: it reads the state and passes on a new target,
mode or fan speed, and never switches the valve or fan itself. If the ESP32 fails, the wall thermostat carries
on. Changes made at the wall show up in the app on the next read.

Two things to settle from the capture before writing `write()`:

- **Does the DSC-450 accept settings over RS-485?** If it only sends commands to the R15 and never listens for
  a new target, the ESP32 can show the state but not change it by simply joining the bus.
- **When is the bus free?** Two devices talking at once corrupt each other's messages. Send only in the quiet
  gap after a complete exchange.

Use a 3.3 V transceiver (such as the MAX3485), and switch off the breaker before opening the fan coil: it
contains mains voltage.
