import { useState } from 'react'
import { Platform, StyleSheet, Text, TextInput, View, type TextProps } from 'react-native'
import { composerInputStylesSheet } from '../../../../components/composer-input/composer-input-styles'
import {
  mobileNativeChatComposerSkillStylesSheet,
  type MobileNativeChatComposerFieldProps
} from './mobile-native-chat-composer-field-skill'
import { useThemedStyles } from '../../../../theme/themed-styles'
import { mobileNativeChatComposerParagraphStyle } from './mobile-native-chat-composer-styles'

function withoutHeightCap<T extends { maxHeight?: unknown }>({ maxHeight: _cap, ...style }: T) {
  return style
}

function TokenText({ text, skillToken }: { text: string; skillToken: string | null }) {
  const skillStyles = useThemedStyles(mobileNativeChatComposerSkillStylesSheet)
  if (!skillToken || !text.startsWith(skillToken)) {
    return text
  }
  return (
    <>
      <Text style={skillStyles.token}>{skillToken}</Text>
      {text.slice(skillToken.length)}
    </>
  )
}

function CopyText({
  children,
  onLayout,
  style
}: Pick<TextProps, 'children' | 'onLayout' | 'style'>) {
  // Fabric Text chooses physical alignment on Android. Match the editable field's paragraph layout.
  return Platform.OS === 'android' ? (
    <TextInput
      multiline
      editable={false}
      focusable={false}
      underlineColorAndroid="transparent"
      onLayout={onLayout}
      style={style}
    >
      {children}
    </TextInput>
  ) : (
    <Text onLayout={onLayout} style={style}>
      {children}
    </Text>
  )
}

// A styled copy drawn over the field while the field's own text is hidden.
// Dictation never writes the field: that would end the keyboard's own dictation or IME input.
export function MobileNativeChatComposerFieldCopy({
  value,
  skillToken,
  dictationPreview,
  fieldHeight,
  scrollTop
}: Pick<MobileNativeChatComposerFieldProps, 'value' | 'skillToken' | 'dictationPreview'> & {
  fieldHeight: number
  scrollTop: number
}) {
  const skillStyles = useThemedStyles(mobileNativeChatComposerSkillStylesSheet)
  const composerInputStyles = useThemedStyles(composerInputStylesSheet)
  const [heardEnd, setHeardEnd] = useState(0)
  // The copy grows past the field's height cap so it can be shifted; the frame clips it.
  const copyStyle = withoutHeightCap(StyleSheet.flatten(composerInputStyles.messageText) ?? {})
  // While dictating, the line holding the newest word sits at the field's bottom, whatever the draft holds after it.
  const shift = dictationPreview ? Math.min(0, fieldHeight - heardEnd) : -scrollTop
  const heard = dictationPreview ? (
    <>
      <TokenText text={dictationPreview.before} skillToken={skillToken} />
      <Text style={skillStyles.dictationPreview}>{dictationPreview.text}</Text>
    </>
  ) : null
  return (
    <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}>
      <CopyText
        style={[
          copyStyle,
          mobileNativeChatComposerParagraphStyle,
          { transform: [{ translateY: shift }] }
        ]}
      >
        {dictationPreview ? (
          <>
            {heard}
            {dictationPreview.after}
          </>
        ) : (
          <TokenText text={value} skillToken={skillToken} />
        )}
      </CopyText>
      {dictationPreview ? (
        <CopyText
          style={[copyStyle, mobileNativeChatComposerParagraphStyle, styles.measure]}
          onLayout={(event) => setHeardEnd(event.nativeEvent.layout.height)}
        >
          {heard}
        </CopyText>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  measure: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    opacity: 0
  }
})
