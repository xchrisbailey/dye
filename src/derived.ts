import type { Appearance } from "./catalog.ts"
import { COLOR_NAMES, mix, type Colors } from "./palette.ts"

/**
 * Derived Ports, written against the role names in Colors. Each layout copies a
 * Catppuccin port that exists for the app (or the app's own Catppuccin theme),
 * so a Catppuccin Theme comes out close to the hand-made original and every
 * other Theme gets the same structure in its own colours.
 */

type Name = keyof Colors

// Claude Code's catppuccin-mocha theme, with each colour named. Shimmers are the
// colour lifted 40% toward white; message and diff backgrounds are the colour
// tinted into the background by the given amount (both measured from that file).
const CLAUDE: Record<string, Name | ["shimmer", Name] | ["tint", Name, number]> = {
  text: "text", inverseText: "crust", inactive: "overlay2", inactiveShimmer: "subtext1", subtle: "surface2", background: "sky",
  claude: "peach", claudeShimmer: ["shimmer", "peach"],
  claudeBlue_FOR_SYSTEM_SPINNER: "blue", claudeBlueShimmer_FOR_SYSTEM_SPINNER: ["shimmer", "blue"],
  clawd_body: "peach", clawd_background: "crust", briefLabelYou: "blue", briefLabelClaude: "peach",
  permission: "lavender", permissionShimmer: ["shimmer", "lavender"], suggestion: "blue", remember: "lavender",
  autoAccept: "mauve", autoAcceptShimmer: ["shimmer", "mauve"], planMode: "teal", skill: "mauve", ide: "sapphire",
  fastMode: "peach", fastModeShimmer: ["shimmer", "peach"], effortUltra: "mauve", professionalBlue: "blue", chromeYellow: "yellow",
  success: "green", error: "red", warning: "yellow", warningShimmer: ["shimmer", "yellow"], merged: "mauve",
  promptBorder: "overlay0", promptBorderShimmer: "overlay2", bashBorder: "pink",
  userMessageBackground: "surface0", userMessageBackgroundHover: "surface1", composerSidebarBackground: "mantle", selectionBg: "surface2",
  bashMessageBackgroundColor: ["tint", "pink", 0.12], memoryBackgroundColor: ["tint", "blue", 0.1],
  diffAdded: ["tint", "green", 0.2], diffRemoved: ["tint", "red", 0.2],
  diffAddedDimmed: ["tint", "green", 0.1], diffRemovedDimmed: ["tint", "red", 0.1],
  diffAddedWord: ["tint", "green", 0.4], diffRemovedWord: ["tint", "red", 0.4],
  rate_limit_fill: "lavender", rate_limit_empty: "surface1",
  red_FOR_SUBAGENTS_ONLY: "red", blue_FOR_SUBAGENTS_ONLY: "blue", green_FOR_SUBAGENTS_ONLY: "green", yellow_FOR_SUBAGENTS_ONLY: "yellow",
  purple_FOR_SUBAGENTS_ONLY: "mauve", orange_FOR_SUBAGENTS_ONLY: "peach", pink_FOR_SUBAGENTS_ONLY: "pink", cyan_FOR_SUBAGENTS_ONLY: "sky",
  rainbow_red: "red", rainbow_orange: "peach", rainbow_yellow: "yellow", rainbow_green: "green",
  rainbow_blue: "blue", rainbow_indigo: "lavender", rainbow_violet: "mauve",
  rainbow_red_shimmer: ["shimmer", "red"], rainbow_orange_shimmer: ["shimmer", "peach"], rainbow_yellow_shimmer: ["shimmer", "yellow"],
  rainbow_green_shimmer: ["shimmer", "green"], rainbow_blue_shimmer: ["shimmer", "blue"],
  rainbow_indigo_shimmer: ["shimmer", "lavender"], rainbow_violet_shimmer: ["shimmer", "mauve"],
}

export function claudeTheme(name: string, c: Colors, appearance: Appearance): string {
  const overrides = Object.fromEntries(
    Object.entries(CLAUDE).map(([token, rule]) => {
      if (typeof rule === "string") return [token, c[rule]]
      if (rule[0] === "shimmer") return [token, mix("#ffffff", c[rule[1]], 0.4)]
      return [token, mix(c[rule[1]], c.base, rule[2])]
    }),
  )
  return `${JSON.stringify({ name, base: appearance, overrides }, null, 2)}\n`
}

// omp's own dark-catppuccin theme: each colour token refers to a var by name
const OMP_COLORS: Record<string, Name | ""> = {
  accent: "peach", border: "blue", borderAccent: "lavender", borderMuted: "surface0", success: "green", error: "red", warning: "yellow",
  muted: "overlay1", dim: "overlay0", text: "", thinkingText: "overlay1", selectedBg: "surface0", userMessageBg: "mantle", userMessageText: "",
  customMessageBg: "crust", customMessageText: "", customMessageLabel: "mauve", toolPendingBg: "surface0", toolSuccessBg: "mantle",
  toolErrorBg: "crust", toolText: "", toolTitle: "lavender", toolOutput: "overlay1", mdHeading: "peach", mdLink: "blue", mdLinkUrl: "overlay0",
  mdCode: "rosewater", mdCodeBlock: "text", mdCodeBlockBorder: "overlay0", mdQuote: "overlay1", mdQuoteBorder: "surface0", mdHr: "surface0",
  mdListBullet: "peach", toolDiffAdded: "green", toolDiffRemoved: "red", toolDiffContext: "overlay1", link: "blue", syntaxComment: "overlay0",
  syntaxKeyword: "mauve", syntaxFunction: "blue", syntaxVariable: "text", syntaxString: "green", syntaxNumber: "peach", syntaxType: "yellow",
  syntaxOperator: "sky", syntaxPunctuation: "overlay2", thinkingOff: "surface0", thinkingMinimal: "overlay0", thinkingLow: "blue",
  thinkingMedium: "sapphire", thinkingHigh: "mauve", thinkingXhigh: "pink", bashMode: "teal", statusLineBg: "crust", statusLineSep: "surface1",
  statusLineModel: "pink", statusLinePath: "teal", statusLineGitClean: "green", statusLineGitDirty: "yellow", statusLineContext: "mauve",
  statusLineSpend: "sapphire", statusLineStaged: "green", statusLineDirty: "peach", statusLineUntracked: "sky", statusLineOutput: "maroon",
  statusLineCost: "maroon", statusLineSubagents: "peach", pythonMode: "yellow",
}

