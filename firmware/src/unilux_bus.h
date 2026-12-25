// The only part that needs the RS-485 protocol. Everything else is done.
#pragma once
#include <cmath>

enum class Mode { Off, Heat, Cool };
enum class Fan { Low, Med, High, Auto };

struct Settings {
  float targetTempC = 21.0f;
  Mode mode = Mode::Off;
  Fan fan = Fan::Auto;
};

struct BoardState {
  float currentTempC = NAN;  // NAN = no reading; the app shows "--"
  float humidityPct = NAN;
  Settings settings;
};

class UniluxBus {
 public:
  void begin();
  // Both return false if the board did not answer. Keep each under ~200 ms:
  // the web server waits while they run.
  bool read(BoardState& out);
  bool write(const Settings& settings);

 private:
  BoardState simulated_;
};
