import { describe, expect, test } from "bun:test"
import { FIXTURE_FILES, makeDotfiles, stubSystem } from "../test/fixture.ts"
import { checkSetup } from "./setup.ts"

describe("Target setup check", () => {
  test("a migrated dotfiles repo with Rex reachable passes", async () => {
    const dotfiles = await makeDotfiles()
    expect(await checkSetup(dotfiles, stubSystem().system)).toEqual([])
  })

  test("each unwired Target is reported by name", async () => {
    const files = { ...FIXTURE_FILES }
    delete files["home/.config/nvim/lua/plugins/dye.lua"]
    files["home/.config/ghostty/config"] = "theme = Catppuccin Mocha\n"
    files["home/.config/dye/dye.zsh"] = "export FZF_DEFAULT_OPTS=\n"
    files["home/.config/btop/btop.conf"] = 'color_theme = "a"\ncolor_theme = "b"\n'
    files["modules/home/programs.nix"] = "{ }\n"
    const dotfiles = await makeDotfiles(files)

    const problems = await checkSetup(dotfiles, stubSystem().system)
    expect(problems.map((p) => p.target).sort()).toEqual(["bat", "btop", "fzf", "ghostty", "nvim"])
    expect(problems.find((p) => p.target === "fzf")?.message).toContain("marker")
  })

  test("Rex without Remote Control is reported, and dye never tries to enable it", async () => {
    const dotfiles = await makeDotfiles()
    const { system, calls } = stubSystem({
      handlers: [(cmd, args) => (cmd.endsWith("/rex") && args.includes("do") ? { code: 1, stdout: "", stderr: "Remote Control is off" } : undefined)],
    })
    const problems = await checkSetup(dotfiles, system)
    expect(problems).toEqual([{ target: "rex", message: expect.stringContaining("turn on Remote Control") }])
    expect(calls.flatMap((c) => c.args).some((a) => /remote/i.test(a))).toBe(false)
  })
})
