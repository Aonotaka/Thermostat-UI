// Unilux thermostat bridge: serves the web app and its API on the local network.
// API reference: docs/API.md
#include <Arduino.h>
#include <ArduinoJson.h>
#include <ESPmDNS.h>
#include <LittleFS.h>
#include <Preferences.h>
#include <WebServer.h>
#include <WiFi.h>

#include "config.h"
#include "schedule.h"
#include "unilux_bus.h"

static const uint32_t READ_EVERY_MS = 2000;
static const uint32_t WRITE_GAP_MS = 300;  // never write to the bus faster than this
static const uint32_t BOARD_SILENT_MS = 10000;
static const float MIN_TARGET_C = 16.0f, MAX_TARGET_C = 30.0f;
static const char* const MODE_NAMES[] = {"off", "heat", "cool"};
static const char* const FAN_NAMES[] = {"low", "med", "high", "auto"};

static WebServer server(80);
static Preferences prefs;
static UniluxBus bus;

static BoardState board;
static bool boardAnswered = false;
static uint32_t lastAnswerMs = 0;
static time_t lastAnswerTime = 0;
static bool unsent = false;  // board.settings has changes the board has not confirmed
static uint32_t unsentSinceMs = 0;
static bool unsentFromSchedule = false;
static uint32_t lastWriteMs = 0;

static Period periods[PERIOD_COUNT] = {
    {"morning", false, 7 * 60, 21.5f},
    {"day", false, 9 * 60, 20.0f},
    {"evening", false, 17 * 60, 22.0f},
    {"sleep", false, 22 * 60 + 30, 19.0f},
};
static String appliedKey;

static bool online() { return boardAnswered && millis() - lastAnswerMs < BOARD_SILENT_MS; }

static void queueWrite(bool fromSchedule) {
  if (!unsent) unsentFromSchedule = false;
  unsent = true;
  unsentSinceMs = millis();
  unsentFromSchedule = unsentFromSchedule || fromSchedule;
}

static float clampTarget(float tempC) {
  return constrain(roundf(tempC * 2.0f) / 2.0f, MIN_TARGET_C, MAX_TARGET_C);
}

template <size_t N>
static int indexOf(const char* const (&names)[N], const char* name) {
  for (size_t i = 0; name && i < N; i++) {
    if (strcmp(names[i], name) == 0) return i;
  }
  return -1;
}

// ---------------------------------------------------------------- schedule

static void writeSchedule(JsonDocument& doc) {
  JsonArray list = doc["periods"].to<JsonArray>();
  for (const Period& p : periods) {
    char start[6];
    snprintf(start, sizeof start, "%02u:%02u", (unsigned)(p.startMinutes / 60) % 24u,
             (unsigned)(p.startMinutes % 60));
    JsonObject item = list.add<JsonObject>();
    item["id"] = p.id;
    item["enabled"] = p.enabled;
    item["start"] = start;
    item["targetTempC"] = p.targetTempC;
  }
}

// Changes nothing unless every period is present and valid.
static bool readSchedule(const JsonDocument& doc) {
  Period next[PERIOD_COUNT];
  for (int i = 0; i < PERIOD_COUNT; i++) {
    next[i] = periods[i];
    int found = 0;
    for (JsonObjectConst item : doc["periods"].as<JsonArrayConst>()) {
      const char* id = item["id"];
      if (!id || strcmp(id, next[i].id) != 0) continue;
      const char* start = item["start"];
      unsigned h, m;
      if (!start || strlen(start) != 5 || sscanf(start, "%2u:%2u", &h, &m) != 2 || h > 23 || m > 59) {
        return false;
      }
      if (!item["enabled"].is<bool>() || !item["targetTempC"].is<float>()) return false;
      next[i].enabled = item["enabled"].as<bool>();
      next[i].startMinutes = h * 60 + m;
      next[i].targetTempC = clampTarget(item["targetTempC"].as<float>());
      found++;
    }
    if (found != 1) return false;
  }
  for (int i = 0; i < PERIOD_COUNT; i++) periods[i] = next[i];
  return true;
}

