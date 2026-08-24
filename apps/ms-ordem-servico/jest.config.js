/** Jest: ms-ordem-servico (movido do package.json p/ herança no monorepo) */
module.exports = {
  "displayName": "os",
  "maxWorkers": 1,
  "testTimeout": 30000,
  "moduleFileExtensions": [
    "js",
    "json",
    "ts"
  ],
  "rootDir": "src",
  "testRegex": ".*\\.spec\\.ts$",
  "transform": {
    "^.+\\.(t|j)s$": [
      "ts-jest",
      {
        "tsconfig": "<rootDir>/../tsconfig.test.json"
      }
    ]
  },
  "collectCoverageFrom": [
    "**/*.(t|j)s"
  ],
  "coverageDirectory": "../coverage",
  "testEnvironment": "node",
  "moduleNameMapper": {
    "^src/(.*)$": "<rootDir>/$1",
    "^@shared/(.*)$": "<rootDir>/infrastructure/$1",
    "^@domain/(.*)$": "<rootDir>/modules/ordem-servico/domain/$1",
    "^@application/(.*)$": "<rootDir>/modules/ordem-servico/application/$1",
    "^@infrastructure/(.*)$": "<rootDir>/modules/ordem-servico/infrastructure/$1",
    "^@trackland/shared$": "<rootDir>/../../../libs/shared/src/index.ts",
    "^@trackland/shared/(.*)$": "<rootDir>/../../../libs/shared/src/$1"
  }
};
