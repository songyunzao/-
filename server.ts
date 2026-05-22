import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { createServer } from "http";
import { Server } from "socket.io";

const BOARD_SIZE = 15;

type Player = {
  socketId: string;
  color: 1 | 2; // 1: black, 2: white
};

export type GameState = {
  id: string;
  board: number[][]; // 0: empty, 1: black, 2: white
  turn: 1 | 2;
  players: Record<string, Player>;
  status: "waiting" | "playing" | "finished";
  winner: 1 | 2 | "draw" | null;
};

const games = new Map<string, GameState>();
let waitingGameId: string | null = null;

function createEmptyBoard() {
  return Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(0));
}

function analyzeMove(board: number[][], row: number, col: number, player: number) {
  const directions = [
    [[0, 1], [0, -1]], // horizontal
    [[1, 0], [-1, 0]], // vertical
    [[1, 1], [-1, -1]], // diagonal \
    [[1, -1], [-1, 1]]  // diagonal /
  ];

  let hasFive = false;
  let hasOverline = false;
  let winningCells: [number, number][] = [];

  for (const dir of directions) {
    let count = 1;
    const cells: [number, number][] = [[row, col]];
    for (const [r, c] of dir) {
      let currRow = row + r;
      let currCol = col + c;
      while (
        currRow >= 0 &&
        currRow < BOARD_SIZE &&
        currCol >= 0 &&
        currCol < BOARD_SIZE &&
        board[currRow][currCol] === player
      ) {
        count++;
        cells.push([currRow, currCol]);
        currRow += r;
        currCol += c;
      }
    }
    
    if (count === 5) {
      hasFive = true;
      if (winningCells.length === 0) winningCells = cells;
    } else if (count > 5) {
      hasOverline = true;
      if (player === 2 && winningCells.length === 0) {
        winningCells = cells; // White can win with overline
      }
    }
  }

  return { hasFive, hasOverline, winningCells };
}

async function startServer() {
  const app = express();
  const PORT = 3000;
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"]
    }
  });

  io.on("connection", (socket) => {
    console.log("Client connected:", socket.id);
    let socketGameId: string | null = null;

    socket.on("join_matchmaking", (nickname?: string) => {
      // If already in a game, ignore
      if (socketGameId) return;

      const playerName = nickname || "神秘棋手";

      if (waitingGameId) {
        // join existing game
        const game = games.get(waitingGameId);
        if (game) {
          game.players[socket.id] = { socketId: socket.id, color: 2, nickname: playerName };
          game.status = "playing";
          game.turn = 1; // Black always goes first
          
          socketGameId = waitingGameId;
          socket.join(waitingGameId);
          waitingGameId = null;

          io.to(socketGameId).emit("game_start", game);
        }
      } else {
        // create new game
        const newGameId = Math.random().toString(36).substring(7);
        const newGame: GameState = {
          id: newGameId,
          board: createEmptyBoard(),
          turn: 1,
          players: { [socket.id]: { socketId: socket.id, color: 1, nickname: playerName } },
          status: "waiting",
          winner: null
        };
        games.set(newGameId, newGame);
        waitingGameId = newGameId;
        socketGameId = newGameId;
        socket.join(newGameId);
        socket.emit("waiting_for_opponent", newGame);
      }
    });

    socket.on("create_private_room", (nickname?: string) => {
      if (socketGameId) return;
      const playerName = nickname || "神秘棋手";
      const newGameId = Math.random().toString(36).substring(2, 6).toUpperCase();
      const newGame: GameState = {
        id: newGameId,
        board: createEmptyBoard(),
        turn: 1,
        players: { [socket.id]: { socketId: socket.id, color: 1, nickname: playerName } },
        status: "waiting",
        winner: null,
        isPrivate: true
      };
      games.set(newGameId, newGame);
      socketGameId = newGameId;
      socket.join(newGameId);
      socket.emit("private_room_created", newGame);
    });

    socket.on("join_private_room", ({ roomId, nickname }: { roomId: string, nickname?: string }) => {
      if (socketGameId) return;
      if (!roomId || typeof roomId !== 'string') return;
      
      const playerName = nickname || "神秘棋手";
      const game = games.get(roomId.toUpperCase());
      if (game && game.status === "waiting") {
        game.players[socket.id] = { socketId: socket.id, color: 2, nickname: playerName };
        game.status = "playing";
        game.turn = 1;
        
        socketGameId = game.id;
        socket.join(game.id);

        if (waitingGameId === game.id) {
          waitingGameId = null;
        }

        io.to(game.id).emit("game_start", game);
      } else {
        socket.emit("room_error", "房间不存在或已在游戏中");
      }
    });

    socket.on("send_emote", (emoji: string) => {
      if (!socketGameId) return;
      
      const game = games.get(socketGameId);
      if (!game) return;

      const player = game.players[socket.id];
      if (!player) return;

      io.to(socketGameId).emit("receive_emote", {
        player: player.color,
        emoji,
        timestamp: Date.now()
      });
    });

    socket.on("resign", () => {
      if (!socketGameId) return;
      
      const game = games.get(socketGameId);
      if (!game || game.status !== "playing") return;

      const player = game.players[socket.id];
      if (!player) return;

      game.status = "finished";
      game.winner = player.color === 1 ? 2 : 1;
      
      io.to(socketGameId).emit("game_update", game);
    });

    socket.on("make_move", ({ row, col }) => {
      if (!socketGameId) return;
      
      const game = games.get(socketGameId);
      if (!game || game.status !== "playing") return;

      const player = game.players[socket.id];
      if (!player || game.turn !== player.color) return;

      if (game.board[row][col] !== 0) return; // Cell already taken

      const analysis = analyzeMove(game.board, row, col, player.color);

      // Rule: Black forbidden move (Overline)
      if (player.color === 1 && !analysis.hasFive && analysis.hasOverline) {
        socket.emit("forbidden_move", "禁手提示：黑方不可下「长连」（超过五子相连）！");
        return;
      }

      game.board[row][col] = player.color;
      game.lastMove = { row, col };

      if (analysis.hasFive || (player.color === 2 && analysis.hasOverline)) {
        game.status = "finished";
        game.winner = player.color;
        game.winningCells = analysis.winningCells;
      } else {
        // Change turn
        game.turn = player.color === 1 ? 2 : 1;
        
        // Check draw
        let isDraw = true;
        for (let r = 0; r < BOARD_SIZE; r++) {
          for (let c = 0; c < BOARD_SIZE; c++) {
            if (game.board[r][c] === 0) {
              isDraw = false;
              break;
            }
          }
        }
        if (isDraw) {
          game.status = "finished";
          game.winner = "draw";
        }
      }

      io.to(socketGameId).emit("game_update", game);
    });

    socket.on("disconnect", () => {
      console.log("Client disconnected:", socket.id);
      if (waitingGameId === socketGameId) {
        waitingGameId = null;
        if (socketGameId) games.delete(socketGameId);
      } else if (socketGameId) {
        const game = games.get(socketGameId);
        if (game && game.status === "playing") {
          game.status = "finished";
          // Disconnected player loses
          const playerColor = game.players[socket.id]?.color;
          game.winner = playerColor === 1 ? 2 : 1;
          io.to(socketGameId).emit("game_update", game);
          io.to(socketGameId).emit("opponent_disconnected");
        }
      }
    });
  });

  // API routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer();
