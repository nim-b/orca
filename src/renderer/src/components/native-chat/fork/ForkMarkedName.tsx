import { GitFork } from 'lucide-react'
import { Fragment } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import {
  FORK_MARKED_NAME_SLOTS,
  forkMarkedNameParts
} from '../../../../../shared/agent-session/conversation-naming/agent-session-fork-name-order'

/** A forked chat's name with its "Fork ·" mark (the fork icon when `iconMark`), in the locale's order;
 *  screen readers hear "Fork: <name>". */
export function ForkMarkedName({
  name,
  iconMark = false
}: {
  name: string
  iconMark?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const parts = forkMarkedNameParts(
    t('components.native-chat.fork.markedName', '{{mark}} {{name}}', {
      ...FORK_MARKED_NAME_SLOTS,
      interpolation: { escapeValue: false }
    })
  )
  return (
    <>
      <span className="sr-only">
        {t('components.native-chat.fork.accessibleName', 'Fork: {{name}}', {
          name,
          interpolation: { escapeValue: false }
        })}
      </span>
      <span aria-hidden className={iconMark ? 'inline-flex max-w-full' : undefined}>
        {parts.map((part) => (
          <Fragment key={part.key}>
            {part.kind === 'mark' ? (
              <span className="shrink-0 font-normal text-muted-foreground">
                {iconMark ? (
                  <GitFork className="size-3.5 align-[-3px] inline-block" />
                ) : (
                  t('components.native-chat.fork.mark', 'Fork ·')
                )}
              </span>
            ) : part.kind === 'name' ? (
              <bdi className={iconMark ? 'min-w-0 truncate' : undefined}>{name}</bdi>
            ) : iconMark ? (
              <span className="shrink-0 whitespace-pre">{part.text}</span>
            ) : (
              part.text
            )}
          </Fragment>
        ))}
      </span>
    </>
  )
}
