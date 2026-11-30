#!/usr/bin/env bun
import { run } from "./cli.ts"
import { realSystem } from "./system.ts"

const code = await run(process.argv.slice(2), {
  env: process.env,
  out: (line) => console.log(line),
  err: (line) => console.error(line),
  system: realSystem,
  // imported lazily so CLI commands never load OpenTUI's native library
  openPicker: async (ctx) => (await import("./tui/picker.tsx")).openPicker(ctx),
})

// exit explicitly: the picker's renderer can leave stdin handles open that would keep the process alive
process.exit(code)
