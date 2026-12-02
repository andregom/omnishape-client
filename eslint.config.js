import eslint from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'src-tauri'] },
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
