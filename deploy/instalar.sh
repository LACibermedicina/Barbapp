#!/usr/bin/env bash
# Instala ou atualiza o Barbapp: serviço systemd em porta livre, proxy reverso no nginx e HTTPS.
# É o que o GitHub Actions roda. À mão, na pasta do app: sudo bash deploy/instalar.sh [--dominio D] [--email E] [--porta N] [--env ARQ] [--admin ARQ]
#   --env    linhas CHAVE=valor para juntar ao .env     --admin  1ª linha e-mail, 2ª linha senha (só usado se não houver administrador)
#   --ia-de  .env de outro app do servidor de onde copiar só as chaves de IA (o arquivo comum continua prevalecendo)
#   --pagamento ligar|desligar|manter   --webhook-stripe true (cria o aviso na conta Stripe)
set -euo pipefail
cd "$(dirname "$0")/.."; DIR=$(pwd)
DOMINIO=barbapp.m3d.pro; EMAIL=; PEDIDA=; ENV_NOVO=; ADMIN=; IA_DE=; WEBHOOK=; PAGAMENTO=; TESTAR=
while [ $# -gt 0 ]; do case "$1" in --dominio) DOMINIO=$2;; --email) EMAIL=$2;; --porta) PEDIDA=$2;; --env) ENV_NOVO=$2;; --admin) ADMIN=$2;; --ia-de) IA_DE=$2;; --webhook-stripe) WEBHOOK=$2;; --pagamento) PAGAMENTO=$2;; --testar-pagamento) TESTAR=$2;; *) echo "Opção desconhecida: $1"; exit 2;; esac; shift 2; done
falha() { echo "ERRO: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || falha "rode com sudo"
exec 9>/var/lock/barbapp.lock; flock -w 600 9 || falha "outra publicação está em andamento"
[[ $DOMINIO =~ ^[A-Za-z0-9.-]+$ ]] || falha "domínio inválido"
for c in nginx ss curl tar sha256sum; do command -v $c >/dev/null || falha "instale $c antes de continuar"; done

# Node só deste app, para não mexer no Node usado pelos outros apps do servidor
if ! [ -x node/bin/node ]; then
  case $(uname -m) in x86_64) A=x64;; aarch64) A=arm64;; *) falha "processador não suportado";; esac
  B=${NODE_ESPELHO:-https://nodejs.org/dist/latest-v24.x}; T=$(mktemp -d); curl -fsS "$B/SHASUMS256.txt" -o "$T/somas"; ARQ=$(awk '{print $2}' "$T/somas" | grep -E "^node-v24[0-9.]*-linux-$A\.tar\.gz$" | head -1); [ -n "$ARQ" ] || falha "Node não encontrado"
  curl -fsS "$B/$ARQ" -o "$T/$ARQ"; (cd "$T" && grep " $ARQ\$" somas | sha256sum -c --quiet) || falha "o download do Node não confere"
  mkdir -p node; tar xzf "$T/$ARQ" -C node --strip-components=1; rm -rf "$T"
fi
echo "Node do app: $(node/bin/node -v)"
id barbapp >/dev/null 2>&1 || useradd --system --home-dir /var/lib/barbapp --shell /usr/sbin/nologin barbapp

touch .env; chmod 600 .env
ler() { sed -n "s/^$1=//p" .env | tail -1; }
grava() { sed -i "/^$1=/d" .env; printf '%s=%s\n' "$1" "$2" >> .env; }
if [ -n "$ENV_NOVO" ] && [ -s "$ENV_NOVO" ]; then while IFS= read -r l; do l=${l%$'\r'}; [[ $l =~ ^([A-Z][A-Z0-9_]*)=(.+)$ ]] || continue; case "${BASH_REMATCH[1]}" in PORT|HOST|DADOS|PUBLIC_URL|PROXY|NODE_*|LD_*|PATH) continue;; esac; grava "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}"; done < "$ENV_NOVO"; fi
if [ -n "$IA_DE" ] && [ -r "$IA_DE" ]; then N=0; while IFS= read -r l; do l=${l%$'\r'}; [[ $l =~ ^((ANTHROPIC_API_KEY|ANTHROPIC_MODEL|CLAUDE_MODEL|GEMINI_[A-Z_]+|GOOGLE_API_KEY|OPENAI_[A-Z_]+|AI_ORDER))=(.+)$ ]] || continue; grava "${BASH_REMATCH[1]}" "${BASH_REMATCH[3]}"; N=$((N+1)); done < "$IA_DE"; echo "IA: $N configurações lidas de $IA_DE"; fi
ocupada() { ss -Hltn | awk '{print $4}' | grep -Eq "[:.]$1\$"; }
PORTA=$(ler PORT)
if [ -n "$PEDIDA" ] && [ "$PEDIDA" != "$PORTA" ]; then [[ $PEDIDA =~ ^[0-9]+$ ]] && [ "$PEDIDA" -gt 1023 ] && [ "$PEDIDA" -lt 65536 ] || falha "use uma porta de 1024 a 65535"; ocupada "$PEDIDA" && falha "a porta $PEDIDA está em uso"; PORTA=$PEDIDA; fi
if [ -z "$PORTA" ]; then USADAS=$(grep -RhoE '127\.0\.0\.1:[0-9]+' /etc/nginx 2>/dev/null | cut -d: -f2 || true); for p in $(seq 3100 3999); do ocupada "$p" || grep -qx "$p" <<<"$USADAS" || { PORTA=$p; break; }; done; fi
[ -n "$PORTA" ] || falha "nenhuma porta livre de 3100 a 3999"
case "$PAGAMENTO" in desligar) grava PAGAMENTO_ONLINE nao;; ligar) grava PAGAMENTO_ONLINE sim;; esac
grava PORT "$PORTA"; grava PUBLIC_URL "https://$DOMINIO"; echo "Porta interna: $PORTA"

