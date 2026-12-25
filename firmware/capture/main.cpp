// Listen-only RS-485 recorder. It never transmits: the transceiver is held in
// receive, and no TX pin is assigned. See README.md.
#include <Arduino.h>

#include "config.h"
#include "signal.h"

struct Format {
  uint32_t config;
  const char* name;
};
static const Format FORMATS[] = {{SERIAL_8N1, "8N1"}, {SERIAL_8E1, "8E1"}, {SERIAL_8O1, "8O1"}};
static const size_t MAX_FRAME = 256;

static uint32_t baud = 0;
static const Format* format = &FORMATS[0];
static bool inverted = false;
static uint32_t gapUs = 0;     // silence that ends a message
static uint32_t gapSetMs = 0;  // set by /gap; 0 = work it out from the speed

static volatile uint32_t errorCount = 0;
static uint8_t frame[MAX_FRAME];
static size_t frameLength = 0;
static uint32_t frameStartMs = 0, frameErrors = 0, lastByteUs = 0, previousEndMs = 0;

// ------------------------------------------------------------ find the speed

static const size_t EDGES = 600;
static volatile uint32_t edgeUs[EDGES];
static volatile bool edgeHigh[EDGES];
static volatile size_t edgeCount = 0;

static void IRAM_ATTR onEdge() {
  if (edgeCount >= EDGES) return;
  edgeUs[edgeCount] = micros();
  edgeHigh[edgeCount] = digitalRead(RS485_RX_PIN);
  edgeCount = edgeCount + 1;
}

static bool portOpen = false;

static void closePort() {
  if (portOpen) Serial2.end();  // crashes if the port was never opened
  portOpen = false;
}

static void openPort() {
  closePort();
  Serial2.setRxBufferSize(2048);
  Serial2.begin(baud, format->config, RS485_RX_PIN, -1, inverted);
  portOpen = true;
  // end() removes this handler, so it is set again on every restart.
  Serial2.onReceiveError([](hardwareSerial_error_t) { errorCount = errorCount + 1; });
  Serial2.setRxFIFOFull(1);  // hand over each byte at once, to keep the timing
  // 3.5 characters, as in Modbus, but at least 2 ms.
  gapUs = gapSetMs ? gapSetMs * 1000 : max<uint32_t>(2000, 38500000UL / baud);
  frameLength = 0;
  errorCount = 0;
  frameErrors = 0;
}

static void printSettings() {
  Serial.printf("# LISTENING %u baud, %s, %s, message gap %u us\n", (unsigned)baud, format->name,
                inverted ? "A/B swapped (corrected)" : "A/B normal", (unsigned)gapUs);
}

// Share of bytes with errors, from 0 to 1. Returns -1 if nothing arrived.
static float tryPort() {
  openPort();
  delay(20);
  while (Serial2.available()) Serial2.read();
  errorCount = 0;
  uint32_t bytes = 0;
  const uint32_t start = millis();
  while (bytes < 60 && millis() - start < 6000) {
    while (Serial2.available()) {
      Serial2.read();
      bytes++;
    }
    delay(1);
  }
  const uint32_t errors = errorCount;
  if (bytes + errors == 0) return -1;
  return min(1.0f, (float)errors / max<uint32_t>(bytes, 1));
}

static bool detect() {
  closePort();
  pinMode(RS485_RX_PIN, INPUT_PULLUP);
  Serial.println("# Finding the bus speed. This can take up to a minute...");
  edgeCount = 0;
  attachInterrupt(digitalPinToInterrupt(RS485_RX_PIN), onEdge, CHANGE);
  const uint32_t start = millis();
  while (edgeCount < EDGES && millis() - start < 15000) delay(10);
  detachInterrupt(digitalPinToInterrupt(RS485_RX_PIN));

  const size_t count = edgeCount;
  if (count < 60) {
    Serial.printf("# HEARD %u signal changes in 15 s; too few to work with. Check A, B and power.\n",
                  (unsigned)count);
    return false;
  }
  static uint32_t pulses[EDGES];
  uint32_t longest = 0;
  bool idleHigh = true;
  for (size_t i = 0; i + 1 < count; i++) {
    pulses[i] = edgeUs[i + 1] - edgeUs[i];
    if (pulses[i] > longest) {
      longest = pulses[i];
      idleHigh = edgeHigh[i];
    }
  }
  baud = estimateBaud(pulses, count - 1);
  if (baud == 0) {
    Serial.print("# Signal found, but not at a speed I know. Pulse lengths in us:");
    for (size_t i = 0; i < 60; i++) Serial.printf(" %u", (unsigned)pulses[i]);
    Serial.println();
    return false;
  }

  // The bus rests high. If it rests low, A and B are probably swapped, but some
  // transceivers hide that, so try both.
  float best = 2;
  const Format* bestFormat = &FORMATS[0];
  bool bestInverted = !idleHigh;
  for (const bool tryInverted : {!idleHigh, idleHigh}) {
    for (const Format& candidate : FORMATS) {
      inverted = tryInverted;
      format = &candidate;
      const float errors = tryPort();
      Serial.printf("#   %u %s%s: ", (unsigned)baud, candidate.name, inverted ? " swapped" : "");
      if (errors < 0) Serial.println("nothing received");
      else Serial.printf("%.0f%% errors\n", errors * 100);
      if (errors >= 0 && errors < best) {
        best = errors;
        bestFormat = &candidate;
        bestInverted = tryInverted;
      }
      if (best == 0) break;
    }
    if (best == 0) break;
  }
  format = bestFormat;
  inverted = bestInverted;
  if (best > 0.05f) Serial.println("# WARNING: no format is clean. The log may be unreliable.");
  openPort();
  printSettings();
  return true;
}

