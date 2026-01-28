const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { updateScore } = require('./scoreLearner');

const LOG_PATH = path.join(__dirname, '../logs/decisions.log.jsonl');

// Opciones
const DRY_RUN = false;     // true = no escribe modelo
const ONLY_AUTO = false;  // true = solo decisiones auto
const SINCE_DAYS = null;  // ej: 30 para últimos 30 días

function withinWindow(ts) {
  if (!SINCE_DAYS) return true;
  const since = Date.now() - SINCE_DAYS * 24 * 60 * 60 * 1000;
  return new Date(ts).getTime() >= since;
}

async function run() {
  if (!fs.existsSync(LOG_PATH)) {
    console.error('No existe decisions.log.jsonl');
    process.exit(1);
  }

  const rl = readline.createInterface({
    input: fs.createReadStream(LOG_PATH),
    crlfDelay: Infinity,
  });

  let total = 0, trained = 0, skipped = 0;

  for await (const line of rl) {
    if (!line.trim()) continue;

    const e = JSON.parse(line);
    total++;

    if (!withinWindow(e.timestamp)) { skipped++; continue; }
    if (ONLY_AUTO && e.decision !== 'auto') { skipped++; continue; }

    // Señal de entrenamiento
    const ok =
      e.decision === 'auto' ||
      e.decision === 'confirm' ||
      e.resultado_entrenamiento === 'ok' ||
      e.resultado_entrenamiento === 'fail->ok';

    if (DRY_RUN) {
      trained++;
      continue;
    }

    updateScore(
      e.mensaje_original, // trigger (o usar e.trigger si lo logueás)
      e.categoria,
      e.tipo,
      ok
    );

    trained++;
  }

  console.log({
    total_logs: total,
    entrenados: trained,
    omitidos: skipped,
    dry_run: DRY_RUN,
    only_auto: ONLY_AUTO,
    since_days: SINCE_DAYS,
  });
}

run();
