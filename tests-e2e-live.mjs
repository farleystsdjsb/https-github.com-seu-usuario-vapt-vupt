// Teste E2E da corrida de ponta a ponta no app VIVO (Render + Supabase)
const BASE = process.env.BASE || 'https://https-github-com-seu-usuario-vapt-vupt.onrender.com';
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'OK ' : 'FAL'} ${name}${extra ? ' — ' + extra : ''}`); };

async function api(method, path, body, token) {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => null);
  return { status: r.status, j };
}

(async () => {
  // 1. Config
  const cfg = (await api('GET', '/api/config')).j;
  ok('servidor usa postgres', cfg.db === 'postgres', `db=${cfg.db}`);
  ok('arquivos no supabase', cfg.storage === 'supabase', `storage=${cfg.storage}`);

  // 2. Logins (usuário + senha)
  const ana = (await api('POST', '/api/auth/login', { user: 'ana', password: '123456' })).j;
  const bruno = (await api('POST', '/api/auth/login', { user: 'bruno', password: '123456' })).j;
  const carla = (await api('POST', '/api/auth/login', { user: 'carla', password: '123456' })).j;
  ok('login passageira (ana)', !!ana.token, ana.error ?? '');
  ok('login motorista (bruno)', !!bruno.token, bruno.error ?? '');
  ok('login admin (carla)', !!carla.token, carla.error ?? '');
  if (!ana.token || !bruno.token || !carla.token) { console.log('SEM LOGINS'); process.exit(1); }

  // 3. Motorista fica online (documento aprovado → liberado)
  const on = await api('POST', '/api/driver/online', {}, bruno.token);
  ok('motorista online', on.status === 200, JSON.stringify(on.j).slice(0, 80));

  // 4. Cotação + corrida (Av. Paulista → Mercado Municipal ≈ 4,6 km)
  const q = (await api('POST', '/api/quotes', {
    pickup: { label: 'Av. Paulista, 1000', lat: -23.5615, lng: -46.6555 },
    dropoff: { label: 'Mercado Municipal', lat: -23.5417, lng: -46.6299 },
    category: 'economico',
  }, ana.token)).j;
  ok('cotação criada', !!q.id && q.fare >= 8, `fare=${q.fare} km=${q.distance_km} min=${q.duration_min}`);

  const rideJ = (await api('POST', '/api/rides', { quoteId: q.id, paymentMethod: 'pix' }, ana.token)).j;
  const ride = rideJ.ride;
  ok('corrida criada (buscando)', ride?.status === 'searching', `id=${ride?.id} status=${ride?.status}`);
  ok('ofertas geradas', (rideJ.offers ?? []).length > 0, `${rideJ.offers?.length} oferta(s)`);

  // 5. Motorista vê e aceita a oferta
  const offers = (await api('GET', '/api/driver/offers', null, bruno.token)).j;
  const offer = offers.find(o => o.ride_id === ride.id && o.driver_id === bruno.user.id);
  ok('oferta para o motorista', !!offer, offer ? `${offer.distance_km} km, ${offer.eta_min} min, ganho R$ ${offer.payout}` : '');

  const acc = await api('POST', `/api/driver/offers/${offer.id}/accept`, {}, bruno.token);
  ok('oferta aceita', acc.status === 200 && acc.j.ride.status === 'accepted', `status=${acc.j.ride?.status}`);

  // aceite concorrente (mesma oferta de novo) → 409
  const acc2 = await api('POST', `/api/driver/offers/${offer.id}/accept`, {}, bruno.token);
  ok('aceite duplicado bloqueado', acc2.status === 409, `status=${acc2.status}`);

  // corrida ativa dos dois lados
  const actA = (await api('GET', '/api/rides/active', null, ana.token)).j;
  const actB = (await api('GET', '/api/rides/active', null, bruno.token)).j;
  ok('corrida visível para passageiro e motorista', actA?.ride?.id === ride.id && actB?.ride?.id === ride.id);

  // 6. Chegada + código
  const arr = await api('POST', `/api/driver/rides/${ride.id}/arrived`, {}, bruno.token);
  ok('motorista chegou', arr.status === 200 && arr.j.ride.status === 'driver_arrived', `status=${arr.j.ride?.status}`);

  const detail = (await api('GET', `/api/rides/${ride.id}`, null, ana.token)).j;
  const code = String(detail.ride.code ?? '');
  ok('código de 4 dígitos gerado', /^\d{4}$/.test(code), `code=${code}`);

  const wrong = await api('POST', `/api/rides/${ride.id}/code`, { code: code === '9999' ? '1111' : '9999' }, ana.token);
  ok('código incorreto rejeitado', wrong.status === 422 && wrong.j.ok === false, `tentativa: ${wrong.j.reason}`);

  const right = await api('POST', `/api/rides/${ride.id}/code`, { code }, ana.token);
  ok('código validado', right.status === 200 && right.j.ride.status === 'code_validated', `status=${right.j.ride?.status}`);

  // 7. Início e conclusão
  const start = await api('POST', `/api/driver/rides/${ride.id}/start`, {}, bruno.token);
  ok('viagem iniciada', start.status === 200 && start.j.ride.status === 'in_progress', `status=${start.j.ride?.status}`);

  const done = await api('POST', `/api/driver/rides/${ride.id}/complete`, {}, bruno.token);
  ok('viagem concluída', done.status === 200 && done.j.ride.status === 'completed', `status=${done.j.ride?.status}`);

  // 8. Pagamento pix: evento autenticado, idempotente em duplicidade
  const evId = 'e2e-' + ride.id + '-' + Date.now();
  const p1 = await api('POST', `/api/rides/${ride.id}/payment-event`, { event: 'paid', event_id: evId }, ana.token);
  const p2 = await api('POST', `/api/rides/${ride.id}/payment-event`, { event: 'paid', event_id: evId }, ana.token);
  ok('evento de pagamento aceito', p1.status === 200, JSON.stringify(p1.j).slice(0, 120));
  ok('evento duplicado não cobra 2x', p2.status === 200 && p2.j.processed === false && p1.j.processed === true && p2.j.payment.amount === p1.j.payment.amount);
  const pay = done.j.payment;
  ok('pagamento pendente criado na conclusão', !!pay, `status=${pay?.status} valor=${pay?.amount}`);
  const payAfter = (await api('GET', `/api/rides/${ride.id}`, null, ana.token)).j.payment;
  ok('pagamento confirmado como pago', payAfter?.status === 'paid', `status=${payAfter?.status}`);

  // 9. Ganho entra no extrato do motorista
  const earn = (await api('GET', '/api/driver/earnings?period=day', null, bruno.token)).j;
  const earnJson = JSON.stringify(earn);
  ok('extrato do motorista atualizado', !!earn && /net|gross|total|bruto/i.test(earnJson), earnJson.slice(0, 160));

  // 10. Painel admin reflete a mesma corrida
  const admRides = (await api('GET', '/api/admin/rides', null, carla.token)).j;
  const list = Array.isArray(admRides) ? admRides : (admRides.rides ?? []);
  ok('painel admin vê a corrida', list.some(r => r.id === ride.id), `${list.length} corrida(s) no painel`);

  // 11. Recibo no histórico do passageiro
  const hist = (await api('GET', '/api/rides/history', null, ana.token)).j;
  ok('recibo no histórico do passageiro', hist.some(r => r.id === ride.id && r.status === 'completed'));

  console.log(`\n${pass} passaram, ${fail} falharam`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ERRO:', e.message); process.exit(1); });