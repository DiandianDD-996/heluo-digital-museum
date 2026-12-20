import { afterEach, describe, expect, it } from 'vitest'
import { useTheme } from './theme'

describe('theme store', () => {
  afterEach(() => {
    useTheme().setTheme('dark')
    window.localStorage.removeItem('heluo.theme')
  })

  it('defaults to dark mode on initial startup when no stored preference exists', () => {
    const theme = useTheme()

    expect(theme.theme.value).toBe('dark')
    expect(theme.isDark.value).toBe(true)
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.style.colorScheme).toBe('dark')
  })

  it('persists the selected light theme and synchronizes the document contract', () => {
    const theme = useTheme()
    theme.setTheme('light')

    expect(theme.theme.value).toBe('light')
    expect(theme.isDark.value).toBe(false)
    expect(window.localStorage.getItem('heluo.theme')).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.documentElement.style.colorScheme).toBe('light')
  })

  it('toggles back to dark without changing the shared storage key', () => {
    const theme = useTheme()
    theme.setTheme('light')
    theme.toggle()

    expect(theme.theme.value).toBe('dark')
    expect(theme.isDark.value).toBe(true)
    expect(window.localStorage.getItem('heluo.theme')).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
})
