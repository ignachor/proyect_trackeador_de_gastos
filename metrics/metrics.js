const fs = require('fs');
const path = require('path');
const readline = require('readline');

const LOG_PATH = path.join(__dirname, '../logs/decisions.log.jsonl');

async function run() {
  if (!fs.existsSync(LOG_PATH)) {
    console.error('No existe decisions.log.jsonl');
    process.exit(1);
  }

  const rl = readline.createInterface({
    input: fs.createReadStream(LOG_PATH),
    crlfDelay: Infinity,
  });

  let total = 0;
  let auto = 0;
  let confirm = 0;
  let correction = 0;

  const byCategory = {};
  const scoreBuckets = { low: 0, mid: 0, high: 0 };

  for await (const line of rl) {
    if (!line.trim()) continue;
    const e = JSON.parse(line);
    if (!e.decision) continue;

    total++;

    if (e.decision === 'auto') auto++;
    if (e.decision === 'confirm') confirm++;
    if (e.decision === 'correction') correction++;

    if (e.categoria) {
      byCategory[e.categoria] = byCategory[e.categoria] || { auto: 0, confirm: 0, correction: 0 };
      byCategory[e.categoria][e.decision]++;
    }

    if (typeof e.score === 'number') {
      if (e.score < 0.6) scoreBuckets.low++;
      else if (e.score < 0.85) scoreBuckets.mid++;
      else scoreBuckets.high++;
    }
  }

  const coverage = total ? auto / total : 0;
  const askRate = total ? (confirm + correction) / total : 0;
  const precisionProxy = (confirm + correction) ? confirm / (confirm + correction) : 0;

  console.log('=== MÉTRICAS ===');
  console.log({
    total_decisiones: total,
    coverage_auto: Number(coverage.toFixed(3)),
    ask_rate: Number(askRate.toFixed(3)),
    correction_rate: total ? Number((correction / total).toFixed(3)) : 0,
    precision_proxy: Number(precisionProxy.toFixed(3)),
    score_buckets: scoreBuckets,
  });

  console.log('\n=== POR CATEGORÍA ===');
  Object.entries(byCategory)
    .sort((a, b) => (b[1].correction || 0) - (a[1].correction || 0))
    .forEach(([cat, v]) => console.log(cat, v));
}

run();
