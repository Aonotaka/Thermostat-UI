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

1. Capture the traffic between the DSC-450 and the R15 board, listening only.
2. Set the pins and speed in `config.h`. The values there are placeholders, not known-good settings.
3. Fill in `read()` and `write()` in `src/unilux_bus.cpp`, then set `SIMULATE_BOARD 0`.

Until step 3, a build with `SIMULATE_BOARD 0` reports offline. That is deliberate.

**Decide who controls the temperature.** This firmware passes on a target; it does not switch the valve or
fan itself. That is right if the DSC-450 stays in place and keeps regulating. If the ESP32 *replaces* the
DSC-450, and the R15 is only a relay board, you must also add a control loop: a deadband, a minimum
off time, and a safe state for when the sensor or Wi-Fi fails.

Use a 3.3 V transceiver (such as the MAX3485), and switch off the breaker before opening the fan coil: it
contains mains voltage.
