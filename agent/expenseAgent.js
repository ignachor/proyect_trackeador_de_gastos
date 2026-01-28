const { getLearnedScore } = require('../ml/scoreLearner');

const verbosIngreso = ['ingres', 'cobr', 'gan', 'deposit'];
const verbosGasto = ['gast', 'pagu', 'compr', 'abon', 'deb'];

const categorias = [
  { keys: ['super', 'supermercado'], value: 'supermercado', peso: 0.9 },
  { keys: ['luz', 'gas', 'agua'], value: 'servicios', peso: 0.9 },
  { keys: ['alquiler'], value: 'vivienda', peso: 1.0 },
  { keys: ['cafe', 'pizza', 'hamburguesa'], value: 'comida', peso: 0.9 },
  { keys: ['uber', 'taxi'], value: 'transporte', peso: 0.9 },
  { keys: ['laburo', 'sueldo'], value: 'salario', peso: 1.0 },
  { keys: ['freelance'], value: 'freelance', peso: 0.9 },
  { keys: ['tarjeta'], value: 'deuda', peso: 1.0 },
];

const limpiar = (t) =>
  t.toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 .]/g, '')
    .trim();

const detectarMonto = (text) => {
  const limpio = text
    .replace(/[,]/g, '.')
    .replace(/[^0-9.\s]/g, ' ');

  const numeros = limpio.match(/\d+(\.\d+)?/g);
  if (!numeros) return null;

  return Math.max(...numeros.map(Number));
};

const detectarTipos = (text) => {
  const tipos = [];
  for (const v of verbosIngreso) if (text.includes(v)) tipos.push('ingreso');
  for (const v of verbosGasto) if (text.includes(v)) tipos.push('gasto');

  if (tipos.length === 0) tipos.push('gasto');
  return tipos;
};

const detectarCategorias = (text) => {
  const encontradas = [];
  for (const cat of categorias) {
    for (const k of cat.keys) {
      if (text.includes(k)) {
        encontradas.push({
          categoria: cat.value,
          peso: cat.peso,
          trigger: k   // palabra causal para ML
        });
      }
    }
  }

  if (encontradas.length === 0) {
    encontradas.push({
      categoria: 'sin_categoria',
      peso: 0.2,
      trigger: 'default'
    });
  }

  return encontradas;
};

const backtrackingAgent = (rawText) => {
  const text = limpiar(rawText);

  if (text.includes('no ') || text.includes('nada')) return [];

  const monto = detectarMonto(text);
  const tipos = detectarTipos(text);
  const categorias = detectarCategorias(text);

  const resultados = [];

  const triggersEnTexto = extraerTriggers(text);

  for (const tipo of tipos) {
    for (const cat of categorias) {
      const coTriggers = triggersEnTexto.filter(t => t !== cat.trigger);

      const learnedScore = getLearnedScore({
        trigger: cat.trigger,
        coTriggers,
        categoria: cat.categoria,
        tipo
      });

      resultados.push({
        tipo,
        monto,
        categoria: cat.categoria,
        score: learnedScore ?? cat.peso,
        fecha: new Date().toISOString().split('T')[0],
        mensaje_original: rawText,
        trigger: cat.trigger,
        coTriggers
    });
  }
}

  return resultados.sort((a, b) => b.score - a.score);
};

// al detectar categorías, ya tenés cat.trigger
// agregamos un recolector global de triggers del texto

const extraerTriggers = (text) => {
  const found = new Set();
  for (const cat of categorias) {
    for (const k of cat.keys) {
      if (text.includes(k)) found.add(k);
    }
  }
  return Array.from(found);
};

function analyzeSegment(segment) {
  return backtrackingAgent(segment);
}

module.exports = { backtrackingAgent, analyzeSegment };

