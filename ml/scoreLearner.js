// scoreLearner.js
const fs = require('fs');
const path = require('path');
const PATH = path.join(__dirname, 'scoreModel.json');

function loadModel() {
  if (!fs.existsSync(PATH)) fs.writeFileSync(PATH, JSON.stringify({}, null, 2));
  return JSON.parse(fs.readFileSync(PATH, 'utf8'));
}
function saveModel(model) {
  fs.writeFileSync(PATH, JSON.stringify(model, null, 2));
}

function laplace(ok, fail, alpha = 1) {
  return (ok + alpha) / (ok + fail + 2 * alpha);
}

// Ahora acepta coTriggers (array)
function getLearnedScore({ trigger, coTriggers = [], categoria, tipo }) {
  const model = loadModel();

  const keys = [];

  // 1) Co-ocurrencias (pares ordenados canónicos)
  for (const t2 of coTriggers) {
    const pair = [trigger, t2].sort().join('+');
    keys.push(`${pair}|${categoria}|${tipo}`);
  }

  // 2) Feature compuesta
  keys.push(`${trigger}|${categoria}|${tipo}`);

  // 3) Fallback
  keys.push(`${trigger}|${categoria}`);

  for (const key of keys) {
    if (model[key]) {
      const { ok, fail } = model[key];
      return laplace(ok, fail);
    }
  }
  return null;
}

// Entrenamiento para co-ocurrencias o simples
function updateScore(trigger, categoria, tipo, correcto) {
  const model = loadModel();
  const key = `${trigger}|${categoria}|${tipo}`;

  const lambda = 0.98; // factor de olvido

  if (!model[key]) {
    model[key] = { ok: 0, fail: 0 };
  } else {
    // Decaimiento temporal
    model[key].ok *= lambda;
    model[key].fail *= lambda;
  }

  if (correcto) model[key].ok += 1;
  else model[key].fail += 1;

  saveModel(model);
  console.log('✅ ML update (decay):', key, model[key]);
}


module.exports = { getLearnedScore, updateScore };
