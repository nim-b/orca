import { describe, expect, it } from 'vitest'
import { nativeChatQuestionOptionLabel } from './native-chat-question-option-label'

describe('nativeChatQuestionOptionLabel', () => {
  it('lifts a trailing recommendation marker in the agent’s language, and nothing else', () => {
    expect(nativeChatQuestionOptionLabel('Tabs (Recommended)')).toEqual({
      shown: 'Tabs',
      recommended: true
    })
    expect(nativeChatQuestionOptionLabel('push و PR پیش‌نویس (پیشنهادی)')).toEqual({
      shown: 'push و PR پیش‌نویس',
      recommended: true
    })
    expect(nativeChatQuestionOptionLabel('标签页（推荐）')).toEqual({
      shown: '标签页',
      recommended: true
    })
    expect(nativeChatQuestionOptionLabel('فقط push (محلی)')).toEqual({
      shown: 'فقط push (محلی)',
      recommended: false
    })
    expect(nativeChatQuestionOptionLabel('(پیشنهادی)')).toEqual({
      shown: '(پیشنهادی)',
      recommended: false
    })
  })
})
