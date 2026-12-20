(() => {
  try {
    const theme = window.localStorage.getItem('heluo.theme') === 'light' ? 'light' : 'dark'
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0c1015' : '#f9f6f0')
    // Match HomeView's mobile picture source without warming it on deep links.
    if (location.pathname === '/' && matchMedia('(max-width: 760px)').matches) {
      const hero = document.createElement('link')
      hero.rel = 'preload'
      hero.as = 'image'
      hero.setAttribute('fetchpriority', 'high')
      hero.href = `/media/editorial/home-hero-${theme}-v5-portrait.webp`
      document.head.append(hero)
      // Resolved from Vite's final build; never pull HomeView on deep links.
      for (const [file, type] of /* mobile-home-assets */ []) {
        const asset = document.createElement('link')
        asset.rel = type === 'script' ? 'modulepreload' : 'preload'
        asset.as = type
        asset.crossOrigin = ''
        asset.href = `/${file}`
        document.head.append(asset)
      }
    }
  } catch (_) {}
})()
