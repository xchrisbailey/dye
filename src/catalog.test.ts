import { describe, expect, test } from "bun:test"
import { CatalogError, TARGETS, loadCatalog } from "./catalog.ts"
import { THEME_SOURCES } from "../themes/index.ts"

const mocha = THEME_SOURCES["catppuccin-mocha"]

function without(source: unknown, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(source ?? {}).filter(([k]) => k !== key))
}

describe("Theme catalog", () => {
  test("every shipped Theme has a Port for every Target", () => {
    const catalog = loadCatalog()
    expect(catalog.map((t) => t.family)).toEqual([
      ...Array(2).fill("Catppuccin"),
      ...Array(3).fill("Kanagawa"),
      ...Array(3).fill("Rosé Pine"),
      ...Array(4).fill("Tokyonight"),
    ])
    for (const theme of catalog) expect(Object.keys(theme.ports).sort()).toEqual([...TARGETS].sort())
  })

  test("a Theme missing a Port is rejected, naming the Target", () => {
    expect(() => loadCatalog({ broken: without(mocha, "btop") })).toThrow(new CatalogError(`Theme "broken": no Port for Target "btop"`))
  })

  test("a fetched Port must be pinned to a commit and hashed", () => {
    const eza = { url: "https://raw.githubusercontent.com/catppuccin/eza/main/themes/mocha/x.yml", sha256: "0".repeat(64) }
    expect(() => loadCatalog({ unpinned: { ...without(mocha, "eza"), eza } })).toThrow(/\[eza\] "url" must be https and pinned/)

    const unhashed = { url: "https://example.com/" + "a".repeat(40) + "/x.yml" }
    expect(() => loadCatalog({ unhashed: { ...without(mocha, "eza"), eza: unhashed } })).toThrow(/\[eza\] "sha256"/)
  })

  test("a bat file Port's name must be the file name bat lists it under", () => {
    const bat = { url: "https://example.com/" + "a".repeat(40) + "/Kanagawa.tmTheme", sha256: "0".repeat(64), name: "Kanagawa.tmTheme" }
    expect(() => loadCatalog({ x: { ...without(mocha, "bat"), bat } })).toThrow(/\[bat\] "name" must be "Kanagawa"/)
  })

  test("a bat file Port must name the theme inside the file", () => {
    const bat = { url: "https://example.com/" + "a".repeat(40) + "/x.tmTheme", sha256: "0".repeat(64) }
    expect(() => loadCatalog({ nameless: { ...without(mocha, "bat"), bat } })).toThrow(/\[bat\] needs "name"/)
  })

  test("a bundled Port must exist in themes/ports", () => {
    const vivid = { bundled: "vivid/missing.yml" }
    expect(() => loadCatalog({ x: { ...without(mocha, "vivid"), vivid } }, {})).toThrow(/\[vivid\] bundled file "vivid\/missing.yml" is not in themes\/ports/)
    expect(loadCatalog({ x: { ...without(mocha, "vivid"), vivid } }, { "vivid/missing.yml": "colors: {}" })[0]?.ports.vivid).toEqual({
      kind: "file",
      fileName: "missing.yml",
      source: { kind: "bundled", path: "vivid/missing.yml", content: "colors: {}" },
    })
  })

  test("two Themes can't Install different files under the same name", () => {
    const eza = (sha: string) => ({ url: "https://example.com/" + "a".repeat(40) + "/same.yml", sha256: sha.repeat(64) })
    const a = { ...without(mocha, "eza"), eza: eza("1") }
    const b = { ...without(mocha, "eza"), eza: eza("2") }
    expect(() => loadCatalog({ a, b })).toThrow(`Theme "b": [eza] file same.yml differs from the one Theme "a" uses`)
    expect(loadCatalog({ a, b: a })).toHaveLength(2)
  })
})
