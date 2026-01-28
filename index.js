/* ======================================================
   ENV / IMPORTS
====================================================== */
require('dotenv').config();

const express = require('express');
const fs = require('fs');
const axios = require('axios');
const { google } = require('googleapis');

const { analyzeSegment } = require('./agent/expenseAgent');
const { updateScore } = require('./ml/scoreLearner');

/* ======================================================
   APP
====================================================== */
const app = express();
app.use(express.json());

/* ======================================================
   ESTADO EN MEMORIA
====================================================== */
const pendingByUser = new Map();

/* ======================================================
   SERVICE ACCOUNT
====================================================== */
let sa;
try {
  sa = JSON.parse(fs.readFileSync('service-account.json', 'utf8'));
  console.log('DEBUG SA type:', sa.type);
  console.log('DEBUG SA private_key len:', sa.private_key?.length);
} catch (e) {
  console.error('ERROR leyendo service-account.json:', e);
  process.exit(1);
}

/* ======================================================
   GOOGLE SHEETS CLIENT
====================================================== */
const sheetsClientPromise = (async () => {
  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: sa.client_email,
      private_key: sa.private_key,
    },
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });

  const client = await auth.getClient();
  return google.sheets({ version: 'v4', auth: client });
})();

const SPREADSHEET_ID = process.env.GOOGLE_SHEETS_ID;
const RANGE = "'Hoja 1'!A:G";

/* ======================================================
   HELPERS
====================================================== */
function decisionPolicy(best) {
  if (best.score >= 0.8) return 'AUTO';
  if (best.score >= 0.55) return 'CONFIRM';
  return 'CLARIFY';
}

function normalizeYesNo(text) {
  const t = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z\s]/g, '') // 🔥 elimina emojis y símbolos
    .trim();

  if (t.startsWith('si') || t === 's' || t.startsWith('yes')) return 'YES';
  if (t.startsWith('no') || t === 'n') return 'NO';
  return 'UNKNOWN';
}



/* ======================================================
   WHATSAPP API
====================================================== */
async function sendWhatsAppMessage(to, text) {
  const url = `https://graph.facebook.com/v17.0/${process.env.PHONE_NUMBER_ID}/messages`;

  try {
    const r = await axios.post(
      url,
      { messaging_product: 'whatsapp', to, text: { body: text } },
      {
        headers: {
          Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      }
    );

    console.log('📨 WhatsApp API OK:', r.status);
    return r.data;
  } catch (e) {
    console.error('📨 WhatsApp API FAIL status:', e?.response?.status);
    console.error('📨 WhatsApp API FAIL data:', e?.response?.data);
    throw e;
  }
}


/* ======================================================
   PERSISTENCIA
====================================================== */
async function saveExpense({ parsed, from }) {
  const now = new Date().toISOString();

  const row = [[
    now,
    parsed.fecha,
    parsed.monto,
    parsed.categoria,
    parsed.tipo,
    parsed.mensaje_original,
    from,
  ]];

  const sheets = await sheetsClientPromise;

  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: RANGE,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: row },
  });
}

function learnConfirmed(parsed) {
  if (parsed.trigger) {
    updateScore(parsed.trigger, parsed.categoria, parsed.tipo, true);
  }
}

/* ======================================================
   WEBHOOK VERIFY (META)
====================================================== */
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return res.send(challenge);
  }

  res.sendStatus(403);
});

/* ======================================================
   WEBHOOK MENSAJES
====================================================== */
app.post('/webhook', async (req, res) => {
  try {
    console.log('================= WEBHOOK =================');

    const value = req.body?.entry?.[0]?.changes?.[0]?.value;
    const message = value?.messages?.[0];

    if (!message || message.type !== 'text') {
      console.log('⛔ No text message');
      return res.sendStatus(200);
    }

    // WhatsApp recomienda responder al wa_id (contacts[0].wa_id) cuando existe
    const waId = value?.contacts?.[0]?.wa_id; // puede venir undefined en tus curls
    const from = message.from;                // id que viene en messages[].from
    const to = waId || from;                  // ✅ destinario real para responder
    const text = message.text.body;

    console.log('📩 FROM:', from);
    console.log('📩 WA_ID:', waId);
    console.log('📩 TO USED:', to);
    console.log('📩 TEXT RAW:', JSON.stringify(text));
    console.log('📌 PENDING KEYS:', [...pendingByUser.keys()]);

    // Usamos una key estable: preferir waId (si existe) y fallback a from
    const userKey = to;

    /* =================================================
       1️⃣ RESPUESTA A CONFIRMACIÓN (PRIORIDAD MÁXIMA)
    ================================================= */
    if (pendingByUser.has(userKey)) {
      const pending = pendingByUser.get(userKey);
      const yn = normalizeYesNo(text);

      console.log('🧠 normalizeYesNo:', yn);

      if (yn === 'YES') {
        await saveExpense({ parsed: pending, from: userKey });
        learnConfirmed(pending);
        pendingByUser.delete(userKey);

        await sendWhatsAppMessage(
          to,
          `Listo. Registré $${pending.monto} en ${pending.categoria}.`
        );
        return res.sendStatus(200);
      }

      if (yn === 'NO') {
        pendingByUser.delete(userKey);
        await sendWhatsAppMessage(
          to,
          'Ok, no lo registro. Podés escribirlo de nuevo.'
        );
        return res.sendStatus(200);
      }

      await sendWhatsAppMessage(to, 'Respondé: sí / no');
      return res.sendStatus(200);
    }

    /* =================================================
       2️⃣ MENSAJE NUEVO
    ================================================= */
    const decisions = await analyzeSegment(text);

    if (!decisions.length) {
      await sendWhatsAppMessage(
        to,
        'No entendí bien. ¿Podés indicar monto y categoría?'
      );
      return res.sendStatus(200);
    }

    const best = decisions[0];
    const policy = decisionPolicy(best);

    console.log('🤖 Mejor hipótesis:', best, policy);

    if (policy === 'AUTO') {
      await saveExpense({ parsed: best, from: userKey });
      learnConfirmed(best);

      await sendWhatsAppMessage(
        to,
        `Gasto de $${best.monto} en ${best.categoria} registrado.`
      );
      return res.sendStatus(200);
    }

    if (policy === 'CONFIRM') {
      pendingByUser.set(userKey, best);

      const msg = `¿Confirmás este gasto?\n$${best.monto} en ${best.categoria}\nRespondé: sí / no`;
      console.log('📤 Enviando confirmación a TO:', to);
      console.log('📤 Guardando pending con KEY:', userKey);
      console.log('📤 Texto confirmación:', JSON.stringify(msg));

      await sendWhatsAppMessage(to, msg);
      console.log('✅ Confirmación enviada OK');

      return res.sendStatus(200);
    }

    await sendWhatsAppMessage(
      to,
      'No entendí bien. ¿Podés indicar monto y categoría?'
    );
    return res.sendStatus(200);

  } catch (err) {
    console.error('❌ Error webhook:', err?.response?.status, err?.response?.data || err);
    res.sendStatus(500);
  }
});



/* ======================================================
   SERVER
====================================================== */
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log('Servidor activo en puerto', PORT);
});