export function ompTheme(name: string, c: Colors): string {
  const ansi: Name[] = ["surface1", "red", "green", "yellow", "blue", "pink", "teal", "subtext1", "surface2", "red", "green", "yellow", "blue", "pink", "teal", "subtext0"]
  const theme = {
    $schema: "https://raw.githubusercontent.com/can1357/oh-my-pi/main/packages/coding-agent/theme-schema.json",
    name,
    vars: Object.fromEntries(COLOR_NAMES.map((n) => [n, c[n]])),
    colors: OMP_COLORS,
    export: { pageBg: "base", cardBg: "mantle", infoBg: "surface0" },
    terminal: { background: "base", foreground: "text", chrome: "mantle", widget: "mantle", ansi },
  }
  return `${JSON.stringify(theme, null, 2)}\n`
}

// herdr's [theme.custom] keys are Catppuccin names already; these are the
// mappings from its Catppuccin Mocha example config
const HERDR: Record<string, Name> = {
  accent: "mauve", panel_bg: "base", sidebar_bg: "mantle", active_row_bg: "surface0", selection_bg: "surface1",
  surface0: "surface0", surface1: "surface1", surface_dim: "crust", overlay0: "overlay0", overlay1: "overlay1",
  text: "text", subtext0: "subtext0", mauve: "mauve", green: "green", yellow: "yellow", red: "red", blue: "blue", teal: "teal", peach: "peach",
}

export function herdrTheme(c: Colors, appearance: Appearance): string {
  // every token is overridden, so the base only fills tokens herdr adds later
  const base = appearance === "dark" ? "catppuccin" : "catppuccin-latte"
  return [
    "[theme]",
    `name = "${base}"`,
    "auto_switch = false",
    "",
    "[theme.custom]",
    ...Object.entries(HERDR).map(([key, name]) => `${key} = "${c[name]}"`),
  ].join("\n")
}

// atuin's theme keys, coloured as catppuccin/atuin does
export function atuinTheme(name: string, c: Colors): string {
  return [
    "[theme]",
    `name = "${name}"`,
    "",
    "[colors]",
    `AlertInfo = "${c.green}"`,
    `AlertWarn = "${c.peach}"`,
    `AlertError = "${c.red}"`,
    `Annotation = "${c.mauve}"`,
    `Base = "${c.text}"`,
    `Guidance = "${c.overlay2}"`,
    `Important = "${c.red}"`,
    `Title = "${c.mauve}"`,
    "",
  ].join("\n")
}

// gh-dash's theme.colors, mapped as in the Catppuccin Mocha config it replaces
export function ghDashColors(c: Colors): string[] {
  return [
    "text:",
    `  primary: "${c.text}"`,
    `  secondary: "${c.pink}"`,
    `  inverted: "${c.crust}"`,
    `  faint: "${c.subtext1}"`,
    `  warning: "${c.yellow}"`,
    `  success: "${c.green}"`,
    `  error: "${c.red}"`,
    "background:",
    `  selected: "${c.surface0}"`,
    "border:",
    `  primary: "${c.pink}"`,
    `  secondary: "${c.surface1}"`,
    `  faint: "${c.surface0}"`,
  ]
}

// bottom's [colors], mapped as in the Catppuccin Mocha config it replaces
export function bottomColors(header: string, c: Colors): string {
  const list = (names: Name[]) => `[\n${names.map((n) => `  "${c[n]}",`).join("\n")}\n]`
  return [
    header,
    "[colors]",
    `table_header_color = "${c.rosewater}"`,
    `all_cpu_color = "${c.rosewater}"`,
    `avg_cpu_color = "${c.maroon}"`,
    `cpu_core_colors = ${list(["red", "peach", "yellow", "green", "sapphire", "mauve"])}`,
    `ram_color = "${c.green}"`,
    `swap_color = "${c.peach}"`,
    `rx_color = "${c.green}"`,
    `tx_color = "${c.red}"`,
    `widget_title_color = "${c.flamingo}"`,
    `border_color = "${c.surface2}"`,
    `highlighted_border_color = "${c.pink}"`,
    `text_color = "${c.text}"`,
    `graph_color = "${c.subtext0}"`,
    `cursor_color = "${c.pink}"`,
    `selected_text_color = "${c.crust}"`,
    `selected_bg_color = "${c.mauve}"`,
    `high_battery_color = "${c.green}"`,
    `medium_battery_color = "${c.yellow}"`,
    `low_battery_color = "${c.red}"`,
    `gpu_core_colors = ${list(["sapphire", "mauve", "red", "peach", "yellow", "green"])}`,
    `arc_color = "${c.sky}"`,
  ].join("\n")
}
