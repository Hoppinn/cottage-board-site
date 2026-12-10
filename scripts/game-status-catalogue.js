// Emit the catalogue update for the game status migration or a later catalogue release.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const catalogueFile = path.join(__dirname, '../game-system/game-data/library/3-output/cottage-games-data-output.js');
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(catalogueFile, 'utf8'), context, { filename: catalogueFile });
const entries = Object.entries(context.window.gameData).map(([slug, game]) => ({
  slug,
  bgg_id: game.bgg?.id ? String(game.bgg.id) : null,
  names: [...new Set([game.title?.display, game.title?.owned, game.title?.bgg].filter(Boolean))],
}));

process.stdout.write(`select public.sync_game_status_catalogue($catalogue$[\n${entries.map(entry => JSON.stringify(entry)).join(',\n')}\n]$catalogue$::jsonb);\n`);
