const readline = require('readline');
const { backtrackingAgent } = require('./agent/expenseAgent');
const { updateScore } = require('./ml/scoreLearner');
const { logDecision } = require('./logger/decisionLogger');
const CONFIDENCE_THRESHOLD = 0.85;
const CHANNEL = 'cli';



const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function ask(q) {
  return new Promise(resolve => rl.question(q, resolve));
}

async function main() {
  console.log('=== Simulador de agente contable ===');
  console.log('Escribí un mensaje o "exit"\n');

  while (true) {
    const text = await ask('> ');
    if (text === 'exit') break;

        const hypotheses = backtrackingAgent(text);


    if (!hypotheses.length) {
      console.log('Sistema: no se detectó operación\n');
      continue;
    }
        const CONFIDENCE_THRESHOLD = 0.85;

        const best = hypotheses[0];

        console.log(
        `Sistema: ${best.tipo} / ${best.categoria} (score: ${best.score.toFixed(2)})`
        );

        // 🟢 AUTO-GUARDADO
        if (best.score >= CONFIDENCE_THRESHOLD) {
          updateScore(best.trigger, best.categoria, best.tipo, true);

          logDecision({
            canal: 'cli',
            mensaje_original: text,
            decision: 'auto',
            tipo: best.tipo,
            categoria: best.categoria,
            score: best.score,
            threshold: CONFIDENCE_THRESHOLD,
            resultado_entrenamiento: 'ok',
            alternativas: hypotheses.slice(1, 4)
              .map(h => ({ categoria: h.categoria, score: h.score }))
          });

          console.log('✔ Guardado automáticamente (alta confianza)\n');
          continue;
        }

        const ok = await ask('¿Es correcto? (s/n) ');

        // 🟡 PEDIR CONFIRMACIÓN
        if (ok.toLowerCase() === 's') {
        updateScore(best.trigger, best.categoria, best.tipo, true);

        logDecision({
            canal: CHANNEL,
            mensaje_original: text,
            decision: 'confirm',
            tipo: best.tipo,
            categoria: best.categoria,
            score: best.score,
            threshold: CONFIDENCE_THRESHOLD,
            resultado_entrenamiento: 'ok',
            alternativas: hypotheses.slice(1, 4)
            .map(h => ({ categoria: h.categoria, score: h.score }))
        });

        console.log('✔ Entrenado (confirmación positiva)\n');
        continue;
        }


        // 🔴 CORRECCIÓN
        updateScore(best.trigger, best.categoria, best.tipo, false);

        const cat = await ask('¿Cuál era la correcta? ');
        updateScore(best.trigger, cat, best.tipo, true);

        logDecision({
        canal: CHANNEL,
        mensaje_original: text,
        decision: 'correction',
        tipo: best.tipo,
        categoria: cat,
        score: best.score,
        threshold: CONFIDENCE_THRESHOLD,
        resultado_entrenamiento: 'fail->ok',
        alternativas: hypotheses.slice(0, 4)
            .map(h => ({ categoria: h.categoria, score: h.score }))
        });

        console.log('✔ Entrenado (corrección aplicada)\n');
  }

  rl.close();
  process.exit(0);
}

main();
