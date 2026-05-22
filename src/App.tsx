import { useEffect, useState, useRef } from "react";
import { io, Socket } from "socket.io-client";
import { GameState, BOARD_SIZE } from "./types";
import { Loader2, Users, Trophy } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { initAudio, playStoneSound, playWinSound, playLoseSound, playDrawSound, playPopSound } from "./audio";

export default function App() {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [myColor, setMyColor] = useState<1 | 2 | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [opponentDisconnected, setOpponentDisconnected] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [roomInput, setRoomInput] = useState("");
  const [roomError, setRoomError] = useState("");
  const [activeEmotes, setActiveEmotes] = useState<{ id: number; player: 1 | 2; emoji: string }[]>([]);
  const [nickname, setNickname] = useState(() => "棋手_" + Math.floor(Math.random() * 1000));
  const [toast, setToast] = useState("");
  const emotesCountRef = useRef(0);

  const lastPieceCountRef = useRef(0);
  const prevStatusRef = useRef<GameState['status'] | undefined>(undefined);

  useEffect(() => {
    if (!gameState) {
      lastPieceCountRef.current = 0;
      prevStatusRef.current = undefined;
      return;
    }

    const currentPieceCount = gameState.board.flat().filter(c => c !== 0).length;
    
    if (gameState.status === "playing" && currentPieceCount > lastPieceCountRef.current) {
      playStoneSound();
    }
    
    if (gameState.status === "finished" && prevStatusRef.current === "playing") {
      if (currentPieceCount > lastPieceCountRef.current) {
        playStoneSound();
      }
      setTimeout(() => {
         if (gameState.winner === 'draw') playDrawSound();
         else if (gameState.winner === myColor) playWinSound();
         else playLoseSound();
      }, 300);
    }
    
    lastPieceCountRef.current = currentPieceCount;
    prevStatusRef.current = gameState.status;
  }, [gameState, myColor]);

  useEffect(() => {
    // Connect to same host/port
    const newSocket = io({ path: "/socket.io" });
    setSocket(newSocket);

    newSocket.on("connect", () => {
      setIsConnected(true);
    });

    newSocket.on("disconnect", () => {
      setIsConnected(false);
      setGameState(null);
      setMyColor(null);
    });

    newSocket.on("waiting_for_opponent", (state: GameState) => {
      setGameState(state);
      setMyColor(state.players[newSocket.id]?.color || null);
    });

    newSocket.on("private_room_created", (state: GameState) => {
      setGameState(state);
      setMyColor(state.players[newSocket.id]?.color || null);
    });

    newSocket.on("room_error", (errorMsg: string) => {
      setRoomError(errorMsg);
      setTimeout(() => setRoomError(""), 3000);
    });

    newSocket.on("game_start", (state: GameState) => {
      setGameState(state);
      setMyColor(state.players[newSocket.id]?.color || null);
      setOpponentDisconnected(false);
    });

    newSocket.on("game_update", (state: GameState) => {
      setGameState(state);
      if (state.status === "finished") {
        setShowModal(true);
      }
    });

    newSocket.on("opponent_disconnected", () => {
      setOpponentDisconnected(true);
      setShowModal(true);
    });

    newSocket.on("receive_emote", (data: { player: 1 | 2; emoji: string; timestamp: number }) => {
      const id = emotesCountRef.current++;
      setActiveEmotes(prev => [...prev, { id, player: data.player, emoji: data.emoji }]);
      setTimeout(() => {
        setActiveEmotes(prev => prev.filter(e => e.id !== id));
      }, 3000);
      playPopSound();
    });

    newSocket.on("forbidden_move", (msg: string) => {
      setToast(msg);
      setTimeout(() => setToast(""), 3000);
    });

    return () => {
      newSocket.disconnect();
    };
  }, []);

  const sendEmote = (emoji: string) => {
    initAudio();
    if (socket && gameState?.status === 'playing') {
      socket.emit("send_emote", emoji);
    }
  };

  const joinMatchmaking = () => {
    initAudio();
    if (socket) {
      socket.emit("join_matchmaking", nickname);
    }
  };

  const createPrivateRoom = () => {
    initAudio();
    if (socket) socket.emit("create_private_room", nickname);
  };

  const joinPrivateRoom = () => {
    initAudio();
    if (socket && roomInput.trim()) {
      socket.emit("join_private_room", { roomId: roomInput.trim(), nickname });
    }
  };

  const resignGame = () => {
    if (socket && gameState?.status === 'playing') {
      if (window.confirm("确定要认输吗？")) {
        socket.emit("resign");
      }
    }
  };

  const handleCellClick = (row: number, col: number) => {
    initAudio();
    if (!gameState || gameState.status !== "playing") return;
    if (gameState.turn !== myColor) return;
    if (gameState.board[row][col] !== 0) return;

    socket?.emit("make_move", { row, col });
  };

  const blackPlayer = gameState ? Object.values(gameState.players).find(p => p.color === 1) : null;
  const whitePlayer = gameState ? Object.values(gameState.players).find(p => p.color === 2) : null;

  if (!isConnected) {
    return (
      <div className="min-h-screen bg-[#020617] text-slate-50 flex items-center justify-center font-sans">
        <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-[#020617] text-slate-50 font-sans p-4 sm:p-6 overflow-hidden flex flex-col items-center">
      <div className="max-w-[1024px] w-full h-full flex flex-col min-h-0 relative">
        <header className="flex justify-between items-center mb-6 shrink-0">
          <div className="flex items-center gap-4">
            <div className="bg-indigo-600 p-2 sm:p-2.5 rounded-xl">
              <Users className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">五子棋 <span className="text-indigo-400 hidden sm:inline">在线对战</span></h1>
          </div>
          <div className="flex items-center gap-2 sm:gap-6 bg-slate-900/80 px-3 py-1.5 sm:px-4 sm:py-2 rounded-full border border-slate-800 text-[10px] sm:text-xs font-medium uppercase tracking-wider">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${isConnected ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`}></span>
              <span className="hidden sm:inline">状态:</span> {isConnected ? '在线' : '离线'}
            </div>
            {gameState && (
              <div className="flex items-center gap-1.5 sm:gap-2 border-l border-slate-700 pl-2 sm:pl-6">
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-indigo-500"></span> 房间: #{gameState.id}
              </div>
            )}
          </div>
        </header>

        {!gameState ? (
          <main className="flex-1 flex items-center justify-center min-h-0 w-full px-2 sm:px-4">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="bento-card p-6 sm:p-10 flex flex-col items-center max-w-sm w-full shadow-2xl relative overflow-hidden"
            >
              <div className="w-16 h-16 bg-slate-800/80 rounded-full flex items-center justify-center mb-6 border border-slate-700 shadow-inner">
                <Users className="w-8 h-8 text-indigo-400" />
              </div>
              <h1 className="text-xl sm:text-2xl font-semibold mb-2">匹配对局</h1>
              <p className="text-slate-400 text-center mb-8 text-xs sm:text-sm">
                与随机对手在线对局，或创建私人房间与好友联机。
              </p>
              
              <div className="w-full flex justify-center flex-col gap-4">
                <div className="flex flex-col gap-1.5 mb-2">
                  <label className="text-xs text-slate-400 font-medium">你的昵称</label>
                  <input 
                    type="text" 
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    maxLength={12}
                    placeholder="输入昵称"
                    className="bg-slate-900/50 border border-slate-700 rounded-xl px-4 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors"
                  />
                </div>
                
                <button 
                  onClick={joinMatchmaking}
                  className="w-full py-3 bg-indigo-600 text-white rounded-xl font-medium hover:bg-indigo-500 transition-colors shadow-lg hover:shadow-indigo-500/25 active:scale-[0.98]"
                >
                  随机匹配
                </button>

                <div className="relative flex items-center py-2">
                  <div className="flex-grow border-t border-slate-700"></div>
                  <span className="flex-shrink-0 mx-4 text-slate-500 text-xs">好友对战</span>
                  <div className="flex-grow border-t border-slate-700"></div>
                </div>
                
                <button 
                  onClick={createPrivateRoom}
                  className="w-full py-3 bg-slate-800 text-slate-200 border border-slate-700 rounded-xl font-medium hover:bg-slate-700 transition-colors active:scale-[0.98]"
                >
                  创建私人房间
                </button>

                <div className="flex gap-2 w-full mt-2">
                  <input 
                    type="text" 
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                    maxLength={4}
                    placeholder="输入 4 位房间号"
                    className="flex-1 bg-slate-900/50 border border-slate-700 rounded-xl px-4 py-2 text-sm text-center uppercase tracking-widest focus:outline-none focus:border-indigo-500 transition-colors placeholder:normal-case placeholder:tracking-normal"
                  />
                  <button 
                    onClick={joinPrivateRoom}
                    disabled={!roomInput.trim()}
                    className="px-6 py-2 bg-slate-700 text-white rounded-xl font-medium hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    加入
                  </button>
                </div>
                
                {roomError && (
                  <p className="text-red-400 text-xs text-center mt-1 animate-pulse absolute -bottom-6 w-full left-0">{roomError}</p>
                )}
              </div>
            </motion.div>
          </main>
        ) : (
          <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-0 overflow-y-auto lg:overflow-visible custom-scrollbar pb-6">
            
            {/* Board Section */}
            <div className="lg:col-span-8 bento-card p-4 sm:p-6 lg:p-4 flex flex-col items-center justify-center relative shadow-2xl overflow-hidden min-h-[400px]">
              {opponentDisconnected && gameState.status === "finished" && (
                <div className="absolute top-4 sm:top-6 z-30 bg-red-400/10 border border-red-400/20 text-red-400 text-sm font-medium px-4 py-2 rounded-lg backdrop-blur-sm">
                  对手已断开连接。你赢了！
                </div>
              )}

              <div 
                className="relative w-full max-w-[580px] aspect-square rounded-sm"
                style={{
                  backgroundColor: "#c29a63",
                  backgroundImage: "linear-gradient(rgba(0,0,0,0.4) 1px,transparent 1px),linear-gradient(90deg,rgba(0,0,0,0.4) 1px,transparent 1px)",
                  backgroundSize: `calc(100% / ${BOARD_SIZE - 1}) calc(100% / ${BOARD_SIZE - 1})`,
                  border: "2px solid #5d4037",
                  boxShadow: "inset 0 0 40px rgba(0,0,0,0.2),0 10px 30px rgba(0,0,0,0.5)"
                }}
              >
                {/* Board Intersections */}
                {[
                  [3, 3], [3, 11], [3, 7],
                  [11, 3], [11, 11], [11, 7],
                  [7, 3], [7, 11], [7, 7]
                ].map(([r, c], i) => (
                  <div 
                    key={i}
                    className="absolute w-1.5 h-1.5 sm:w-2 sm:h-2 bg-black rounded-full opacity-60 pointer-events-none"
                    style={{
                      top: `${(r / (BOARD_SIZE - 1)) * 100}%`,
                      left: `${(c / (BOARD_SIZE - 1)) * 100}%`,
                      transform: 'translate(-50%, -50%)'
                    }}
                  />
                ))}

                {/* Click Areas and Stones */}
                {gameState.board.map((row, r) => 
                  row.map((cell, c) => {
                    const top = `${(r / (BOARD_SIZE - 1)) * 100}%`;
                    const left = `${(c / (BOARD_SIZE - 1)) * 100}%`;
                    const isWinningCell = gameState.winningCells?.some(([wr, wc]) => wr === r && wc === c);
                    const isLastMove = gameState.lastMove?.row === r && gameState.lastMove?.col === c;
                    
                    return (
                      <div
                        key={`${r}-${c}`}
                        onClick={() => handleCellClick(r, c)}
                        className="absolute cursor-pointer flex items-center justify-center group"
                        style={{
                          top, left,
                          width: `calc(100% / ${BOARD_SIZE - 1})`,
                          height: `calc(100% / ${BOARD_SIZE - 1})`,
                          transform: 'translate(-50%, -50%)',
                          zIndex: cell !== 0 ? 10 : 5,
                        }}
                      >
                        <AnimatePresence>
                          {cell !== 0 && (
                            <motion.div 
                              initial={{ scale: 0, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              transition={{ type: "spring", stiffness: 300, damping: 20 }}
                              className={`w-[80%] h-[80%] sm:w-[90%] sm:h-[90%] rounded-full relative ${cell === 1 ? 'stone-black' : 'stone-white'}`}
                            >
                              {isWinningCell && (
                                <motion.div 
                                  initial={{ opacity: 0, scale: 1 }}
                                  animate={{ opacity: [0.5, 1, 0.5], scale: [1, 1.2, 1] }}
                                  transition={{ repeat: Infinity, duration: 1.5 }}
                                  className="absolute inset-0 rounded-full ring-4 ring-yellow-400 bg-yellow-400/30"
                                />
                              )}
                              {isLastMove && !isWinningCell && (
                                <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 sm:w-2 sm:h-2 bg-red-500 rounded-sm shadow-sm" />
                              )}
                            </motion.div>
                          )}
                        </AnimatePresence>
                        {cell === 0 && gameState.status === "playing" && gameState.turn === myColor && (
                          <div className={`w-[80%] h-[80%] sm:w-[90%] sm:h-[90%] rounded-full opacity-0 group-hover:opacity-40 transition-opacity ${myColor === 1 ? 'stone-black' : 'stone-white'}`} />
                        )}
                      </div>
                    );
                  })
                )}
                
                {((gameState.status === "playing" && gameState.turn !== myColor) || gameState.status === "finished") && (
                  <div className="absolute inset-0 z-20 cursor-not-allowed" />
                )}
              </div>
            </div>

            {/* Sidebar Info */}
            <div className="lg:col-span-4 flex flex-col gap-4 sm:gap-6">
              
              {/* Match Info Bento */}
              <div className="bento-card p-5 sm:p-6 flex flex-col gap-4">
                <h3 className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-widest">对阵信息</h3>
                
                <div className={`flex items-center gap-3 sm:gap-4 p-2.5 sm:p-3 rounded-xl border relative transition-all ${gameState.turn === 1 && gameState.status === 'playing' ? 'border-indigo-500/50 bg-indigo-500/10 ring-2 ring-indigo-500/20' : 'border-slate-800 bg-slate-900/40 opacity-70'}`}>
                  <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full stone-black border-2 border-slate-700 flex items-center justify-center shrink-0 relative">
                    {myColor === 1 && <span className="text-[9px] sm:text-[10px] text-slate-300 font-mono">你</span>}
                    <AnimatePresence>
                      {activeEmotes.filter(e => e.player === 1).map(emote => (
                        <motion.div
                          key={emote.id}
                          initial={{ opacity: 0, y: 10, scale: 0.5 }}
                          animate={{ opacity: 1, y: -30, scale: 1.5 }}
                          exit={{ opacity: 0, y: -50, scale: 1 }}
                          className="absolute text-2xl z-50 pointer-events-none"
                        >
                          {emote.emoji}
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                  <div className="flex-1">
                    <p className="font-bold text-xs sm:text-sm truncate w-24 sm:w-32">{blackPlayer?.nickname || '黑方'}</p>
                    <p className="text-[10px] sm:text-xs text-slate-400">先手 (黑棋)</p>
                  </div>
                </div>
                
                <div className={`flex items-center gap-3 sm:gap-4 p-2.5 sm:p-3 rounded-xl border relative transition-all ${gameState.turn === 2 && gameState.status === 'playing' ? 'border-indigo-500/50 bg-indigo-500/10 ring-2 ring-indigo-500/20' : 'border-slate-800 bg-slate-900/40 opacity-70'}`}>
                  <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full stone-white border-2 border-slate-300 flex items-center justify-center shrink-0 relative">
                    {myColor === 2 && <span className="text-[9px] sm:text-[10px] text-slate-500 font-mono">你</span>}
                    <AnimatePresence>
                      {activeEmotes.filter(e => e.player === 2).map(emote => (
                        <motion.div
                          key={emote.id}
                          initial={{ opacity: 0, y: 10, scale: 0.5 }}
                          animate={{ opacity: 1, y: -30, scale: 1.5 }}
                          exit={{ opacity: 0, y: -50, scale: 1 }}
                          className="absolute text-2xl z-50 pointer-events-none"
                        >
                          {emote.emoji}
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                  <div className="flex-1">
                    <p className="font-bold text-xs sm:text-sm text-slate-200 truncate w-24 sm:w-32">{whitePlayer?.nickname || '等待加入...'}</p>
                    <p className="text-[10px] sm:text-xs text-slate-400">后手 (白棋)</p>
                  </div>
                </div>
              </div>

              {/* Status Tracker */}
              <div className="bento-card flex-1 p-5 sm:p-6 flex flex-col min-h-0">
                <h3 className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-widest mb-4">当前状态</h3>
                
                <div className="bg-slate-950/80 rounded-2xl p-4 sm:p-6 mb-4 flex flex-col items-center justify-center gap-1 sm:gap-2 border border-slate-800/50 shadow-inner">
                  <p className="text-[10px] sm:text-xs font-medium text-indigo-400 uppercase tracking-widest whitespace-nowrap">
                    {gameState.status === 'waiting' ? '等待玩家' 
                     : gameState.status === 'finished' ? '游戏结束' 
                     : gameState.turn === myColor ? '你的回合' : "对手回合"}
                  </p>
                  
                  {gameState.status === 'waiting' && gameState.isPrivate ? (
                    <div className="mt-2 text-center flex flex-col items-center justify-center">
                      <p className="text-slate-400 text-[10px] sm:text-xs mb-2">你的私人房间号：</p>
                      <div className="text-3xl sm:text-4xl font-mono font-bold tracking-[0.25em] pl-[0.25em] text-indigo-400 bg-indigo-500/10 px-4 py-2 rounded-xl ring-1 ring-indigo-500/30 select-all cursor-pointer hover:bg-indigo-500/20 transition-colors" title="分享此房间号给好友">
                        {gameState.id}
                      </div>
                    </div>
                  ) : (
                    <p className={`text-2xl sm:text-4xl font-mono font-bold tracking-tighter text-center h-8 sm:h-10 flex items-center
                      ${gameState.status === 'finished' && gameState.winner === myColor ? 'text-indigo-400' : 'text-slate-100'}`}
                    >
                      {gameState.status === 'finished' && gameState.winner === 'draw' ? '平局！' :
                       gameState.status === 'finished' && gameState.winner === myColor ? '获胜！' :
                       gameState.status === 'finished' ? '失败' :
                       gameState.status === 'waiting' ? '...' :
                       gameState.turn === 1 ? '黑方' : '白方'}
                    </p>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto space-y-2 text-[10px] sm:text-xs pr-2 custom-scrollbar">
                  <div className="text-slate-500 italic">[系统] 已连接到房间 #{gameState.id}</div>
                  {gameState.status === 'waiting' && gameState.isPrivate && <div className="text-indigo-400 italic animate-pulse">[系统] 请将房间号分享给好友...</div>}
                  {gameState.status === 'waiting' && !gameState.isPrivate && <div className="text-indigo-400 italic animate-pulse">[系统] 等待对手加入...</div>}
                  {gameState.status === 'playing' && <div className="text-slate-400 italic">[系统] 游戏开始，黑方先手。</div>}
                  {gameState.status === 'playing' && gameState.turn === myColor && <div className="text-indigo-400 font-medium pb-2 border-b border-slate-800/50">轮到你落子了。</div>}
                </div>
              </div>
              
              {gameState.status === 'playing' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bento-card p-3 sm:p-4 flex flex-col items-center justify-center gap-2">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">发送嘲讽</span>
                    <div className="flex gap-2">
                      {["😂", "🤔", "😡", "😭"].map((emoji) => (
                        <button
                          key={emoji}
                          onClick={() => sendEmote(emoji)}
                          className="w-8 h-8 sm:w-10 sm:h-10 text-xl sm:text-2xl bg-slate-800/50 rounded-full hover:bg-slate-700/50 transition-transform active:scale-90 flex items-center justify-center"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button 
                    onClick={resignGame}
                    className="bento-card p-3 sm:p-4 flex flex-col items-center justify-center gap-1 hover:bg-red-900/20 hover:border-red-500/50 transition-colors group cursor-pointer active:scale-[0.98]"
                  >
                    <svg className="w-5 h-5 sm:w-6 sm:h-6 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                    <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-red-400">认输</span>
                  </button>
                </div>
              )}
              
              {gameState.status === 'finished' && (
                <button 
                  onClick={() => {
                    setGameState(null);
                    setMyColor(null);
                    setShowModal(false);
                  }}
                  className="bento-card p-3 sm:p-4 flex items-center justify-center gap-2 hover:bg-slate-800/80 transition-colors font-bold text-xs sm:text-sm tracking-widest uppercase text-indigo-400 active:scale-[0.98]"
                >
                  <Users className="w-4 h-4 sm:w-5 sm:h-5" />
                  寻找新对局
                </button>
              )}
            </div>
          </main>
        )}
      </div>

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -20, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, y: -20, x: "-50%" }}
            className="fixed top-12 left-1/2 z-50 px-6 py-3 bg-red-500/90 text-white rounded-full shadow-lg backdrop-blur-md border border-red-400/50 text-sm font-medium whitespace-nowrap"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Game Over Modal */}
      <AnimatePresence>
        {showModal && gameState?.status === 'finished' && (
          <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setShowModal(false)}
            />
            <motion.div 
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="bento-card relative z-10 w-full max-w-sm p-6 sm:p-8 flex flex-col items-center text-center shadow-2xl"
            >
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center mb-4 sm:mb-6 shadow-inner bg-slate-800/80 border border-slate-700">
                {gameState.winner === 'draw' ? (
                  <Users className="w-8 h-8 sm:w-10 sm:h-10 text-slate-400" />
                ) : gameState.winner === myColor ? (
                  <Trophy className="w-8 h-8 sm:w-10 sm:h-10 text-yellow-400" />
                ) : (
                  <Trophy className="w-8 h-8 sm:w-10 sm:h-10 text-slate-500" />
                )}
              </div>
              
              <h2 className={`text-2xl sm:text-3xl font-bold mb-2 ${
                gameState.winner === myColor ? 'text-yellow-400' : 'text-slate-100'
              }`}>
                {gameState.winner === 'draw' ? '平局！' :
                 gameState.winner === myColor ? '你赢了！' : '你输了'}
              </h2>
              
              <p className="text-slate-400 text-sm mb-8">
                {gameState.winner === 'draw' ? '棋盘已满，未分胜负。' :
                 opponentDisconnected ? '对手已断开连接。' :
                 gameState.winner === myColor ? '恭喜你获得了胜利！' : '胜败乃兵家常事，少侠请重新来过。'}
              </p>
              
              <div className="flex gap-4 w-full">
                <button 
                  onClick={() => setShowModal(false)}
                  className="flex-1 py-3 px-4 rounded-xl font-medium border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors"
                >
                  查看棋盘
                </button>
                <button 
                  onClick={() => {
                    setGameState(null);
                    setMyColor(null);
                    setShowModal(false);
                  }}
                  className="flex-1 py-3 px-4 bg-indigo-600 text-white rounded-xl font-medium hover:bg-indigo-500 transition-colors shadow-lg hover:shadow-indigo-500/25"
                >
                  再来一局
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

