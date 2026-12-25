// Copy to config.h and fill in. config.h is ignored by git.
#pragma once

#define WIFI_SSID "your-2.4GHz-network"
#define WIFI_PASSWORD "your-password"

// The app finds the thermostat at http://<HOSTNAME>.local
#define HOSTNAME "unilux-thermostat"

// Used by the schedule. Toronto shown; look yours up as a "POSIX TZ string".
#define TIMEZONE "EST5EDT,M3.2.0,M11.1.0"

// Which web pages may talk to this device. "*" allows any page open on your
// network. If the ESP32 or the Node server serves the app, set this to "".
#define ALLOWED_ORIGIN "*"

// 1 = pretend readings, to try the app without the fan coil wired up.
#define SIMULATE_BOARD 1

// RS-485 transceiver. PLACEHOLDERS: confirm against your wiring and capture.
#define RS485_RX_PIN 16
#define RS485_TX_PIN 17
#define RS485_DIR_PIN 4  // DE and RE tied together
#define RS485_BAUD 9600
