/**
 * Recebe os leads do Diagnóstico das 6 Necessidades Humanas e grava numa planilha Google.
 *
 * Como instalar (5 minutos):
 * 1. Crie uma planilha nova no Google Planilhas (ex.: "Leads Diagnóstico Despertar") e cole o ID dela em PLANILHA_ID.
 * 2. Em script.google.com > Novo projeto (ou Extensões > Apps Script na planilha), cole este arquivo inteiro.
 * 3. Salve. Clique em Implantar > Nova implantação > tipo "App da Web".
 *    - Executar como: Eu
 *    - Quem pode acessar: Qualquer pessoa
 * 4. Autorize com a sua conta Google (o login é seu).
 * 5. Copie a URL que termina em /exec e cole no atributo data-sheets-webhook da página
 *    diagnostico-seis-necessidades-humanas.html.
 *
 * Como funciona:
 * - "lead_capture" (pessoa preencheu nome e WhatsApp): cria uma linha.
 * - "quiz_completed" (pessoa terminou as 12 perguntas): completa a mesma linha com o resultado.
 * - A ligação entre os dois eventos é a coluna "ID do lead".
 * - Se AVISAR_POR_EMAIL for true, você recebe um e-mail a cada lead novo.
 * - Aba "Publico_Meta": só quem marcou o consentimento, já no formato da lista de clientes
 *   da Meta (phone com 55 + DDD, fn, country). Para usar: Arquivo > Fazer download > CSV
 *   dessa aba e subir em Meta Ads > Públicos > Público personalizado > Lista de clientes.
 */

const NOME_ABA = 'Leads';
const AVISAR_POR_EMAIL = true;
const ABA_META = 'Publico_Meta';
// ID da planilha "Leads Diagnóstico Despertar" (funciona como script separado ou vinculado)
const PLANILHA_ID = '1xQNWvBTJNx5v3MWbAvYkyw9qRBnLASI6zB-8r9rIFps';

function planilha() {
  return PLANILHA_ID ? SpreadsheetApp.openById(PLANILHA_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

const COLUNAS = [
  'ID do lead', 'Criado em', 'Atualizado em', 'Status', 'Nome', 'WhatsApp', 'Link WhatsApp',
  'Consentimento', 'Perfil', 'Pontuação', 'Necessidade principal', 'Necessidade secundária', 'Insight principal',
  'Origem (utm_source)', 'Mídia (utm_medium)', 'Campanha (utm_campaign)', 'Página'
];

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const lead = data.lead || {};
    const quiz = data.quiz || {};
    const res = quiz.result || {};
    const whatsapp = String(lead.whatsappDigits || lead.whatsapp || '').replace(/\D/g, '').slice(0, 15);
    const nome = String(lead.name || '').trim().slice(0, 80);

    // Validação simples contra envio vazio ou lixo
    if (!nome || whatsapp.length < 10 || !lead.createdAt) {
      return resposta({ ok: false, erro: 'dados incompletos' });
    }

    const id = String(lead.createdAt) + '-' + whatsapp.slice(-4);
    const utm = lerUtm(data.page && data.page.url);
    const agora = new Date();
    const aba = obterAba();
    const linha = acharLinha(aba, id);

    const valores = {
      'ID do lead': id,
      'Atualizado em': agora,
      'Nome': nome,
      'WhatsApp': whatsapp,
      'Link WhatsApp': 'https://wa.me/' + (whatsapp.length <= 11 ? '55' + whatsapp : whatsapp),
      'Consentimento': lead.consent ? 'sim' : 'não',
      'Origem (utm_source)': utm.utm_source || '',
      'Mídia (utm_medium)': utm.utm_medium || '',
      'Campanha (utm_campaign)': utm.utm_campaign || '',
      'Página': String((data.page && data.page.url) || '').split('?')[0]
    };

    if (data.eventType === 'quiz_completed') {
      valores['Status'] = 'Diagnóstico concluído';
      valores['Perfil'] = textoDe(res.profileId);
      valores['Pontuação'] = res.totalScore === undefined ? '' : res.totalScore;
      valores['Necessidade principal'] = textoDe(res.primaryNeed);
      valores['Necessidade secundária'] = textoDe(res.secondaryNeed);
      valores['Insight principal'] = textoDe(res.strongestInsight).slice(0, 500);
    }

    if (linha) {
      COLUNAS.forEach(function (col, i) {
        if (col in valores && valores[col] !== '') aba.getRange(linha, i + 1).setValue(valores[col]);
      });
    } else {
      valores['Criado em'] = agora;
      if (!valores['Status']) valores['Status'] = 'Novo lead';
      aba.appendRow(COLUNAS.map(function (col) { return col in valores ? valores[col] : ''; }));
      if (lead.consent) adicionarPublicoMeta(nome, whatsapp);
      if (AVISAR_POR_EMAIL) avisar(nome, whatsapp, utm);
    }
    return resposta({ ok: true });
  } catch (err) {
    return resposta({ ok: false, erro: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// Permite abrir a URL no navegador para testar se está no ar
function doGet() {
  return resposta({ ok: true, mensagem: 'Webhook de leads ativo' });
}

function obterAba() {
  const ss = planilha();
  let aba = ss.getSheetByName(NOME_ABA);
  if (!aba) {
    aba = ss.insertSheet(NOME_ABA);
    aba.appendRow(COLUNAS);
    aba.setFrozenRows(1);
    aba.getRange(1, 1, 1, COLUNAS.length).setFontWeight('bold');
  }
  return aba;
}

function acharLinha(aba, id) {
  const total = aba.getLastRow();
  if (total < 2) return null;
  const ids = aba.getRange(2, 1, total - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0]) === id) return i + 2;
  }
  return null;
}

function adicionarPublicoMeta(nome, whatsapp) {
  const ss = planilha();
  let aba = ss.getSheetByName(ABA_META);
  if (!aba) {
    aba = ss.insertSheet(ABA_META);
    aba.appendRow(['phone', 'fn', 'country']);
    aba.setFrozenRows(1);
  }
  const phone = whatsapp.length <= 11 ? '55' + whatsapp : whatsapp;
  const total = aba.getLastRow();
  if (total > 1) {
    const phones = aba.getRange(2, 1, total - 1, 1).getValues().map(function (r) { return String(r[0]); });
    if (phones.indexOf(phone) !== -1) return;
  }
  const primeiroNome = nome.split(/\s+/)[0].toLowerCase();
  aba.appendRow([phone, primeiroNome, 'br']);
}

function lerUtm(url) {
  const out = {};
  const q = String(url || '').split('?')[1];
  if (!q) return out;
  q.split('#')[0].split('&').forEach(function (par) {
    const kv = par.split('=');
    if (/^utm_/.test(kv[0])) out[kv[0]] = decodeURIComponent((kv[1] || '').replace(/\+/g, ' ')).slice(0, 60);
  });
  return out;
}

function textoDe(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  return v.label || v.title || v.name || v.id || JSON.stringify(v);
}

function avisar(nome, whatsapp, utm) {
  try {
    const email = Session.getEffectiveUser().getEmail();
    if (!email) return;
    MailApp.sendEmail(email, 'Novo lead no Diagnóstico: ' + nome,
      'Nome: ' + nome + '\nWhatsApp: https://wa.me/55' + whatsapp +
      '\nOrigem: ' + (utm.utm_source || 'direto') + ' / ' + (utm.utm_campaign || '-') +
      '\n\nPlanilha: ' + planilha().getUrl());
  } catch (err) { /* sem e-mail, segue o fluxo */ }
}

function resposta(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
