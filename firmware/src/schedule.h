// Which schedule period is in force. Same rule as shared/schedule.ts.
#pragma once
#include <cstdio>
#include <ctime>
#include <string>

struct Period {
  const char* id;
  bool enabled;
  int startMinutes;  // after local midnight
  float targetTempC;
};

constexpr int PERIOD_COUNT = 4;

struct ActivePeriod {
  const Period* period = nullptr;  // null when every period is off
  std::string key;                 // changes when a new target should be applied
};

inline ActivePeriod activePeriod(const Period (&periods)[PERIOD_COUNT], const std::tm& now) {
  const int minutes = now.tm_hour * 60 + now.tm_min;
  const Period* started = nullptr;  // latest that has started today
  const Period* last = nullptr;     // latest of the whole day
  for (const Period& p : periods) {
    if (!p.enabled) continue;
    if (!last || p.startMinutes >= last->startMinutes) last = &p;
    if (p.startMinutes <= minutes && (!started || p.startMinutes >= started->startMinutes)) started = &p;
  }
  ActivePeriod active;
  active.period = started ? started : last;
  if (!active.period) return active;

  std::tm day = now;
  if (!started) day.tm_mday -= 1;
  day.tm_hour = 12;  // clear of daylight-saving changes
  day.tm_isdst = -1;
  std::mktime(&day);
  char key[48];
  std::snprintf(key, sizeof key, "%d-%d-%d/%s/%.1f", day.tm_year + 1900, day.tm_mon + 1, day.tm_mday,
                active.period->id, active.period->targetTempC);
  active.key = key;
  return active;
}
