/* eslint-disable */
export default {
  displayName: 'ott-transcribe',
  preset: '../../../jest.preset.cjs',
  testEnvironment: 'node',
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
  },
  // @spotify/basic-pitch ships ESM and CJS builds; Jest runs CommonJS.
  moduleNameMapper: {
    '^@spotify/basic-pitch/esm/(.*)\\.js$': '<rootDir>/../../../node_modules/@spotify/basic-pitch/cjs/$1.js',
  },
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../../coverage/libs/ts/transcribe',
};
