import '../../themes/fonts/fonts.css'
import './themed.css'
import { Skin } from './skin'
import { stade } from './stade'
import { eclair } from './eclair'
import { neutral } from './neutral'

const SKINS: Record<string, Skin> = { stade, eclair }

/** A theme with no component of its own still works, with plain shapes. */
export const skinFor = (themeId: string): Skin => SKINS[themeId] ?? neutral
