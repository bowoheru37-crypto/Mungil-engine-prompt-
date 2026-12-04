import { createXorshift32 } from './binaryFoundation';

/**
 * RUN77 NPC World-Command Integration Runtime (Zero-DOM, Deterministic).
 * Bridges NPC personality/traits/mood, bounded episodic memory, utility scoring,
 * obstacle-aware local navigation, and structured world commands (dialogue, quest, trade, assist).
 */

export type NpcRoleId = 'scout' | 'merchant' | 'quest_giver' | 'guardian';
export type NpcMoodId = 'curious' | 'vigilant' | 'cheerful' | 'focused' | 'grateful';
export type NpcActionKind = 'patrol' | 'approach_player' | 'offer_quest' | 'trade_offer' | 'assist_gather' | 'idle';

export interface NpcMemoryEvent {
  tick: number;
  kind: 'greeted' | 'quest_completed' | 'traded' | 'witnessed_build' | 'assisted';
  summary: string;
}

export interface NpcWorldCommand {
  type: 'say' | 'quest_progress' | 'trade_offer' | 'give_item' | 'move';
  npcId: string;
  npcName: string;
  text: string;
  rewardCrystal?: number;
  rewardScore?: number;
  questCompleted?: boolean;
}

export interface NpcAgentState {
  id: string;
  name: string;
  role: NpcRoleId;
  mood: NpcMoodId;
  traits: [string, string];
  x: number;
  y: number;
  z: number;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  currentAction: NpcActionKind;
  questTitle: string;
  questRequiredProps: number;
  questCompleted: boolean;
  tradesCompleted: number;
  cooldownSec: number;
  memory: NpcMemoryEvent[];
  lastDialogue: string;
}

const MAX_MEMORY_ENTRIES = 16;

export function pushNpcMemory(npc: NpcAgentState, tick: number, kind: NpcMemoryEvent['kind'], summary: string): void {
  npc.memory.push({ tick, kind, summary: summary.slice(0, 96) });
  if (npc.memory.length > MAX_MEMORY_ENTRIES) {
    npc.memory.splice(0, npc.memory.length - MAX_MEMORY_ENTRIES);
  }
}

export function createInitialNpcRoster(
  seed: number,
  sampleHeight: (x: number, z: number) => number,
  biome: string
): NpcAgentState[] {
  const rng = createXorshift32((seed ^ 0x9e3779b9) >>> 0);
  const defs: Array<{
    id: string;
    name: string;
    role: NpcRoleId;
    traits: [string, string];
    hx: number;
    hz: number;
    questTitle: string;
    req: number;
    greet: string;
  }> = [
    {
      id: 'npc_aria_scout',
      name: 'Aria (Biome Scout)',
      role: 'scout',
      traits: ['observant', 'swift'],
      hx: 4.5,
      hz: -6.2,
      questTitle: `Survey 2 structures in ${biome.replace('_', ' ')}`,
      req: 2,
      greet: 'Halo Penjelajah! Bangun 2 landmark atau menara untuk memetakan sektor ini.',
    },
    {
      id: 'npc_bima_merchant',
      name: 'Bima (Artisan Trader)',
      role: 'merchant',
      traits: ['resourceful', 'fair'],
      hx: -5.4,
      hz: -8.0,
      questTitle: 'Tukar 2 Wood menjadi 2 Aether Crystal',
      req: 1,
      greet: 'Tekan Gather [F] di dekatku untuk menukar 2 Wood -> 2 Crystal (+80 Skor)!',
    },
    {
      id: 'npc_kala_warden',
      name: 'Warden Svara',
      role: 'guardian',
      traits: ['vigilant', 'protective'],
      hx: 0.4,
      hz: -14.8,
      questTitle: 'Jaga Sanctuary Spire (+3 struktur)',
      req: 3,
      greet: 'Sanctuary Spire aman dalam pengawasanku. Aether stabil di jalur Utara.',
    },
  ];

  return defs.map((d) => {
    const jitterX = Number(((rng() - 0.5) * 1.4).toFixed(2));
    const jitterZ = Number(((rng() - 0.5) * 1.4).toFixed(2));
    const x = Number((d.hx + jitterX).toFixed(2));
    const z = Number((d.hz + jitterZ).toFixed(2));
    return {
      id: d.id,
      name: d.name,
      role: d.role,
      mood: d.role === 'guardian' ? 'vigilant' : d.role === 'merchant' ? 'cheerful' : 'curious',
      traits: d.traits,
      x,
      y: sampleHeight(x, z),
      z,
      homeX: x,
      homeZ: z,
      targetX: x,
      targetZ: z,
      yaw: 0,
      currentAction: 'patrol',
      questTitle: d.questTitle,
      questRequiredProps: d.req,
      questCompleted: false,
      tradesCompleted: 0,
      cooldownSec: 0,
      memory: [{ tick: 0, kind: 'greeted', summary: `Stationed near ${biome}` }],
      lastDialogue: d.greet,
    };
  });
}

/**
 * Utility-based action scoring evaluating player distance, NPC role, mood, and world state.
 */
export function selectNpcUtilityAction(
  npc: NpcAgentState,
  playerDist: number,
  builtCount: number
): NpcActionKind {
  const scores: Record<NpcActionKind, number> = {
    patrol: 0.45,
    approach_player: playerDist < 8 && playerDist > 2.6 ? 0.72 : 0.15,
    offer_quest: npc.role === 'scout' || npc.role === 'guardian' ? (playerDist <= 4.2 && !npc.questCompleted ? 0.92 : 0.2) : 0.1,
    trade_offer: npc.role === 'merchant' && playerDist <= 4.2 ? 0.95 : 0.2,
    assist_gather: npc.mood === 'grateful' && builtCount > 0 ? 0.58 : 0.25,
    idle: 0.2,
  };

  let best: NpcActionKind = 'patrol';
  let bestScore = -1;
  (Object.keys(scores) as NpcActionKind[]).forEach((k) => {
    if (scores[k] > bestScore) {
      bestScore = scores[k];
      best = k;
    }
  });
  return best;
}

