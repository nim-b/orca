import { defineFixture } from '../../../component-fixtures/component-fixture'
import { fixtureCos } from '../../../component-fixtures/fixture-bot-panel'
import { makeTestBotItem } from '../../../../../shared/bots/bot-item.test-fixture'
import { BotItemBody } from './BotItemView'

const mailItem = makeTestBotItem(42, {
  title: 'مراجعة إعدادات IMAP وExchange قبل ترحيل البريد',
  chat: { id: 'mail', kind: 'chat', title: 'التحقق من إعدادات Exchange' },
  owner: { botId: fixtureCos.id, name: 'مساعد البريد' }
})

export const mixedDirection = defineFixture({
  width: 380,
  render: () => (
    <div className="flex h-[500px] flex-col">
      <BotItemBody
        bot={fixtureCos}
        item={mailItem}
        view={{
          item: mailItem,
          events: [
            {
              id: 'mail-created',
              kind: 'made',
              actor: { kind: 'bot', botId: fixtureCos.id, chatId: 'mail' },
              data: {},
              at: mailItem.createdAt
            },
            {
              id: 'mail-comment',
              kind: 'commented',
              actor: { kind: 'owner' },
              data: {
                text: 'اكتمل فحص **IMAP**. هل ننتقل إلى Exchange؟\n\nReview `settings.json` before applying the changes.'
              },
              at: mailItem.createdAt + 60_000
            }
          ],
          eventsRead: true,
          refreshed: true,
          hasEarlier: false,
          failed: false,
          deleted: false,
          loadEarlier: () => {},
          retry: () => {}
        }}
      />
    </div>
  )
})
