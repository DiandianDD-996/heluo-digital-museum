import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { trackPageView } from './visitTracker'

describe('visitTracker', () => {
  const fetchSpy = vi.fn()

  beforeEach(() => {
    fetchSpy.mockReset().mockResolvedValue(new Response(JSON.stringify({ data: { recorded: true } }), { status: 200 }))
    vi.stubGlobal('fetch', fetchSpy)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends routeType, targetSlug and visitorId without client-controlled targetTitle', () => {
    document.title = '恶意注入标题 | 河洛数字博物馆'
    trackPageView({
      name: 'artifact-detail',
      path: '/artifacts/heluo-bronze-ding',
      params: { slug: 'heluo-bronze-ding' },
    })

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, options] = fetchSpy.mock.calls[0]!
    expect(url).toBe('/api/v1/analytics/page-view')
    const parsed = JSON.parse(String((options as RequestInit).body))
    expect(parsed.routeType).toBe('ARTIFACT')
    expect(parsed.targetSlug).toBe('heluo-bronze-ding')
    expect(parsed).not.toHaveProperty('targetTitle')
    expect(typeof parsed.visitorId).toBe('string')
  })
})