// ------------------------------------------------------------------- record

static void endFrame() {
  if (frameLength == 0) return;
  const uint32_t errors = errorCount - frameErrors;
  Serial.printf("%10u  +%-6u %3u ", (unsigned)frameStartMs, (unsigned)(frameStartMs - previousEndMs),
                (unsigned)frameLength);
  for (size_t i = 0; i < frameLength; i++) Serial.printf(" %02X", frame[i]);
  if (errors) Serial.printf("  ERRORS:%u", (unsigned)errors);
  Serial.println();
  previousEndMs = millis() - (micros() - lastByteUs) / 1000;
  frameErrors += errors;
  frameLength = 0;
}

static void record() {
  while (Serial2.available()) {
    if (frameLength > 0 && micros() - lastByteUs > gapUs) endFrame();
    if (frameLength == 0) {
      frameStartMs = millis();
    }
    frame[frameLength++] = Serial2.read();
    lastByteUs = micros();
    if (frameLength == MAX_FRAME) endFrame();
  }
  if (frameLength > 0 && micros() - lastByteUs > gapUs) endFrame();
}

// ----------------------------------------------------------------- keyboard

static void help() {
  Serial.println("# Type what you are about to do and press Enter; it is written into the log.");
  Serial.println("# /detect              find the speed again");
  Serial.println("# /set 9600 8N1        use this speed and format (8N1, 8E1 or 8O1)");
  Serial.println("# /swap                swap A and B in software");
  Serial.println("# /gap 5               silence in ms that ends a message (0 = automatic)");
}

static void handleLine(const String& line) {
  if (!line.startsWith("/")) {
    Serial.printf("%10u  NOTE %s\n", (unsigned)millis(), line.c_str());
    return;
  }
  unsigned value;
  char name[4];
  if (line == "/detect") {
    baud = 0;  // loop() starts over
    return;
  }
  if (sscanf(line.c_str(), "/set %u %3s", &value, name) == 2 && value >= 300 && value <= 1000000) {
    for (const Format& candidate : FORMATS) {
      if (strcasecmp(candidate.name, name) != 0) continue;
      baud = value;
      format = &candidate;
      openPort();
      return printSettings();
    }
  } else if (sscanf(line.c_str(), "/gap %u", &value) == 1 && value <= 1000 && baud) {
    gapSetMs = value;
    openPort();
    return printSettings();
  } else if (line == "/swap" && baud) {
    inverted = !inverted;
    openPort();
    return printSettings();
  }
  help();
}

static void readKeyboard() {
  static String line;
  while (Serial.available()) {
    const char c = Serial.read();
    if (c == '\n' || c == '\r') {
      line.trim();
      if (line.length()) {
        endFrame();
        handleLine(line);
      }
      line = "";
    } else if (line.length() < 120) {
      line += c;
    }
  }
}

void setup() {
  digitalWrite(RS485_DIR_PIN, LOW);
  pinMode(RS485_DIR_PIN, OUTPUT);  // LOW from the first moment: receive only

  Serial.setTxBufferSize(8192);  // so that printing never holds up listening
  Serial.begin(460800);
  delay(500);
  Serial.println("\n# RS-485 recorder: listens only, never transmits");
  help();
}

void loop() {
  static uint32_t lastTrafficMs = 0;
  readKeyboard();
  if (baud == 0) {
    detect();
    lastTrafficMs = millis();
    return;
  }
  record();
  if (frameLength > 0) lastTrafficMs = millis();
  if (millis() - lastTrafficMs > 30000) {
    lastTrafficMs = millis();
    Serial.println("# Nothing received for 30 s");
  }
}
