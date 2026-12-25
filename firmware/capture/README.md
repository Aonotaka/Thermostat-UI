# RS-485 capture tool

Records the messages between the DSC-450 and the R15 board so that we can work out what they mean. It only
listens.

## Wire it

**Switch the fan coil off at the breaker first, and check that it is dead.** The unit contains mains voltage.
Connect only to the low-voltage data wires between the DSC-450 and the R15. If you can't tell for certain
which those are, stop and send a photo of the terminals.

| Transceiver (3.3 V, such as a MAX3485) | Connect to |
| --- | --- |
| VCC, GND | ESP32 3V3, GND |
| RO | ESP32 GPIO 16 (`RS485_RX_PIN`) |
| DE **and** RE | **GND** |
| DI | nothing |
| A, B | the A and B data wires, alongside the existing ones |

- Tying DE and RE to GND makes transmitting physically impossible, whatever the software does.
- Leave the DSC-450's own wires in place. This is a tap, not a replacement.
- If your transceiver has a 120 Ω resistor across A and B (often marked R7 or 121), remove it or its jumper.
- Swapped A and B do no harm; the tool detects and corrects that.
- Run the ESP32 from a laptop on battery, not one that is plugged in, so that the two power supplies are not
  joined through the wires.

## Record

If you have no `config.h` yet, copy the example. Its Wi-Fi details aren't used here.

```bash
cp firmware/include/config.example.h firmware/include/config.h
```

Close the unit up safely, turn the breaker back on, then:

```bash
pio run -d firmware -e capture -t upload -t monitor
```

It finds the speed, then prints one line per message. Everything is also saved to a
`platformio-device-monitor-….log` file. Leave it alone for a minute, then do the following, **typing what you
are about to do and pressing Enter before each step**, and waiting 15 seconds after it:

1. Target up one step, five times. Then down one step, five times.
2. Mode: off, heat, cool, and back.
3. Fan: low, medium, high, auto.
4. Hold the wall unit's sensor area in your hand for two minutes, to change the room temperature reading.
5. Note the temperature, humidity, target, mode and fan speed shown on the wall unit.

Press Ctrl+C to stop, and send the log file.

## Read the log

```text
     12034  NOTE target 21.0 to 21.5
     12590  +480      8  01 03 00 10 00 02 C5 CE
```

This is made-up data. The columns are time in ms, silence before the message in ms, number of bytes, and the
bytes. `ERRORS` means the bytes on that line can't be trusted.

If detection gets it wrong, `/set 9600 8N1`, `/swap`, `/gap 5` and `/detect` change the settings by hand. If
request and reply run together on one line, try a smaller `/gap`, such as `/gap 1`.
