// Imported explicitly so `bun build --compile` embeds every Theme in the binary.
// Adding a Theme means adding its .toml file and a line here.
import catppuccinLatte from "./catppuccin-latte.toml"
import catppuccinMocha from "./catppuccin-mocha.toml"

export const THEME_SOURCES: Record<string, unknown> = {
  "catppuccin-latte": catppuccinLatte,
  "catppuccin-mocha": catppuccinMocha,
}
