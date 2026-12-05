export type NpcScheduleActivity = 'dawn_patrol' | 'forge_work' | 'market_watch' | 'shrine_rest';

export interface NpcAgentState {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  facingX: number;
  facingZ: number;
  sightRange: number;
  sightCosHalfFov: number;
  hearingRange: number;
  alertLevel: number; // 0..1
  lastSeenTarget: { x: number; y: number; z: number } | null;
  memoryTimerSec: number;
  helpTrust: number; // persistent contextual relationship counter
  activity: NpcScheduleActivity;
}

export function resolveScheduleActivity(timeOfDay: number): NpcScheduleActivity {
  const t = ((timeOfDay % 1) + 1) % 1;
  if (t < 0.25) return 'shrine_rest';
  if (t < 0.5) return 'dawn_patrol';
  if (t < 0.78) return 'forge_work';
  return 'market_watch';
}

export function createNpcAgent(id: string, name: string, x: number, y: number, z: number): NpcAgentState {
  return {
    id,
    name,
    x,
    y,
    z,
    facingX: 1,
    facingZ: 0,
    sightRange: 18,
    sightCosHalfFov: Math.cos(Math.PI / 4), // 90 degree FOV cone
    hearingRange: 12,
    alertLevel: 0,
    lastSeenTarget: null,
    memoryTimerSec: 0,
    helpTrust: 0,
    activity: 'dawn_patrol',
  };
}

export function stepNpcPerception(
  npc: NpcAgentState,
  target: { x: number; y: number; z: number; noiseRadius?: number },
  dtSec: number,
  timeOfDay: number
): { sawTarget: boolean; heardTarget: boolean; state: 'calm' | 'suspicious' | 'alerted' } {
  const dt = Math.max(0, Math.min(0.25, dtSec));
  npc.activity = resolveScheduleActivity(timeOfDay);

  const dx = target.x - npc.x;
  const dy = target.y - npc.y;
  const dz = target.z - npc.z;
  const dist = Math.hypot(dx, dy, dz);

  let sawTarget = false;
  if (dist > 0.001 && dist <= npc.sightRange) {
    const fLen = Math.hypot(npc.facingX, npc.facingZ) || 1;
    const hDist = Math.hypot(dx, dz) || 1;
    const dot = (dx / hDist) * (npc.facingX / fLen) + (dz / hDist) * (npc.facingZ / fLen);
    if (dot >= npc.sightCosHalfFov) {
      sawTarget = true;
    }
  }

  const effectiveHear = Math.max(npc.hearingRange, target.noiseRadius ?? 0);
  const heardTarget = (target.noiseRadius ?? 0) > 0 && dist <= effectiveHear;

  if (sawTarget || heardTarget) {
    npc.lastSeenTarget = { x: target.x, y: target.y, z: target.z };
    npc.memoryTimerSec = 6.0;
    npc.alertLevel = Math.min(1, npc.alertLevel + dt * (sawTarget ? 1.8 : 0.9));
  } else {
    npc.memoryTimerSec = Math.max(0, npc.memoryTimerSec - dt);
    npc.alertLevel = Math.max(0, npc.alertLevel - dt * 0.35);
    if (npc.memoryTimerSec <= 0) {
      npc.lastSeenTarget = null;
    }
  }

  const state = npc.alertLevel >= 0.7 ? 'alerted' : npc.alertLevel >= 0.25 ? 'suspicious' : 'calm';
  return { sawTarget, heardTarget, state };
}

export function buildNpcDialogueLine(npc: NpcAgentState, gateUnlocked: boolean): string {
  if (npc.alertLevel >= 0.7) {
    return `${npc.name}: Waspada! Bayangan Kala bergerak dekat menara!`;
  }
  if (gateUnlocked) {
    return `${npc.name}: Gerbang Cahaya sudah terbuka — lanjutkan ke altar berikutnya!`;
  }
  if (npc.helpTrust > 0) {
    return `${npc.name}: Terima kasih bantuannya tadi (${npc.helpTrust}x). Jalur aman di sebelah timur.`;
  }
  if (npc.activity === 'forge_work') {
    return `${npc.name}: Sedang menempa kristal pelindung di bengkel.`;
  }
  if (npc.activity === 'shrine_rest') {
    return `${npc.name}: Menjaga lentera kuil tetap menyala hingga fajar.`;
  }
  return `${npc.name}: Kumpulkan shard cahaya dan aktifkan saklar kuil.`;
}
