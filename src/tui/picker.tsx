import { render, useKeyboard, useRenderer } from "@opentui/solid"
import { createSignal, For, Show, type Accessor } from "solid-js"
import type { Theme } from "../catalog.ts"
import type { Context } from "../cli.ts"
import { loadPalette, type Palette } from "../palette.ts"

const DIM = "#808080"
const HIGHLIGHT = "#3a3a4a"

type Row = { kind: "family"; family: string } | { kind: "theme"; theme: Theme; index: number }

export type PickerProps = {
  ctx: Context
  palettes: Map<string, Palette | undefined>
  onPick: (themeId: string | undefined) => void
}

export function Picker(props: PickerProps) {
  const themes = props.ctx.catalog
  const start = Math.max(0, themes.findIndex((t) => t.id === props.ctx.current))
  const [selected, setSelected] = createSignal(start)
  const move = (delta: number) => setSelected((i) => (i + delta + themes.length) % themes.length)

  useKeyboard((key) => {
    if (themes.length > 0 && (key.name === "down" || key.name === "j")) move(1)
    else if (themes.length > 0 && (key.name === "up" || key.name === "k")) move(-1)
    else if (key.name === "return" && themes.length > 0) props.onPick(themes[selected()]?.id)
    else if (key.name === "q" || key.name === "escape" || (key.ctrl && key.name === "c")) props.onPick(undefined)
  })

  const rows: Row[] = []
  themes.forEach((theme, index) => {
    if (themes[index - 1]?.family !== theme.family) rows.push({ kind: "family", family: theme.family })
    rows.push({ kind: "theme", theme, index })
  })

  return (
    <box flexDirection="column" padding={1} gap={1}>
      <text fg={DIM}>dye · {props.ctx.dotfiles}</text>
      <Show when={themes.length > 0} fallback={<text fg={DIM}>No Themes in the catalog.</text>}>
        <box flexDirection="row" gap={2}>
          <box flexDirection="column" width={30}>
            <For each={rows}>
              {(row) =>
                row.kind === "family" ? (
                  <text>
                    <strong>{row.family}</strong>
                  </text>
                ) : (
                  <box flexDirection="row" backgroundColor={selected() === row.index ? HIGHLIGHT : undefined}>
                    <text>{selected() === row.index ? " › " : "   "}</text>
                    <text>{row.theme.name.replace(`${row.theme.family} `, "")}</text>
                    <text fg={DIM}>{row.theme.id === props.ctx.current ? "  ● current" : ""}</text>
                  </box>
                )
              }
            </For>
          </box>
          <Preview theme={themes[selected()]} palette={props.palettes.get(themes[selected()]?.id ?? "")} />
        </box>
      </Show>
      <text fg={DIM}>↑/↓ or j/k move · enter apply · q quit</text>
    </box>
  )
}

function Preview(props: { theme: Theme | undefined; palette: Palette | undefined }) {
  return (
    <Show when={props.palette} fallback={<text fg={DIM}>No preview until this Theme's ghostty Port is Installed.</text>}>
      {(p: Accessor<Palette>) => {
        const c = (i: number) => p().ansi[i] ?? p().foreground
        const line = (segments: [string, string][]) => (
          <box flexDirection="row">
            <For each={segments}>{([color, text]) => <text fg={color}>{text}</text>}</For>
          </box>
        )
        return (
          <box flexDirection="column" backgroundColor={p().background} padding={1} width={52}>
            <text fg={p().foreground}>
              <strong>{props.theme?.name}</strong> · {props.theme?.appearance}
            </text>
            <text> </text>
            <For each={[0, 8]}>
              {(offset) => (
                <box flexDirection="row">
                  <For each={[0, 1, 2, 3, 4, 5, 6, 7]}>{(i) => <text bg={c(offset + i)}>{"    "}</text>}</For>
                </box>
              )}
            </For>
            <text> </text>
            {line([[c(4), "~/dotfiles"], [p().foreground, " on "], [c(5), "main"], [c(2), " ❯ "], [p().foreground, "dye apply"]])}
            <text> </text>
            {line([[c(5), "fn "], [c(4), "greet"], [p().foreground, "(name: "], [c(3), "&str"], [p().foreground, ") -> "], [c(3), "String"], [p().foreground, " {"]])}
            {line([[c(8), "    // say hello"]])}
            {line([[p().foreground, "    "], [c(6), "format!"], [p().foreground, "("], [c(2), '"hello, {name}"'], [p().foreground, ")"]])}
            {line([[p().foreground, "}"]])}
          </box>
        )
      }}
    </Show>
  )
}

/** Shows the picker until a Theme is chosen or it's dismissed, then restores the terminal. */
export async function openPicker(ctx: Context): Promise<string | undefined> {
  const palettes = new Map<string, Palette | undefined>()
  for (const theme of ctx.catalog) palettes.set(theme.id, await loadPalette(theme, ctx.dotfiles))

  return new Promise((done) => {
    function App() {
      const renderer = useRenderer()
      // OpenTUI destroys the renderer itself on SIGHUP/SIGTERM (e.g. the terminal closed) without exiting;
      // treat that as a dismissal so main can exit instead of the event loop spinning on a dead tty
      renderer.once("destroy", () => done(undefined))
      return (
        <Picker
          ctx={ctx}
          palettes={palettes}
          onPick={(id) => {
            // resolve before destroying so the destroy listener's dismissal doesn't win
            done(id)
            // destroy restores the terminal (alt screen, raw mode) so Apply's prompts and the rebuild print normally
            renderer.destroy()
          }}
        />
      )
    }
    render(() => <App />, { exitOnCtrlC: false })
  })
}
