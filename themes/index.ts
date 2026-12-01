// Imported explicitly so `bun build --compile` embeds every Theme in the binary.
// Adding a Theme means adding its .toml file and a line here.
import catppuccinLatte from "./catppuccin-latte.toml"
import catppuccinMocha from "./catppuccin-mocha.toml"
import kanagawaDragon from "./kanagawa-dragon.toml"
import kanagawaLotus from "./kanagawa-lotus.toml"
import kanagawaWave from "./kanagawa-wave.toml"
import rosePine from "./rose-pine.toml"
import rosePineDawn from "./rose-pine-dawn.toml"
import rosePineMoon from "./rose-pine-moon.toml"
import tokyonightDay from "./tokyonight-day.toml"
import tokyonightMoon from "./tokyonight-moon.toml"
import tokyonightNight from "./tokyonight-night.toml"
import tokyonightStorm from "./tokyonight-storm.toml"
import vividKanagawaDragonYml from "./ports/vivid/kanagawa-dragon.yml" with { type: "text" }
import vividKanagawaLotusYml from "./ports/vivid/kanagawa-lotus.yml" with { type: "text" }
import vividKanagawaWaveYml from "./ports/vivid/kanagawa-wave.yml" with { type: "text" }

export const THEME_SOURCES: Record<string, unknown> = {
  "catppuccin-latte": catppuccinLatte,
  "catppuccin-mocha": catppuccinMocha,
  "kanagawa-dragon": kanagawaDragon,
  "kanagawa-lotus": kanagawaLotus,
  "kanagawa-wave": kanagawaWave,
  "rose-pine": rosePine,
  "rose-pine-dawn": rosePineDawn,
  "rose-pine-moon": rosePineMoon,
  "tokyonight-day": tokyonightDay,
  "tokyonight-moon": tokyonightMoon,
  "tokyonight-night": tokyonightNight,
  "tokyonight-storm": tokyonightStorm,
}

/** Port files bundled in dye, keyed by their path under themes/ports. */
export const BUNDLED_FILES: Record<string, string> = {
  "vivid/kanagawa-dragon.yml": vividKanagawaDragonYml,
  "vivid/kanagawa-lotus.yml": vividKanagawaLotusYml,
  "vivid/kanagawa-wave.yml": vividKanagawaWaveYml,
}
