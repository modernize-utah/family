import { writeFileSync } from "node:fs";
const origin = new URL(process.env.FAMILY_ORIGIN ?? "https://familyis.life").origin;
writeFileSync(new URL("./www/config.js", import.meta.url), `window.FAMILY_URL = ${JSON.stringify(`${origin}/home`)};\n`);
