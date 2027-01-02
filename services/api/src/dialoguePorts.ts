import type { DialogueMemoryState } from '@nemesis/dialogue';
import type { NpcDialogueFacts, SaveDialogueTurnInput } from '@nemesis/game-store';

export interface StoredDialogueSession {
  readonly turnIndex: number;
  readonly memory: DialogueMemoryState;
  readonly contentVersion: string;
}

export interface DialogueSessionPort {
  load(
    worldId: string,
    playerId: string,
    npcId: string,
    nowMs: number,
  ): Promise<StoredDialogueSession | null>;
  save(input: SaveDialogueTurnInput): Promise<void>;
}

export interface DialogueFactsPort {
  facts(worldId: string, playerId: string, npcId: string): Promise<NpcDialogueFacts | null>;
}

/** Verificación autoritativa de que el jugador está en el lugar del NPC. */
export interface DialoguePresencePort {
  isPlayerAtPlace(worldId: string, playerId: string, placeId: string): Promise<boolean>;
}
