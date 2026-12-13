import type { Components } from 'react-markdown'
import {
  MarkdownList,
  markdownNodeDirection
} from '@/components/comment-markdown/markdown-text-direction'

/** Lists and table cells that only take the direction of their own text. */
export const MARKDOWN_PREVIEW_DIRECTION_COMPONENTS = {
  ul: ({ node, children, ...props }) => (
    <MarkdownList {...props} tag="ul" node={node}>
      {children}
    </MarkdownList>
  ),
  ol: ({ node, children, ...props }) => (
    <MarkdownList {...props} tag="ol" node={node}>
      {children}
    </MarkdownList>
  ),
  th: ({ node, children, ...props }) => (
    <th {...props} dir={markdownNodeDirection(node, { chatProse: true })}>
      {children}
    </th>
  ),
  td: ({ node, children, ...props }) => (
    <td {...props} dir={markdownNodeDirection(node, { chatProse: true })}>
      {children}
    </td>
  )
} satisfies Components