static void runSchedule() {
  const time_t now = time(nullptr);
  if (now < 1700000000 || !online()) return;  // clock not set yet, or nobody to tell
  tm local;
  localtime_r(&now, &local);
  const ActivePeriod active = activePeriod(periods, local);
  if (!active.period || appliedKey == active.key.c_str()) return;
  appliedKey = active.key.c_str();
  prefs.putString("applied", appliedKey);
  board.settings.targetTempC = active.period->targetTempC;
  queueWrite(true);
}

// --------------------------------------------------------------------- API

static void sendCors() {
  if (strlen(ALLOWED_ORIGIN) == 0) return;
  server.sendHeader("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
  server.sendHeader("Access-Control-Allow-Methods", "GET, POST, PUT");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
}

static void sendJson(int code, const JsonDocument& doc) {
  String body;
  serializeJson(doc, body);
  sendCors();
  server.sendHeader("Cache-Control", "no-store");
  server.send(code, "application/json", body);
}

static void sendError(int code, const char* message) {
  JsonDocument doc;
  doc["error"] = message;
  sendJson(code, doc);
}

static void sendStatus() {
  JsonDocument doc;
  if (isnan(board.currentTempC)) doc["currentTempC"] = nullptr;
  else doc["currentTempC"] = roundf(board.currentTempC * 10.0f) / 10.0f;
  if (isnan(board.humidityPct)) doc["humidityPct"] = nullptr;
  else doc["humidityPct"] = roundf(board.humidityPct);
  doc["targetTempC"] = board.settings.targetTempC;
  doc["mode"] = MODE_NAMES[(int)board.settings.mode];
  doc["fanSpeed"] = FAN_NAMES[(int)board.settings.fan];
  doc["online"] = online();
  char stamp[24] = "";
  if (lastAnswerTime > 1700000000) {
    tm utc;
    gmtime_r(&lastAnswerTime, &utc);
    strftime(stamp, sizeof stamp, "%Y-%m-%dT%H:%M:%SZ", &utc);
  }
  doc["lastUpdated"] = stamp;
  doc["simulated"] = (bool)SIMULATE_BOARD;
  sendJson(200, doc);
}

// Requiring JSON makes browsers ask permission first, so ALLOWED_ORIGIN counts.
static bool readBody(JsonDocument& doc) {
  if (!server.header("Content-Type").startsWith("application/json")) {
    sendError(415, "send application/json");
    return false;
  }
  if (deserializeJson(doc, server.arg("plain")) || !doc.is<JsonObject>()) {
    sendError(400, "invalid JSON");
    return false;
  }
  return true;
}

static void handleControl() {
  JsonDocument doc;
  if (!readBody(doc)) return;
  Settings next = board.settings;
  bool any = false;
  if (!doc["targetTempC"].isNull()) {
    if (!doc["targetTempC"].is<float>()) return sendError(400, "targetTempC must be a number");
    next.targetTempC = clampTarget(doc["targetTempC"].as<float>());
    any = true;
  }
  if (!doc["mode"].isNull()) {
    const int mode = indexOf(MODE_NAMES, doc["mode"].as<const char*>());
    if (mode < 0) return sendError(400, "unknown mode");
    next.mode = (Mode)mode;
    any = true;
  }
  if (!doc["fanSpeed"].isNull()) {
    const int fan = indexOf(FAN_NAMES, doc["fanSpeed"].as<const char*>());
    if (fan < 0) return sendError(400, "unknown fanSpeed");
    next.fan = (Fan)fan;
    any = true;
  }
  if (!any) return sendError(400, "nothing to change");
  if (!online()) return sendError(503, "fan coil not answering");
  board.settings = next;
  queueWrite(false);
  sendStatus();
}

static void handleGetSchedule() {
  JsonDocument doc;
  writeSchedule(doc);
  sendJson(200, doc);
}

static void handlePutSchedule() {
  JsonDocument doc;
  if (!readBody(doc)) return;
  if (!readSchedule(doc)) return sendError(400, "invalid schedule");
  JsonDocument saved;
  writeSchedule(saved);
  String text;
  serializeJson(saved, text);
  if (prefs.putString("schedule", text) == 0) return sendError(500, "could not save");
  runSchedule();
  sendJson(200, saved);
}

static const char* contentType(const String& path) {
  if (path.endsWith(".html")) return "text/html; charset=utf-8";
  if (path.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (path.endsWith(".css")) return "text/css; charset=utf-8";
  if (path.endsWith(".svg")) return "image/svg+xml";
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".webmanifest")) return "application/manifest+json";
  return "application/octet-stream";
}

