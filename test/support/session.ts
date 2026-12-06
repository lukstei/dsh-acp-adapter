import {
  checkSessionLog,
  type SessionEvent,
  type SessionHeader,
  type SessionId,
  type SessionLogOffset,
  type SessionSeedEventState,
} from '@deepseek-ai/dsh-session'
import { ArraySessionData } from '@deepseek-ai/dsh-session-data'
import { Session } from '@deepseek-ai/dsh-session-store'

export function createTestSession(
  id: SessionId,
  seed?: readonly SessionEvent[],
  header?: SessionHeader,
  inheritedEventCount?: SessionLogOffset,
): Session {
  return Session.fromData(new ArraySessionData(checkSessionLog(id, header, seed, inheritedEventCount, 'snapshot')), {
    mode: 'create',
  })
}

export function restoreTestSession(
  id: SessionId,
  events: readonly SessionEvent[],
  header: SessionHeader,
  inheritedEventCount: SessionLogOffset,
  eventState: SessionSeedEventState,
): Session {
  return Session.fromData(
    new ArraySessionData(checkSessionLog(id, header, events, inheritedEventCount, eventState)),
    { mode: 'restore' },
  )
}
