import { Extension } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import {
  DIRECTION_SAMPLE_CHARS,
  type TextDirection
} from '../../../../../../shared/text/first-strong-text-direction'
import {
  chatLineTurnDirection,
  detectChatProseDirection,
  detectMarkdownTextDirection
} from '../../../../../../shared/text/markdown-prose-direction'

export const RICH_MARKDOWN_OWN_LINE_DIRECTION_CLASS = 'rich-markdown-own-line-direction'

const DIRECTED_CONTAINERS = new Set(['bulletList', 'orderedList', 'taskList', 'blockquote'])

type ProseLine = { offset: number; text: string }
type LineDirection = Pick<ProseLine, 'offset'> & { dir: TextDirection }
type RichMarkdownBlockDirection = { dir?: TextDirection; lines?: LineDirection[] }

/** A text block's prose lines: hard breaks split them, code and inline atoms are left out. */
function proseLines(block: ProseMirrorNode): ProseLine[] {
  const lines: ProseLine[] = []
  let line: ProseLine = { offset: 0, text: '' }
  block.forEach((child, offset) => {
    if (child.type.name === 'hardBreak') {
      lines.push(line)
      line = { offset: offset + child.nodeSize, text: '' }
    } else if (child.isText && child.text && !child.marks.some((mark) => mark.type.spec.code)) {
      line.text += child.text.slice(0, DIRECTION_SAMPLE_CHARS - line.text.length)
    }
  })
  lines.push(line)
  return lines
}

function richMarkdownLinesDirection(lines: ProseLine[]): RichMarkdownBlockDirection {
  const first = lines[0]
  const base =
    detectChatProseDirection(first.text) ??
    lines
      .slice(1)
      .map((line) => detectChatProseDirection(line.text))
      .find((dir) => dir !== undefined)
  if (!base || lines.length < 2) {
    return { dir: base }
  }
  const own = lines.map(({ offset, text }) => ({
    offset,
    dir: chatLineTurnDirection(text, base) ?? base
  }))
  return { dir: base, lines: own.some(({ dir }) => dir !== base) ? own : undefined }
}

function containerDirection(node: ProseMirrorNode): TextDirection | undefined {
  const parts: string[] = []
  let budget = DIRECTION_SAMPLE_CHARS
  node.descendants((child) => {
    if (budget <= 0 || child.type.spec.code) {
      return false
    }
    if (child.isText && child.text && !child.marks.some((mark) => mark.type.spec.code)) {
      parts.push(child.text.slice(0, budget))
      budget -= child.text.length
    } else if (child.isTextblock) {
      parts.push(' ')
    }
    return true
  })
  return detectMarkdownTextDirection(parts.join(''))
}

function buildDecorations(
  doc: ProseMirrorNode,
  cache: WeakMap<ProseMirrorNode, RichMarkdownBlockDirection>
): DecorationSet {
  const decorations: Decoration[] = []
  doc.descendants((node, pos) => {
    const prose = node.isTextblock && !node.type.spec.code
    if (!prose && !DIRECTED_CONTAINERS.has(node.type.name)) {
      return !node.isTextblock
    }
    let direction = cache.get(node)
    if (!direction) {
      direction = prose
        ? richMarkdownLinesDirection(proseLines(node))
        : { dir: containerDirection(node) }
      cache.set(node, direction)
    }
    if (direction.dir) {
      decorations.push(
        Decoration.node(pos, pos + node.nodeSize, {
          dir: direction.dir,
          ...(direction.lines ? { class: RICH_MARKDOWN_OWN_LINE_DIRECTION_CLASS } : {})
        })
      )
    }
    for (const { offset, dir } of direction.lines ?? []) {
      // A zero-width strong character directs the rendered line without entering the document.
      decorations.push(
        Decoration.widget(
          pos + 1 + offset,
          (view) => {
            const mark = view.dom.ownerDocument.createElement('span')
            mark.textContent = dir === 'rtl' ? '\u200f' : '\u200e'
            mark.setAttribute('aria-hidden', 'true')
            return mark
          },
          { side: -1, key: `rich-markdown-line-${dir}` }
        )
      )
    }
    return !prose
  })
  return DecorationSet.create(doc, decorations)
}

/** Gives each paragraph, heading, list and quote the direction its prose reads in. Decorations
 *  only: the document and its Markdown are untouched. */
export const RichMarkdownTextDirection = Extension.create({
  name: 'richMarkdownTextDirection',

  addProseMirrorPlugins() {
    // Why: unchanged blocks keep their node identity, so an edit re-reads only the block it touched.
    const cache = new WeakMap<ProseMirrorNode, RichMarkdownBlockDirection>()
    const key = new PluginKey<DecorationSet>('richMarkdownTextDirection')
    return [
      new Plugin({
        key,
        state: {
          init: (_config, state) => buildDecorations(state.doc, cache),
          apply: (tr, decorations) =>
            tr.docChanged ? buildDecorations(tr.doc, cache) : decorations
        },
        props: {
          decorations: (state) => key.getState(state)
        }
      })
    ]
  }
})
