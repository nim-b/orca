import { defineFixture } from '../../../component-fixtures/component-fixture'
import { NativeChatQuestionCard } from './NativeChatQuestionCard'
import { nativeChatAppearanceStyle } from '../appearance/native-chat-appearance-style'

export const persianWithLatinLead = defineFixture({
  width: 720,
  interact: (frame) =>
    frame.querySelectorAll<HTMLButtonElement>('[data-native-chat-question-option]')[2]?.click(),
  render: () => (
    <div
      className="native-chat-appearance bg-chat-canvas p-4"
      style={nativeChatAppearanceStyle({})}
    >
      <NativeChatQuestionCard
        prompt={{
          questions: [
            {
              question:
                'کار کدی طرح در commit محلی 63681da7 روی شاخهٔ feat/erp-sales-channel-acceptance آماده است و هنوز push نشده. با انتشار آن چه کنم؟',
              multiSelect: false,
              options: [
                {
                  label: 'push و PR پیش‌نویس (پیشنهادی)',
                  description:
                    'شاخه را push می‌کنم و یک PR پیش‌نویس به dev باز می‌کنم تا CI روی ft120 اجرا شود. merge و deploy انجام نمی‌شود. dispatch و امضا همچنان در کد بسته می‌ماند.'
                },
                {
                  label: 'فقط push',
                  description:
                    'شاخه push می‌شود ولی PR باز نمی‌کنم. CI اجرا نمی‌شود چون فقط برای PR و push به dev فعال است.'
                },
                {
                  label: 'Keep it local',
                  description: 'Nothing is published.',
                  preview: '┌──────────┐\n│ local    │\n└──────────┘\n\nهیچ چیز منتشر نمی‌شود.'
                }
              ]
            }
          ]
        }}
        onAnswer={() => {}}
        onCancel={() => {}}
      />
    </div>
  )
})
