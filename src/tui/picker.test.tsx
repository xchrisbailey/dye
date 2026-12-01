import { afterEach, describe, expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { loadCatalog } from "../catalog.ts"
import { loadPalette, type Palette } from "../palette.ts"
import { Picker } from "./picker.tsx"

const catalog = loadCatalog()
let setup: Awaited<ReturnType<typeof testRender>> | undefined

afterEach(() => setup?.renderer.destroy())

// key input is parsed asynchronously, so let it land before rendering again
async function settle() {
  await Bun.sleep(20)
  await setup?.renderOnce()
}

async function open(current: string | undefined) {
  const palettes = new Map<string, Palette | undefined>()
  for (const theme of catalog) palettes.set(theme.id, await loadPalette(theme, "/nonexistent"))
  const picks: (string | undefined)[] = []
  setup = await testRender(() => <Picker ctx={{ dotfiles: "/dotfiles", catalog, current }} palettes={palettes} onPick={(id) => picks.push(id)} />, {
    width: 100,
    height: 24,
  })
  await setup.renderOnce()
  return { setup, picks, frame: () => setup?.captureCharFrame() ?? "" }
}

describe("picker", () => {
  test("lists Themes by Family, starts on the current one, and previews it", async () => {
    const { frame } = await open("catppuccin-mocha")
    expect(frame()).toContain("Catppuccin")
    expect(frame()).toMatch(/› Mocha\s+● current/)
    expect(frame()).toContain("Catppuccin Mocha · dark")
    expect(frame()).toContain("fn greet(name: &str) -> String {")
  })

  test("moving and pressing enter picks that Theme", async () => {
    const { setup, picks, frame } = await open(undefined)
    expect(frame()).toContain("› Latte")
    setup.mockInput.pressArrow("down")
    await settle()
    expect(frame()).toContain("Catppuccin Mocha · dark")
    setup.mockInput.pressEnter()
    await settle()
    expect(picks).toEqual(["catppuccin-mocha"])
  })

  test("q dismisses without picking", async () => {
    const { setup, picks } = await open("catppuccin-latte")
    setup.mockInput.pressKey("q")
    await settle()
    expect(picks).toEqual([undefined])
  })
})
