export type ThemeId = 'brutalist';

export const themes: { id: ThemeId; name: string; description: string; colors: string[] }[] = [
  {
    id: 'brutalist',
    name: '新粗野主义',
    description: '浅粉与天蓝渐变、细纵纹和青绿按钮',
    colors: ['#fbf0f4', '#007c72', '#e8f3f8', '#172d3a'],
  },
];

const storageKey = 'shiguang.web.theme';

export function readTheme(): ThemeId {
  try {
    localStorage.setItem(storageKey, 'brutalist');
  } catch {
    // Use the sole available theme even when storage is unavailable.
  }
  return 'brutalist';
}

export function applyTheme(theme: ThemeId) {
  document.documentElement.dataset.theme = theme;
  const browserColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (browserColor) browserColor.content = '#e8f3f8';
  try {
    localStorage.setItem(storageKey, theme);
  } catch {
    // Keep the selected theme for this visit when persistent storage is unavailable.
  }
}
