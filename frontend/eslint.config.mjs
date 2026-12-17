import nextConfig from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
export default [
  { ignores: ['.next/**', 'node_modules/**', 'node_modules.nosync/**', 'next-env.d.ts'] },
  ...nextConfig,
  ...nextTs,
  { rules: { '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }] } },
];
