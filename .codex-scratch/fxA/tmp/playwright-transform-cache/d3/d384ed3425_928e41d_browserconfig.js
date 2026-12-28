import { defineConfig } from '../../hub/shared/tests/node_modules/@playwright/test/index.mjs';
export default defineConfig({
  testDir: '../../hub/shared/tests',
  testMatch: '*.spec.mjs',
  timeout: 90000,
  workers: 2,
  outputDir: './browser-results',
  reporter: 'list',
  use: {
    baseURL: process.env.ALM_BASE_URL,
    serviceWorkers: 'block',
    viewport: {
      width: 1280,
      height: 900
    },
    launchOptions: {
      args: ['--disable-background-networking', '--disable-component-update'],
      proxy: {
        server: 'http://127.0.0.1:9',
        bypass: '127.0.0.1,localhost'
      }
    }
  }
});
//# sourceMappingURL=data:application/json;charset=utf-8;base64,eyJ2ZXJzaW9uIjozLCJuYW1lcyI6WyJkZWZpbmVDb25maWciLCJ0ZXN0RGlyIiwidGVzdE1hdGNoIiwidGltZW91dCIsIndvcmtlcnMiLCJvdXRwdXREaXIiLCJyZXBvcnRlciIsInVzZSIsImJhc2VVUkwiLCJwcm9jZXNzIiwiZW52IiwiQUxNX0JBU0VfVVJMIiwic2VydmljZVdvcmtlcnMiLCJ2aWV3cG9ydCIsIndpZHRoIiwiaGVpZ2h0IiwibGF1bmNoT3B0aW9ucyIsImFyZ3MiLCJwcm94eSIsInNlcnZlciIsImJ5cGFzcyJdLCJzb3VyY2VzIjpbImJyb3dzZXIuY29uZmlnLm1qcyJdLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQge2RlZmluZUNvbmZpZ30gZnJvbSAnLi4vLi4vaHViL3NoYXJlZC90ZXN0cy9ub2RlX21vZHVsZXMvQHBsYXl3cmlnaHQvdGVzdC9pbmRleC5tanMnO1xuZXhwb3J0IGRlZmF1bHQgZGVmaW5lQ29uZmlnKHtcbiAgdGVzdERpcjonLi4vLi4vaHViL3NoYXJlZC90ZXN0cycsdGVzdE1hdGNoOicqLnNwZWMubWpzJyx0aW1lb3V0OjkwMDAwLHdvcmtlcnM6MixcbiAgb3V0cHV0RGlyOicuL2Jyb3dzZXItcmVzdWx0cycscmVwb3J0ZXI6J2xpc3QnLFxuICB1c2U6e2Jhc2VVUkw6cHJvY2Vzcy5lbnYuQUxNX0JBU0VfVVJMLHNlcnZpY2VXb3JrZXJzOidibG9jaycsdmlld3BvcnQ6e3dpZHRoOjEyODAsaGVpZ2h0OjkwMH0sXG4gICAgbGF1bmNoT3B0aW9uczp7YXJnczpbJy0tZGlzYWJsZS1iYWNrZ3JvdW5kLW5ldHdvcmtpbmcnLCctLWRpc2FibGUtY29tcG9uZW50LXVwZGF0ZSddLHByb3h5OntzZXJ2ZXI6J2h0dHA6Ly8xMjcuMC4wLjE6OScsYnlwYXNzOicxMjcuMC4wLjEsbG9jYWxob3N0J319fSxcbn0pO1xuIl0sIm1hcHBpbmdzIjoiQUFBQSxTQUFRQSxZQUFZLFFBQU8sZ0VBQWdFO0FBQzNGLGVBQWVBLFlBQVksQ0FBQztFQUMxQkMsT0FBTyxFQUFDLHdCQUF3QjtFQUFDQyxTQUFTLEVBQUMsWUFBWTtFQUFDQyxPQUFPLEVBQUMsS0FBSztFQUFDQyxPQUFPLEVBQUMsQ0FBQztFQUMvRUMsU0FBUyxFQUFDLG1CQUFtQjtFQUFDQyxRQUFRLEVBQUMsTUFBTTtFQUM3Q0MsR0FBRyxFQUFDO0lBQUNDLE9BQU8sRUFBQ0MsT0FBTyxDQUFDQyxHQUFHLENBQUNDLFlBQVk7SUFBQ0MsY0FBYyxFQUFDLE9BQU87SUFBQ0MsUUFBUSxFQUFDO01BQUNDLEtBQUssRUFBQyxJQUFJO01BQUNDLE1BQU0sRUFBQztJQUFHLENBQUM7SUFDM0ZDLGFBQWEsRUFBQztNQUFDQyxJQUFJLEVBQUMsQ0FBQyxpQ0FBaUMsRUFBQyw0QkFBNEIsQ0FBQztNQUFDQyxLQUFLLEVBQUM7UUFBQ0MsTUFBTSxFQUFDLG9CQUFvQjtRQUFDQyxNQUFNLEVBQUM7TUFBcUI7SUFBQztFQUFDO0FBQzFKLENBQUMsQ0FBQyIsImlnbm9yZUxpc3QiOltdfQ==