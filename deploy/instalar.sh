#!/usr/bin/env bash
# Sobe o Barbapp e configura o proxy reverso no nginx.
# Uso: sudo ./deploy/instalar.sh --email voce@exemplo.com [--dominio barbapp.m3d.pro] [--porta 3080] [--sem-https]
set -euo pipefail
cd "$(dirname "$0")/.."
DOMINIO=barbapp.m3d.pro; PORTA=; EMAIL=; HTTPS=1; PORTA_PEDIDA=
while [ $# -gt 0 ]; do case "$1" in
  --dominio) DOMINIO=$2; shift 2;; --porta) PORTA_PEDIDA=$2; shift 2;; --email) EMAIL=$2; shift 2;; --sem-https) HTTPS=0; shift;;
  *) echo "Opção desconhecida: $1"; exit 1;; esac; done
falha() { echo "ERRO: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || falha "rode com sudo"
[ -n "$EMAIL" ] || falha "informe --email, usado no administrador e no certificado"
[[ $DOMINIO =~ ^[A-Za-z0-9.-]+$ ]] || falha "domínio inválido"
for c in docker nginx ss curl; do command -v $c >/dev/null || falha "instale $c antes de continuar"; done
docker compose version >/dev/null 2>&1 || falha "instale o plugin docker compose"

ocupada() { ss -Hltn | awk '{print $4}' | grep -Eq "[:.]$1\$"; }
touch .env; chmod 600 .env
ATUAL=$(sed -n 's/^PORTA=//p' .env | tail -1)
if [ -n "$PORTA_PEDIDA" ]; then PORTA=$PORTA_PEDIDA; else PORTA=$ATUAL; fi
if [ -n "$PORTA" ]; then
  [[ $PORTA =~ ^[0-9]+$ ]] && [ "$PORTA" -gt 1023 ] && [ "$PORTA" -lt 65536 ] || falha "use uma porta de 1024 a 65535"
  if ocupada "$PORTA" && ! { [ "$PORTA" = "$ATUAL" ] && [ -n "$(docker compose ps -q app 2>/dev/null)" ]; }; then falha "a porta $PORTA está em uso; tire --porta para o script escolher outra"; fi
else
  for p in $(seq 3080 3999); do ocupada "$p" || { PORTA=$p; break; }; done
  [ -n "$PORTA" ] || falha "nenhuma porta livre de 3080 a 3999"
fi
grava() { sed -i "/^$1=/d" .env; echo "$1=$2" >> .env; }
grava DOMINIO "$DOMINIO"; grava PORTA "$PORTA"
echo "Porta escolhida: $PORTA"

docker compose up -d --build
for i in $(seq 30); do curl -fs "http://127.0.0.1:$PORTA/api/saude" >/dev/null && break; [ "$i" = 30 ] && falha "o app não respondeu; veja: docker compose logs app"; sleep 1; done

if [ -d /etc/nginx/sites-available ] && [ -d /etc/nginx/sites-enabled ]; then CONF=/etc/nginx/sites-available/$DOMINIO.conf; LINK=/etc/nginx/sites-enabled/$DOMINIO.conf; else CONF=/etc/nginx/conf.d/$DOMINIO.conf; LINK=; fi
ANTES=; NOVO=0
if [ -e "$CONF" ]; then
  grep -q '^# Barbapp:' "$CONF" || falha "$CONF já existe e não é do Barbapp; nada foi alterado no nginx"
  ANTES=$(mktemp); cp "$CONF" "$ANTES"; sed -i "s#proxy_pass http://127.0.0.1:[0-9]*;#proxy_pass http://127.0.0.1:$PORTA;#" "$CONF"  # mantém o HTTPS já emitido
else
  OUTRO=$(grep -RlsE "server_name[^;]*[[:space:]]$(printf %s "$DOMINIO" | sed 's/\./\\./g')([[:space:];])" /etc/nginx/ || true); [ -z "$OUTRO" ] || falha "$DOMINIO já está configurado em: $OUTRO"
  sed -e "s/__DOMINIO__/$DOMINIO/g" -e "s/__PORTA__/$PORTA/g" deploy/nginx.conf.modelo > "$CONF"; NOVO=1
  [ -e /proc/net/if_inet6 ] || sed -i "/listen \[::\]:80;/d" "$CONF"  # servidor sem IPv6
fi
[ -z "$LINK" ] || ln -sfn "$CONF" "$LINK"
if ! nginx -t; then if [ "$NOVO" = 1 ]; then rm -f "$CONF" ${LINK:+"$LINK"}; else cp "$ANTES" "$CONF"; fi; falha "o nginx recusou a configuração; ela foi desfeita"; fi
nginx -s reload 2>/dev/null || systemctl start nginx

if [ "$HTTPS" = 1 ]; then
  if ! command -v certbot >/dev/null; then echo "AVISO: sem certbot, o site ficou em HTTP. Instale certbot e python3-certbot-nginx e rode este script de novo."
  elif ! certbot --nginx -d "$DOMINIO" -m "$EMAIL" --agree-tos --no-eff-email --redirect --keep-until-expiring -n; then echo "AVISO: o certificado não saiu. Confira se o DNS de $DOMINIO aponta para este servidor e se as portas 80 e 443 estão abertas."; fi
fi
if ! grep -q '^ADMIN_CRIADO=1' .env; then docker compose exec -T app node servidor/server.js criar-admin "$EMAIL"; grava ADMIN_CRIADO 1; fi
echo "Pronto: $DOMINIO -> 127.0.0.1:$PORTA"
