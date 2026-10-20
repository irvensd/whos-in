/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/src/**/*.test.ts'],
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: {
          esModuleInterop: true,
          strict: true,
          types: ['jest', 'node'],
          module: 'commonjs',
          target: 'es2022',
          moduleResolution: 'node',
        },
      },
    ],
  },
};
