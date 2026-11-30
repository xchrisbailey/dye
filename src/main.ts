#!/usr/bin/env bun
import { run } from "./cli.ts"

process.exitCode = await run(process.argv.slice(2), {
  env: process.env,
  out: (line) => console.log(line),
  err: (line) => console.error(line),
  // imported lazily so CLI commands never load OpenTUI's native library
  openPicker: async (ctx) => (await import("./tui/picker.tsx")).openPicker(ctx),
})
