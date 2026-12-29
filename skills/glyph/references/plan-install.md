# plan-install

Goal: divide what already works in the project into pieces the installer can deliver, reusing the patterns below.

## 1. Survey

Read the README, build scripts and CI first: they show what works today. Then look for:

| Look for | Tells you |
|---|---|
| `package.json` (`workspaces`, `bin`, `scripts.start`, `scripts.build`), lockfile | npm pieces and how they start |
| `better-sqlite3`, `sharp`, `serialport`, other native dependencies | needs `allowScripts`; limits platforms |
| `Dockerfile`, `docker-compose.yml` | the processes, ports, volumes and environment the app really needs |
| `platformio.ini`, `*.ino`, `sketch.yaml`, `arduino-cli` scripts, `CMakeLists.txt` with `idf.py` | firmware pieces and variants |
| `partitions*.csv`, `board_build.partitions`, FQBN `PartitionScheme=` | the settings region |
| `Preferences.begin("…")`, `nvs_open`, `putString`, `putBool` | settings namespace, keys and types |
| `WiFi.begin("…"`, `secrets.h`, `config.h`, `-D` build flags | credentials compiled into the image: a blocker, see below |
| `.env.example`, `process.env.` | app settings |
| `dist/`, `build/`, existing publish scripts | what is already packaged |

Do not copy real secrets into the plan; name the file and setting only.

## 2. Match each piece to a pattern

| The piece resembles | Pattern | Delivered as |
|---|---|---|
| Web server, API, MQTT broker, bot: anything that keeps running | **Node service** | `npm` artifact + `services` in `product.js` |
| Command-line tool, one-off script | **Node command** | `npm` artifact, no services, `run` |
| Static frontend served by the project's own server | part of the Node service | copied into the same npm package |
| Arduino / PlatformIO / ESP-IDF firmware for ESP32 | **Firmware image** | `firmware` artifact |
| The same firmware built for several boards or chip revisions | **Variants** | several `firmware` artifacts + `dimensions` |
| Two boards that talk to each other | **Linked images** | `link: { name, version }` on both |
| Helper firmware (address setter, hardware test) | **Utility image** | `firmware` artifact without `settings` |
| Values that differ per site: Wi-Fi, server, device name | **Site settings** | `firmware.settings` + profiles |
| Docker-only third-party service (mosquitto, postgres) | none | see below |

Two worked examples:

- **Flasher only.** Label printers in two models with different ESP32 chips. One firmware artifact per model, chosen by a `model`
  question. Updates keep the saved settings, and a site profile (Wi-Fi, server) can be written together with the firmware. There is
  no npm app: the CLI is the product.
- **App and firmware together.** A greenhouse dashboard (npm workspaces: server, web, shared) and an ESP32-C3 sensor board. The server
  and the built web files become one npm package with two services, broker and dashboard. The mosquitto container is replaced by an npm
  broker running as the first service. The firmware reads its Wi-Fi and broker from NVS, so one image serves every site, and new site
  profiles suggest this computer's broker address (`suggest` in `product.js`).

Say which example the project is closer to, and where it differs. The differences are where the work and the risk are.

## 3. Find what blocks it

- **Credentials or site values compiled into firmware.** One image must serve every site, so the firmware has to read them
  from NVS. This changes firmware code; plan it as its own step, with the namespace and keys.
- **An identity compiled into firmware**, such as a fixed MQTT client ID or hostname. With one image on several boards they collide
  (a broker disconnects the older client). Derive it from the MAC address or make it a site setting.
- **Workspace or `file:` dependencies.** They do not exist on the user's machine. Bundle them.
- **Docker-only services.** Replace with an npm equivalent, make it an external prerequisite the user configures, or keep
  Docker and leave that piece out. This is the user's decision; recommend one.
- **Data stored inside the app folder.** Updates replace that folder; the path must come from the environment.
- **Users who cannot install Node.** The CLI and npm apps need it. If that rules them out, say so before building: the alternative is a
  standalone executable (Node SEA), which is one per platform, about 90 MB, and triggers warnings on Windows unless it is signed.
- **Not covered by the template:** non-ESP32 boards (AVR, RP2040, STM32 need another flash tool), Python/Go/Rust apps,
  starting at boot, encrypted NVS or secure boot. Say so. A new artifact kind is possible (`references/tui.md`), but is real work. If you build one, offer `contribute` at the end.

## 4. Write `docs/install-plan.md`

```markdown
# Install plan: <product>

## Who installs it, and on what
<people, operating systems, internet access, boards at hand>

## Pieces
| Piece | Where it is now | Pattern | Artifact id | Work needed |

## Left out
<development-only parts, and why>

## Site-specific values
| Value | Today | In the installer |

## Installer menu
<what the user sees, in their words>

## Blockers and decisions
<each with a recommendation>

## Steps
<ordered; every step leaves the project working; firmware changes before packaging>
```

Finish by telling the user the closest example, the blockers, and any decision only they can make. With no such decision, continue with `setup`.
