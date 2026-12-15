import type { GlobalThemeOverrides } from 'naive-ui'

/** 调用 createThemeOverrides(dark) 为所有控件及传送层统一语义色彩。 */
export function createThemeOverrides(dark: boolean): GlobalThemeOverrides {
  /** 与 CSS 语义变量一致的控件颜色；Naive 的颜色计算需要实际色值。 */
  const colors = dark
    ? {
        primary: '#70dfce',
        hover: '#9cecdc',
        pressed: '#53beaf',
        text: '#eef1f5',
        secondary: '#c0c9d4',
        muted: '#a4b1c0',
        border: '#56616f',
        input: '#343d48',
        focus: '#3b4653',
        surface: '#2b333e',
        panel: '#29313b',
        selected: '#21615e',
      }
    : {
        primary: '#006967',
        hover: '#007b78',
        pressed: '#005453',
        text: '#112f39',
        secondary: '#445366',
        muted: '#394f5c',
        border: '#adb9c7',
        input: '#f7fcfc',
        focus: '#ffffff',
        surface: '#f1f3f6',
        panel: '#f3f4f6',
        selected: '#cfece9',
      }
  return {
    common: {
      primaryColor: colors.primary,
      primaryColorHover: colors.hover,
      primaryColorPressed: colors.pressed,
      primaryColorSuppl: colors.primary,
      borderRadius: '9px',
      fontSize: '14px',
      fontFamily: '"PingFang SC", "Avenir Next", sans-serif',
      textColorBase: colors.text,
      textColor1: colors.text,
      textColor2: colors.secondary,
      textColor3: colors.muted,
      placeholderColor: colors.muted,
      borderColor: colors.border,
      bodyColor: colors.surface,
      cardColor: colors.panel,
      modalColor: colors.panel,
      popoverColor: colors.panel,
    },
    Button: {
      borderRadiusMedium: '9px',
      fontWeight: '500',
      color: colors.input,
      textColorPrimary: dark ? '#0b2138' : '#ffffff',
      textColorHoverPrimary: dark ? '#0b2138' : '#ffffff',
      textColorPressedPrimary: dark ? '#0b2138' : '#ffffff',
    },
    Input: {
      color: colors.input,
      colorFocus: colors.focus,
      border: `1px solid ${colors.border}`,
      textColor: colors.text,
      placeholderColor: colors.muted,
    },
    Select: {
      peers: {
        InternalSelection: {
          color: colors.input,
          border: `1px solid ${colors.border}`,
          textColor: colors.text,
          placeholderColor: colors.muted,
        },
        InternalSelectMenu: {
          color: colors.panel,
          optionTextColor: colors.text,
          optionColorPending: colors.selected,
        },
      },
    },
    Radio: {
      buttonColor: colors.input,
      buttonColorActive: colors.primary,
      buttonTextColor: colors.text,
      buttonTextColorActive: dark ? '#0b2138' : '#ffffff',
      buttonBorderColorActive: colors.primary,
    },
    Checkbox: { borderRadius: '5px', color: colors.input },
    Drawer: { color: colors.panel, textColor: colors.text },
    Modal: { color: colors.panel, textColor: colors.text },
    Tooltip: { color: dark ? '#e4eaf1' : '#26374a', textColor: dark ? '#172536' : '#ffffff' },
  }
}
