// Everything product-specific lives here. The rest of src/ should not need to know the product's name.
export default {
  command: 'acme',                  // the bin name in package.json; also names the config/data folders
  title: 'Acme',
  repo: 'acme/acme-releases',       // the private, binary-only releases repository
  env: 'ACME',                      // prefix for ACME_TOKEN, ACME_REPO, ACME_HOME...
  keepReleases: 3,                  // cached releases kept for offline use

  // --- npm application (features/npm.js) ---
  // Settings the operator can change while services are stopped. `secret: true` ones are generated once.
  appSettings: {
    httpPort: { label: 'Dashboard port', type: 'port', default: 8080 },
  },
  // Long-running processes from the installed package, in start order (stopped in reverse).
  // Leave empty for an app that is just a command: `acme run` starts its entry in the foreground.
  services: [
    {
      id: 'app', label: 'Dashboard', entry: 'server.js', port: 'httpPort',
      url: (s, host) => `http://${host}:${s.httpPort}`,
      env: (s, { dataDir }) => ({ NODE_ENV: 'production', PORT: String(s.httpPort), DATA_DIR: dataDir }),
    },
  ],

  // --- ESP32 firmware (features/firmware.js) ---
  firmware: {
    esptool: 'v5.7.0',              // pinned: a new major version may rename arguments
    baudRate: 115200,               // serial console
    // Questions that narrow a release down to one image. Each id matches a key in an artifact's `select`.
    // A question with only one possible answer is skipped.
    dimensions: [
      { id: 'device', title: 'Which device?', labels: { main: 'Main board', sensor: 'Sensor board' } },
    ],
    // Site settings written straight to NVS. Set to null when the firmware has none.
    settings: {
      // For writing settings alone: esptool detects the chip, so one setting serves boards with different chips.
      target: 'auto', flashSize: 'keep',
      region: { offset: 0x9000, size: 0x5000 },   // must equal the nvs row of the partition table
      namespace: 'site-cfg',                      // what the firmware passes to Preferences.begin / nvs_open
      // suggest() fills in a new profile in the menu from this computer's LAN address and the app settings.
      // max is in UTF-8 bytes: the firmware's buffer size minus the terminator. Keys: 15 characters at most.
      fields: [
        { key: 'ssid', label: 'Wi-Fi name', type: 'string', max: 32, required: true, example: 'YourWiFi' },
        { key: 'password', label: 'Wi-Fi password', type: 'string', max: 63, secret: true, example: 'wifi-password' },
        { key: 'broker', label: 'MQTT broker', type: 'string', max: 63, required: true, example: 'broker.local:1883',
          suggest: ({ address, settings }) => `${address}:${settings.mqttPort ?? 1883}` },
      ],
    },
  },
};
