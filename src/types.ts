export const BOARD_SIZE = 15;

export type Player = {
  socketId: string;
  color: 1 | 2; // 1: black, 2: white
  nickname: string;
};

export type GameState = {
  id: string;
  board: number[][]; // 0: empty, 1: black, 2: white
  turn: 1 | 2;
  players: Record<string, Player>;
  status: "waiting" | "playing" | "finished";
  winner: 1 | 2 | "draw" | null;
  winningCells?: [number, number][];
  isPrivate?: boolean;
  lastMove?: { row: number; col: number };
};
