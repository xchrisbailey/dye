import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import { run, type Context } from "./cli.ts"
import { stubSystem } from "../test/fixture.ts"

function harness(env: Record<string, string | undefined> = {}) {
  const out: string[] = []
  const err: string[] = []
  const opened: Context[] = []
  const io = {
    env,
    out: (line: string) => out.push(line),
    err: (line: string) => err.push(line),
    openPicker: async (ctx: Context) => {
      opened.push(ctx)
      return undefined
    },
    system: stubSystem().system,
  }
  return { io, out, err, opened }
}

describe("dye cli", () => {
  test("no arguments opens the picker with ~/dotfiles by default", async () => {
    const h = harness()
    expect(await run([], h.io)).toBe(0)
    expect(h.opened[0]?.dotfiles).toBe(join(homedir(), "dotfiles"))
  })

  test("DYE_DOTFILES overrides the dotfiles path, expanding ~", async () => {
    const h = harness({ DYE_DOTFILES: "~/elsewhere" })
    await run([], h.io)
    expect(h.opened[0]?.dotfiles).toBe(join(homedir(), "elsewhere"))
  })

  test("apply rejects a missing or unknown Theme", async () => {
    const missing = harness()
    expect(await run(["apply"], missing.io)).toBe(2)
    expect(missing.err.join("\n")).toContain("usage: dye apply <theme> [-y]")

    const unknown = harness()
    expect(await run(["apply", "nope"], unknown.io)).toBe(1)
    expect(unknown.err.join("\n")).toContain('unknown Theme "nope"')
  })

  test("current and list read the current Theme from the dotfiles", async () => {
    const dotfiles = await mkdtemp(join(tmpdir(), "dye-"))
    const none = harness({ DYE_DOTFILES: dotfiles })
    expect(await run(["current"], none.io)).toBe(1)
    expect(none.err).toEqual(["no current Theme recorded"])

    await mkdir(join(dotfiles, "home/.config/dye"), { recursive: true })
    await writeFile(join(dotfiles, "home/.config/dye/theme"), "catppuccin-mocha\n")
    const some = harness({ DYE_DOTFILES: dotfiles })
    expect(await run(["current"], some.io)).toBe(0)
    expect(some.out).toEqual(["catppuccin-mocha\tCatppuccin Mocha"])

    const list = harness({ DYE_DOTFILES: dotfiles })
    await run(["list"], list.io)
    expect(list.out.filter((line) => line.startsWith("*"))).toEqual([expect.stringContaining("catppuccin-mocha")])
    await rm(dotfiles, { recursive: true })
  })

  test("completions: zsh script and Theme ids for it", async () => {
    const script = harness()
    expect(await run(["completions", "zsh"], script.io)).toBe(0)
    expect(script.out.join("\n")).toContain("compdef _dye dye")
    expect(await run(["completions", "fish"], harness().io)).toBe(2)

    const ids = harness()
    await run(["list", "--complete"], ids.io)
    expect(ids.out).toContain("rose-pine-dawn:Rosé Pine Dawn (light)")
  })

  test("an unknown command fails with usage", async () => {
    const h = harness()
    expect(await run(["frobnicate"], h.io)).toBe(2)
    expect(h.err.join("\n")).toContain("Usage:")
    expect(h.opened).toHaveLength(0)
  })
})
