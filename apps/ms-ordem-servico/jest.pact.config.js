module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'test',
  testRegex: '.*\\.pact\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': ['ts-jest', { tsconfig: 'tsconfig.test.json' }],
  },
  testEnvironment: 'node',
  testTimeout: 60000,
  moduleNameMapper: {
    '^@trackland/contracts$': '<rootDir>/../../../packages/contracts/src/index.ts',
    '^@trackland/shared$': '<rootDir>/../../../packages/shared/src/index.ts',
  },
};
