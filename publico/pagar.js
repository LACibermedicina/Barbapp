// Pagamento da reserva dentro do app: mesmo formulário embutido do Stripe usado no APPET, ou Mercado Pago.
{
  let js; const carrega = () => window.Stripe ? Promise.resolve(window.Stripe) : js ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://js.stripe.com/dahlia/stripe.js'; s.onload = () => window.Stripe ? ok(window.Stripe) : no(new Error('Pagamento indisponível')); s.onerror = () => { js = null; no(new Error('Não foi possível carregar o pagamento. Confira sua conexão.')); }; document.head.append(s); });
  const W = window.BARBAPP, d = document.createElement('dialog'); d.className = 'folha'; d.id = 'dpag'; d.setAttribute('aria-label', 'Pagar reserva'); document.body.append(d);
  const tela = (t, x = '') => { d.innerHTML = '<div class="row sp"><h2></h2><button class="mini" data-a="fechaF">Fechar</button></div><p id="pgmsg" role="status"></p>'; d.querySelector('h2').textContent = 'Pagar reserva'; d.querySelector('p').textContent = t; if (x) d.insertAdjacentHTML('beforeend', x); };
  const espera = async id => { for (let i = 0; i < 20; i++) { const r = await W.situacao(id).catch(() => null); if (r && r.status !== 'pendente') return r.status; await new Promise(z => setTimeout(z, i < 5 ? 1500 : 3000)); } return 'pendente'; };
  const FIM = { pago: 'Pagamento aprovado. Sua reserva está paga.', pendente: 'Pagamento em processamento. O Pix pode levar alguns minutos, e a reserva muda para paga sozinha.', expirado: 'O tempo para pagar acabou. Abra o pagamento de novo.', falhou: 'O pagamento não foi concluído.' };
  W.pagar = async (slot, valor) => {
    tela('Abrindo o pagamento seguro...'); d.showModal();
    try {
      const p = await W.abrirPagamento(slot);
      if (p.provedor === 'mercadopago') { if (!/^https:\/\//.test(p.url || '')) throw new Error('Pagamento indisponível no momento.'); tela('Você vai concluir no Mercado Pago e voltar para cá.'); const a = document.createElement('a'); a.className = 'btn pri'; a.href = p.url; a.textContent = 'Ir para o Mercado Pago'; d.append(a); return; }
      if (!p.segredo || !p.chave) throw new Error('Pagamento indisponível no momento.');
      const stripe = (await carrega())(p.chave), ck = stripe.initCheckoutFormSdk({ clientSecret: Promise.resolve(p.segredo), appearance: { theme: 'stripe', labels: 'auto', inputs: 'spaced', variables: { borderRadius: '10px', colorPrimary: '#b3202f', colorText: '#1b2a30', fontSizeBase: '16px', spacingUnit: '4px' } } });
      tela((p.teste ? 'Modo de teste, sem cobrança real. ' : '') + 'Total: ' + valor, '<div id="checkout-form" style="background:#fff;border-radius:12px;padding:4px"></div>');
      const f = ck.createForm({ layout: 'expanded' }); f.mount('#checkout-form'); const a = await ck.loadActions(); if (a.type !== 'success') throw new Error('Não foi possível abrir o formulário de pagamento.');
      f.on('confirm', async ev => { const m = d.querySelector('#pgmsg'); try { const r = await a.actions.confirm({ formConfirmEvent: ev }); if (r?.type === 'error') { m.textContent = r.error?.message || 'Pagamento não concluído. Tente outro método.'; return; } tela('Confirmando o pagamento...'); tela(FIM[await espera(p.id)] || FIM.pendente); } catch (e) { m.textContent = e.message || 'Erro no pagamento. Tente de novo.'; } });
    } catch (e) { tela(e.message || 'Não foi possível abrir o pagamento.'); }
  };
  // volta do banco, do Pix ou do Mercado Pago
  const id = new URLSearchParams(location.search).get('pagamento'); if (id && /^brb_[\w-]+$/.test(id)) { history.replaceState(null, '', location.pathname + '#conta'); tela('Conferindo o pagamento...'); d.showModal(); espera(id).then(s => tela(FIM[s] || FIM.pendente)); }
}
