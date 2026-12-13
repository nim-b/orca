import { TABLE_BORDER } from './terminal-bidi-engine'
import type { BidiCell, BidiRun } from './terminal-bidi-layout'

const FORMAT = /[؜‎‏‪-‮⁦-⁩]/u

/** Group cells into level runs, put them in visual order (UAX #9 L2) and measure each run. */
export function visualRuns(cells: BidiCell[], levels: Uint8Array, table: boolean): BidiRun[] {
  const runs: BidiRun[] = []
  let fixed = false
  for (const cell of cells) {
    let offset = cell.offset
    // A table border is its own run, so mixed-font neighbours cannot scale it off the grid.
    const border = table && TABLE_BORDER.test(cell.text)
    let split = border || fixed
    fixed = border
    for (const character of cell.text) {
      const level = levels[offset]
      if (!FORMAT.test(character)) {
        // Chrome 74 WebViews do not implement Array.prototype.at.
        // eslint-disable-next-line unicorn/prefer-at
        let run = runs[runs.length - 1]
        if (!run || run.level !== level || split) {
          run = { level, fragments: [], column: 0, width: 0 }
          runs.push(run)
          split = false
        }
        // Chrome 74 WebViews do not implement Array.prototype.at.
        // eslint-disable-next-line unicorn/prefer-at
        const previous = run.fragments[run.fragments.length - 1]
        if (previous?.cell === cell) {
          previous.text += character
          previous.end += character.length
        } else {
          run.fragments.push({
            cell,
            text: character,
            start: offset,
            end: offset + character.length
          })
        }
      }
      offset += character.length
    }
  }
  // Reorder runs rather than UTF-16 units, keeping surrogate pairs and xterm combining cells intact.
  const max = runs.reduce((value, run) => Math.max(value, run.level), 0)
  const minOdd = runs.reduce((value, run) => Math.min(value, run.level | 1), Infinity)
  for (let level = max; level >= minOdd; level--) {
    for (let start = 0; start < runs.length; start++) {
      if (runs[start].level < level) {
        continue
      }
      let end = start
      while (end + 1 < runs.length && runs[end + 1].level >= level) {
        end++
      }
      for (let left = start, right = end; left < right; left++, right--) {
        ;[runs[left], runs[right]] = [runs[right], runs[left]]
      }
      start = end
    }
  }
  const owners = new Set<BidiCell>()
  for (const run of runs) {
    for (const fragment of run.fragments) {
      if (!owners.has(fragment.cell)) {
        run.width += fragment.cell.width
        owners.add(fragment.cell)
      }
    }
  }
  return runs
}
