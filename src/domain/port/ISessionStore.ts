import { Session } from '../model/Session';

/**
 * Outbound port: where the session lives. In-memory for now; Tauri will back it with
 * the OS keychain / SQLCipher (ROADMAP 2.4). Never back it with localStorage (XSS).
 */
export interface ISessionStore {
  load(): Promise<Session | null>;
  save(session: Session): Promise<void>;
  clear(): Promise<void>;
}
