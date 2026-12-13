import { Extension } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { detectChatProseDirection } from '@/components/comment-markdown/markdown-text-direction'
import { fencedLines } from '../../../../../../shared/native-chat/input/composer/native-chat-markdown-lines'
import { firstStrongTextDirection } from '../../../../../../shared/text/first-strong-text-direction'

function promptDirections(doc: Node): DecorationSet {
  const text = doc.textBetween(0, doc.content.size, '\n', '\uFFFC')
  const directions: Decoration[] = []
  const lines = fencedLines(text)
  doc.forEach((paragraph, from) => {
    const current = lines.next().value
    if (!current) {
      return
    }
    const { block, line } = current
    const first = firstStrongTextDirection(line.text)
    const dir = block ? 'ltr' : detectChatProseDirection(line.text)
    if (dir && first && dir !== first) {
      // A class leaves the paragraph's dir="auto" intact when ProseMirror removes the decoration.
      const direction = dir === 'rtl' ? '[direction:rtl]' : '[direction:ltr]'
      directions.push(
        Decoration.node(from, from + paragraph.nodeSize, {
          class: `${direction} [unicode-bidi:isolate]`
        })
      )
    }
  })
  return DecorationSet.create(doc, directions)
}

export const NativeChatPromptDirection = Extension.create({
  name: 'nativeChatPromptDirection',
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        state: {
          init: (_, { doc }) => promptDirections(doc),
          apply: (tr, previous) => (tr.docChanged ? promptDirections(tr.doc) : previous)
        },
        props: {
          decorations(state) {
            return this.getState(state)
          }
        }
      })
    ]
  }
})
