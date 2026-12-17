import tseslint from 'typescript-eslint';

export default [
  { ignores: ['**/dist/**', '**/.expo/**', '.local/**', 'design/**', 'apps/mobile/android/**', 'apps/mobile/ios/**',
    'apps/web/public/v7/**', 'apps/web/src/landing/generated/**'] },
  ...tseslint.configs.recommended,
];
