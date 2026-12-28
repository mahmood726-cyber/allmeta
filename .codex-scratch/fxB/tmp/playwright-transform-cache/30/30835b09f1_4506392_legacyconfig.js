import { defineConfig } from '../../hub/shared/tests/node_modules/@playwright/test/index.mjs';
export default defineConfig({
  testDir: '.',
  testMatch: 'existing-*.spec.mjs',
  grep: /Pairwiseai\/pairwise-pro-v2_2_evalue/,
  timeout: 120000,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: './legacy-results',
  use: {
    baseURL: process.env.ALM_BASE_URL,
    serviceWorkers: 'block',
    launchOptions: {
      args: ['--disable-background-networking', '--disable-component-update', '--no-first-run']
    }
  },
  projects: [{
    name: 'chromium',
    use: {
      browserName: 'chromium',
      viewport: {
        width: 1280,
        height: 900
      }
    }
  }]
});
//# sourceMappingURL=data:application/json;charset=utf-8;base64,eyJ2ZXJzaW9uIjozLCJuYW1lcyI6WyJkZWZpbmVDb25maWciLCJ0ZXN0RGlyIiwidGVzdE1hdGNoIiwiZ3JlcCIsInRpbWVvdXQiLCJ3b3JrZXJzIiwicmV0cmllcyIsInJlcG9ydGVyIiwib3V0cHV0RGlyIiwidXNlIiwiYmFzZVVSTCIsInByb2Nlc3MiLCJlbnYiLCJBTE1fQkFTRV9VUkwiLCJzZXJ2aWNlV29ya2VycyIsImxhdW5jaE9wdGlvbnMiLCJhcmdzIiwicHJvamVjdHMiLCJuYW1lIiwiYnJvd3Nlck5hbWUiLCJ2aWV3cG9ydCIsIndpZHRoIiwiaGVpZ2h0Il0sInNvdXJjZXMiOlsibGVnYWN5LmNvbmZpZy5tanMiXSwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgZGVmaW5lQ29uZmlnIH0gZnJvbSAnLi4vLi4vaHViL3NoYXJlZC90ZXN0cy9ub2RlX21vZHVsZXMvQHBsYXl3cmlnaHQvdGVzdC9pbmRleC5tanMnO1xuZXhwb3J0IGRlZmF1bHQgZGVmaW5lQ29uZmlnKHtcbiAgdGVzdERpcjogJy4nLCB0ZXN0TWF0Y2g6ICdleGlzdGluZy0qLnNwZWMubWpzJyxcbiAgZ3JlcDogL1BhaXJ3aXNlYWlcXC9wYWlyd2lzZS1wcm8tdjJfMl9ldmFsdWUvLFxuICB0aW1lb3V0OiAxMjAwMDAsIHdvcmtlcnM6IDEsIHJldHJpZXM6IDAsIHJlcG9ydGVyOiBbWydsaXN0J11dLFxuICBvdXRwdXREaXI6ICcuL2xlZ2FjeS1yZXN1bHRzJyxcbiAgdXNlOiB7YmFzZVVSTDpwcm9jZXNzLmVudi5BTE1fQkFTRV9VUkwsIHNlcnZpY2VXb3JrZXJzOidibG9jaycsXG4gICAgbGF1bmNoT3B0aW9uczp7YXJnczpbJy0tZGlzYWJsZS1iYWNrZ3JvdW5kLW5ldHdvcmtpbmcnLCctLWRpc2FibGUtY29tcG9uZW50LXVwZGF0ZScsJy0tbm8tZmlyc3QtcnVuJ119fSxcbiAgcHJvamVjdHM6IFt7bmFtZTonY2hyb21pdW0nLHVzZTp7YnJvd3Nlck5hbWU6J2Nocm9taXVtJyx2aWV3cG9ydDp7d2lkdGg6MTI4MCxoZWlnaHQ6OTAwfX19XSxcbn0pO1xuIl0sIm1hcHBpbmdzIjoiQUFBQSxTQUFTQSxZQUFZLFFBQVEsZ0VBQWdFO0FBQzdGLGVBQWVBLFlBQVksQ0FBQztFQUMxQkMsT0FBTyxFQUFFLEdBQUc7RUFBRUMsU0FBUyxFQUFFLHFCQUFxQjtFQUM5Q0MsSUFBSSxFQUFFLHNDQUFzQztFQUM1Q0MsT0FBTyxFQUFFLE1BQU07RUFBRUMsT0FBTyxFQUFFLENBQUM7RUFBRUMsT0FBTyxFQUFFLENBQUM7RUFBRUMsUUFBUSxFQUFFLENBQUMsQ0FBQyxNQUFNLENBQUMsQ0FBQztFQUM3REMsU0FBUyxFQUFFLGtCQUFrQjtFQUM3QkMsR0FBRyxFQUFFO0lBQUNDLE9BQU8sRUFBQ0MsT0FBTyxDQUFDQyxHQUFHLENBQUNDLFlBQVk7SUFBRUMsY0FBYyxFQUFDLE9BQU87SUFDNURDLGFBQWEsRUFBQztNQUFDQyxJQUFJLEVBQUMsQ0FBQyxpQ0FBaUMsRUFBQyw0QkFBNEIsRUFBQyxnQkFBZ0I7SUFBQztFQUFDLENBQUM7RUFDekdDLFFBQVEsRUFBRSxDQUFDO0lBQUNDLElBQUksRUFBQyxVQUFVO0lBQUNULEdBQUcsRUFBQztNQUFDVSxXQUFXLEVBQUMsVUFBVTtNQUFDQyxRQUFRLEVBQUM7UUFBQ0MsS0FBSyxFQUFDLElBQUk7UUFBQ0MsTUFBTSxFQUFDO01BQUc7SUFBQztFQUFDLENBQUM7QUFDNUYsQ0FBQyxDQUFDIiwiaWdub3JlTGlzdCI6W119