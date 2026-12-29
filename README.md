# Barbapp

App de barbearia com área pública, contas de usuário e painel de administração. Servidor em Node sem dependências, banco SQLite e cena voxel 3D em three.js.

## Quem acessa o quê

| Nível | Acesso |
| --- | --- |
| Público | Agenda de horários livres, sem nomes, e área interativa: estúdio 3D, quiz de corte, pentes, guias e resultados das enquetes |
| Usuário | Agenda e cancela as próprias reservas, vota, abre chamados e guarda visuais |
| Barbeiro | Tudo do usuário, mais a agenda da própria cadeira |
| Administrador | Painel: agenda, chamados, contatos, publicidade, materiais, acessos e ajustes |

O servidor aplica as regras em cada pedido. Esconder botões na tela é só conveniência.

## Publicar em barbapp.m3d.pro

Cada push na `main` testa e publica pelo GitHub Actions, no mesmo servidor do APPET. Em Settings, Secrets and variables, Actions, crie os segredos:

| Segredo | Para quê |
| --- | --- |
| `VPS_SSH_KEY` | Obrigatório. A mesma chave SSH usada no repositório `appet` |
| `ADMIN_EMAIL` e `ADMIN_SENHA` | Criam o primeiro administrador. A senha precisa de 10 caracteres ou mais |
| `BARBAPP_ENV` | Opcional. Linhas `CHAVE=valor` só deste app, como `STRIPE_WEBHOOK_SECRET` |

Depois, em Actions, Publicar, toque em Run workflow. A publicação:

- só continua se o DNS do domínio apontar para o servidor configurado;
- instala em `/opt/barbapp` um Node só deste app, sem mexer no dos outros;
- escolhe uma porta livre a partir de 3100, escuta só em `127.0.0.1` e roda como serviço `barbapp`;
- cria o proxy reverso no nginx, testa antes de aplicar e pede o certificado HTTPS.

Os dados ficam em `/var/lib/barbapp`, fora da pasta trocada a cada publicação.

Sem GitHub Actions, copie o repositório para `/opt/barbapp` e rode `sudo bash deploy/instalar.sh --email voce@exemplo.com`.

## Tarefas comuns

```bash
journalctl -u barbapp -f
cd /opt/barbapp
sudo -u barbapp env DADOS=/var/lib/barbapp node/bin/node servidor/server.js backup             # cópia do banco
sudo -u barbapp env DADOS=/var/lib/barbapp node/bin/node servidor/server.js criar-admin EMAIL  # nova senha de administrador
```

## Pagamentos

Seguem o modelo do APPET: formulário do Stripe dentro do app (cartão, Link e Pix, conforme os métodos ativos na conta) ou Mercado Pago. O cliente com conta paga a própria reserva; pagar na barbearia continua valendo.

1. Se o servidor já tem `/etc/m3d/comum.env` (veja `m3d-env`), as chaves do Stripe são lidas de lá. Senão, ponha `STRIPE_SECRET_KEY` e `STRIPE_PUBLISHABLE_KEY` no segredo `BARBAPP_ENV`.
2. No Stripe, em Workbench, Webhooks, crie `https://barbapp.m3d.pro/api/pay/webhook/stripe` com `checkout.session.completed` e `checkout.session.async_payment_succeeded`. Ponha o `whsec_` como `STRIPE_WEBHOOK_SECRET` no segredo `BARBAPP_ENV`. Sem ele o app confere cada pagamento por consulta, a cada 10 minutos ou quando o cliente volta.
3. Publique de novo. Em `/api/saude`, `pagamento` mostra `stripe`, com `(teste)` se a chave for de teste.

Com as chaves comuns, o dinheiro cai na **mesma conta Stripe do APPET**. Cada pagamento leva `app: barbapp` nos metadados. O valor vem sempre da reserva no servidor, e o administrador reembolsa pela Agenda do painel.

Para Mercado Pago: `PAYMENT_PROVIDER=mercadopago` e `MERCADOPAGO_ACCESS_TOKEN`.

## Acessibilidade

Os balões e ícones ficam em `publico/ajuda.js`. Para descrever um botão novo, acrescente uma linha na lista `T` ou use `data-dica="texto"`.

## IA (opcional)

A chave `ANTHROPIC_API_KEY`, comum aos apps ou no segredo `BARBAPP_ENV`, liga a análise de rosto e os textos de campanha para quem tem conta, até `IA_POR_DIA` por pessoa. O uso é cobrado na conta da chave, e a foto analisada vai para a API da Anthropic. Sem a chave, o resto funciona.

## Campanhas

O painel monta a fila e abre cada conversa do WhatsApp com o texto pronto. A arte é anexada à mão. Envio automático exige a API oficial do WhatsApp Business, que não está incluída.

## Desenvolver

Precisa de Node 22.13 ou mais novo.

```bash
PORT=3000 node servidor/server.js
node --test testes/*.test.js
```

- `publico/`: interface. `ponte.js` liga a interface à API.
- `servidor/server.js`: API, contas, regras e arquivos.
- `deploy/`: instalador e modelo do nginx.

O three.js em `publico/vendor` usa licença MIT.
