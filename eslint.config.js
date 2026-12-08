import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// specs/** fica fora do lint: relatórios de avaliação nunca são tocados por ferramenta.
export default tseslint.config(
  { ignores: ['node_modules/**', 'specs/**', 'coverage/**', 'dist/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
);
