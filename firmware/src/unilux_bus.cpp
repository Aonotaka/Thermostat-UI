#include "unilux_bus.h"

#include <Arduino.h>

#include "config.h"

void UniluxBus::begin() {
  pinMode(RS485_DIR_PIN, OUTPUT);
  digitalWrite(RS485_DIR_PIN, LOW);  // listen
#if SIMULATE_BOARD
  simulated_.currentTempC = 22.5f;
  simulated_.humidityPct = 45.0f;
#else
  Serial2.begin(RS485_BAUD, SERIAL_8N1, RS485_RX_PIN, RS485_TX_PIN);
#endif
}

bool UniluxBus::read(BoardState& out) {
#if SIMULATE_BOARD
  out = simulated_;
  return true;
#else
  // TODO: request the state, check the reply's checksum, then fill in `out`.
  // Until then this reports "no answer" and the app correctly says Offline.
  (void)out;
  return false;
#endif
}

bool UniluxBus::write(const Settings& settings) {
#if SIMULATE_BOARD
  simulated_.settings = settings;
  return true;
#else
  // TODO: DIR pin HIGH, send the frame, Serial2.flush(), DIR pin LOW, and
  // return true only once the board acknowledges.
  (void)settings;
  return false;
#endif
}
