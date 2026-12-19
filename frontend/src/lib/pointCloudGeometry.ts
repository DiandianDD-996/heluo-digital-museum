import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute, Matrix4 } from 'three'
import { runInTimeSlices } from './exhibitLifecycle'

export interface PointCloudSurface {
  geometry: BufferGeometry
  area: number
  hasUv: boolean
  hasCurvature: boolean
}

/**
 * Computes an O(N) per-vertex curvature proxy without allocating adjacency lists.
 * Uses the normalized angular divergence between each vertex's smooth normal and
 * its incident triangle face normal: flat planes score ~0, incised grooves and
 * cast taotie ridges spike toward 1.
 */
function computeTriangleVertexCurvature(
  smoothN: { x: number; y: number; z: number },
  faceN: { x: number; y: number; z: number },
): number {
  const lenSq = smoothN.x * smoothN.x + smoothN.y * smoothN.y + smoothN.z * smoothN.z
  if (lenSq <= 1e-8) return 0
  const invLen = 1 / Math.sqrt(lenSq)
  const dot = Math.max(-1, Math.min(1, (smoothN.x * faceN.x + smoothN.y * faceN.y + smoothN.z * faceN.z) * invLen))
  // 1 - |dot| maps coplanar normals to 0 and perpendicular bevel/ridge edges toward 1,
  // boosted subtly by sqrt so shallow relief ornament lines register cleanly.
  const angular = Math.max(0, 1 - Math.abs(dot))
  return Math.min(1, Math.sqrt(angular * 2.2))
}

function writeUv(
  uvAttr: BufferAttribute | InterleavedBufferAttribute | undefined,
  vertexIndex: number,
  target: Float32Array,
  offset: number,
) {
  if (!uvAttr) return
  target[offset] = uvAttr.getX(vertexIndex)
  target[offset + 1] = uvAttr.getY(vertexIndex)
}

/**
 * Bound the synchronous MeshSurfaceSampler.build cost by limiting each input mesh.
 * Preserves per-corner `uv` and computes an O(N) `aCurvature` proxy attribute so
 * the point cloud shader can sample real GLB albedo textures and accentuate
 * incised/raised relief crests with 22K gold inlay highlights.
 */
