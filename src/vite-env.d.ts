/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 'demo' = public showcase build (GitHub Pages); anything else = real app. See ui/appMode.ts. */
  readonly VITE_APP_MODE?: string;
  /** Base URL of server-java (default http://localhost:8080). */
  readonly VITE_SYNC_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
