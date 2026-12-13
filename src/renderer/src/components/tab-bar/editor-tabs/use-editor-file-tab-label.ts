import { getEditorDisplayLabel } from '@/components/editor/panel/header/editor-labels'
import type { Translate } from '@/i18n/use-translate'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { editorTabWorkspace } from '@/store/slices/editor/tabs/workspace-editor-files'
import type { OpenFile } from '../../../store/slices/editor/types/open-file'

/** The tab's label, naming the owning repo when the tab is placed in another workspace. */
export function useEditorFileTabLabel(
  file: OpenFile & { tabId?: string },
  repoName: string | undefined,
  t: Translate
): string {
  const placedElsewhere = useAppStoreKey('unifiedTabsByWorktree', (unifiedTabsByWorktree) =>
    file.tabId ? editorTabWorkspace(unifiedTabsByWorktree, file.tabId) !== file.worktreeId : false
  )
  const label = getEditorDisplayLabel(file, undefined, t)
  // FSI/PDI isolate the repo name so an RTL name cannot reorder the separator.
  return placedElsewhere && repoName ? `${label} · \u2068${repoName}\u2069` : label
}
