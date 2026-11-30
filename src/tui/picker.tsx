import { render, useKeyboard, useRenderer } from "@opentui/solid"
import { For, Show } from "solid-js"
import type { Context } from "../cli.ts"

function Picker(props: { ctx: Context; onExit: () => void }) {
  useKeyboard((key) => {
    if (key.name === "q" || key.name === "escape" || (key.ctrl && key.name === "c")) props.onExit()
  })

  return (
    <box flexDirection="column" padding={1} gap={1}>
      <text>
        <strong>dye</strong> · {props.ctx.dotfiles}
      </text>
      <Show when={props.ctx.catalog.length > 0} fallback={<text fg="#888888">No Themes in the catalog yet.</text>}>
        <For each={props.ctx.catalog}>{(theme) => <text>{theme.name}</text>}</For>
      </Show>
      <text fg="#888888">q to quit</text>
    </box>
  )
}

export function openPicker(ctx: Context): Promise<number> {
  return new Promise((done) => {
    function App() {
      const renderer = useRenderer()
      return (
        <Picker
          ctx={ctx}
          onExit={() => {
            // destroy restores the terminal (alt screen, raw mode) before the process exits
            renderer.destroy()
            done(0)
          }}
        />
      )
    }
    render(() => <App />, { exitOnCtrlC: false })
  })
}
