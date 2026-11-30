import solidPlugin from "@opentui/solid/bun-plugin"
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"

const { values } = parseArgs({ options: { outfile: { type: "string" } } })
const raw = values.outfile ?? "dist/dye"
// `bun run` passes "~/.local/bin/dye" through unexpanded
const outfile = raw.startsWith("~/") ? join(homedir(), raw.slice(2)) : resolve(raw)

const result = await Bun.build({
  entrypoints: ["./src/main.ts"],
  target: "bun",
  plugins: [solidPlugin],
  minify: true,
  // otherwise the binary reads ./bunfig.toml at runtime and fails on its dev-only preload
  compile: { outfile, autoloadBunfig: false },
})

if (!result.success) {
  for (const log of result.logs) console.error(log)
  process.exit(1)
}
console.log(`built ${outfile}`)
