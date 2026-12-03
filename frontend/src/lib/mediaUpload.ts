export type MediaKind = 'IMAGE' | 'MODEL_3D'

export interface StoredMedia {
  url: string
  mediaKind: MediaKind
  mimeType: string
  sizeBytes: number
  originalFilename: string
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024
const MAX_MODEL_BYTES = 25 * 1024 * 1024

export async function uploadAdminMedia(file: File, kind: MediaKind, token: string): Promise<StoredMedia> {
  if (!file || file.size <= 0) {
    throw new Error('请选择非空文件后再上传')
  }
  if (kind === 'IMAGE') {
    if (file.name.toLowerCase().endsWith('.svg') || file.type.toLowerCase() === 'image/svg+xml') {
      throw new Error('为防范脚本风险，禁止上传 SVG，请使用 WebP / PNG / JPG')
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new Error('图片文件大小不能超过 10 MB')
    }
  } else {
    if (file.size > MAX_MODEL_BYTES) {
      throw new Error('3D 模型文件大小不能超过 25 MB')
    }
  }

  const formData = new FormData()
  formData.append('file', file)
  formData.append('kind', kind)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 60_000)
  try {
    const response = await fetch('/api/v1/admin/media/upload', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: formData,
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => null) as { data?: StoredMedia; message?: string } | null
    if (!response.ok || !payload?.data) {
      throw new Error(payload?.message || `上传失败（HTTP ${response.status}）`)
    }
    return payload.data
  } catch (reason) {
    if (reason instanceof Error && reason.name === 'AbortError') {
      throw new Error('文件上传超时，请压缩后重试')
    }
    throw reason instanceof Error ? reason : new Error('文件上传失败，请稍后重试')
  } finally {
    clearTimeout(timer)
  }
}