static void handleOther() {
  String path = server.uri();
  if (path.startsWith("/api")) {
    if (server.method() != HTTP_OPTIONS) return sendError(404, "not found");
    sendCors();
    return server.send(204);
  }
  if (path == "/") path = "/index.html";
  File file = LittleFS.exists(path) ? LittleFS.open(path, "r") : File();
  if (!file || file.isDirectory()) {
    return server.send(404, "text/plain", "Not found. Has the web app been uploaded?");
  }
  server.sendHeader("Cache-Control",
                    path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
  server.streamFile(file, contentType(path));
}

// -------------------------------------------------------------------- main

void setup() {
  Serial.begin(115200);
  if (!LittleFS.begin(true)) Serial.println("No file system: the web app will not be served");

  prefs.begin("thermostat");
  JsonDocument saved;
  if (!deserializeJson(saved, prefs.getString("schedule", ""))) readSchedule(saved);
  appliedKey = prefs.getString("applied", "");

  bus.begin();

  WiFi.mode(WIFI_STA);
  WiFi.setHostname(HOSTNAME);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  configTzTime(TIMEZONE, "pool.ntp.org");
  if (MDNS.begin(HOSTNAME)) MDNS.addService("http", "tcp", 80);

  static const char* headers[] = {"Content-Type"};
  server.collectHeaders(headers, 1);
  server.on("/api/status", HTTP_GET, sendStatus);
  server.on("/api/control", HTTP_POST, handleControl);
  server.on("/api/schedule", HTTP_GET, handleGetSchedule);
  server.on("/api/schedule", HTTP_PUT, handlePutSchedule);
  server.onNotFound(handleOther);
  server.begin();
}

static void talkToBoard() {
  static uint32_t lastReadMs = 0;
  const uint32_t now = millis();
  if (unsent && now - lastWriteMs >= WRITE_GAP_MS) {
    lastWriteMs = now;
    if (bus.write(board.settings)) {
      unsent = false;
    } else if (now - unsentSinceMs >= BOARD_SILENT_MS) {
      // Give up, so the next read shows what the board is really set to.
      unsent = false;
      if (unsentFromSchedule) appliedKey = "";  // the schedule tries again
    }
  }
  if (lastReadMs != 0 && now - lastReadMs < READ_EVERY_MS) return;
  lastReadMs = now;
  BoardState fresh;
  if (!bus.read(fresh)) return;
  if (unsent) fresh.settings = board.settings;  // do not undo a change on its way out
  board = fresh;
  boardAnswered = true;
  lastAnswerMs = millis();
  lastAnswerTime = time(nullptr);
}

void loop() {
  static bool announced = false;
  if (WiFi.status() == WL_CONNECTED && !announced) {
    announced = true;
    Serial.printf("Thermostat ready: http://%s.local or http://%s\n", HOSTNAME,
                  WiFi.localIP().toString().c_str());
  }
  server.handleClient();
  talkToBoard();
  runSchedule();
  delay(2);
}
