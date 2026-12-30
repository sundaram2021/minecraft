const { chromium } = require('playwright');
const suites = {
  browser: require('./browser.cjs'),
  harvest: require('./harvest.cjs'),
  stress: require('./stress.cjs'),
  traverse: require('./traverse.cjs'),
  native: (page) => require('./browser.cjs')(page, true),
};
async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    headless: process.env.HEADED !== '1',
    args: [
      '--enable-unsafe-swiftshader',
      ...(process.argv.includes('native') ? ['--enable-experimental-web-platform-features'] : []),
    ],
  });
  try {
    for (const name of process.argv.slice(2)) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      page.setDefaultTimeout(90000);
      await page.goto(process.env.URL || 'http://localhost:4173');
      await suites[name](page);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
