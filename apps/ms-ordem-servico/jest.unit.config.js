module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': ['ts-jest', { tsconfig: 'tsconfig.json' }],
  },
  collectCoverage: true,
  collectCoverageFrom: [
    '**/*.ts',
    '!**/main.ts',
    '!**/*.module.ts',
    '!**/database/migrations/**',
  ],
  coverageDirectory: '../coverage/unit',
  coverageThreshold: {
    global: {
      statements: 80,
      branches: 75,
      functions: 80,
      lines: 80,
    },
  },
  testEnvironment: 'node',
  moduleNameMapper: {
    '^@trackland/contracts$': '<rootDir>/../../../packages/contracts/src/index.ts',
    '^@trackland/shared$': '<rootDir>/../../../packages/shared/src/index.ts',
  },
};
