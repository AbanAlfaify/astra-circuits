import { blinker, firstLight, divider, lowPass, charge, type Example } from './starters'
import { advanced } from './advanced'
import { radio } from './radio'

export const examples: Example[] = [blinker, firstLight, divider, radio, lowPass, charge, ...advanced]
export type { Example }
export { blank, defaultAnalysis } from './starters'
