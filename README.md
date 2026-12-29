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

## Instalar em barbapp.m3d.pro

Antes:

1. Crie no DNS de `m3d.pro` um registro A `barbapp` com o IP do servidor.
2. Libere as portas 80 e 443 no firewall.
3. Instale `docker` com o plugin compose, `nginx`, `curl`, `certbot` e `python3-certbot-nginx`.

Depois:

```bash
git clone https://github.com/LACibermedicina/Barbapp.git
cd Barbapp
sudo ./deploy/instalar.sh --email voce@exemplo.com
```

O script:

- escolhe a primeira porta livre de 3080 a 3999 e guarda em `.env` (use `--porta` para fixar outra, de 1024 a 65535);
- sobe o app, que escuta só em `127.0.0.1`;
- cria o proxy reverso no nginx e testa a configuração antes de aplicar. Se o domínio já estiver em outro arquivo, para sem mexer nele;
- pede o certificado HTTPS;
- cria o administrador com esse e-mail e mostra a senha provisória uma única vez.

Entre em Conta, troque a senha e preencha Painel, Ajustes.

## Atualizar

```bash
git pull && sudo ./deploy/instalar.sh --email voce@exemplo.com
```

A porta, os dados e o certificado são mantidos.

## Tarefas comuns

```bash
sudo docker compose logs -f app                                        # registros
sudo docker compose exec app node servidor/server.js backup            # cópia do banco em /dados
sudo docker compose cp app:/dados ./copia-dados                        # traz as cópias para fora
sudo docker compose exec app node servidor/server.js criar-admin EMAIL # nova senha de administrador
```

## IA (opcional)

Preencha `ANTHROPIC_API_KEY` no `.env` e rode o instalador de novo. Ela liga a análise de rosto e os textos de campanha para quem tem conta, até `IA_POR_DIA` por pessoa. O uso é cobrado na conta da chave, e a foto analisada vai para a API da Anthropic. Sem a chave, o resto funciona.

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
