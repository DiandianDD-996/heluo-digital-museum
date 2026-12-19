/**
 * Independent on-demand audiovisual assets budget & integrity gate.
 * Usage:
 *   node frontend/scripts/audiovisual-assets-budget.mjs                  # checks frontend/dist/
 *   node frontend/scripts/audiovisual-assets-budget.mjs --source public  # checks frontend/public/
 *
 * Compatible with caption-only narration entries (url: "", bytes: 0, sha256: "").
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const frontendRoot = resolve(__dirname, '..')
const budgetConfig = JSON.parse(readFileSync(resolve(__dirname, 'audiovisual-budget.json'), 'utf8'))

const args = process.argv.slice(2)
let sourceMode = 'dist'
const srcIdx = args.indexOf('--source')
if (srcIdx !== -1 && args[srcIdx + 1]) {
  sourceMode = args[srcIdx + 1]
}
assert.ok(sourceMode === 'dist' || sourceMode === 'public', `Unsupported --source value: ${sourceMode}`)
const mediaRoot = resolve(frontendRoot, sourceMode)

function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

function checkAllowedExtensions(dirPath, allowed, label) {
  const entries = readdirSync(dirPath, { withFileTypes: true })
  for (const entry of entries) {
    assert.ok(entry.isFile(), `${label}: unexpected subdirectory ${entry.name}`)
    const ext = extname(entry.name).toLowerCase()
    assert.ok(allowed.includes(ext), `${label}: disallowed file extension ${entry.name}`)
  }
}

function checkRequiredDocs(dirPath, docs, label) {
  for (const doc of docs || []) {
    assert.ok(existsSync(resolve(dirPath, doc)), `${label}: missing required documentation/license file ${doc}`)
  }
}

function readWebpDimensions(buf) {
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', 'Not a RIFF WebP file')
  assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', 'Not a WEBP container')
  const chunk = buf.subarray(12, 16).toString('ascii')
  if (chunk === 'VP8X') {
    const width = 1 + buf.readUIntLE(24, 3)
    const height = 1 + buf.readUIntLE(27, 3)
    return { width, height }
  }
  if (chunk === 'VP8L') {
    const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24]
    const width = 1 + (((b1 & 0x3f) << 8) | b0)
    const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6))
    return { width, height }
  }
  if (chunk === 'VP8 ') {
    const width = buf.readUInt16LE(26) & 0x3fff
    const height = buf.readUInt16LE(28) & 0x3fff
    return { width, height }
  }
  throw new Error(`Unsupported WebP chunk type: ${chunk}`)
}

const summary = []

// 1. Bronze Ding high-res plates
{
  const cfg = budgetConfig.budgets.bronzeDingViews
  const dir = resolve(mediaRoot, cfg.directory)
  assert.ok(existsSync(dir), `Missing directory: ${dir}`)
  checkAllowedExtensions(dir, cfg.allowedExtensions, 'bronzeDingViews')
  const files = readdirSync(dir).sort()
  assert.deepEqual(files, [...cfg.expectedFiles].sort(), 'bronzeDingViews: unexpected file set')
  let total = 0
  for (const name of files) {
    const buf = readFileSync(resolve(dir, name))
    const isThumb = name.endsWith('-thumb.webp')
    const limit = isThumb ? cfg.maxThumbBytes : cfg.maxPlateBytes
    assert.ok(buf.length <= limit, `bronzeDingViews/${name}: ${buf.length} B > ${limit} B`)
    total += buf.length
  }
  assert.ok(total <= cfg.maxTotalBytes, `bronzeDingViews total ${total} B > ${cfg.maxTotalBytes} B`)
  summary.push(`bronzeDingViews: ${files.length} files, ${total} / ${cfg.maxTotalBytes} B`)
}

// 2. River Map Stone relief/normal maps
{
  const cfg = budgetConfig.budgets.stoneReliefMaps
  const dir = resolve(mediaRoot, cfg.directory)
  assert.ok(existsSync(dir), `Missing directory: ${dir}`)
  checkAllowedExtensions(dir, cfg.allowedExtensions, 'stoneReliefMaps')
  checkRequiredDocs(dir, cfg.requiredDocs, 'stoneReliefMaps')
  const man = JSON.parse(readFileSync(resolve(dir, cfg.manifestFile), 'utf8'))
  assert.equal(man.dimensions.width, cfg.expectedDimensions.width)
  assert.equal(man.dimensions.height, cfg.expectedDimensions.height)
  let total = 0
  for (const item of man.files) {
    const buf = readFileSync(resolve(dir, item.file))
    assert.equal(buf.length, item.bytes, `stoneReliefMaps/${item.file}: size mismatch`)
    assert.equal(sha256Hex(buf), item.sha256, `stoneReliefMaps/${item.file}: SHA-256 mismatch`)
    const dims = readWebpDimensions(buf)
    assert.equal(dims.width, cfg.expectedDimensions.width, `${item.file}: width ${dims.width} != ${cfg.expectedDimensions.width}`)
    assert.equal(dims.height, cfg.expectedDimensions.height, `${item.file}: height ${dims.height} != ${cfg.expectedDimensions.height}`)
    total += buf.length
  }
  assert.equal(total, man.totalBytes)
  assert.ok(total <= cfg.maxTotalBytes, `stoneReliefMaps total ${total} B > ${cfg.maxTotalBytes} B`)
  summary.push(`stoneReliefMaps: ${man.files.length} files (900x347), ${total} / ${cfg.maxTotalBytes} B`)
}

// 3. Desktop poster micro-loop
{
  const cfg = budgetConfig.budgets.posterLoops
  const dir = resolve(mediaRoot, cfg.directory)
  assert.ok(existsSync(dir), `Missing directory: ${dir}`)
  checkAllowedExtensions(dir, cfg.allowedExtensions, 'posterLoops')
  checkRequiredDocs(dir, cfg.requiredDocs, 'posterLoops')
  const man = JSON.parse(readFileSync(resolve(dir, cfg.manifestFile), 'utf8'))
  let total = 0
  for (const item of man.files) {
    const buf = readFileSync(resolve(dir, item.file))
    assert.equal(buf.length, item.bytes, `posterLoops/${item.file}: size mismatch`)
    assert.equal(sha256Hex(buf), item.sha256, `posterLoops/${item.file}: SHA-256 mismatch`)
    assert.equal(item.hasAudio, false, `posterLoops/${item.file}: must have no audio track`)
    total += buf.length
  }
  assert.equal(total, man.totalBytes)
  assert.ok(total <= cfg.maxTotalBytes, `posterLoops total ${total} B > ${cfg.maxTotalBytes} B`)
  summary.push(`posterLoops: ${man.files.length} files, ${total} / ${cfg.maxTotalBytes} B`)
}

// 4. CC0 Foley, IR & Room Tone
for (const key of ['foley', 'ir', 'ambience']) {
  const cfg = budgetConfig.budgets[key]
  const dir = resolve(mediaRoot, cfg.directory)
  assert.ok(existsSync(dir), `Missing directory: ${dir}`)
  checkAllowedExtensions(dir, cfg.allowedExtensions, key)
  checkRequiredDocs(dir, cfg.requiredDocs, key)
  const man = JSON.parse(readFileSync(resolve(dir, cfg.manifestFile), 'utf8'))
  const list = man.items || man.tracks
  assert.ok(Array.isArray(list) && list.length > 0, `${key}: manifest missing items/tracks`)
  let total = 0
  for (const item of list) {
    const buf = readFileSync(resolve(dir, item.file))
    assert.equal(buf.length, item.bytes, `${key}/${item.file}: size mismatch`)
    assert.equal(sha256Hex(buf), item.sha256, `${key}/${item.file}: SHA-256 mismatch`)
    total += buf.length
  }
  assert.equal(total, man.totalBytes, `${key}: totalBytes mismatch`)
  assert.ok(total <= cfg.maxTotalBytes, `${key} total ${total} B > ${cfg.maxTotalBytes} B`)
  summary.push(`${key}: ${list.length} files, ${total} / ${cfg.maxTotalBytes} B`)
}

// 5. Narration manifest (supports caption-only url === "" entries)
{
  const cfg = budgetConfig.budgets.narration
  const dir = resolve(mediaRoot, cfg.directory)
  assert.ok(existsSync(dir), `Missing directory: ${dir}`)
  checkAllowedExtensions(dir, cfg.allowedExtensions, 'narration')
  checkRequiredDocs(dir, cfg.requiredDocs, 'narration')
  const man = JSON.parse(readFileSync(resolve(dir, cfg.manifestFile), 'utf8'))
  assert.equal(man.schemaVersion, 1, 'narration: schemaVersion must be 1')
  assert.equal(man.tracks.length, cfg.expectedClipIds.length * 2, 'narration: expected 16 bilingual entries')

  const seenKeys = new Set()
  let totalAudio = 0
  let captionOnlyCount = 0
  for (const track of man.tracks) {
    assert.ok(cfg.expectedClipIds.includes(track.id), `narration: unexpected clipId ${track.id}`)
    assert.ok(track.locale === 'zh-CN' || track.locale === 'en-US', `narration: invalid locale ${track.locale}`)
    const key = `${track.id}:${track.locale}`
    assert.ok(!seenKeys.has(key), `narration: duplicate entry ${key}`)
    seenKeys.add(key)
    assert.equal(track.mimeType, 'audio/mp4')
    assert.ok(track.editorialBoundaryNote && track.editorialBoundaryNote.trim().length > 0, `narration/${key}: missing editorialBoundaryNote`)
    assert.ok(Array.isArray(track.cues) && track.cues.length > 0, `narration/${key}: empty cues`)

    let prevEnd = -1
    for (let i = 0; i < track.cues.length; i++) {
      const cue = track.cues[i]
      assert.ok(Number.isFinite(cue.startMs) && Number.isFinite(cue.endMs), `narration/${key} cue[${i}]: non-finite timestamp`)
      assert.ok(cue.startMs >= 0 && cue.endMs > cue.startMs, `narration/${key} cue[${i}]: invalid interval`)
      assert.ok(cue.startMs >= prevEnd, `narration/${key} cue[${i}]: non-monotonic cue order`)
      assert.ok(cue.endMs <= track.durationMs + 150, `narration/${key} cue[${i}]: endMs exceeds durationMs+150`)
      assert.ok(typeof cue.text === 'string' && cue.text.trim().length > 0, `narration/${key} cue[${i}]: empty text`)
      for (const bad of cfg.forbiddenTerms) {
        assert.ok(!cue.text.includes(bad), `narration/${key} cue[${i}]: forbidden term "${bad}"`)
      }
      prevEnd = cue.endMs
    }

    if (track.url === '') {
      assert.equal(track.bytes, 0, `narration/${key}: caption-only entry must have bytes=0`)
      assert.equal(track.sha256, '', `narration/${key}: caption-only entry must have sha256=""`)
      captionOnlyCount++
    } else {
      assert.ok(track.url.startsWith('/media/audio/narration/'), `narration/${key}: invalid url ${track.url}`)
      const fileName = track.url.slice('/media/audio/narration/'.length)
      const buf = readFileSync(resolve(dir, fileName))
      assert.equal(buf.length, track.bytes, `narration/${key}: size mismatch`)
      assert.ok(buf.length <= cfg.maxClipBytes, `narration/${key}: clip exceeds ${cfg.maxClipBytes} B`)
      assert.equal(sha256Hex(buf), track.sha256, `narration/${key}: SHA-256 mismatch`)
      totalAudio += buf.length
    }
  }
  assert.equal(totalAudio, man.totalAudioBytes, 'narration: totalAudioBytes mismatch')
  assert.ok(totalAudio <= cfg.maxTotalBytes, `narration audio ${totalAudio} B > ${cfg.maxTotalBytes} B`)
  summary.push(`narration: ${man.tracks.length} tracks (${captionOnlyCount} caption-only), ${totalAudio} / ${cfg.maxTotalBytes} B`)
}

console.log(`视听资产预算门禁通过（source=${sourceMode}）：\n- ` + summary.join('\n- '))
