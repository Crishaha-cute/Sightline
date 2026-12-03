import React from 'react';
import { Award, LogOut, RotateCcw, Trophy, Users } from 'lucide-react';
import { getMapById } from '../shared/maps.ts';
import { GAME_MODES, type MatchEndPayload } from '../shared/types.ts';

interface VictoryScreenProps {
  result: MatchEndPayload;
  localPlayerId: string;
  isHost: boolean;
  onPlayAgain: () => void;
  onReturnToLobby: () => void;
  onLeaveRoom: () => void;
}

export const VictoryScreen: React.FC<VictoryScreenProps> = ({
  result,
  localPlayerId,
  isHost,
  onPlayAgain,
  onReturnToLobby,
  onLeaveRoom,
}) => {
  const map = getMapById(result.mapId);
  const modeInfo = GAME_MODES[result.gameMode ?? 'ffa'];
  const usesCustomScore = result.gameMode === 'elimination' || result.gameMode === 'king_of_vantage';
  const mins = Math.floor(result.durationPlayedSeconds / 60);
  const secs = result.durationPlayedSeconds % 60;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
      <div className="fixed inset-0 -z-10" style={{ background: 'rgba(8, 11, 16, 0.88)' }} />

      <div className="w-full max-w-4xl rounded-xl bg-[#0D121B]/96 border border-white/12 shadow-2xl overflow-hidden my-auto">
        {/* Winner Header */}
        <div className="px-6 py-6 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-[#E5A024]/15 border border-[#E5A024]/40 flex items-center justify-center shrink-0">
              <Trophy className="w-6 h-6 text-[#E5A024]" />
            </div>
            <div>
              <div className="text-xs text-slate-400">
                {modeInfo.name} · {map.name} · {mins}m {secs}s
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white mt-0.5">
                {result.isDraw ? 'Match Drawn' : `${result.winnerName} Wins`}
              </h2>
            </div>
          </div>

          <div className="font-mono-tabular text-xs text-slate-400">
            Room {result.roomCode}
          </div>
        </div>

        {/* Final Standings Table */}
        <div className="p-6 overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-white/10 text-slate-400 text-xs">
                <th className="py-2.5 px-3 font-medium">Rank</th>
                <th className="py-2.5 px-3 font-medium">Operator</th>
                {usesCustomScore && (
                  <th className="py-2.5 px-3 font-medium text-right">{modeInfo.scoreLabel}</th>
                )}
                <th className="py-2.5 px-3 font-medium text-right">Kills</th>
                <th className="py-2.5 px-3 font-medium text-right">Deaths</th>
                <th className="py-2.5 px-3 font-medium text-right">Headshots</th>
                <th className="py-2.5 px-3 font-medium text-right">K/D</th>
                <th className="py-2.5 px-3 font-medium text-right">Accuracy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8 font-mono-tabular">
              {result.standings.map((s, idx) => {
                const isMe = s.id === localPlayerId;
                return (
                  <tr
                    key={s.id}
                    className={
                      s.isWinner
                        ? 'bg-[#E5A024]/12'
                        : isMe
                          ? 'bg-white/5'
                          : ''
                    }
                  >
                    <td className="py-3 px-3 text-slate-400">#{idx + 1}</td>
                    <td className="py-3 px-3 font-sans font-medium text-slate-100">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-2.5 h-5 rounded-xs shrink-0"
                          style={{ backgroundColor: s.color }}
                        />
                        <span>{s.name}</span>
                        {isMe && <span className="text-xs text-slate-400">(You)</span>}
                        {s.isWinner && !result.isDraw && (
                          <Award className="w-4 h-4 text-[#E5A024] shrink-0" />
                        )}
                      </div>
                    </td>
                    {usesCustomScore && (
                      <td className="py-3 px-3 text-right font-bold text-[#E5A024]">{s.score ?? 0}</td>
                    )}
                    <td
                      className={`py-3 px-3 text-right ${
                        usesCustomScore ? 'text-slate-200' : 'font-bold text-[#E5A024]'
                      }`}
                    >
                      {s.kills}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-300">{s.deaths}</td>
                    <td className="py-3 px-3 text-right text-red-300">{s.headshots}</td>
                    <td className="py-3 px-3 text-right text-slate-200">{s.kdRatio.toFixed(2)}</td>
                    <td className="py-3 px-3 text-right text-slate-300">{s.accuracy}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-[#0A0E15] border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs text-slate-400">
            {isHost
              ? 'Start an immediate rematch or return to the lobby to adjust settings.'
              : 'Waiting for the room host to start a rematch or return to lobby.'}
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            {isHost && (
              <>
                <button
                  type="button"
                  onClick={onPlayAgain}
                  className="h-10 px-5 rounded-lg bg-[#E5A024] hover:bg-[#F2AF32] text-slate-950 font-display font-bold text-xs tracking-wider flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Play Again</span>
                </button>
                <button
                  type="button"
                  onClick={onReturnToLobby}
                  className="h-10 px-4 rounded-lg bg-[#182130] hover:bg-[#222F44] border border-white/12 text-slate-100 text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Return to Lobby</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onLeaveRoom}
              className="h-10 px-4 rounded-lg bg-transparent hover:bg-red-950/60 border border-white/10 text-slate-300 hover:text-red-200 text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Main Menu</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
