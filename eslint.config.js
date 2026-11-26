import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: ['reference/**', 'node_modules/**', 'out/**', 'dist/**', 'release/**', 'resources/**']
  },
  ...tseslint.configs.recommended,
  {
    files: ['src/sim/**/*.ts'],
    ignores: ['src/sim/**/__tests__/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'electron',
              message: 'src/sim platformdan bağımsız kalmalı; Electron import edilemez.'
            }
          ],
          patterns: ['electron/*']
        }
      ],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'src/sim DOM kullanamaz.' },
        { name: 'document', message: 'src/sim DOM kullanamaz.' }
      ]
    }
  }
)
