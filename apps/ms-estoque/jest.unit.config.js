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
      statements: 75,
      branches: 65,
      functions: 75,
      lines: 75,
    },
  },
  testEnvironment: 'node',
  moduleNameMapper: {
    '^@trackland/contracts$': '<rootDir>/../../../packages/contracts/src/index.ts',
    '^@trackland/shared$': '<rootDir>/../../../packages/shared/src/index.ts',
  },
};