chown -R root:barbapp "$DIR"; chmod -R g+rX,o-rwx "$DIR"; chmod 600 .env; chown root:root .env
sed "s#__DIR__#$DIR#g" deploy/barbapp.service > /etc/systemd/system/barbapp.service
carrega() { local f l; for f in .env /etc/m3d/comum.env; do [ -r $f ] || continue; while IFS= read -r l; do [[ $l =~ ^[A-Z_][A-Z0-9_]*=.+ ]] && export "$l"; done < $f; done; export DADOS=/var/lib/barbapp; }
systemctl daemon-reload; systemctl enable barbapp >/dev/null 2>&1 || true; systemctl restart barbapp
for i in $(seq 30); do curl -fs "http://127.0.0.1:$PORTA/api/saude" >/dev/null && break; [ "$i" = 30 ] && { journalctl -u barbapp -n 30 --no-pager || true; falha "o app não subiu"; }; sleep 1; done
echo "App no ar em 127.0.0.1:$PORTA"

if [ -d /etc/nginx/sites-available ] && [ -d /etc/nginx/sites-enabled ]; then CONF=/etc/nginx/sites-available/$DOMINIO.conf; LINK=/etc/nginx/sites-enabled/$DOMINIO.conf; else CONF=/etc/nginx/conf.d/$DOMINIO.conf; LINK=; fi
[ ! -e "$CONF" ] || grep -q '^# Barbapp:' "$CONF" || falha "$CONF já existe e não é do Barbapp; o nginx não foi alterado"
OUTRO=$(grep -RlsE "^[^#]*server_name[^;]*[[:space:]]${DOMINIO//./\\.}([[:space:];])" /etc/nginx/ | grep -vF "$DOMINIO.conf" || true); [ -z "$OUTRO" ] || falha "$DOMINIO já está configurado em: $OUTRO"
CERT=/etc/letsencrypt/live/$DOMINIO; mkdir -p /var/www/html
escreve() {
  local v6='listen [::]:80;' v6s='listen [::]:443 ssl http2;'; [ -e /proc/net/if_inet6 ] || { v6=; v6s=; }
  local P="    client_max_body_size 8m;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_set_header Connection \"\";
    location / { proxy_pass http://127.0.0.1:$PORTA; proxy_read_timeout 150s; }
    location = /api/eventos { proxy_pass http://127.0.0.1:$PORTA; proxy_buffering off; proxy_read_timeout 1h; }"
  local ANT=; [ ! -e "$CONF" ] || { ANT=$(mktemp); cp "$CONF" "$ANT"; }
  { echo "# Barbapp: gerado por deploy/instalar.sh, regravado a cada publicação"
    echo "server { listen 80; $v6 server_name $DOMINIO;"; echo "    location /.well-known/acme-challenge/ { root /var/www/html; }"
    if [ -f "$CERT/fullchain.pem" ]; then echo "    location / { return 301 https://\$host\$request_uri; } }"; echo "server { listen 443 ssl http2; $v6s server_name $DOMINIO;"; echo "    ssl_certificate $CERT/fullchain.pem; ssl_certificate_key $CERT/privkey.pem; ssl_protocols TLSv1.2 TLSv1.3;"; fi
    echo "$P"; echo "}"; } > "$CONF"
  [ -z "$LINK" ] || ln -sfn "$CONF" "$LINK"
  if ! nginx -t; then if [ -n "$ANT" ]; then cp "$ANT" "$CONF"; else rm -f "$CONF" ${LINK:+"$LINK"}; fi; falha "o nginx recusou a configuração; ela foi desfeita"; fi
  nginx -s reload 2>/dev/null || systemctl restart nginx
}
escreve
if [ ! -f "$CERT/fullchain.pem" ]; then
  if command -v certbot >/dev/null && certbot certonly --webroot -w /var/www/html -d "$DOMINIO" -n --agree-tos --deploy-hook 'nginx -s reload' $([ -n "$EMAIL" ] && echo "-m $EMAIL" || echo --register-unsafely-without-email); then escreve; echo "HTTPS ativo"
  else echo "AVISO: sem certificado HTTPS. Confira se o certbot está instalado e se $DOMINIO aponta para este servidor. Rode de novo depois."; fi
fi
[ -z "$ADMIN" ] || [ ! -s "$ADMIN" ] || runuser -u barbapp -- env DADOS=/var/lib/barbapp node/bin/node servidor/server.js primeiro-admin < "$ADMIN"
if [ "$WEBHOOK" = true ]; then W=$(mktemp -d); chown barbapp "$W"; ( carrega; timeout 60 runuser -u barbapp -- node/bin/node servidor/server.js criar-webhook "$W/s" 2>/dev/null ) || true; if [ -s "$W/s" ]; then grava STRIPE_WEBHOOK_SECRET_BARBAPP "$(sed -n 's/^STRIPE_WEBHOOK_SECRET_BARBAPP=//p' "$W/s")"; systemctl restart barbapp; for i in $(seq 20); do curl -fs "http://127.0.0.1:$PORTA/api/saude" >/dev/null && break; sleep 1; done; fi; rm -rf "$W"; fi
[ "$TESTAR" != true ] || ( carrega; timeout 60 runuser -u barbapp -- node/bin/node servidor/server.js testar-pagamento 2>/dev/null ) || true
( carrega; timeout 200 runuser -u barbapp -- node/bin/node servidor/server.js testar-ia 2>/dev/null ) || true
echo "Situação: $(curl -fs "http://127.0.0.1:$PORTA/api/saude")"; echo "Pronto: $DOMINIO -> 127.0.0.1:$PORTA"
