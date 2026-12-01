export type DrawMode = 'wheel' | 'reels' | 'vortex';

export type AppTab = 'stage' | 'prizes' | 'participants' | 'winners';

export type EmblemKey = 'grand' | 'first' | 'special';

export interface Prize {
  id: string;
  tier: string;
  name: string;
  subtitle: string;
  quantity: number;
  emblem: EmblemKey;
  accent: 'gold' | 'crimson' | 'amber';
}

export interface Participant {
  id: string;
  ticketNo: string;
  name: string;
  department: string;
  /** Did not show up: keeps their place on the list but is left out of every draw. */
  absent?: boolean;
}

export interface WinnerRecord {
  id: string;
  prizeId: string;
  prizeTier: string;
  prizeName: string;
  prizeEmblem: EmblemKey;
  participantId: string;
  ticketNo: string;
  participantName: string;
  department: string;
  drawnAt: string;
  /** When the prize was handed over; absent until the winner has collected it. */
  claimedAt?: string;
  mode: DrawMode;
}

export interface DrawSettings {
  allowRepeatWinners: boolean;
  soundEnabled: boolean;
  batchCount: number;
}

export interface LotteryStateSnapshot {
  prizes: Prize[];
  participants: Participant[];
  winners: WinnerRecord[];
  activePrizeId: string;
  drawMode: DrawMode;
  settings: DrawSettings;
}
