export type ExhibitObservationPoseId = 'side' | 'reveal' | 'back'

export interface ExhibitObservationPose {
  id: ExhibitObservationPoseId
  frame: number
  timeMs: number
  camera: [number, number, number]
  target: [number, number, number]
  fov: number
}

export interface ExhibitObservationPath {
  schemaVersion: 1
  coordinateSystem: 'three-y-up'
  units: 'normalized-viewer-world'
  sourceMaster: string
  sourceActions: [string, string]
  fps: number
  durationMs: number
  frames: [ExhibitObservationPose, ExhibitObservationPose, ExhibitObservationPose]
}

export interface ExhibitObservationSample {
  camera: [number, number, number]
  target: [number, number, number]
  fov: number
}

const POSE_IDS: readonly ExhibitObservationPoseId[] = ['side', 'reveal', 'back']

function isFiniteVector(value: unknown): value is [number, number, number] {
  return Array.isArray(value)
    && value.length === 3
    && value.every((component) => typeof component === 'number' && Number.isFinite(component))
}

function readPose(value: unknown): ExhibitObservationPose | null {
  if (!value || typeof value !== 'object') return null
  const pose = value as Record<string, unknown>
  if (
    typeof pose.id !== 'string'
    || !POSE_IDS.includes(pose.id as ExhibitObservationPoseId)
    || !Number.isInteger(pose.frame)
    || typeof pose.timeMs !== 'number'
    || !Number.isFinite(pose.timeMs)
    || pose.timeMs < 0
    || !isFiniteVector(pose.camera)
    || !isFiniteVector(pose.target)
    || typeof pose.fov !== 'number'
    || !Number.isFinite(pose.fov)
    || pose.fov < 1
    || pose.fov > 89
  ) return null
  if (Math.hypot(
    pose.camera[0] - pose.target[0],
    pose.camera[1] - pose.target[1],
    pose.camera[2] - pose.target[2],
  ) <= 0.25) return null
  return {
    id: pose.id as ExhibitObservationPoseId,
    frame: pose.frame as number,
    timeMs: pose.timeMs,
    camera: [...pose.camera] as [number, number, number],
    target: [...pose.target] as [number, number, number],
    fov: pose.fov,
  }
}

export function parseExhibitObservationPath(value: unknown): ExhibitObservationPath | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (
    record.schemaVersion !== 1
    || record.coordinateSystem !== 'three-y-up'
    || record.units !== 'normalized-viewer-world'
    || record.sourceMaster !== 'heluo-bronze-ding-v5.6.blend'
    || !Array.isArray(record.sourceActions)
    || record.sourceActions.length !== 2
    || record.sourceActions[0] !== 'Observation_Reveal_Camera_v01'
    || record.sourceActions[1] !== 'Observation_Reveal_Target_v01'
    || typeof record.fps !== 'number'
    || !Number.isFinite(record.fps)
    || record.fps <= 0
    || !Array.isArray(record.frames)
    || record.frames.length !== POSE_IDS.length
    || typeof record.durationMs !== 'number'
    || !Number.isFinite(record.durationMs)
    || record.durationMs <= 0
    || record.durationMs > 60_000
  ) return null
  const frames = record.frames.map(readPose)
  if (frames.some((frame) => frame === null)) return null
  const poses = frames as ExhibitObservationPose[]
  if (poses.some((pose, index) => (
    pose.id !== POSE_IDS[index]
    || (index > 0 && pose.timeMs <= poses[index - 1].timeMs)
    || (index > 0 && pose.frame <= poses[index - 1].frame)
  ))) return null
  if (poses[0].timeMs !== 0 || poses.at(-1)?.timeMs !== record.durationMs) return null
  for (const pose of poses) {
    const distance = Math.hypot(...pose.camera.map((v, i) => v - pose.target[i]))
    if (distance < 3.2 || distance > 13.5 || Math.hypot(...pose.target) > 4
      || Math.abs((pose.frame - poses[0].frame) * 1000 / record.fps - pose.timeMs) > 1) return null
  }
  return {
    schemaVersion: 1,
    coordinateSystem: 'three-y-up',
    units: 'normalized-viewer-world',
    sourceMaster: 'heluo-bronze-ding-v5.6.blend',
    sourceActions: record.sourceActions as [string, string],
    fps: record.fps,
    durationMs: record.durationMs,
    frames: poses as ExhibitObservationPath['frames'],
  }
}

// The normalized exhibit faces +Z. Match actual camera angles, never a requested preset.
export function observedExhibitView(azimuth: number, polar: number) {
  if (!Number.isFinite(azimuth) || !Number.isFinite(polar)) return
  if (polar < 0.3) return 'top'
  if (Math.abs(polar - Math.PI / 2) > 0.28) return
  const angle = Math.atan2(Math.sin(azimuth), Math.cos(azimuth))
  const magnitude = Math.abs(angle)
  if (magnitude < 0.28) return 'front'
  if (Math.PI - magnitude < 0.16) return 'back'
  if (Math.abs(magnitude - Math.PI / 2) < 0.16) return angle < 0 ? 'left' : 'right'
}

function smoothstep(value: number): number {
  const t = Math.min(Math.max(value, 0), 1)
  return t * t * (3 - 2 * t)
}

function interpolateVector(
  from: [number, number, number],
  to: [number, number, number],
  amount: number,
): [number, number, number] {
  return [
    from[0] + (to[0] - from[0]) * amount,
    from[1] + (to[1] - from[1]) * amount,
    from[2] + (to[2] - from[2]) * amount,
  ]
}

export function sampleExhibitObservationPath(
  path: ExhibitObservationPath,
  elapsedMs: number,
): ExhibitObservationSample {
  const elapsed = Math.min(Math.max(Number.isFinite(elapsedMs) ? elapsedMs : 0, 0), path.durationMs)
  let index = path.frames.findIndex((_, poseIndex) => (
    poseIndex < path.frames.length - 1 && elapsed <= path.frames[poseIndex + 1].timeMs
  ))
  if (index < 0) index = path.frames.length - 2
  const from = path.frames[index]
  const to = path.frames[index + 1]
  const linearProgress = (elapsed - from.timeMs) / (to.timeMs - from.timeMs)
  const progress = smoothstep(linearProgress)
  return {
    camera: interpolateVector(from.camera, to.camera, progress),
    target: interpolateVector(from.target, to.target, progress),
    fov: from.fov + (to.fov - from.fov) * progress,
  }
}
