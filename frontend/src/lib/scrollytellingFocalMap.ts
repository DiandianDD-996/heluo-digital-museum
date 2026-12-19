/**
 * Scrollytelling focal-point coordinates for long-form artifact & curatorial
 * article reading views. Pure data + deterministic resolver (no GSAP needed).
 */

export interface ScrollytellingFocalPoint {
  originX: number
  originY: number
  scale: number
  captionZh: string
  captionEn: string
}

const DEFAULT_FOCAL_SEQUENCE: readonly ScrollytellingFocalPoint[] = [
  { originX: 50, originY: 48, scale: 1.0, captionZh: '全器轮廓总览', captionEn: 'Overall silhouette overview' },
  { originX: 50, originY: 36, scale: 1.38, captionZh: '器身主纹与构图比例', captionEn: 'Primary band & proportion' },
  { originX: 48, originY: 64, scale: 1.44, captionZh: '局部材质肌理与落影', captionEn: 'Surface finish & shadow detail' },
  { originX: 52, originY: 50, scale: 1.18, captionZh: '回归整体观照', captionEn: 'Return to holistic view' },
]

const SLUG_FOCAL_MAP: Record<string, readonly ScrollytellingFocalPoint[]> = {
  'heluo-bronze-ding': [
    { originX: 50, originY: 50, scale: 1.0, captionZh: '全器轮廓 · 双耳圆腹三足', captionEn: 'Full silhouette · handles, body & tripod legs' },
    { originX: 50, originY: 22, scale: 1.52, captionZh: '口沿双立耳轮廓细节', captionEn: 'Paired upright handles along the rim' },
    { originX: 50, originY: 48, scale: 1.56, captionZh: '器腹兽面纹带与扉棱起伏', captionEn: 'Taotie relief band & central flange' },
    { originX: 50, originY: 78, scale: 1.48, captionZh: '三柱足支撑与视角遮挡', captionEn: 'Tripod columnar legs & perspective' },
  ],
  'river-map-jade-bi': [
    { originX: 50, originY: 50, scale: 1.0, captionZh: '玉璧整体形制与留白比例', captionEn: 'Overall bi proportion & negative space' },
    { originX: 50, originY: 50, scale: 1.55, captionZh: '中央好孔与内外缘张力', captionEn: 'Central aperture & inner-outer tension' },
    { originX: 62, originY: 38, scale: 1.5, captionZh: '外缘沁色与温润玉光', captionEn: 'Rim patina & translucent jade sheen' },
  ],
  'water-bird-bronze': [
    { originX: 50, originY: 50, scale: 1.0, captionZh: '昂首收翼整体动势', captionEn: 'Balanced silhouette of head & folded wings' },
    { originX: 46, originY: 28, scale: 1.52, captionZh: '首颈转折与神态轮廓', captionEn: 'Raised neck curve & poised profile' },
    { originX: 54, originY: 56, scale: 1.5, captionZh: '肩羽线刻与暗部过渡', captionEn: 'Wing relief contours & tonal transition' },
  ],
  'river-map-pattern-stone': [
    { originX: 50, originY: 50, scale: 1.0, captionZh: '石板整体图纹布局', captionEn: 'Full carved pattern layout' },
    { originX: 38, originY: 48, scale: 1.54, captionZh: '同心圆阵与点位刻痕', captionEn: 'Concentric compass rings & incised dots' },
    { originX: 66, originY: 52, scale: 1.52, captionZh: '双河交汇线刻走向', captionEn: 'Dual-river confluence grooves' },
  ],
}

export function resolveScrollytellingFocalPoint(slug: string, sectionIndex: number): ScrollytellingFocalPoint {
  const sequence = SLUG_FOCAL_MAP[slug] ?? DEFAULT_FOCAL_SEQUENCE
  const clamped = Math.max(0, Math.min(sequence.length - 1, Math.floor(sectionIndex)))
  return sequence[clamped] ?? sequence[0]!
}
