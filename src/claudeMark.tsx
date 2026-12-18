/*
 * The mark of the AI the chat is connected to: Claude, through Claude Code on this computer (server/claude.ts). Drawn from
 * the agents' marks (src/agentMarks.tsx), the one place every agent's mark lives.
 */
import { createContext, useContext } from 'react';
import { MessageSquare, Sparkles } from 'lucide-react';
import { AgentMark } from './agentMarks.tsx';

/** Whether an AI is connected right now (Claude, through Claude Code on this computer). */
export const AiConnected = createContext(false);

export function ClaudeMark({ size = 14 }: { size?: number }) {
  return <AgentMark agent="claude" size={size} label className="claude-mark" />;
}

/** The mark of an action that asks Claude: Claude's own once it is connected, a sparkle before. */
export function AiIcon({ size = 14 }: { size?: number }) {
  return useContext(AiConnected) ? <ClaudeMark size={size} /> : <Sparkles size={size} />;
}

/** The chat's icon: the mark of the AI that is connected, or a plain chat bubble when none is. */
export function ChatIcon({ size = 14, className }: { size?: number; className?: string }) {
  return useContext(AiConnected) ? <span className={className}><ClaudeMark size={size} /></span> : <MessageSquare size={size} className={className} />;
}