/**
 * Lightweight local obstacle-avoidance steering step (15Hz / frame-rate independent).
 */
export function stepNpcRoster(
  npcs: NpcAgentState[],
  playerX: number,
  playerZ: number,
  timeSec: number,
  dt: number,
  sampleHeight: (x: number, z: number) => number,
  obstacles: Array<{ x: number; z: number; radius: number }>,
  builtPropCount: number
): void {
  const safeDt = Math.min(0.05, Math.max(0.001, Number.isFinite(dt) ? dt : 0.016));
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    npc.cooldownSec = Math.max(0, npc.cooldownSec - safeDt);
    const distToPlayer = Math.hypot(playerX - npc.x, playerZ - npc.z);
    npc.currentAction = selectNpcUtilityAction(npc, distToPlayer, builtPropCount);

    if (npc.currentAction === 'approach_player') {
      npc.targetX = playerX - 1.8;
      npc.targetZ = playerZ - 1.4;
    } else if (npc.currentAction === 'offer_quest' || npc.currentAction === 'trade_offer') {
      npc.targetX = npc.x;
      npc.targetZ = npc.z;
      npc.yaw = Math.atan2(playerX - npc.x, playerZ - npc.z);
    } else {
      const orbitAngle = timeSec * 0.35 + i * 2.1;
      npc.targetX = npc.homeX + Math.cos(orbitAngle) * 2.4;
      npc.targetZ = npc.homeZ + Math.sin(orbitAngle) * 2.4;
    }

    let dx = npc.targetX - npc.x;
    let dz = npc.targetZ - npc.z;
    const distTarget = Math.hypot(dx, dz);
    if (distTarget > 0.15) {
      dx /= distTarget;
      dz /= distTarget;
      // Local obstacle tangent repulsion
      for (const obs of obstacles) {
        const ox = npc.x - obs.x;
        const oz = npc.z - obs.z;
        const od = Math.hypot(ox, oz);
        if (od > 0.001 && od < obs.radius + 0.85) {
          dx += (ox / od) * 1.3;
          dz += (oz / od) * 1.3;
        }
      }
      const norm = Math.hypot(dx, dz) || 1;
      const moveSpeed = npc.role === 'scout' ? 2.4 : 1.7;
      npc.x += (dx / norm) * moveSpeed * safeDt;
      npc.z += (dz / norm) * moveSpeed * safeDt;
      npc.yaw = Math.atan2(dx, dz);
    }
    npc.y = sampleHeight(npc.x, npc.z);
  }
}

/**
 * Executes a deterministic RUN77 NPC World Command when the player interacts (`[F]`) near an NPC.
 */
export function interactWithNearestNpc(
  npcs: NpcAgentState[],
  playerX: number,
  playerZ: number,
  resources: { wood: number; stone: number; crystal: number; score: number },
  builtStructuresCount: number,
  tick: number,
  maxRadius = 4.2
): NpcWorldCommand | null {
  let closest: NpcAgentState | null = null;
  let bestDist = maxRadius;
  for (const npc of npcs) {
    const d = Math.hypot(npc.x - playerX, npc.z - playerZ);
    if (d < bestDist) {
      bestDist = d;
      closest = npc;
    }
  }
  if (!closest) return null;

  if (closest.role === 'merchant') {
    if (resources.wood >= 2) {
      resources.wood -= 2;
      resources.crystal += 2;
      resources.score += 80;
      closest.tradesCompleted += 1;
      closest.mood = 'grateful';
      const msg = `${closest.name}: Barter sukses! -2 Wood -> +2 Crystal (+80 Skor).`;
      closest.lastDialogue = msg;
      pushNpcMemory(closest, tick, 'traded', 'Exchanged 2 Wood for 2 Crystal');
      return {
        type: 'trade_offer',
        npcId: closest.id,
        npcName: closest.name,
        text: msg,
        rewardCrystal: 2,
        rewardScore: 80,
      };
    }
    const needMsg = `${closest.name}: Bawa 2 Wood untuk ditukar dengan 2 Crystal.`;
    closest.lastDialogue = needMsg;
    return {
      type: 'say',
      npcId: closest.id,
      npcName: closest.name,
      text: needMsg,
    };
  }

  if (!closest.questCompleted && builtStructuresCount >= closest.questRequiredProps) {
    closest.questCompleted = true;
    closest.mood = 'grateful';
    resources.crystal += 3;
    resources.score += 150;
    const msg = `${closest.name}: Misi "${closest.questTitle}" selesai! +3 Crystal (+150 Skor).`;
    closest.lastDialogue = msg;
    pushNpcMemory(closest, tick, 'quest_completed', `Completed ${closest.questTitle}`);
    return {
      type: 'quest_progress',
      npcId: closest.id,
      npcName: closest.name,
      text: msg,
      rewardCrystal: 3,
      rewardScore: 150,
      questCompleted: true,
    };
  }

  const progressMsg = closest.questCompleted
    ? `${closest.name}: Terima kasih, sektor ini telah terpetakan dengan baik!`
    : `${closest.name}: ${closest.questTitle} (${builtStructuresCount}/${closest.questRequiredProps} dibangun).`;
  closest.lastDialogue = progressMsg;
  pushNpcMemory(closest, tick, 'greeted', `Player checked status (${builtStructuresCount})`);
  return {
    type: 'say',
    npcId: closest.id,
    npcName: closest.name,
    text: progressMsg,
  };
}
