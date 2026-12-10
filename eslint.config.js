import eslint from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  // src/domain/model/generated: tipos gerados de contracts/openapi-sync-v1.yaml (pnpm gen:api)
  { ignores: ['dist', 'node_modules', 'src-tauri', 'src/domain/model/generated'] },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // Classe de bugs que derruba o app em runtime (ex.: hook apos early return)
      'react-hooks/rules-of-hooks': 'error',
      // Dependencias de hooks: avisa sem quebrar o gate
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
);
