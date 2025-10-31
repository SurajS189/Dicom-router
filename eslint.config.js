import globals from "globals";
import tseslint from "typescript-eslint";
import pluginJs from '@eslint/js';

export default [
  {
    ignores: ['node_modules/**', 'test/**', 'dist/**', 'build/**', 'dist-bundle/**', 'scripts/**', 'assets/**'],
  },
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        project: './tsconfig.json',
        sourceType: 'module'
      },
      globals: {
        ...globals.node,
      },
    },
    plugins: {
      '@typescript-eslint': tseslint.plugin
    },
    rules: {
      quotes: ['error', 'single', { avoidEscape: true, allowTemplateLiterals: true }],
      semi: ['error', 'always'],
      indent: ['error', 4, { SwitchCase: 1 }],
      'eol-last': ['error', 'always'],
      'no-trailing-spaces': 'error',
      'space-before-function-paren': ['error', 'never'],

      // Code Quality
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-unused-vars': 'off',
      'no-redeclare': 'error',
      'no-duplicate-imports': 'error',
      'no-var': 'error',
      'prefer-const': 'error',
      'prefer-template': 'error',
      'consistent-return': 'error',
      'no-return-await': 'error',

      // Security
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-prototype-builtins': 'error',
      'no-buffer-constructor': 'error',

      // Modern JS
      'prefer-arrow-callback': 'error',
      'prefer-rest-params': 'error',
      'prefer-spread': 'error',
      'prefer-destructuring': ['error', { object: true, array: false }],
      'object-shorthand': ['error', 'always'],

      // Node.js Specific
      'callback-return': 'error',
      'global-require': 'error',
      'no-path-concat': 'error',
      'no-sync': 'warn',
    },
  },
  pluginJs.configs.recommended,
];
