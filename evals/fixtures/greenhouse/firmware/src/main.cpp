#include <WiFi.h>
#include <PubSubClient.h>
const char* WIFI_SSID = "Greenhouse-Demo";
const char* WIFI_PASS = "demo-password";
const char* MQTT_HOST = "192.168.1.50";
WiFiClient net; PubSubClient mqtt(net);
void setup() { WiFi.begin(WIFI_SSID, WIFI_PASS); mqtt.setServer(MQTT_HOST, 1883); }
void loop() {
  if (!mqtt.connected()) mqtt.connect("greenhouse-1");
  char b[32]; snprintf(b, sizeof b, "{\"temp\":%.1f}", analogReadMilliVolts(2) / 10.0);
  mqtt.publish("greenhouse/readings", b); mqtt.loop(); delay(5000);
}
