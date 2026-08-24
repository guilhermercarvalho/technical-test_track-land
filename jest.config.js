/** Jest raiz: projetos por app + lib compartilhada (Spec 4 §4.10) */
module.exports = {
  projects: [
    '<rootDir>/apps/ms-ordem-servico/jest.config.js',
    '<rootDir>/apps/ms-estoque/jest.config.js',
    {
      displayName: 'shared',
      rootDir: '<rootDir>/libs/shared/src',
      testRegex: '.*\\.spec\\.ts$',
      moduleFileExtensions: ['js', 'json', 'ts'],
      testEnvironment: 'node',
      transform: {
        '^.+\\.(t|j)s$': ['ts-jest', { tsconfig: '<rootDir>/../tsconfig.json' }],
      },
    },
  ],
};
