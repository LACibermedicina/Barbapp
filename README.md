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

A publicação usa a chave do servidor guardada no repositório `appet`, sem copiá-la: em `appet`, Actions, **Publicar Barbapp**, toque em Run workflow. Ele chama o `publicar.yml` daqui. Um push na `main` deste repositório só roda os testes.

### Rotina de credenciais

O mesmo workflow confere as credenciais, copia o que existe para este repositório, publica e escreve um relatório na página da execução. Ele nunca mostra valores.

Crie em `appet`, Settings, Secrets and variables, Actions:

| Segredo | Para quê |
| --- | --- |
| `BARBAPP_ADMIN_EMAIL` e `BARBAPP_ADMIN_SENHA` | Primeiro administrador. A senha precisa de 10 caracteres ou mais. Só valem enquanto não houver administrador |
| `BARBAPP_TOKEN` | Opcional. Token do GitHub restrito a este repositório, com permissão **Secrets: Read and write**. Com ele a rotina copia para cá `VPS_SSH_KEY`, `ADMIN_EMAIL`, `ADMIN_SENHA` e `BARBAPP_ENV`, e cada push na `main` daqui passa a publicar. Apague-o depois de usar |
| `BARBAPP_ENV` | Opcional. Linhas `CHAVE=valor` só deste app |

Opções ao rodar:

- **Pagamento online:** manter, ligar ou desligar. Desligado, o app não abre cobranças novas, mas ainda confere e reembolsa as antigas.
- **Criar webhook do Stripe:** cadastra o aviso na conta Stripe e guarda o segredo no servidor.

As chaves de IA e do Stripe são lidas no próprio servidor e não precisam de segredo aqui.

A publicação:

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
2. Rode a rotina de credenciais com **Criar webhook do Stripe** marcado. Sem webhook, o app confere cada pagamento por consulta, a cada 10 minutos ou quando o cliente volta.
3. Publique de novo. Em `/api/saude`, `pagamento` mostra `stripe`, com `(teste)` se a chave for de teste.

Com as chaves comuns, o dinheiro cai na **mesma conta Stripe do APPET**. Cada pagamento leva `app: barbapp` nos metadados. O valor vem sempre da reserva no servidor, e o administrador reembolsa pela Agenda do painel.

Para Mercado Pago: `PAYMENT_PROVIDER=mercadopago` e `MERCADOPAGO_ACCESS_TOKEN`.

A tela só anuncia os métodos que o Stripe ofereceu na última cobrança. Para ter Pix, ative-o no Stripe em Configurações, Métodos de pagamento. A opção **Testar o Stripe** da rotina mostra quais estão ativos, sem cobrar.

## Acessibilidade

Os balões e ícones ficam em `publico/ajuda.js`. Para descrever um botão novo, acrescente uma linha na lista `T` ou use `data-dica="texto"`.

## IA

Usa as chaves do APPET: as de `/etc/m3d/comum.env` e, para as que faltarem, as de `/opt/appet/server/.env`, lidas a cada publicação. Tenta Claude, Gemini e OpenAI na ordem de `AI_ORDER` até um responder. O provedor sem chave do APPET fica de fora, porque as imagens podem ser fotos de clientes.

Quem tem conta usa até `IA_POR_DIA` análises (padrão 15). O uso é cobrado nas mesmas contas do APPET, e a foto analisada vai para o provedor que responder. A publicação testa cada provedor, e `/api/saude` lista os configurados.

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
