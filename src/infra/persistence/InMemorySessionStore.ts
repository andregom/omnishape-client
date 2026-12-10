import { Session } from '../../domain/model/Session';
import { ISessionStore } from '../../domain/port/ISessionStore';

/** Session kept only in memory: a reload logs out (ADR-003 D7, ROADMAP 2.4). */
export class InMemorySessionStore implements ISessionStore {
  private session: Session | null = null;

  async load(): Promise<Session | null> {
    return this.session;
  }

  async save(session: Session): Promise<void> {
    this.session = session;
  }

  async clear(): Promise<void> {
    this.session = null;
  }
}
