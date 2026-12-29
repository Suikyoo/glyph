// One sketch, two boards: ESP32-S3 (8 MB, touch model) and ESP32-WROOM (4 MB, button model).
#include <WiFi.h>
#include <Preferences.h>
Preferences prefs;
char ssid[33], pass[64], server[64]; bool darkMode; uint8_t copies;
void setup() {
  prefs.begin("printer", true);
  prefs.getString("ssid", ssid, sizeof ssid);
  prefs.getString("pass", pass, sizeof pass);
  prefs.getString("server", server, sizeof server);
  darkMode = prefs.getBool("dark", false);
  prefs.end();
  WiFi.begin(ssid, pass);
}
void loop() {}
