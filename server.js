const path = require('path');
const { Store } = require('./lib/db');
const { createApp } = require('./lib/app');

const PORT = Number(process.env.PORT) || 4317;
const FILE = process.env.JAFFACAKE_DB || path.join(__dirname, 'jaffacake.db');

async function main() {
  const store = await Store.open(FILE);
  const server = createApp(store).listen(PORT, '127.0.0.1', (err) => {
    if (err) {
      console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Try: PORT=4400 npm start` : err);
      process.exit(1);
    }
    console.log(`JaffaCake is running at http://127.0.0.1:${PORT}`);
  });
  process.once('SIGINT', () => server.close(() => store.close().then(() => process.exit(0))));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
