import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('ContentDetailView progressive reveal contract', () => {
  it('animates reading progress with a compositor transform instead of layout width', () => {
    const source = readFileSync('src/views/ContentDetailView.vue', 'utf8')

    expect(source).toContain('.reading-progress::before')
    expect(source).toContain('transform: scaleX(var(--progress, 0))')
    expect(source).toContain('transition: transform 160ms linear')
  })

  it('keeps scroll content visible until native observer reveals without static gsap', () => {
    const source = readFileSync('src/views/ContentDetailView.vue', 'utf8')

    expect(source).not.toContain("from 'gsap'")
    expect(source).not.toContain('../lib/gsap')
    expect(source).toContain('IntersectionObserver')
    expect(source).toContain("el.classList.add('is-revealed')")
  })
})
