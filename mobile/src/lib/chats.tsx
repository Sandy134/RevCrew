import { useIsFocused } from 'expo-router';
import { createContext, use, useCallback, type PropsWithChildren } from 'react';

import { fetchChats, type ChatSummary } from './chat';
import { useLive } from './live';
import { useSession } from './session';
import { useFresh } from './use-fresh';

type Chats = ReturnType<typeof useFresh<ChatSummary[]>>;

const ChatsContext = createContext<Chats | null>(null);

/** This rider's chats. The tab bar and the Chats tab share them, so their numbers always match. */
export function useChats() {
  const chats = use(ChatsContext);
  if (!chats) throw new Error('useChats needs a ChatsProvider above it');
  return chats;
}

/** Loads again when a message comes in, and when the rider returns to the tabs, for example after reading a chat. */
export function ChatsProvider({ children }: PropsWithChildren) {
  const userId = useSession()?.user.id;
  const chats = useFresh(useCallback(async () => (userId ? fetchChats(userId) : []), [userId]));
  // No filter: the database only sends messages from this rider's own rides.
  useLive('chats', [{ table: 'ride_messages', event: 'INSERT', onChange: chats.reload }], chats.reload, useIsFocused());
  return <ChatsContext value={chats}>{children}</ChatsContext>;
}
