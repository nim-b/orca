import { Check } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { NativeChatQuestionText } from './NativeChatQuestionText'
import { nativeChatQuestionOptionLabel } from '../../../../../shared/native-chat/input/questions/native-chat-question-option-label'
import {
  chatLineTurnDirection,
  detectChatProseDirection
} from '../../../../../shared/text/markdown-prose-direction'
import type { AskPrompt } from '../../../../../shared/native-chat/input/questions/native-chat-ask-types'
import type { TextDirection } from '../../../../../shared/text/first-strong-text-direction'

// Stable, so it runs when the preview opens rather than on every render; the option list is height-capped.
function revealPreview(element: HTMLDivElement | null): void {
  element?.scrollIntoView?.({ block: 'nearest' })
}

/** One direction for the whole list, so a row that opens with a Latin word keeps the others' edge. */
function optionsDirection(question: AskPrompt['questions'][number]): TextDirection | undefined {
  const text = question.options.map((opt) => `${opt.label} ${opt.description ?? ''}`).join('\n')
  return detectChatProseDirection(text) ?? detectChatProseDirection(question.question)
}

export function NativeChatQuestionOption({
  badge,
  label,
  description,
  preview,
  question,
  selected,
  disabled,
  onSelect,
  onEnter
}: {
  badge: string
  label: string
  description?: string
  /** Markdown shown under the row while it is selected. */
  preview?: string
  /** The question this row answers: its options share one direction, so every badge sits on the same edge. */
  question: AskPrompt['questions'][number]
  selected: boolean
  disabled: boolean
  onSelect: () => void
  /** Enter on the row: the card picks it, or confirms when it is the chosen single-select row. */
  onEnter: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { shown, recommended } = nativeChatQuestionOptionLabel(label)
  const dir = optionsDirection(question)
  // A row reading against the list keeps its own order but stays on the list's text edge.
  const labelDir = chatLineTurnDirection(shown, dir)
  const descriptionDir = description ? chatLineTurnDirection(description, dir) : undefined
  return (
    // The tile wraps the row and its preview, so the preview reads as part of the picked option.
    // One root whether or not the preview shows, so selecting never remounts the focused row.
    // Focus is an outline outside the tile and picked is a ring inside it, so a focused row never reads as picked.
    <div
      dir={dir}
      className={cn(
        'rounded-[10px] outline-offset-2 outline-foreground/45 transition-colors has-[>button:focus-visible]:outline-2 has-[>button:focus-visible]:outline-solid',
        selected
          ? 'bg-accent text-accent-foreground ring-[1.5px] ring-inset ring-foreground/45'
          : 'bg-foreground/5 text-foreground has-[>button:hover]:bg-foreground/8'
      )}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={onSelect}
        // On the row, not the card's key hook, so Enter works when the card did not take focus;
        // preventDefault stops the native Enter click from toggling the row instead.
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) {
            return
          }
          event.preventDefault()
          if (
            !event.repeat &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.altKey &&
            !event.shiftKey
          ) {
            onEnter()
          }
        }}
        data-native-chat-question-option
        aria-pressed={selected}
        className="flex w-full items-start gap-2.5 rounded-[10px] px-3 py-2.5 text-start focus-visible:outline-none disabled:pointer-events-none"
      >
        <span
          className={cn(
            'flex size-5.5 shrink-0 items-center justify-center rounded-md text-xs font-semibold',
            selected
              ? 'bg-primary text-primary-foreground'
              : 'bg-chat-composer-surface ring-1 ring-inset ring-question-option-border'
          )}
        >
          {selected ? <Check className="size-3.5" strokeWidth={3} /> : badge}
        </span>
        <span className="min-w-0 flex-1">
          <span
            dir={labelDir}
            className={cn('block break-words text-sm font-medium', labelDir && 'text-end')}
          >
            {recommended ? <span className="sr-only">{label}</span> : null}
            <span aria-hidden={recommended || undefined}>{shown}</span>
            {recommended ? (
              <span
                aria-hidden
                data-native-chat-question-recommended
                className="ms-1.5 inline-block rounded-full bg-status-success/16 px-1.5 align-[1px] text-2xs leading-4 font-semibold whitespace-nowrap text-status-success"
              >
                {t('components.native-chat.question.recommended', 'Recommended')}
              </span>
            ) : null}
          </span>
          {description ? (
            <span
              dir={descriptionDir}
              className={cn(
                'mt-px block whitespace-pre-wrap break-words text-[length:calc(var(--text-sm)*13/14)] leading-snug text-muted-foreground',
                descriptionDir && 'text-end'
              )}
            >
              {description}
            </span>
          ) : null}
        </span>
      </button>
      {/* Indented to the label column (padding + badge + gap) and pulled up against the description. */}
      {preview && selected ? (
        <div
          ref={revealPreview}
          // Mockups are drawn left to right; prose paragraphs inside still set their own direction.
          dir="ltr"
          className={cn(
            '-mt-2 mb-2.5 max-h-56 overflow-auto rounded-md bg-chat-code-surface px-2.5 py-2 text-chat-foreground scrollbar-sleek',
            // Physical margins: its own left-to-right direction would turn logical ones around.
            dir === 'rtl'
              ? 'mr-[calc(var(--spacing)*11)] ml-3'
              : 'mr-3 ml-[calc(var(--spacing)*11)]'
          )}
        >
          {/* Agents also send unfenced ASCII mockups: paragraphs keep their spaces and line breaks,
              and the newline already breaks the line, so the pipeline's <br> is dropped. */}
          <NativeChatQuestionText
            content={preview}
            className="font-mono text-chat-code leading-snug [&_p]:whitespace-pre-wrap [&_p_br]:hidden"
          />
        </div>
      ) : null}
    </div>
  )
}