export async function createWorldSamplingSurfaces(
  source: BufferGeometry,
  matrix: Matrix4,
  THREE: typeof import('three'),
  signal: AbortSignal,
): Promise<PointCloudSurface[]> {
  const position = source.getAttribute('position')
  if (!position || position.itemSize < 3) return []
  const uvAttr = source.getAttribute('uv')
  const hasUv = Boolean(uvAttr && uvAttr.itemSize >= 2)
  const normalAttr = source.getAttribute('normal')
  const hasSmoothNormals = Boolean(normalAttr && normalAttr.itemSize >= 3)
  const index = source.getIndex()
  const triangleCount = Math.floor((index?.count ?? position.count) / 3)
  const surfaces: PointCloudSurface[] = []
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const edge1 = new THREE.Vector3(), edge2 = new THREE.Vector3(), faceNormal = new THREE.Vector3()
  const na = new THREE.Vector3(), nb = new THREE.Vector3(), nc = new THREE.Vector3()
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix)
  const trianglesPerSurface = 2048

  let chunkCapacity = Math.min(triangleCount, trianglesPerSurface)
  let positions = new Float32Array(chunkCapacity * 9)
  let uvs = hasUv ? new Float32Array(chunkCapacity * 6) : null
  let curvatures = new Float32Array(chunkCapacity * 3)
  let area = 0
  // Fallback O(N) dihedral proxy between consecutive triangles when vertex normals are absent
  const prevFaceNormal = new THREE.Vector3()
  let hasPrevFace = false

  try {
    await runInTimeSlices(triangleCount, (triangle) => {
      const offset = triangle * 3
      const ia = index ? index.getX(offset) : offset
      const ib = index ? index.getX(offset + 1) : offset + 1
      const ic = index ? index.getX(offset + 2) : offset + 2

      a.fromBufferAttribute(position, ia).applyMatrix4(matrix)
      b.fromBufferAttribute(position, ib).applyMatrix4(matrix)
      c.fromBufferAttribute(position, ic).applyMatrix4(matrix)

      const localTri = triangle % trianglesPerSurface
      const posOffset = localTri * 9
      a.toArray(positions, posOffset)
      b.toArray(positions, posOffset + 3)
      c.toArray(positions, posOffset + 6)

      if (uvs && uvAttr) {
        const uvOffset = localTri * 6
        writeUv(uvAttr, ia, uvs, uvOffset)
        writeUv(uvAttr, ib, uvs, uvOffset + 2)
        writeUv(uvAttr, ic, uvs, uvOffset + 4)
      }

      faceNormal.copy(edge1.subVectors(b, a)).cross(edge2.subVectors(c, a))
      const doubleArea = faceNormal.length()
      area += doubleArea * 0.5
      if (doubleArea > 1e-10) {
        faceNormal.multiplyScalar(1 / doubleArea)
      } else {
        faceNormal.set(0, 1, 0)
      }

      const curvOffset = localTri * 3
      if (hasSmoothNormals && normalAttr) {
        na.fromBufferAttribute(normalAttr, ia).applyMatrix3(normalMatrix)
        nb.fromBufferAttribute(normalAttr, ib).applyMatrix3(normalMatrix)
        nc.fromBufferAttribute(normalAttr, ic).applyMatrix3(normalMatrix)
        // Average vertex spread adds intra-triangle ridge sensitivity in O(1)
        const internalSpread = Math.min(
          1,
          Math.max(
            0,
            (1 - Math.abs(na.clone().normalize().dot(nb.clone().normalize())))
            + (1 - Math.abs(nb.clone().normalize().dot(nc.clone().normalize())))
            + (1 - Math.abs(nc.clone().normalize().dot(na.clone().normalize()))),
          ) * 0.85,
        )
        const spreadBoost = Math.sqrt(internalSpread) * 0.45
        curvatures[curvOffset] = Math.min(1, Math.max(computeTriangleVertexCurvature(na, faceNormal), spreadBoost))
        curvatures[curvOffset + 1] = Math.min(1, Math.max(computeTriangleVertexCurvature(nb, faceNormal), spreadBoost))
        curvatures[curvOffset + 2] = Math.min(1, Math.max(computeTriangleVertexCurvature(nc, faceNormal), spreadBoost))
      } else {
        const dihedral = hasPrevFace
          ? Math.min(1, Math.sqrt(Math.max(0, 1 - Math.abs(prevFaceNormal.dot(faceNormal))) * 1.9))
          : 0
        curvatures[curvOffset] = dihedral
        curvatures[curvOffset + 1] = dihedral
        curvatures[curvOffset + 2] = dihedral
      }
      prevFaceNormal.copy(faceNormal)
      hasPrevFace = true

      if ((triangle + 1) % trianglesPerSurface === 0 || triangle + 1 === triangleCount) {
        if (area > 0) {
          const geometry = new THREE.BufferGeometry()
          geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
          if (uvs) geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
          geometry.setAttribute('aCurvature', new THREE.BufferAttribute(curvatures, 1))
          surfaces.push({ geometry, area, hasUv: Boolean(uvs), hasCurvature: true })
        }
        chunkCapacity = Math.min(triangleCount - triangle - 1, trianglesPerSurface)
        positions = new Float32Array(chunkCapacity * 9)
        uvs = hasUv ? new Float32Array(chunkCapacity * 6) : null
        curvatures = new Float32Array(chunkCapacity * 3)
        area = 0
      }
    }, { signal })
    return surfaces
  } catch (error) {
    surfaces.forEach((surface) => surface.geometry.dispose())
    throw error
  }
}

export interface PointCloudSampleExtras {
  uv: Float32Array | null
  curvature: Float32Array
  /** Normalized cumulative triangle areas length = triCount. */
  cdf: Float32Array
  triCount: number
}

/**
 * Builds an O(N) CDF lookup + corner attribute views for a prepared sampling chunk
 * so `ThreeExhibitViewer` can interpolate exact `uv` and `aCurvature` alongside
 * `MeshSurfaceSampler` positions without altering sampling distribution.
 */
export function buildSurfaceSamplingExtras(
  geometry: BufferGeometry,
  THREE: typeof import('three'),
): PointCloudSampleExtras | null {
  const position = geometry.getAttribute('position')
  if (!position || position.count < 3) return null
  const triCount = Math.floor(position.count / 3)
  const cdf = new Float32Array(triCount)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3()
  let total = 0
  for (let i = 0; i < triCount; i += 1) {
    const o = i * 3
    a.fromBufferAttribute(position, o)
    b.fromBufferAttribute(position, o + 1)
    c.fromBufferAttribute(position, o + 2)
    total += e1.subVectors(b, a).cross(e2.subVectors(c, a)).length() * 0.5
    cdf[i] = total
  }
  if (total <= 0) return null
  const uvAttr = geometry.getAttribute('uv')
  const curvAttr = geometry.getAttribute('aCurvature')
  return {
    uv: uvAttr && uvAttr.array instanceof Float32Array ? uvAttr.array : null,
    curvature: curvAttr && curvAttr.array instanceof Float32Array ? curvAttr.array : new Float32Array(position.count),
    cdf,
    triCount,
  }
}

