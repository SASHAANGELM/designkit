import tseslint from 'typescript-eslint';

export default [
  { ignores: ['**/dist/**', '**/output/**', '**/template/**'] },
  ...tseslint.configs.recommended,
];
