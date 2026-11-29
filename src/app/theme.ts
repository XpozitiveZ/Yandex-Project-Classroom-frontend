import type { GlobalThemeOverrides } from 'naive-ui'

/**
 * Тёмно-серая основа + зелёные акценты (поверх darkTheme из naive-ui)
 */
export const themeOverrides: GlobalThemeOverrides = {
  common: {
    primaryColor: '#22c55e',
    primaryColorHover: '#4ade80',
    primaryColorPressed: '#16a34a',
    primaryColorSuppl: '#22c55e',
    successColor: '#22c55e',
    successColorHover: '#4ade80',
    successColorPressed: '#16a34a',
    successColorSuppl: '#22c55e',
    infoColor: '#38bdf8',
    warningColor: '#f59e0b',
    errorColor: '#ef4444',

    bodyColor: '#1f2326',
    cardColor: '#272c30',
    modalColor: '#272c30',
    popoverColor: '#2d3338',
    tableColor: '#272c30',
    inputColor: '#2d3338',
    actionColor: '#2d3338',
    hoverColor: 'rgba(34, 197, 94, 0.12)',

    textColorBase: '#e8ecea',
    textColor1: '#f1f5f3',
    textColor2: '#d2d9d5',
    textColor3: '#9aa5a0',
    placeholderColor: '#7b8681',

    borderColor: '#3a4147',
    dividerColor: '#343b40',
    borderRadius: '8px',
  },
  Button: {
    textColorPrimary: '#0b1f12',
    textColorHoverPrimary: '#0b1f12',
    textColorPressedPrimary: '#0b1f12',
    textColorFocusPrimary: '#0b1f12',
  },
  Layout: {
    color: '#1f2326',
    siderColor: '#252a2d',
    headerColor: '#252a2d',
  },
  Menu: {
    itemColorActive: 'rgba(34, 197, 94, 0.16)',
    itemTextColorActive: '#4ade80',
    itemTextColorActiveHover: '#4ade80',
    itemIconColorActive: '#4ade80',
  },
}
