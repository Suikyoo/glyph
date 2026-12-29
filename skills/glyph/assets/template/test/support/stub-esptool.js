// Stands in for esptool: records its arguments and the content of every file it is given.
import fs from 'node:fs';

const args = process.argv.slice(2);
const writes = args.flatMap((a, i) => (/part\d+\.bin$/.test(a) ? [{ offset: Number(args[i - 1]), data: fs.readFileSync(a).toString('base64') }] : []));
fs.appendFileSync(process.env.STUB_LOG, `${JSON.stringify({ args, writes })}\n`);
if (process.env.STUB_FAIL) { console.error(`A fatal error occurred: ${process.env.STUB_FAIL}`); process.exit(2); }
for (const w of writes) console.log(`Writing at 0x${w.offset.toString(16)}... 100.0%\nHash of data verified.`);