/**
 * Samples a world-space triangle vertex (position, face normal, interpolated UV,
 * and O(N) curvature) using binary search over the area CDF. O(log T) per point.
 */
export function sampleSurfacePointWithExtras(
  geometry: BufferGeometry,
  extras: PointCloudSampleExtras,
  randTriangle: number,
  randU: number,
  randV: number,
  outPos: { set: (x: number, y: number, z: number) => unknown },
  outNormal: { set: (x: number, y: number, z: number) => unknown },
  outUv: { x: number; y: number },
): number {
  const total = extras.cdf[extras.triCount - 1] ?? 0
  const target = Math.min(Math.max(randTriangle, 0), 0.999999) * total
  let lo = 0
  let hi = extras.triCount - 1
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if ((extras.cdf[mid] ?? 0) < target) lo = mid + 1
    else hi = mid
  }
  let r1 = randU
  let r2 = randV
  if (r1 + r2 > 1) {
    r1 = 1 - r1
    r2 = 1 - r2
  }
  const w0 = 1 - r1 - r2
  const w1 = r1
  const w2 = r2

  const posAttr = geometry.getAttribute('position')
  const v0 = lo * 3
  const v1 = v0 + 1
  const v2 = v0 + 2

  const ax = posAttr.getX(v0), ay = posAttr.getY(v0), az = posAttr.getZ(v0)
  const bx = posAttr.getX(v1), by = posAttr.getY(v1), bz = posAttr.getZ(v1)
  const cx = posAttr.getX(v2), cy = posAttr.getY(v2), cz = posAttr.getZ(v2)

  outPos.set(
    ax * w0 + bx * w1 + cx * w2,
    ay * w0 + by * w1 + cy * w2,
    az * w0 + bz * w1 + cz * w2,
  )

  const e1x = bx - ax, e1y = by - ay, e1z = bz - az
  const e2x = cx - ax, e2y = cy - ay, e2z = cz - az
  const nx = e1y * e2z - e1z * e2y
  const ny = e1z * e2x - e1x * e2z
  const nz = e1x * e2y - e1y * e2x
  const nLen = Math.hypot(nx, ny, nz)
  if (nLen > 1e-8) outNormal.set(nx / nLen, ny / nLen, nz / nLen)
  else outNormal.set(0, 1, 0)

  if (extras.uv) {
    const u0 = v0 * 2
    outUv.x = (extras.uv[u0] ?? 0) * w0 + (extras.uv[u0 + 2] ?? 0) * w1 + (extras.uv[u0 + 4] ?? 0) * w2
    outUv.y = (extras.uv[u0 + 1] ?? 0) * w0 + (extras.uv[u0 + 3] ?? 0) * w1 + (extras.uv[u0 + 5] ?? 0) * w2
  } else {
    outUv.x = 0
    outUv.y = 0
  }

  return Math.min(
    1,
    Math.max(0, (extras.curvature[v0] ?? 0) * w0 + (extras.curvature[v1] ?? 0) * w1 + (extras.curvature[v2] ?? 0) * w2),
  )
}

/**
 * Decode quantized glTF positions before applying a world transform.
 * Normalized integer attributes cannot safely receive transformed coordinates:
 * BufferAttribute.setXYZ would quantize them again and overflow once the
 * transformed coordinates leave the normalized [-1, 1] range.
 */
export function cloneWorldPositionGeometry(
  source: BufferGeometry,
  matrix: Matrix4,
  THREE: typeof import('three'),
): BufferGeometry {
  const position = source.getAttribute('position')
  const geometry = new THREE.BufferGeometry()
  if (!position || position.itemSize < 3) return geometry

  const positions = new Float32Array(position.count * 3)
  for (let index = 0; index < position.count; index += 1) {
    const offset = index * 3
    positions[offset] = position.getX(index)
    positions[offset + 1] = position.getY(index)
    positions[offset + 2] = position.getZ(index)
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const sourceIndex = source.getIndex()
  if (sourceIndex) geometry.setIndex(sourceIndex.clone())
  geometry.applyMatrix4(matrix)
  return geometry
}
