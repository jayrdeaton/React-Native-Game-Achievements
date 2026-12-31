// Two entries: the engine (src/index.ts) and Game Center (src/game-center/index.ts), which is the only part with native code
// behind it. See package.json's "exports".
module.exports = require('@infinitetoken/tsconfig/tsup/lib')(['src/index.ts', 'src/game-center/index.ts'])
