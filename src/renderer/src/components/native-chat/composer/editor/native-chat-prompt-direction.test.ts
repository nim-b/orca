// @vitest-environment happy-dom
import { Editor } from '@tiptap/react'
import { expect, it } from 'vitest'
import { nativeChatPromptExtensions } from './native-chat-prompt-extensions'
import { syncSideChatPill } from './native-chat-side-chat-node'
import { nativeChatPromptPillKey } from './native-chat-prompt-pill-keys'

it.each([
  ['گزارش امروز', false],
  ['Run tests', true]
])('preserves the prompt while moving across a skill beside %s', (text, handlesArrow) => {
  const editor = new Editor({
    extensions: nativeChatPromptExtensions(),
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text },
            { type: 'nativeChatSkill', attrs: { token: '/review' } }
          ]
        }
      ]
    }
  })
  try {
    const before = editor.getJSON()
    const end = text.length + 2
    editor.commands.setTextSelection(end)
    expect(nativeChatPromptPillKey(editor.view, 'ArrowLeft')).toBe(handlesArrow)
    expect(editor.state.selection.from).toBe(handlesArrow ? end - 1 : end)
    expect(editor.getJSON()).toEqual(before)
    editor.commands.setTextSelection(end)
    expect(nativeChatPromptPillKey(editor.view, 'Backspace')).toBe(true)
    expect(editor.state.doc.textContent).toBe(text)
    expect(editor.state.doc.firstChild?.childCount).toBe(1)
  } finally {
    editor.destroy()
  }
})

it('preserves Persian input when a fence changes its reading direction', () => {
  const text = 'PIN را در این صفحه وارد کنید'
  const editor = new Editor({ extensions: nativeChatPromptExtensions() })
  try {
    editor.commands.setContent(`<p>${text}</p>`)
    expect(editor.view.dom.querySelector('p')?.classList.contains('[direction:rtl]')).toBe(true)
    editor.commands.setContent('<p>```sh</p><p>گزارش امروز</p><p>```</p>')
    expect(editor.view.dom.querySelectorAll('p')[1].classList.contains('[direction:ltr]')).toBe(
      true
    )
    expect(editor.state.doc.child(1).textContent).toBe('گزارش امروز')
    editor.commands.setContent('<p>گزارش امروز</p>')
    expect(editor.view.dom.querySelector('p')?.getAttribute('dir')).toBe('auto')
  } finally {
    editor.destroy()
  }
})

it('restores the leading side command without including its hint in the draft', () => {
  const editor = new Editor({ extensions: nativeChatPromptExtensions() })
  try {
    editor.commands.insertContent('/side ')
    syncSideChatPill(editor, true)
    expect(editor.view.dom.querySelector('[aria-hidden="true"][dir="auto"]')).not.toBeNull()
    editor.commands.insertContent('گزارش امروز')
    syncSideChatPill(editor, false)
    expect(editor.state.doc.textContent).toBe('/side گزارش امروز')
  } finally {
    editor.destroy()
  }
})
