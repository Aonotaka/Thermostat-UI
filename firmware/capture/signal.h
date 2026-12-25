// Works out the bus speed from pulse lengths. No Arduino code, so it runs on a PC too.
#pragma once
#include <cmath>
#include <cstddef>
#include <cstdint>

constexpr uint32_t BAUDS[] = {1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200};

// Every pulse inside a byte lasts a whole number of bits. A speed that is too
// fast by a whole multiple fits as well, so the slowest speed that fits wins.
// Returns 0 if nothing fits.
inline uint32_t estimateBaud(const uint32_t* pulsesUs, size_t count) {
  for (const uint32_t baud : BAUDS) {
    const float bitUs = 1e6f / baud;
    const float slack = fmaxf(0.15f * bitUs, 2.5f);
    size_t inBytes = 0, fits = 0;
    for (size_t i = 0; i < count; i++) {
      if (pulsesUs[i] > 10.5f * bitUs) continue;  // a pause, not data
      inBytes++;
      const float bits = roundf(pulsesUs[i] / bitUs);
      if (bits >= 1 && fabsf(pulsesUs[i] - bits * bitUs) <= slack) fits++;
    }
    if (inBytes >= 40 && fits * 10 >= inBytes * 9) return baud;
  }
  return 0;
}
