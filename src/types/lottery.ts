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
