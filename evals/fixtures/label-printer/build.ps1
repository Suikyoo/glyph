# Builds both boards. Merged images land in build\<board>\LabelPrinter.ino.merged.bin
arduino-cli compile --fqbn esp32:esp32:esp32s3:FlashSize=8M --output-dir build\s3 LabelPrinter
arduino-cli compile --fqbn esp32:esp32:esp32 --output-dir build\wroom LabelPrinter
