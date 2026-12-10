import { createApp, lakebase, server } from '@databricks/appkit';
import { setupTrueOpenRoutes } from './routes/trueopen-routes';

createApp({
  plugins: [
    lakebase(),
    server(),
  ],
  async onPluginsReady(appkit) {
    await setupTrueOpenRoutes(appkit);
  },
}).catch(console.error);
