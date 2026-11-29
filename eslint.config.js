import tseslint from 'typescript-eslint';

export default [
  { ignores: ['**/dist/**', '**/output/**', '**/outputs/**', '**/template/**'] },
  ...tseslint.configs.recommended,
];
