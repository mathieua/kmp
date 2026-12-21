// Screenshots every themed screen headlessly and compares it with the mockups
// in specs/kmp-themes/design, both themes at once. Needs a build (dist/).
// Usage: node scripts/emulator-compare.js [clock,nowplaying,sleep]
const { spawn } = require('child_process')
const path = require('path')
const electron = require('electron')

const root = path.resolve(__dirname, '..')
const run = theme => new Promise(resolve => {
  const proc = spawn(electron, ['.', '-ApplePersistenceIgnoreState', 'YES'], {   // no macOS "reopen windows?" prompt
    cwd: root,
    env: {
      ...process.env, NODE_ENV: 'production', KMP_HARDWARE: 'mock',
      KMP_EMULATOR_COMPARE: 'out/emulator', KMP_EMULATOR_THEME: theme, KMP_EMULATOR_SCREENS: process.argv[2] ?? '',
    },
    stdio: ['ignore', 'inherit', 'inherit'],
  })
  const timeout = setTimeout(() => { console.error(`[compare] ${theme}: timed out`); proc.kill() }, 60_000)
  proc.on('exit', (code, signal) => {
    clearTimeout(timeout)
    if (signal) console.error(`[compare] ${theme}: stopped by ${signal}`)
    resolve(code === 0)
  })
})

Promise.all(['stade', 'eclair'].map(run)).then(results => process.exit(results.every(Boolean) ? 0 : 1))
