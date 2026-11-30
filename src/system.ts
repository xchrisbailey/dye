import { createInterface } from "node:readline"

/** Everything dye does outside the dotfiles repo goes through here, so tests can stub it. */
export type ExecResult = { code: number; stdout: string; stderr: string }

export type System = {
  /** Run a command and capture its output. */
  exec(cmd: string, args: string[], opts?: { env?: Record<string, string>; timeoutMs?: number }): Promise<ExecResult>
  /** Run a command attached to the terminal (sudo prompts, rebuild progress). Returns the exit code. */
  interactive(cmd: string, args: string[]): Promise<number>
  /** Download a URL's body. */
  fetch(url: string): Promise<Uint8Array>
  /** Ask a yes/no question on the terminal. */
  confirm(question: string): Promise<boolean>
}

export const GHOSTTY_BIN = "/Applications/Ghostty.app/Contents/MacOS/ghostty"
export const GHOSTTY_THEMES = "/Applications/Ghostty.app/Contents/Resources/ghostty/themes"
export const REX_BIN = "/Applications/Rex.app/Contents/Helpers/Rex Server.rex/Contents/MacOS/rex"

export const realSystem: System = {
  async exec(cmd, args, opts) {
    try {
      const proc = Bun.spawn([cmd, ...args], {
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
        env: opts?.env ? { ...process.env, ...opts.env } : process.env,
        timeout: opts?.timeoutMs,
      })
      const [stdout, stderr, code] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ])
      return { code, stdout, stderr }
    } catch (error) {
      // a missing binary throws from spawn; callers treat it like any failed command
      return { code: 127, stdout: "", stderr: error instanceof Error ? error.message : String(error) }
    }
  },

  async interactive(cmd, args) {
    const proc = Bun.spawn([cmd, ...args], { stdin: "inherit", stdout: "inherit", stderr: "inherit" })
    return proc.exited
  },

  async fetch(url) {
    const res = await fetch(url, { redirect: "follow" })
    if (!res.ok) throw new Error(`GET ${url}: ${res.status} ${res.statusText}`)
    return new Uint8Array(await res.arrayBuffer())
  },

  // readline over process.stdin rather than Bun's console reader, which never
  // sees input once the picker's renderer has owned stdin
  async confirm(question) {
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    try {
      const answer = await new Promise<string>((resolve) => {
        rl.once("close", () => resolve(""))
        rl.question(`${question} [y/N] `, resolve)
      })
      return /^y(es)?$/i.test(answer.trim())
    } finally {
      rl.close()
    }
  },
}
