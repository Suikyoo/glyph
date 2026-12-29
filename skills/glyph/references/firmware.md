# ESP32 firmware

## The image

Ship a merged image that starts at 0x0, or list the `parts` and let the publisher merge them.

| Built with | Merged image |
|---|---|
| Arduino CLI | `<sketch>.ino.merged.bin` in the `--output-dir` (ESP32 core 3.x) |
| PlatformIO | list `parts` from `.pio/build/<env>/`: `bootloader.bin`, `partitions.bin`, `firmware.bin`, and `boot_app0.bin` from `<core dir>/packages/framework-arduinoespressif32/tools/partitions/`. `pio project metadata -d <dir> --json-output` prints the offsets and paths |
| ESP-IDF | `idf.py merge-bin`, or `parts` using the offsets in `build/flash_args` |

Bootloader offset: 0x0 on S3, C3, C6 and H2; 0x1000 on ESP32 and S2; 0x2000 on P4 and C5. Partition table 0x8000, `boot_app0` 0xe000,
and the app usually 0x10000. Confirm them in the build's own output: a wrong offset gives a board that does not boot.

The publisher checks that the bootloader and program are in place, complete and built for `target`. Only a board shows that they boot.

`flashSize` must be the board's real size and match the partition table.

Never ship an image with compiled-in credentials. `strings firmware.bin | grep -i <ssid>` is a quick check.

## Site settings

The firmware reads them from NVS, and the CLI builds an NVS image and writes it to that partition. Four things must be equal
on both sides, and nothing reports a difference; the board just behaves as if it had no settings:

1. `region`: the `nvs` row in the partition table. The publisher and the CLI both check this one.
2. `namespace`: the string in `Preferences.begin("site-cfg")` or `nvs_open`.
3. Keys: at most 15 characters.
4. Types: `string` ↔ `getString`; `bool` ↔ `getBool` / `getUChar` (stored as u8). Read numbers as strings, or extend `nvs.js`.

`max` is the firmware's buffer size minus one, in bytes, not characters.

The three choices when flashing:

| Choice | Writes | Use |
|---|---|---|
| keep (default) | everything except the region | updates |
| apply | firmware and new settings in one write | new boards, moving a board |
| erase | everything | back to firmware defaults |

Apply and `provision` replace the **whole** region: anything else the firmware saved there (counters, Wi-Fi calibration, pairing) is
lost too. The template writes one namespace of up to 126 entries (a string takes one plus one per 32 bytes) into a region of at
least three 4 KB pages. Encrypted NVS is not supported. Profiles hold passwords in plain text, in the user's config folder.

A board with its own settings screen or web page needs none of this: use `settings: null`.

## Choosing an image

`dimensions` are questions in the order a technician can answer them: the board in their hand first. Use words printed on the
hardware, and say in the label how to tell chip revisions apart. Each artifact answers them in `select`. Questions with one
possible answer are skipped, and the confirmation always shows the final choice.

Boards that talk to each other get the same `link.name`; raise `link.version` when their protocol changes. The CLI cannot read the
other board, so it only warns when the last image flashed from this computer had another version.

## At the board

- The esptool version is pinned in `product.js`; test with a real board before raising it.
- Ports: likely boards come first, and macOS uses `/dev/cu.*`. Linux users need the `dialout` group.
- The first flash downloads esptool, which can take minutes. In a script, allow for it or run it in the background.
- An interrupted flash is not fatal: hold BOOT, tap RESET, flash again.
- Before the first release, check on hardware: flash with keep and confirm that settings survive; flash with apply and
  confirm that the board uses them; and do it once from a Mac or Linux machine if anyone will use one.
