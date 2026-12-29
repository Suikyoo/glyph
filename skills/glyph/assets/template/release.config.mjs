// What a release contains. Paths are relative to this file; commands run in this folder.
export default {
  repo: 'acme/acme-releases',
  build: [
    // 'npm run build --prefix ..',
    // 'pio run -d ../firmware -e release',
  ],
  artifacts: [
    // An npm package folder (built, with exact dependency versions and nothing from a workspace).
    // `entry` is what `run` starts when the product has no services.
    { kind: 'npm', id: 'app', dir: '../runtime', entry: 'server.js', allowScripts: {} },

    // One merged image, or the separate parts of a build with their offsets.
    { kind: 'firmware', id: 'main-c3', label: 'Main board', target: 'esp32c3', flashSize: '4MB',
      select: { device: 'main' }, settings: true, image: '../firmware/build/merged.bin' },
    // { ..., parts: [[0x0, 'bootloader.bin'], [0x8000, 'partitions.bin'], [0xe000, 'boot_app0.bin'], [0x10000, 'firmware.bin']] },
    // { ..., link: { name: 'bus', version: 2 } }  when two boards must run matching protocol versions
  ],
};
